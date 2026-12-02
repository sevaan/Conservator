// The studio view: one painting seen straight on, as an object under a lamp.
// Renders only when something has changed.

import * as THREE from 'three';
import type { Pyramid } from '../data/pyramid';
import type { Surface } from '../data/surface';
import { CRACK_CELLS, crackField } from './cracks';
import { baroqueProfile, buildFrame, mouldingWidthCm, type Profile } from './frame-geometry';
import { attachGestures, type GestureTarget } from './gestures';
import { DEFAULT_LAMP, lightRig, rakingPosition } from './light';
import { FRAME_FRAGMENT, FRAME_VERTEX, PAINTING_FRAGMENT, PAINTING_VERTEX } from './shaders';
import { TiledPainting } from './tiled-painting';
import { clampView, limits, sameView, visibleImageRect, zoomAbout, type Limits, type View, type Viewport } from './view';

export interface ViewerState {
  /** 1 when the whole picture is shown, larger when zoomed in. */
  zoom: number;
  maxZoom: number;
  level: number;
  topLevel: number;
  tilesLoaded: number;
  settled: boolean;
  raking: boolean;
  framed: boolean;
  /** Degrees about the horizontal and vertical axes. */
  tilt: { x: number; y: number };
}

export interface ViewerOptions {
  canvas: HTMLCanvasElement;
  /** Screen space to keep clear when the whole picture is shown. */
  inset: () => Viewport['inset'];
  onState: (state: ViewerState) => void;
}

export interface Hanging {
  baseUrl: string;
  pyramid: Pyramid;
  surface: Surface;
  sizeCm: { width: number; height: number };
}

const DOUBLE_TAP_ZOOM = 4;
const FRICTION = 4.5; // per second; higher stops a fling sooner
const FOV = 22; // degrees; a long lens, so the picture stays square to the eye
const MAX_TILT = 8; // degrees
const TILT_PER_PX = 0.05;
const TILT_RETURN = 6; // per second
const RELIEF_GAIN = 0.4; // lean per unit of the pipeline's relief map, on a two-metre picture
const FINE_GAIN = 0.0011; // world height per unit of lightness, for relief read from the tiles

type Uniforms = Record<string, THREE.IUniform>;

