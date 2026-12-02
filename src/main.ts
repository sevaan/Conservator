import './style.css';
import { loadIndex, loadPainting, type Painting } from './data/library';
import type { PaintingRecord } from './data/record';
import { Viewer, type ViewerState } from './viewer/viewer';

declare global {
  interface Window {
    /** A small handle for automated tests. Not an API. */
    __conservator?: {
      state: () => ViewerState;
      rect: () => { left: number; top: number; width: number; height: number };
      zoomTo: (zoom: number) => void;
      showWhole: () => void;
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
  canvas.setAttribute('aria-label', `${r.title}, by ${r.artist}. Drag to move, pinch or scroll to look closer.`);
  document.title = `${r.title} · The Conservator`;
}

function fail(message: string, err?: unknown): void {
  if (err) console.error(err);
  root.dataset.state = 'error';
  status.textContent = message;
  status.hidden = false;
}

async function start(): Promise<void> {
  let current: Painting | null = null;
  let request = 0;
  let viewer: Viewer;
  try {
    viewer = new Viewer({
      canvas,
      // Keep the whole picture clear of the wall label and the screen edges.
      inset: () => {
        const edge = Math.max(16, Math.min(canvas.clientWidth, canvas.clientHeight) * 0.045);
        const labelHeight = label.hidden ? 0 : label.offsetHeight + 12;
        return { top: edge + safeTop(), right: edge, bottom: edge + labelHeight, left: edge };
      },
      onState: (s) => {
        const close = s.zoom > 1.08;
        // The label steps back while the player is looking closely.
        label.classList.toggle('away', close);
        whole.hidden = !close;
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
      label.hidden = false;
      fillLabel(painting.record, ids.indexOf(id) + 1, ids.length);
      viewer.show(painting.baseUrl, painting.pyramid);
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
  };

  const asked = new URL(location.href).searchParams.get('p');
  await hang(asked && ids.includes(asked) ? asked : ids[0]);
}

/** The notch or status bar height, read from CSS. */
function safeTop(): number {
  return parseFloat(getComputedStyle(root).getPropertyValue('--safe-top')) || 0;
}

void start();
