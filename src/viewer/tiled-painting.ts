// Draws a painting from its tile pyramid: loads the tiles the current view
// needs, shows sharper tiles over coarser ones, and forgets tiles that have
// not been looked at for a while.

import * as THREE from 'three';
import {
  pickLevel,
  tileKey,
  tilePath,
  tileRect,
  visibleTiles,
  type Pyramid,
  type Rect,
  type TileId,
} from '../data/pyramid';

interface Tile {
  id: TileId;
  key: string;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  texture: THREE.Texture;
  bitmap: ImageBitmap;
  lastUsed: number;
}

const MAX_TILES = 96;
const MAX_LOADS = 6;

/** A unit square whose texture row 0 is at the top, matching an unflipped ImageBitmap. */
function unitQuad(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 0, 0, 0, 0, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** What the surface shader needs to know about the tile it is drawing. */
export interface TileSurface {
  /** Where the tile sits in the image (0..1, origin top left). */
  rect: Rect;
  /** Tile size in pixels. */
  width: number;
  height: number;
  /** World size of one of its pixels. */
  texelWorld: number;
}

export class TiledPainting {
  readonly group = new THREE.Group();
  readonly aspect: number;
  level = 0;

  private readonly quad = unitQuad();
  private readonly tiles = new Map<string, Tile>();
  private readonly loading = new Map<string, AbortController>();
  private wanted: TileId[] = [];
  private clock = 0;
  private disposed = false;

  constructor(
    private readonly baseUrl: string,
    readonly pyramid: Pyramid,
    private readonly anisotropy: number,
    /** Makes the surface material for one tile. */
    private readonly makeMaterial: (map: THREE.Texture, tile: TileSurface) => THREE.ShaderMaterial,
    /** Called whenever what is drawn has changed. */
    private readonly onChange: () => void,
  ) {
    this.aspect = pyramid.width / pyramid.height;
  }

  /** True when every tile the current view needs is on screen. */
  get settled(): boolean {
    return this.wanted.length > 0 && this.wanted.every((t) => this.tiles.has(tileKey(t)));
  }

  get loadedCount(): number {
    return this.tiles.size;
  }

  /**
   * `view` is the visible part of the image (0..1). `devicePxAcross` is how
   * many device pixels the full image width currently covers.
   */
  update(view: Rect, devicePxAcross: number): void {
    if (this.disposed) return;
    this.clock++;
    this.level = pickLevel(this.pyramid, devicePxAcross);

    // The single coarsest tile is always kept, so there is never a hole.
    const base: TileId = { level: 0, x: 0, y: 0 };
    const sharp = this.level > 0 ? visibleTiles(this.pyramid, this.level, view) : [];
    const cx = (view.x0 + view.x1) / 2;
    const cy = (view.y0 + view.y1) / 2;
    const distance = (t: TileId) => {
      const r = tileRect(this.pyramid, t);
      return Math.hypot((r.x0 + r.x1) / 2 - cx, (r.y0 + r.y1) / 2 - cy);
    };
    sharp.sort((a, b) => distance(a) - distance(b));
    this.wanted = [base, ...sharp];
    const wantedKeys = new Set(this.wanted.map(tileKey));

    // Drop requests the view has moved away from.
    for (const [key, ctl] of this.loading) {
      if (!wantedKeys.has(key)) {
        ctl.abort();
        this.loading.delete(key);
      }
    }

    // Coarser tiles stay underneath only until the sharp ones have all
    // arrived; after that they would be shaded and then covered.
    const covered = this.level > 0 && sharp.every((t) => this.tiles.has(tileKey(t)));
    for (const tile of this.tiles.values()) {
      if (wantedKeys.has(tile.key)) tile.lastUsed = this.clock;
      tile.mesh.visible = tile.id.level === this.level || (tile.id.level < this.level && !covered);
    }

    this.pump();
    this.evict(wantedKeys);
  }

  private pump(): void {
    for (const id of this.wanted) {
      if (this.loading.size >= MAX_LOADS) return;
      const key = tileKey(id);
      if (this.tiles.has(key) || this.loading.has(key)) continue;
      const ctl = new AbortController();
      this.loading.set(key, ctl);
      this.load(id, key, ctl.signal)
        .catch((err: unknown) => {
          if (!ctl.signal.aborted) console.warn(`Tile ${key} failed`, err);
        })
        .finally(() => {
          if (this.loading.get(key) === ctl) this.loading.delete(key);
          if (!this.disposed) this.pump();
        });
    }
  }

  private async load(id: TileId, key: string, signal: AbortSignal): Promise<void> {
    const res = await fetch(this.baseUrl + tilePath(this.pyramid, id), { signal });
    if (!res.ok) throw new Error(`${res.status} for tile ${key}`);
    const bitmap = await createImageBitmap(await res.blob());
    if (signal.aborted || this.disposed) {
      bitmap.close();
      return;
    }

    const texture = new THREE.Texture(bitmap);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.flipY = false;
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.anisotropy = this.anisotropy;
    texture.needsUpdate = true;

    const r = tileRect(this.pyramid, id);
    const material = this.makeMaterial(texture, {
      rect: r,
      width: bitmap.width,
      height: bitmap.height,
      texelWorld: ((r.x1 - r.x0) * this.aspect) / bitmap.width,
    });
    const mesh = new THREE.Mesh(this.quad, material);
    mesh.position.set((r.x0 - 0.5) * this.aspect, 0.5 - r.y0, 0);
    mesh.scale.set((r.x1 - r.x0) * this.aspect, r.y1 - r.y0, 1);
    mesh.renderOrder = id.level;
    mesh.visible = false;
    this.group.add(mesh);
    this.tiles.set(key, { id, key, mesh, texture, bitmap, lastUsed: this.clock });
    this.onChange();
  }

  private evict(keep: Set<string>): void {
    if (this.tiles.size <= MAX_TILES) return;
    const spare = [...this.tiles.values()].filter((t) => !keep.has(t.key)).sort((a, b) => a.lastUsed - b.lastUsed);
    for (const tile of spare) {
      if (this.tiles.size <= MAX_TILES) break;
      this.release(tile);
    }
  }

  private release(tile: Tile): void {
    this.group.remove(tile.mesh);
    tile.texture.dispose();
    tile.mesh.material.dispose();
    tile.bitmap.close();
    this.tiles.delete(tile.key);
  }

  dispose(): void {
    this.disposed = true;
    for (const ctl of this.loading.values()) ctl.abort();
    this.loading.clear();
    for (const tile of [...this.tiles.values()]) this.release(tile);
    this.quad.dispose();
  }
}