export class Viewer implements GestureTarget {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 50);
  /** Everything that tilts together: the picture and its frame. */
  private readonly object = new THREE.Group();
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly resizeObserver: ResizeObserver;
  private readonly detach: () => void;
  private readonly flatRelief: THREE.DataTexture;
  private readonly profile: Profile = baroqueProfile();

  /** Light, shared by every material so they always agree. */
  private readonly studio: Uniforms = {
    uLampPos: { value: new THREE.Vector3() },
    uLampColor: { value: new THREE.Vector3() },
    uAmbient: { value: new THREE.Vector3() },
    uLampRef2: { value: 1 },
    uFalloff: { value: 1 },
    uRaking: { value: 0 },
    uEye: { value: new THREE.Vector3(0, 0, 4) },
  };
  /** The painted surface, shared by every tile. */
  private readonly surface: Uniforms = {
    uRelief: { value: null },
    uReliefTexel: { value: new THREE.Vector2(1, 1) },
    uCracks: { value: null },
    uTilt: { value: new THREE.Matrix3() },
    uAspect: { value: 1 },
    uSizeCm: { value: new THREE.Vector2(100, 100) },
    uThreads: { value: 0 },
    uCrackCellCm: { value: new THREE.Vector2(1.5, 1.5) },
    uCrackAmount: { value: 0 },
    uCrackCells: { value: CRACK_CELLS },
    uLip: { value: 0 },
    uGloss: { value: 0.3 },
    uReliefGain: { value: RELIEF_GAIN },
    uFineGain: { value: FINE_GAIN },
  };

  private painting: TiledPainting | null = null;
  private relief: THREE.Texture | null = null;
  private reliefLoaded = false;
  private cracks: THREE.DataTexture | null = null;
  private frame: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private shadows: { bare: THREE.Mesh; framed: THREE.Mesh } | null = null;
  private mouldingWidth = 0.1;
  private hangingId = 0;

  private vp: Viewport = { width: 1, height: 1, inset: { top: 0, right: 0, bottom: 0, left: 0 } };
  private lim: Limits = { fit: { cx: 0, cy: 0, scale: 1 }, minScale: 1, maxScale: 1 };
  private view: View = { cx: 0, cy: 0, scale: 1 };
  private goal: View | null = null;
  private velocity = { x: 0, y: 0 };

  private lamp = { ...DEFAULT_LAMP };
  private raking = false;
  private framed = true;
  /** Tilt from dragging, before the soft limit, in degrees. */
  private pull = { x: 0, y: 0 };
  private holding = false;
  private pinned = false;
  /** Tilt from the device's own motion, in degrees. */
  private device = { x: 0, y: 0 };

  private frameId = 0;
  private lastTime = 0;
  private dirty = true;

  constructor(private readonly opts: ViewerOptions) {
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      alpha: true,
      // Dense screens hide the frame's stair-steps on their own.
      antialias: ratio < 2,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.sortObjects = true;
    this.scene.add(this.object);

    this.flatRelief = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
    this.flatRelief.needsUpdate = true;
    this.surface.uRelief.value = this.flatRelief;
    this.surface.uCracks.value = this.flatRelief;

    this.detach = attachGestures(opts.canvas, this);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(opts.canvas);
    this.resize();
  }

  /** Put a painting up. Replaces whatever was shown before. */
  show(h: Hanging): void {
    this.clear();
    const id = ++this.hangingId;
    const aspect = h.pyramid.width / h.pyramid.height;

    this.painting = new TiledPainting(
      h.baseUrl,
      h.pyramid,
      this.renderer.capabilities.getMaxAnisotropy(),
      (map, tile) =>
        new THREE.ShaderMaterial({
          vertexShader: PAINTING_VERTEX,
          fragmentShader: PAINTING_FRAGMENT,
          uniforms: {
            ...this.studio,
            ...this.surface,
            map: { value: map },
            uTileRect: { value: new THREE.Vector4(tile.rect.x0, tile.rect.y0, tile.rect.x1 - tile.rect.x0, tile.rect.y1 - tile.rect.y0) },
            uTexel: { value: new THREE.Vector2(1 / tile.width, 1 / tile.height) },
            uTexelWorld: { value: tile.texelWorld },
          },
          // Drawn in renderOrder with the wall shadow beneath and the frame above.
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
      () => this.invalidate(),
    );
    this.object.add(this.painting.group);

    const s = this.surface;
    s.uAspect.value = aspect;
    (s.uSizeCm.value as THREE.Vector2).set(h.sizeCm.width, h.sizeCm.height);
    s.uThreads.value = h.surface.threadsPerCm;
    // Paint stands a fraction of a millimetre high whatever the picture's
    // size, so on a small picture the same relief is a gentler slope.
    const physical = Math.min(1, Math.max(0.4, h.sizeCm.height / 200));
    s.uReliefGain.value = RELIEF_GAIN * physical;
    s.uFineGain.value = FINE_GAIN * physical;
    (s.uCrackCellCm.value as THREE.Vector2).set(...h.surface.craquelure.cellCm);
    s.uCrackAmount.value = h.surface.craquelure.amount;
    (s.uReliefTexel.value as THREE.Vector2).set(1 / h.surface.relief.width, 1 / h.surface.relief.height);

    this.cracks = new THREE.DataTexture(crackField(h.surface.craquelure.seed), 512, 512, THREE.RGBAFormat);
    this.cracks.wrapS = this.cracks.wrapT = THREE.RepeatWrapping;
    this.cracks.minFilter = THREE.LinearMipmapLinearFilter;
    this.cracks.magFilter = THREE.LinearFilter;
    this.cracks.generateMipmaps = true;
    this.cracks.needsUpdate = true;
    s.uCracks.value = this.cracks;

    void this.loadRelief(h.baseUrl + h.surface.relief.file, id);

    this.mouldingWidth = mouldingWidthCm(h.sizeCm.height, h.sizeCm.width) / h.sizeCm.height;
    this.frame = this.makeFrame(aspect);
    this.object.add(this.frame);
    const w = this.mouldingWidth;
    this.shadows = {
      bare: makeShadow(aspect, 1, 0.1, 0.5, -0.014),
      framed: makeShadow(aspect + 2 * w, 1 + 2 * w, 0.16, 0.6, -0.03),
    };
    this.scene.add(this.shadows.bare, this.shadows.framed);
    this.applyFrame();

    this.pull = { x: 0, y: 0 };
    this.measure();
    this.view = { ...this.lim.fit };
    this.goal = null;
    this.velocity = { x: 0, y: 0 };
    this.invalidate();
  }

  // Light, frame and tilt

  setRaking(on: boolean): void {
    this.raking = on;
    this.invalidate();
  }

  setFramed(on: boolean): void {
    if (this.framed === on) return;
    const wasWhole = sameView(this.view, this.lim.fit, 1e-3);
    this.framed = on;
    this.applyFrame();
    this.measure();
    if (wasWhole) this.animateTo(this.lim.fit);
    else this.set(this.view);
    this.invalidate();
  }

  /** Move the lamp to a point on screen (CSS pixels). */
  setLampScreen(sx: number, sy: number): void {
    const fit = this.lim.fit;
    this.lamp = {
      x: fit.cx + (sx - this.vp.width / 2) / fit.scale,
      y: fit.cy - (sy - this.vp.height / 2) / fit.scale,
    };
    this.invalidate();
  }

  /** Where the lamp's handle belongs on screen, in CSS pixels. */
  get lampScreen(): { x: number; y: number } {
    const at = this.raking ? rakingPosition(this.lamp.x, this.lamp.y, this.halfW, 0.5) : this.lamp;
    const fit = this.lim.fit;
    return {
      x: this.vp.width / 2 + (at.x - fit.cx) * fit.scale,
      y: this.vp.height / 2 - (at.y - fit.cy) * fit.scale,
    };
  }

  /** Tilt reported by the device, in degrees. */
  setDeviceTilt(x: number, y: number): void {
    this.device = { x, y };
    this.invalidate();
  }

  /** Hold a tilt in place. For tests; null lets go. */
  pinTilt(tilt: { x: number; y: number } | null): void {
    this.pinned = tilt !== null;
    if (tilt) this.pull = { x: unsoften(tilt.x), y: unsoften(tilt.y) };
    this.invalidate();
  }

  // GestureTarget

  grab(): void {
    this.goal = null;
    this.velocity = { x: 0, y: 0 };
    this.holding = true;
  }

  release(): void {
    this.holding = false;
    this.invalidate();
  }

  panBy(dx: number, dy: number): void {
    if (!this.painting) return;
    const want: View = { cx: this.view.cx - dx / this.view.scale, cy: this.view.cy + dy / this.view.scale, scale: this.view.scale };
    const got = clampView(want, this.painting.aspect, this.vp, this.lim);
    // Whatever the picture cannot move, it leans instead.
    this.pull.y += (got.cx - want.cx) * this.view.scale * TILT_PER_PX;
    this.pull.x += (want.cy - got.cy) * this.view.scale * TILT_PER_PX;
    this.view = got;
    this.invalidate();
  }

  zoomBy(factor: number, x: number, y: number): void {
    const scale = Math.min(this.lim.maxScale, Math.max(this.lim.minScale, this.view.scale * factor));
    this.set(zoomAbout(this.view, this.vp, x, y, scale));
  }

  toggleZoom(x: number, y: number): void {
    if (this.view.scale > this.lim.fit.scale * 1.5) {
      this.showWhole();
      return;
    }
    const scale = Math.min(this.lim.maxScale, this.lim.fit.scale * DOUBLE_TAP_ZOOM);
    this.animateTo(zoomAbout(this.view, this.vp, x, y, scale));
  }

  fling(vx: number, vy: number): void {
    if (this.reducedMotion.matches) return;
    this.velocity = { x: vx, y: vy };
    this.invalidate();
  }

  showWhole(): void {
    this.animateTo(this.lim.fit);
  }

  /** Zoom about the middle of the screen. Used by tests. */
  zoomTo(zoom: number): void {
    const scale = this.lim.fit.scale * zoom;
    this.set(zoomAbout(this.view, this.vp, this.vp.width / 2, this.vp.height / 2, scale));
  }

  /** Where the painting is on screen, in CSS pixels, ignoring tilt. */
  get paintingRect(): { left: number; top: number; width: number; height: number } {
    const { cx, cy, scale } = this.view;
    return {
      left: this.vp.width / 2 + (-this.halfW - cx) * scale,
      top: this.vp.height / 2 - (0.5 - cy) * scale,
      width: this.halfW * 2 * scale,
      height: scale,
    };
  }

  get state(): ViewerState {
    const p = this.painting;
    return {
      zoom: this.view.scale / this.lim.fit.scale,
      maxZoom: this.lim.maxScale / this.lim.fit.scale,
      level: p?.level ?? 0,
      topLevel: p ? p.pyramid.levels.length - 1 : 0,
      tilesLoaded: p?.loadedCount ?? 0,
      settled: (p?.settled ?? false) && this.reliefLoaded && !this.goal && !this.coasting && !this.settling,
      raking: this.raking,
      framed: this.framed,
      tilt: this.tilt,
    };
  }

  dispose(): void {
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect();
    this.detach();
    this.clear();
    this.flatRelief.dispose();
    this.renderer.dispose();
  }

  // Internals

  private get halfW(): number {
    return (this.painting?.aspect ?? 1) / 2;
  }

  private get coasting(): boolean {
    return Math.hypot(this.velocity.x, this.velocity.y) > 4;
  }

  /** True while the picture is swinging back after a drag. */
  private get settling(): boolean {
    return !this.holding && !this.pinned && Math.hypot(this.pull.x, this.pull.y) > 0.02;
  }

  private get tilt(): { x: number; y: number } {
    const limit = (v: number) => Math.max(-MAX_TILT, Math.min(MAX_TILT, v));
    return { x: limit(soften(this.pull.x) + this.device.x), y: limit(soften(this.pull.y) + this.device.y) };
  }

  private async loadRelief(url: string, id: number): Promise<void> {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${res.status} loading ${url}`);
      const blob = await res.blob();
      // The file holds slopes, not colour, so it must not be colour managed.
      const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' }).catch(() => createImageBitmap(blob));
      if (id !== this.hangingId) {
        bitmap.close();
        return;
      }
      const texture = new THREE.Texture(bitmap);
      texture.colorSpace = THREE.NoColorSpace;
      texture.flipY = false;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.needsUpdate = true;
      this.relief = texture;
      this.surface.uRelief.value = texture;
    } catch (err) {
      // The picture still shows, only flatter.
      console.warn('Relief map failed to load', err);
    }
    if (id === this.hangingId) {
      this.reliefLoaded = true;
      this.invalidate();
    }
  }

  private makeFrame(aspect: number): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const built = buildFrame(aspect / 2, 0.5, this.mouldingWidth, this.profile);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(built.normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(built.uvs, 2));
    geometry.setAttribute('aHigh', new THREE.BufferAttribute(built.high, 1));
    geometry.setIndex(new THREE.BufferAttribute(built.indices, 1));
    const material = new THREE.ShaderMaterial({
      vertexShader: FRAME_VERTEX,
      fragmentShader: FRAME_FRAGMENT,
      uniforms: {
        ...this.studio,
        uWidth: { value: this.mouldingWidth },
        uBead: { value: new THREE.Vector2(...this.profile.bead) },
        uTorus: { value: new THREE.Vector2(...this.profile.torus) },
      },
      transparent: true,
      depthTest: true,
      depthWrite: true,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 100;
    return mesh;
  }

  private applyFrame(): void {
    if (this.frame) this.frame.visible = this.framed;
    if (this.shadows) {
      this.shadows.bare.visible = !this.framed;
      this.shadows.framed.visible = this.framed;
    }
    this.surface.uLip.value = this.framed ? this.profile.lip * this.mouldingWidth : 0;
  }

  private clear(): void {
    if (this.painting) {
      this.object.remove(this.painting.group);
      this.painting.dispose();
      this.painting = null;
    }
    if (this.frame) {
      this.object.remove(this.frame);
      this.frame.geometry.dispose();
      this.frame.material.dispose();
      this.frame = null;
    }
    if (this.shadows) {
      for (const mesh of [this.shadows.bare, this.shadows.framed]) {
        this.scene.remove(mesh);
        const material = mesh.material as THREE.MeshBasicMaterial;
        material.map?.dispose();
        material.dispose();
        mesh.geometry.dispose();
      }
      this.shadows = null;
    }
    this.relief?.dispose();
    this.relief = null;
    this.reliefLoaded = false;
    this.surface.uRelief.value = this.flatRelief;
    this.cracks?.dispose();
    this.cracks = null;
    this.surface.uCracks.value = this.flatRelief;
  }

  private set(v: View): void {
    if (!this.painting) return;
    this.view = clampView(v, this.painting.aspect, this.vp, this.lim);
    this.invalidate();
  }

  private animateTo(v: View): void {
    if (!this.painting) return;
    const goal = clampView(v, this.painting.aspect, this.vp, this.lim);
    this.velocity = { x: 0, y: 0 };
    if (this.reducedMotion.matches) {
      this.goal = null;
      this.view = goal;
    } else {
      this.goal = goal;
    }
    this.invalidate();
  }

  private measure(): void {
    if (!this.painting) return;
    this.vp.inset = this.opts.inset();
    // Stop zooming at two device pixels per image pixel; beyond that it only blurs.
    const sharpest = this.painting.pyramid.height * Math.min(1, 2 / this.renderer.getPixelRatio());
    // When framed, the whole frame has to fit, with a little wall around it.
    const pad = this.framed ? this.mouldingWidth * 1.04 : 0;
    this.lim = limits(this.painting.aspect, this.vp, sharpest, pad);
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.opts.canvas;
    if (w === 0 || h === 0) return;
    const wasWhole = sameView(this.view, this.lim.fit, 1e-3);
    this.vp.width = w;
    this.vp.height = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 3));
    this.renderer.setSize(w, h, false);
    this.measure();
    if (this.painting) {
      this.view = wasWhole ? { ...this.lim.fit } : clampView(this.view, this.painting.aspect, this.vp, this.lim);
    }
    this.invalidate();
  }

  private invalidate(): void {
    this.dirty = true;
    if (!this.frameId) {
      this.lastTime = 0;
      this.frameId = requestAnimationFrame((t) => this.tick(t));
    }
  }

  private tick(time: number): void {
    this.frameId = 0;
    const dt = this.lastTime ? Math.min(0.05, (time - this.lastTime) / 1000) : 1 / 60;
    this.lastTime = time;
    const painting = this.painting;

    if (painting && this.goal) {
      // Ease toward the goal; scale eases in log space so zooming feels even.
      const k = 1 - Math.exp(-dt * 11);
      const next: View = {
        cx: this.view.cx + (this.goal.cx - this.view.cx) * k,
        cy: this.view.cy + (this.goal.cy - this.view.cy) * k,
        scale: this.view.scale * Math.pow(this.goal.scale / this.view.scale, k),
      };
      if (sameView(next, this.goal, 5e-4)) {
        this.view = this.goal;
        this.goal = null;
      } else {
        this.view = next;
      }
      this.dirty = true;
    } else if (painting && this.coasting) {
      const before = this.view;
      this.view = clampView(
        {
          cx: before.cx - (this.velocity.x * dt) / before.scale,
          cy: before.cy + (this.velocity.y * dt) / before.scale,
          scale: before.scale,
        },
        painting.aspect,
        this.vp,
        this.lim,
      );
      const decay = Math.exp(-dt * FRICTION);
      // Stop dead on an axis that has reached the edge of the picture.
      this.velocity.x = this.view.cx === before.cx ? 0 : this.velocity.x * decay;
      this.velocity.y = this.view.cy === before.cy ? 0 : this.velocity.y * decay;
      this.dirty = true;
    } else {
      this.velocity = { x: 0, y: 0 };
    }

    if (this.settling) {
      // Let go, the picture swings back to rest.
      const decay = this.reducedMotion.matches ? 0 : Math.exp(-dt * TILT_RETURN);
      this.pull.x *= decay;
      this.pull.y *= decay;
      if (!this.settling) this.pull = { x: 0, y: 0 };
      this.dirty = true;
    }

    if (this.dirty) {
      this.dirty = false;
      this.draw();
    }
    if (this.goal || this.coasting || this.settling) this.frameId = requestAnimationFrame((t) => this.tick(t));
  }

  private draw(): void {
    const { width, height } = this.vp;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const distance = height / (2 * this.view.scale * tanHalf);
    this.camera.aspect = width / height;
    this.camera.near = distance * 0.1;
    this.camera.far = distance + 10;
    this.camera.position.set(this.view.cx, this.view.cy, distance);
    this.camera.updateProjectionMatrix();

    // The eye that shading is worked out for stays where it would be for
    // the whole picture. Zooming is a loupe, not a step forward.
    const fit = this.lim.fit;
    (this.studio.uEye.value as THREE.Vector3).set(fit.cx, fit.cy, height / (2 * fit.scale * tanHalf));

    const tilt = this.tilt;
    this.object.rotation.set(THREE.MathUtils.degToRad(tilt.x), THREE.MathUtils.degToRad(tilt.y), 0);
    this.object.updateMatrixWorld(true);
    (this.surface.uTilt.value as THREE.Matrix3).setFromMatrix4(this.object.matrixWorld);

    const rig = lightRig(this.lamp, this.raking, this.halfW, 0.5);
    (this.studio.uLampPos.value as THREE.Vector3).set(...rig.lampPos);
    (this.studio.uLampColor.value as THREE.Vector3).set(...rig.lampColor);
    (this.studio.uAmbient.value as THREE.Vector3).set(...rig.ambient);
    this.studio.uLampRef2.value = rig.lampRef2;
    this.studio.uFalloff.value = rig.falloff;
    this.studio.uRaking.value = rig.raking;

    if (this.painting) {
      const ratio = this.renderer.getPixelRatio();
      this.painting.update(
        visibleImageRect(this.view, this.vp, this.painting.aspect),
        this.painting.aspect * this.view.scale * ratio,
      );
    }
    this.renderer.render(this.scene, this.camera);
    this.opts.onState(this.state);
  }
}

/** Dragging meets growing resistance and never passes the limit. */
function soften(pull: number): number {
  return MAX_TILT * Math.tanh(pull / MAX_TILT);
}

function unsoften(tilt: number): number {
  const t = Math.max(-0.999, Math.min(0.999, tilt / MAX_TILT));
  return MAX_TILT * Math.atanh(t);
}

/** A soft shadow on the wall behind a rectangle `w` by `h`. */
function makeShadow(w: number, h: number, pad: number, strength: number, drop: number): THREE.Mesh {
  const px = 220;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(px * (w + pad * 2));
  canvas.height = Math.round(px * (h + pad * 2));
  const ctx = canvas.getContext('2d')!;
  // Draw the rectangle off-canvas and keep only its blurred shadow.
  const away = canvas.width * 2;
  ctx.shadowColor = `rgba(0, 0, 0, ${strength})`;
  ctx.shadowBlur = px * pad * 0.55;
  ctx.shadowOffsetX = away;
  ctx.fillStyle = '#000';
  ctx.fillRect(px * pad - away, px * pad, px * w, px * h);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w + pad * 2, h + pad * 2), material);
  // Light comes from above, so the shadow falls a little low.
  mesh.position.set(0.004, drop, -0.02);
  mesh.renderOrder = -1;
  return mesh;
}
