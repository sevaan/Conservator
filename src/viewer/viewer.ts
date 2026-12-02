// The studio view: one painting hanging on the wall, seen straight on.
// Renders only when something has changed.

import * as THREE from 'three';
import type { Pyramid } from '../data/pyramid';
import { attachGestures, type GestureTarget } from './gestures';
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
}

export interface ViewerOptions {
  canvas: HTMLCanvasElement;
  /** Screen space to keep clear when the whole picture is shown. */
  inset: () => Viewport['inset'];
  onState: (state: ViewerState) => void;
}

const DOUBLE_TAP_ZOOM = 4;
const FRICTION = 4.5; // per second; higher stops a fling sooner

export class Viewer implements GestureTarget {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly resizeObserver: ResizeObserver;
  private readonly detach: () => void;

  private painting: TiledPainting | null = null;
  private shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private vp: Viewport = { width: 1, height: 1, inset: { top: 0, right: 0, bottom: 0, left: 0 } };
  private lim: Limits = { fit: { cx: 0, cy: 0, scale: 1 }, minScale: 1, maxScale: 1 };
  private view: View = { cx: 0, cy: 0, scale: 1 };
  private goal: View | null = null;
  private velocity = { x: 0, y: 0 };
  private frame = 0;
  private lastTime = 0;
  private dirty = true;

  constructor(private readonly opts: ViewerOptions) {
    this.renderer = new THREE.WebGLRenderer({
      canvas: opts.canvas,
      alpha: true,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.sortObjects = true;

    this.detach = attachGestures(opts.canvas, this);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(opts.canvas);
    this.resize();
  }

  /** Hang a painting. Replaces whatever was shown before. */
  show(baseUrl: string, pyramid: Pyramid): void {
    this.clear();
    this.painting = new TiledPainting(baseUrl, pyramid, this.renderer.capabilities.getMaxAnisotropy(), () => this.invalidate());
    this.scene.add(this.painting.group);
    this.shadow = makeShadow(this.painting.aspect);
    this.scene.add(this.shadow);
    this.measure();
    this.view = { ...this.lim.fit };
    this.goal = null;
    this.velocity = { x: 0, y: 0 };
    this.invalidate();
  }

  // GestureTarget

  grab(): void {
    this.goal = null;
    this.velocity = { x: 0, y: 0 };
  }

  panBy(dx: number, dy: number): void {
    this.set({ cx: this.view.cx - dx / this.view.scale, cy: this.view.cy + dy / this.view.scale, scale: this.view.scale });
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

  /** Zoom about the middle of the screen. Used by tests and keyboard. */
  zoomTo(zoom: number): void {
    const scale = this.lim.fit.scale * zoom;
    this.set(zoomAbout(this.view, this.vp, this.vp.width / 2, this.vp.height / 2, scale));
  }

  /** Where the painting is on screen, in CSS pixels. */
  get paintingRect(): { left: number; top: number; width: number; height: number } {
    const aspect = this.painting?.aspect ?? 1;
    const { cx, cy, scale } = this.view;
    return {
      left: this.vp.width / 2 + (-aspect / 2 - cx) * scale,
      top: this.vp.height / 2 - (0.5 - cy) * scale,
      width: aspect * scale,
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
      settled: (p?.settled ?? false) && !this.goal && !this.coasting,
    };
  }

  dispose(): void {
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.detach();
    this.clear();
    this.renderer.dispose();
  }

  // Internals

  private get coasting(): boolean {
    return Math.hypot(this.velocity.x, this.velocity.y) > 4;
  }

  private clear(): void {
    if (this.painting) {
      this.scene.remove(this.painting.group);
      this.painting.dispose();
      this.painting = null;
    }
    if (this.shadow) {
      this.scene.remove(this.shadow);
      this.shadow.material.map?.dispose();
      this.shadow.material.dispose();
      this.shadow.geometry.dispose();
      this.shadow = null;
    }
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
    this.lim = limits(this.painting.aspect, this.vp, sharpest);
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
    if (!this.frame) {
      this.lastTime = 0;
      this.frame = requestAnimationFrame((t) => this.tick(t));
    }
  }

  private tick(time: number): void {
    this.frame = 0;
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

    if (this.dirty) {
      this.dirty = false;
      this.draw();
    }
    if (this.goal || this.coasting) this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  private draw(): void {
    const { width, height } = this.vp;
    const halfW = width / (2 * this.view.scale);
    const halfH = height / (2 * this.view.scale);
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.position.set(this.view.cx, this.view.cy, 5);
    this.camera.updateProjectionMatrix();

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

/** A soft shadow so the painting sits on the wall rather than floating over it. */
function makeShadow(aspect: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const pad = 0.12; // world units of spread on every side
  const w = aspect + pad * 2;
  const h = 1 + pad * 2;
  const px = 256;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(px * w);
  canvas.height = Math.round(px * h);
  const ctx = canvas.getContext('2d')!;
  // Draw the rectangle off-canvas and keep only its blurred shadow.
  const away = canvas.width * 2;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = px * pad * 0.55;
  ctx.shadowOffsetX = away;
  ctx.fillStyle = '#000';
  ctx.fillRect(px * pad - away, px * pad, px * aspect, px);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  // Light comes from above, so the shadow falls a little low.
  mesh.position.set(0, -0.018, 0);
  mesh.renderOrder = -1;
  return mesh;
}
