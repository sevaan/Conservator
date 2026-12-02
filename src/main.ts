import './style.css';
import { loadIndex, loadPainting, type Painting } from './data/library';
import type { PaintingRecord } from './data/record';
import { deviceTiltAvailable, startDeviceTilt, type DeviceTilt } from './viewer/device-tilt';
import { Viewer, type ViewerState } from './viewer/viewer';

declare global {
  interface Window {
    /** A small handle for automated tests. Not an API. */
    __conservator?: {
      state: () => ViewerState;
      rect: () => { left: number; top: number; width: number; height: number };
      zoomTo: (zoom: number) => void;
      showWhole: () => void;
      pinTilt: (tilt: { x: number; y: number } | null) => void;
    };
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const root = document.documentElement;
const canvas = $<HTMLCanvasElement>('view');
const status = $('status');
const label = $('label');
const whole = $<HTMLButtonElement>('whole');
const turn = $('turn');
const tray = $('tray');
const lamp = $<HTMLButtonElement>('lamp');
const rakingButton = $<HTMLButtonElement>('t-raking');
const frameButton = $<HTMLButtonElement>('t-frame');
const tiltButton = $<HTMLButtonElement>('t-tilt');
const labelButton = $<HTMLButtonElement>('t-label');

const pressed = (button: HTMLButtonElement) => button.getAttribute('aria-pressed') === 'true';
const press = (button: HTMLButtonElement, on: boolean) => button.setAttribute('aria-pressed', String(on));

function fillLabel(r: PaintingRecord, position: number, total: number): void {
  $('l-maker').textContent = r.artist;
  $('l-dates').textContent = r.artistDates;
  $('l-title').textContent = r.title;
  $('l-date').textContent = `, ${r.date}`;
  $('l-facts').textContent = `${r.medium}, ${r.dimensions.text}`;
  // Some credit lines already name the museum.
  const owner = r.creditLine.startsWith(r.museum) ? r.creditLine : `${r.museum}, ${r.creditLine}`;
  $('l-credit').textContent = `${owner}, ${r.accessionNumber}`;
  const rights = $<HTMLAnchorElement>('l-rights');
  rights.textContent = r.licence.name;
  rights.href = r.museumPageUrl;
  $('count').textContent = `${position} of ${total}`;
  turn.hidden = total < 2;
  canvas.setAttribute('aria-label', `${r.title}, by ${r.artist}. Drag to tilt or move, pinch or scroll to look closer.`);
  document.title = `${r.title} · The Conservator`;
}

function fail(message: string, err?: unknown): void {
  if (err) console.error(err);
  root.dataset.state = 'error';
  status.textContent = message;
  status.hidden = false;
}

/** The notch or status bar height, read from CSS. */
function safeTop(): number {
  return parseFloat(getComputedStyle(root).getPropertyValue('--safe-top')) || 0;
}

async function start(): Promise<void> {
  let current: Painting | null = null;
  let request = 0;
  let viewer: Viewer;
  let draggingLamp = false;

  const placeLamp = () => {
    // The handle stays on screen even when the lamp itself is beyond it.
    const at = viewer.lampScreen;
    const margin = 26;
    const x = Math.min(canvas.clientWidth - margin, Math.max(margin, at.x));
    const y = Math.min(canvas.clientHeight - tray.offsetHeight - margin, Math.max(margin + safeTop(), at.y));
    lamp.style.transform = `translate(${x}px, ${y}px)`;
  };

  try {
    viewer = new Viewer({
      canvas,
      // Keep the whole picture clear of the tray and the screen edges.
      inset: () => {
        const edge = Math.max(14, Math.min(canvas.clientWidth, canvas.clientHeight) * 0.04);
        return { top: edge + safeTop(), right: edge, bottom: edge + tray.offsetHeight, left: edge };
      },
      onState: (s) => {
        const close = s.zoom > 1.08;
        // The label and the lamp step back while the player is looking closely.
        label.classList.toggle('away', close);
        lamp.classList.toggle('away', close && !draggingLamp);
        whole.hidden = !close;
        placeLamp();
        if (root.dataset.state !== 'error' && current) root.dataset.state = s.settled ? 'ready' : 'loading';
        if (s.tilesLoaded > 0) status.hidden = true;
      },
    });
  } catch (err) {
    fail('This browser cannot draw the painting. A current Safari or Chrome will.', err);
    return;
  }

  let ids: string[];
  try {
    ids = await loadIndex();
  } catch (err) {
    fail('The crate will not open. Check the connection and reload.', err);
    return;
  }
  if (ids.length === 0) {
    fail('There are no paintings in the studio yet.');
    return;
  }

  const hang = async (id: string) => {
    const mine = ++request;
    root.dataset.state = 'loading';
    try {
      const painting = await loadPainting(id);
      if (mine !== request) return;
      current = painting;
      tray.hidden = false;
      lamp.hidden = false;
      fillLabel(painting.record, ids.indexOf(id) + 1, ids.length);
      viewer.show({
        baseUrl: painting.baseUrl,
        pyramid: painting.pyramid,
        surface: painting.surface,
        sizeCm: { width: painting.record.dimensions.widthCm, height: painting.record.dimensions.heightCm },
      });
      const url = new URL(location.href);
      url.searchParams.set('p', id);
      history.replaceState(null, '', url);
    } catch (err) {
      if (mine === request) fail('This painting could not be unpacked. Reload to try again.', err);
    }
  };

  const step = (by: number) => {
    const at = current ? ids.indexOf(current.record.id) : 0;
    void hang(ids[(at + by + ids.length) % ids.length]);
  };
  $('prev').addEventListener('click', () => step(-1));
  $('next').addEventListener('click', () => step(1));
  whole.addEventListener('click', () => viewer.showWhole());

  // Tray

  rakingButton.addEventListener('click', () => {
    const on = !pressed(rakingButton);
    press(rakingButton, on);
    viewer.setRaking(on);
  });

  frameButton.addEventListener('click', () => {
    const on = !pressed(frameButton);
    press(frameButton, on);
    viewer.setFramed(on);
  });

  labelButton.addEventListener('click', () => {
    const on = !pressed(labelButton);
    press(labelButton, on);
    label.hidden = !on;
  });

  let deviceTilt: DeviceTilt | null = null;
  tiltButton.hidden = !deviceTiltAvailable();
  tiltButton.addEventListener('click', async () => {
    if (deviceTilt) {
      deviceTilt.stop();
      deviceTilt = null;
    } else {
      deviceTilt = await startDeviceTilt((x, y) => viewer.setDeviceTilt(x, y));
    }
    press(tiltButton, deviceTilt !== null);
  });

  // Lamp

  const lampTo = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    viewer.setLampScreen(e.clientX - r.left, e.clientY - r.top);
  };
  lamp.addEventListener('pointerdown', (e) => {
    lamp.setPointerCapture(e.pointerId);
    draggingLamp = true;
    lamp.classList.add('held');
    e.preventDefault();
  });
  lamp.addEventListener('pointermove', (e) => {
    if (draggingLamp) lampTo(e);
  });
  const dropLamp = () => {
    draggingLamp = false;
    lamp.classList.remove('held');
  };
  lamp.addEventListener('pointerup', dropLamp);
  lamp.addEventListener('pointercancel', dropLamp);
  lamp.addEventListener('keydown', (e) => {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    const at = viewer.lampScreen;
    viewer.setLampScreen(at.x + move[0], at.y + move[1]);
  });

  window.__conservator = {
    state: () => viewer.state,
    rect: () => viewer.paintingRect,
    // Marked as loading at once, so a test never reads a stale "ready".
    zoomTo: (zoom) => {
      root.dataset.state = 'loading';
      viewer.zoomTo(zoom);
    },
    showWhole: () => {
      root.dataset.state = 'loading';
      viewer.showWhole();
    },
    pinTilt: (tilt) => {
      root.dataset.state = 'loading';
      viewer.pinTilt(tilt);
    },
  };

  const asked = new URL(location.href).searchParams.get('p');
  await hang(asked && ids.includes(asked) ? asked : ids[0]);
}

void start();
