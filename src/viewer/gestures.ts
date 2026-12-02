// Touch, mouse, wheel and keyboard input for looking at the painting.
// One finger moves, two fingers zoom, a double tap zooms in or back out.

export interface GestureTarget {
  /** Move by a screen distance in CSS pixels. */
  panBy(dx: number, dy: number): void;
  /** Multiply the zoom, keeping the point under (x, y) still. */
  zoomBy(factor: number, x: number, y: number): void;
  /** A double tap or double click at (x, y). */
  toggleZoom(x: number, y: number): void;
  /** Let a drag coast to a stop. Velocity in CSS pixels per second. */
  fling(vx: number, vy: number): void;
  /** Any touch has started; stop whatever motion was in progress. */
  grab(): void;
  /** The last finger has lifted. */
  release(): void;
  showWhole(): void;
}

const TAP_MOVE = 10;
const TAP_TIME = 300;
const DOUBLE_TAP_TIME = 320;
const DOUBLE_TAP_DISTANCE = 32;

export function attachGestures(el: HTMLElement, target: GestureTarget): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  let down = { x: 0, y: 0, t: 0, moved: 0, multi: false };
  let lastTap = { x: 0, y: 0, t: -Infinity };
  let pinch = 0;
  const trail: { x: number; y: number; t: number }[] = [];

  const local = (e: PointerEvent | WheelEvent) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const two = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, p);
    target.grab();
    trail.length = 0;
    if (pointers.size === 1) {
      down = { ...p, t: e.timeStamp, moved: 0, multi: false };
    } else if (pointers.size === 2) {
      down.multi = true;
      pinch = two().d;
    }
  };

  const onMove = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = local(e);

    if (pointers.size === 1) {
      pointers.set(e.pointerId, p);
      down.moved = Math.max(down.moved, Math.hypot(p.x - down.x, p.y - down.y));
      target.panBy(p.x - prev.x, p.y - prev.y);
      trail.push({ ...p, t: e.timeStamp });
      while (trail.length > 2 && e.timeStamp - trail[0].t > 100) trail.shift();
    } else if (pointers.size === 2) {
      const before = two();
      pointers.set(e.pointerId, p);
      const after = two();
      target.panBy(after.x - before.x, after.y - before.y);
      if (pinch > 0 && after.d > 0) target.zoomBy(after.d / pinch, after.x, after.y);
      pinch = after.d;
    }
  };

  const onUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    const p = local(e);
    if (pointers.size > 0) {
      // A finger lifted from a pinch; carry on panning with the one that is left.
      trail.length = 0;
      return;
    }
    target.release();
    const isTap = e.type === 'pointerup' && !down.multi && down.moved < TAP_MOVE && e.timeStamp - down.t < TAP_TIME;
    if (isTap) {
      const near = Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < DOUBLE_TAP_DISTANCE;
      if (near && e.timeStamp - lastTap.t < DOUBLE_TAP_TIME) {
        lastTap.t = -Infinity;
        target.toggleZoom(p.x, p.y);
      } else {
        lastTap = { ...p, t: e.timeStamp };
      }
      return;
    }
    if (!down.multi && trail.length >= 2) {
      const first = trail[0];
      const last = trail[trail.length - 1];
      const dt = (last.t - first.t) / 1000;
      // Only coast if the finger was still moving when it lifted.
      if (dt > 0.016 && e.timeStamp - last.t < 60) target.fling((last.x - first.x) / dt, (last.y - first.y) / dt);
    }
  };

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = local(e);
    // Trackpad pinches arrive as wheel events with ctrlKey set and small deltas.
    const unit = e.deltaMode === 1 ? 16 : 1;
    const k = e.ctrlKey ? 0.01 : 0.0018;
    target.zoomBy(Math.exp(-e.deltaY * unit * k), p.x, p.y);
  };

  const onKey = (e: KeyboardEvent) => {
    const r = el.getBoundingClientRect();
    const mid = [r.width / 2, r.height / 2] as const;
    const step = 80;
    const actions: Record<string, () => void> = {
      '+': () => target.zoomBy(1.5, ...mid),
      '=': () => target.zoomBy(1.5, ...mid),
      '-': () => target.zoomBy(1 / 1.5, ...mid),
      '0': () => target.showWhole(),
      ArrowLeft: () => target.panBy(step, 0),
      ArrowRight: () => target.panBy(-step, 0),
      ArrowUp: () => target.panBy(0, step),
      ArrowDown: () => target.panBy(0, -step),
    };
    const action = actions[e.key];
    if (!action || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    target.grab();
    action();
    target.release();
  };

  // Safari fires its own gesture events for pinches; they would zoom the page.
  const stop = (e: Event) => e.preventDefault();

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  el.addEventListener('wheel', onWheel, { passive: false });
  el.addEventListener('keydown', onKey);
  el.addEventListener('gesturestart', stop);
  el.addEventListener('gesturechange', stop);

  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
    el.removeEventListener('wheel', onWheel);
    el.removeEventListener('keydown', onKey);
    el.removeEventListener('gesturestart', stop);
    el.removeEventListener('gesturechange', stop);
  };
}
