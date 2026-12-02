import { PAINTINGS } from './paintings.js';

// ---------------------------------------------------------------------------
// The Conservator: first playable build.
// One painting, swab varnish removal, a movable lamp, UV, before/after, reveal.
//
// Layers (all the same pixel size):
//   clean  the museum photograph
//   dirty  the same picture under yellowed varnish and grime
//   mask   how much varnish is left (alpha 1 = untouched, 0 = cleaned)
// The screen shows clean, with dirty drawn over it wherever the mask remains.
// The museum image is cross-origin, so no pixel is ever read back from a
// canvas that holds it. All measuring is done on the mask, which is ours.
// ---------------------------------------------------------------------------

const P = PAINTINGS[0];
const $ = (s) => document.querySelector(s);
const params = new URLSearchParams(location.search);

const stage = $('#stage'), work = $('#work'), view = $('#view');
const vctx = view.getContext('2d');
const lampEl = $('#lamp'), splitEl = $('#split'), zonesEl = $('#zones');
const toastEl = $('#toast'), fitBtn = $('#fit');

const smallScreen = Math.min(screen.width, screen.height) < 700;
const CAP = smallScreen ? 1400 : 1800;      // long side of the working canvases
const LW = 48, LH = 64;                      // low-res copy of the mask, for measuring
const COLS = 4, ROWS = 5;                    // progress zones
const ZONE_DONE = 0.08;                      // a zone finishes itself below this much varnish
const SWAB_CAPACITY = 0.09;                 // share of the painting one swab can clean
const SAVE_KEY = 'conservator.v1.' + P.id;

let W = 0, H = 0;
let clean, dirty, mask, mctx, temp, tctx, glare, gctx, grime, low, lctx, brush, soft;
let lowA = new Uint8ClampedArray(LW * LH);
let zonesDone = new Array(COLS * ROWS).fill(false);
let progress = 0;
const swab = { load: 0, used: 0, warned: false };
const v = { s: 1, x: 0, y: 0 };              // zoom and pan on top of the fitted size
const fit = { w: 0, h: 0, bx: 0, by: 0, b: 5 };
const lamp = { x: 0, y: 0, moved: false };
const flags = { uv: false, compare: false, hint: false, done: false, practice: false, ready: false };
let split = 0.5;

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

function rng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- loading ---

function loadImage(url, ms = 20000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); reject(new Error('load failed')); };
    img.src = url;
  });
}

async function start() {
  $('#title').textContent = P.title;
  $('#byline').textContent = `${P.artist}, ${P.date}`;
  document.title = `${P.title} | The Conservator`;

  const smallUrl = params.get('img') || P.image.small;
  const largeUrl = params.get('img') ? null : P.image.large;
  try {
    if (params.has('practice')) throw new Error('practice requested');
    const img = await loadImage(smallUrl);
    setup(img, img.naturalWidth, img.naturalHeight);
    toast('Rub the painting with your finger to lift the old varnish.', 5000);
    if (largeUrl) {
      loadImage(largeUrl, 60000).then((big) => { buildLayers(big); requestRender(); }).catch(() => {});
    }
  } catch (err) {
    flags.practice = true;
    const pc = practiceCanvas();
    setup(pc, pc.width, pc.height);
    $('#title').textContent = 'Practice canvas';
    $('#byline').textContent = 'Still life with a pear';
    toast('The museum image could not be loaded here, so this is a practice canvas. Rub it to lift the varnish.', 7000);
  }
}

function setup(source, sw, sh) {
  if (sh >= sw) { H = CAP; W = Math.round(CAP * sw / sh); }
  else { W = CAP; H = Math.round(CAP * sh / sw); }
  view.width = W; view.height = H;
  clean = mk(W, H); dirty = mk(W, H);
  mask = mk(W, H); mctx = mask.getContext('2d');
  temp = mk(W, H); tctx = temp.getContext('2d');
  glare = mk(W, H); gctx = glare.getContext('2d');
  low = mk(LW, LH); lctx = low.getContext('2d', { willReadFrequently: true });
  grime = makeGrime();
  brush = makeBrush();
  soft = makeSoftRect();
  buildLayers(source);
  mctx.fillStyle = '#000'; mctx.fillRect(0, 0, W, H);

  zonesEl.style.gridTemplateColumns = `repeat(${COLS}, 1fr)`;
  zonesEl.style.gridTemplateRows = `repeat(${ROWS}, 1fr)`;
  zonesEl.innerHTML = '<i class="left"></i>'.repeat(COLS * ROWS);

  $('#loading').hidden = true;
  work.classList.add('ready');
  flags.ready = true;
  layout();
  restore();
  updateLow();
  requestRender();
}

function buildLayers(source) {
  const c = clean.getContext('2d');
  c.drawImage(source, 0, 0, W, H);
  const d = dirty.getContext('2d');
  d.globalCompositeOperation = 'source-over'; d.globalAlpha = 1;
  d.drawImage(clean, 0, 0);
  d.globalCompositeOperation = 'multiply';           // yellowed natural-resin varnish
  d.fillStyle = 'rgb(198, 150, 66)'; d.fillRect(0, 0, W, H);
  d.drawImage(grime, 0, 0, W, H);                    // soot, drips, fly specks, dirty edges
  d.globalCompositeOperation = 'source-over';        // the cloudy bloom that flattens the darks
  d.fillStyle = 'rgba(126, 108, 62, 0.17)'; d.fillRect(0, 0, W, H);
}

function makeGrime() {
  const gw = Math.round(W / 3), gh = Math.round(H / 3);
  const g = mk(gw, gh), c = g.getContext('2d'), r = rng(19760002);
  c.fillStyle = '#fff'; c.fillRect(0, 0, gw, gh);
  for (let i = 0; i < 170; i++) {
    const x = r() * gw, y = r() * gh, rad = (0.04 + r() * 0.2) * gw, a = 0.04 + r() * 0.16;
    const gr = c.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(72, 52, 24, ${a})`); gr.addColorStop(1, 'rgba(72, 52, 24, 0)');
    c.fillStyle = gr; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 9; i++) {                       // old drips
    const x = r() * gw, y = r() * gh * 0.5, len = (0.1 + r() * 0.3) * gh, w = 1 + r() * 3;
    const gr = c.createLinearGradient(0, y, 0, y + len);
    gr.addColorStop(0, 'rgba(58, 40, 18, 0)'); gr.addColorStop(0.2, 'rgba(58, 40, 18, 0.28)'); gr.addColorStop(1, 'rgba(58, 40, 18, 0)');
    c.fillStyle = gr; c.fillRect(x, y, w, len);
  }
  c.fillStyle = 'rgba(40, 28, 12, 0.5)';
  for (let i = 0; i < 260; i++) c.fillRect(r() * gw, r() * gh, 1, 1);   // fly specks
  const edge = Math.round(gw * 0.07);                 // grime gathers where the frame sat
  const sides = [[0, 0, edge, 0], [gw, 0, gw - edge, 0], [0, 0, 0, edge], [0, gh, 0, gh - edge]];
  for (const [x0, y0, x1, y1] of sides) {
    const gr = c.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, 'rgba(48, 34, 14, 0.5)'); gr.addColorStop(1, 'rgba(48, 34, 14, 0)');
    c.fillStyle = gr; c.fillRect(0, 0, gw, gh);
  }
  return g;
}

function makeBrush() {
  const n = 64, b = mk(n, n), c = b.getContext('2d'), r = rng(7);
  const gr = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.8)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = gr; c.fillRect(0, 0, n, n);
  c.globalCompositeOperation = 'destination-out';     // cotton is fibrous, not a perfect disc
  for (let i = 0; i < 120; i++) { c.globalAlpha = 0.25 * r(); c.fillRect(r() * n, r() * n, 2, 2); }
  return b;
}

// A rectangle with feathered edges, used to lift the last traces from a zone
// without leaving a hard line against its neighbours.
function makeSoftRect() {
  const n = 32, c = mk(n, n), x = c.getContext('2d'), img = x.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = Math.max(8 - i, 0, i - 23), dy = Math.max(8 - j, 0, j - 23);
    const t = clamp(1 - Math.hypot(dx, dy) / 8, 0, 1);
    img.data[(j * n + i) * 4 + 3] = Math.round(255 * t * t * (3 - 2 * t));
  }
  x.putImageData(img, 0, 0);
  return c;
}

function practiceCanvas() {
  const w = 1050, h = 1400, p = mk(w, h), c = p.getContext('2d');
  let g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#3b2f27'); g.addColorStop(0.6, '#1d1714'); g.addColorStop(1, '#120e0c');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  g = c.createLinearGradient(0, h * 0.68, 0, h);       // table
  g.addColorStop(0, '#7a4f2c'); g.addColorStop(1, '#3d2614');
  c.fillStyle = g; c.fillRect(0, h * 0.68, w, h * 0.32);
  c.fillStyle = '#e6dcc8';                             // cloth
  c.beginPath(); c.moveTo(w * 0.05, h * 0.74); c.quadraticCurveTo(w * 0.4, h * 0.66, w * 0.72, h * 0.76);
  c.lineTo(w * 0.8, h); c.lineTo(0, h); c.closePath(); c.fill();
  c.fillStyle = 'rgba(120, 104, 84, 0.35)';
  for (let i = 0; i < 5; i++) { c.beginPath(); c.ellipse(w * (0.15 + i * 0.13), h * 0.9, w * 0.03, h * 0.12, 0.3, 0, 7); c.fill(); }
  g = c.createLinearGradient(w * 0.5, 0, w * 0.85, 0);   // jug
  g.addColorStop(0, '#9fb7b8'); g.addColorStop(0.35, '#dfeaea'); g.addColorStop(1, '#3f5557');
  c.fillStyle = g;
  c.beginPath(); c.ellipse(w * 0.68, h * 0.55, w * 0.17, h * 0.17, 0, 0, 7); c.fill();
  c.fillRect(w * 0.6, h * 0.3, w * 0.16, h * 0.14);
  c.beginPath(); c.ellipse(w * 0.68, h * 0.3, w * 0.09, h * 0.018, 0, 0, 7); c.fillStyle = '#26383a'; c.fill();
  c.strokeStyle = '#7f9a9b'; c.lineWidth = w * 0.022;
  c.beginPath(); c.ellipse(w * 0.82, h * 0.47, w * 0.07, h * 0.09, 0, -1.6, 1.6); c.stroke();
  g = c.createRadialGradient(w * 0.3, h * 0.62, 10, w * 0.34, h * 0.66, w * 0.17);   // pear
  g.addColorStop(0, '#f1e08a'); g.addColorStop(0.6, '#b9a13a'); g.addColorStop(1, '#5c4a14');
  c.fillStyle = g;
  c.beginPath(); c.ellipse(w * 0.34, h * 0.68, w * 0.13, h * 0.095, 0, 0, 7); c.fill();
  c.beginPath(); c.ellipse(w * 0.33, h * 0.59, w * 0.075, h * 0.07, 0, 0, 7); c.fill();
  c.strokeStyle = '#3a2a12'; c.lineWidth = w * 0.008;
  c.beginPath(); c.moveTo(w * 0.33, h * 0.53); c.quadraticCurveTo(w * 0.34, h * 0.49, w * 0.37, h * 0.48); c.stroke();
  c.fillStyle = '#b8302a';                              // cherries
  for (const [x, y] of [[0.5, 0.79], [0.56, 0.81]]) { c.beginPath(); c.arc(w * x, h * y, w * 0.028, 0, 7); c.fill(); }
  c.fillStyle = 'rgba(255,255,255,0.75)';
  for (const [x, y] of [[0.493, 0.783], [0.553, 0.803], [0.62, 0.47]]) { c.beginPath(); c.arc(w * x, h * y, w * 0.007, 0, 7); c.fill(); }
  return p;
}

// ----------------------------------------------------------------- layout ---

function layout() {
  if (!flags.ready) return;
  const sw = stage.clientWidth, sh = stage.clientHeight;
  fit.b = flags.done ? 29 : 5;                         // frame or tacking edge, in CSS px
  const m = flags.done ? 22 : 26;
  const reserved = flags.done ? Math.min(sh * 0.45, $('#plaque').offsetHeight + 26) : 0;
  const availH = sh - reserved;
  const k = Math.min((sw - 2 * (m + fit.b)) / W, (availH - 2 * (m + fit.b)) / H);
  fit.w = W * k; fit.h = H * k;
  fit.bx = (sw - fit.w) / 2 - fit.b;
  fit.by = (availH - fit.h) / 2 - fit.b;
  work.style.width = fit.w + 'px'; work.style.height = fit.h + 'px';
  if (!lamp.moved || flags.done) { lamp.x = fit.bx + fit.b + fit.w * 0.2; lamp.y = fit.by + fit.b + fit.h * 0.1; }
  applyView();
}

function applyView() {
  if (v.s <= 1.01) { v.s = 1; v.x = 0; v.y = 0; }
  work.style.transform = `translate(${fit.bx + v.x}px, ${fit.by + v.y}px) scale(${v.s})`;
  lampEl.style.transform = `translate(${lamp.x}px, ${lamp.y}px)`;
  fitBtn.hidden = v.s === 1 || flags.done;
  requestRender();
}

// CSS px in the stage -> canvas px
function pxScale() { return (fit.w * v.s) / W; }
function toCanvas(clientX, clientY) {
  const r = stage.getBoundingClientRect(), k = pxScale();
  return {
    x: (clientX - r.left - fit.bx - v.x - fit.b * v.s) / k,
    y: (clientY - r.top - fit.by - v.y - fit.b * v.s) / k,
  };
}
function lampOnCanvas() {
  const k = pxScale();
  return { x: (lamp.x - fit.bx - v.x - fit.b * v.s) / k, y: (lamp.y - fit.by - v.y - fit.b * v.s) / k };
}

// -------------------------------------------------------------- rendering ---

let pending = false, fullRedraw = true, box = null;
function requestRender(r) {
  if (!r) fullRedraw = true;
  else if (!box) box = { ...r };
  else {
    const x0 = Math.min(box.x, r.x), y0 = Math.min(box.y, r.y);
    const x1 = Math.max(box.x + box.w, r.x + r.w), y1 = Math.max(box.y + box.h, r.y + r.h);
    box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    const r2 = fullRedraw ? null : box;
    fullRedraw = false; box = null;
    if (flags.ready) render(r2);
  });
}

function light(c, L) {
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = 1;
  const g = c.createRadialGradient(L.x, L.y, 0, L.x, L.y, Math.hypot(W, H));
  if (flags.done) { g.addColorStop(0, '#fffaf0'); g.addColorStop(0.5, '#efe6d4'); g.addColorStop(1, '#bdb29c'); }
  else { g.addColorStop(0, '#fff6e2'); g.addColorStop(0.42, '#cdc1a9'); g.addColorStop(1, '#7c7363'); }
  c.fillStyle = g; c.fillRect(0, 0, W, H);
}

function render(r) {
  const L = lampOnCanvas();
  for (const c of [vctx, tctx, gctx]) {
    c.save();
    if (r) { c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip(); }
  }
  // the varnish that is still on the painting
  tctx.globalCompositeOperation = 'source-over'; tctx.globalAlpha = 1;
  tctx.clearRect(0, 0, W, H); tctx.drawImage(dirty, 0, 0);
  tctx.globalCompositeOperation = 'destination-in'; tctx.drawImage(mask, 0, 0);

  vctx.globalCompositeOperation = 'source-over'; vctx.globalAlpha = 1;
  vctx.drawImage(clean, 0, 0);
  vctx.drawImage(temp, 0, 0);

  gctx.globalCompositeOperation = 'source-over'; gctx.globalAlpha = 1;
  gctx.clearRect(0, 0, W, H);
  if (flags.uv) {
    // Aged varnish glows green under ultraviolet, which shows exactly what is left.
    vctx.globalCompositeOperation = 'multiply'; vctx.fillStyle = '#4b3bab'; vctx.fillRect(0, 0, W, H);
    gctx.fillStyle = '#c9f58a'; gctx.fillRect(0, 0, W, H);
    gctx.globalCompositeOperation = 'multiply'; gctx.drawImage(grime, 0, 0, W, H);
    gctx.globalCompositeOperation = 'destination-in'; gctx.drawImage(mask, 0, 0);
    vctx.globalCompositeOperation = 'screen'; vctx.globalAlpha = 0.5; vctx.drawImage(glare, 0, 0);
  } else {
    light(vctx, L);
    // Varnish is glossy, so it catches the lamp. Cleaned paint stays matt.
    const rad = Math.max(W, H) * 0.36;
    const g = gctx.createRadialGradient(L.x, L.y, 0, L.x, L.y, rad);
    g.addColorStop(0, 'rgba(255, 248, 228, 0.62)'); g.addColorStop(0.35, 'rgba(255, 248, 228, 0.2)'); g.addColorStop(1, 'rgba(255, 248, 228, 0)');
    gctx.fillStyle = g; gctx.fillRect(0, 0, W, H);
    gctx.globalCompositeOperation = 'destination-in'; gctx.drawImage(mask, 0, 0);
    vctx.globalCompositeOperation = 'screen'; vctx.globalAlpha = 1; vctx.drawImage(glare, 0, 0);
  }
  if (flags.compare) {                                  // left of the divider: as it arrived
    vctx.save();
    vctx.beginPath(); vctx.rect(0, 0, W * split, H); vctx.clip();
    vctx.globalCompositeOperation = 'source-over'; vctx.globalAlpha = 1;
    vctx.drawImage(dirty, 0, 0);
    light(vctx, L);
    vctx.restore();
  }
  for (const c of [vctx, tctx, gctx]) c.restore();
}

// --------------------------------------------------------------- swabbing ---

let stroking = false, last = null, lastLowAt = 0, lastMoveAt = 0, quietZones = false;

function brushRadius() { return clamp(21 / pxScale(), 10, W * 0.12); }

function lowAt(x, y) {
  const lx = clamp(Math.floor(x / W * LW), 0, LW - 1), ly = clamp(Math.floor(y / H * LH), 0, LH - 1);
  return lowA[ly * LW + lx] / 255;
}

function strokeTo(x, y) {
  const r = brushRadius();
  const dx = x - last.x, dy = y - last.y, dist = Math.hypot(dx, dy);
  const n = Math.max(1, Math.ceil(dist / (r * 0.35)));
  mctx.globalCompositeOperation = 'destination-out';
  let lifted = 0;
  for (let i = 1; i <= n; i++) {
    const px = last.x + dx * i / n, py = last.y + dy * i / n;
    const strength = 0.26 * Math.max(0.15, 1 - swab.load);
    mctx.globalAlpha = strength;
    mctx.drawImage(brush, px - r, py - r, r * 2, r * 2);
    const here = (px < 0 || py < 0 || px > W || py > H) ? 0 : lowAt(px, py);
    const took = here * strength * (Math.PI * r * r * 0.5) / (W * H) / SWAB_CAPACITY;
    swab.load = Math.min(1, swab.load + took); lifted += here;
  }
  mctx.globalAlpha = 1;
  const pad = r + 2;
  requestRender({
    x: Math.floor(Math.min(last.x, x) - pad), y: Math.floor(Math.min(last.y, y) - pad),
    w: Math.ceil(Math.abs(dx) + pad * 2), h: Math.ceil(Math.abs(dy) + pad * 2),
  });
  const now = performance.now();
  rub(dist * pxScale() / Math.max(8, now - lastMoveAt), lifted / n);
  lastMoveAt = now;
  last = { x, y };
  showSwab();
  if (now - lastLowAt > 140) { lastLowAt = now; updateLow(); }
}

function showSwab() {
  const t = swab.load, mix = (a, b) => Math.round(a + (b - a) * t);
  $('#swabTip').setAttribute('fill', `rgb(${mix(244, 112)}, ${mix(240, 78)}, ${mix(230, 28)})`);
  $('#used').textContent = swab.used === 0 ? 'None used yet' : `${swab.used} used`;
  const full = swab.load >= 0.98;
  $('#swab').classList.toggle('nudge', full);
  if (full && !swab.warned) { swab.warned = true; toast('This swab is full of varnish. Take a fresh one.'); buzz(12); }
}

function freshSwab() {
  if (swab.load > 0.02) swab.used++;
  swab.load = 0; swab.warned = false;
  showSwab(); save(); chime(660, 0.05);
}

// Measure the mask at low resolution: overall progress, and zones that are nearly done.
function updateLow() {
  lctx.clearRect(0, 0, LW, LH);
  lctx.drawImage(mask, 0, 0, LW, LH);
  const d = lctx.getImageData(0, 0, LW, LH).data;
  for (let i = 0; i < LW * LH; i++) lowA[i] = d[i * 4 + 3];
  let total = 0;
  for (let z = 0; z < COLS * ROWS; z++) {
    const c = z % COLS, r = Math.floor(z / COLS);
    const x0 = Math.floor(c * LW / COLS), x1 = Math.floor((c + 1) * LW / COLS);
    const y0 = Math.floor(r * LH / ROWS), y1 = Math.floor((r + 1) * LH / ROWS);
    let sum = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += lowA[y * LW + x];
    const left = sum / ((x1 - x0) * (y1 - y0) * 255);
    if (zonesDone[z]) { total += 1; continue; }
    total += 1 - left;
    if (left < ZONE_DONE) finishZone(z);
  }
  progress = total / (COLS * ROWS);
  const shown = zonesDone.every(Boolean) ? 100 : Math.min(99, Math.floor(progress * 100));
  $('#pct').textContent = shown + '%';
  $('#ring').style.strokeDashoffset = String(94.25 * (1 - shown / 100));
}

function zoneRect(z) {
  const c = z % COLS, r = Math.floor(z / COLS);
  const x = Math.floor(c * W / COLS), y = Math.floor(r * H / ROWS);
  return { x, y, w: Math.ceil(W / COLS) + 1, h: Math.ceil(H / ROWS) + 1 };
}

function finishZone(z) {
  const quiet = quietZones;
  zonesDone[z] = true;
  const el = zonesEl.children[z], rect = zoneRect(z);
  el.classList.remove('left');
  let step = 0;
  const wipe = () => {                                  // lift the last traces gently
    mctx.globalCompositeOperation = 'destination-out'; mctx.globalAlpha = 0.5;
    mctx.drawImage(soft, rect.x - rect.w / 2, rect.y - rect.h / 2, rect.w * 2, rect.h * 2);
    mctx.globalAlpha = 1;
    requestRender({ x: rect.x - rect.w / 2, y: rect.y - rect.h / 2, w: rect.w * 2, h: rect.h * 2 });
    if (++step < 6) requestAnimationFrame(wipe);
    else if (zonesDone.every(Boolean)) finish();
  };
  wipe();
  if (!quiet) {
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    buzz(8); chime(520 + 30 * zonesDone.filter(Boolean).length, 0.06);
  }
}

// ----------------------------------------------------------------- reveal ---

function finish() {
  if (flags.done) return;
  flags.done = true;
  setFlag('uv', false); setFlag('compare', false); setFlag('hint', false);
  v.s = 1;
  $('#pTitle').textContent = flags.practice ? 'Practice canvas' : P.title;
  $('#pMaker').textContent = flags.practice ? 'Painted by the studio' : `${P.artist} (${P.artistDates})`;
  $('#pFacts').textContent = flags.practice ? 'A stand-in while the museum image is out of reach' : `${P.date}. ${P.medium}, ${P.size}`;
  $('#pStory').textContent = flags.practice
    ? 'Every stroke you made here works the same way on the real painting.'
    : P.story;
  $('#pCredit').textContent = flags.practice ? '' : `${P.museum}, ${P.credit}. ${P.licence}`;
  $('#pct').textContent = '100%'; $('#ring').style.strokeDashoffset = '0';
  mctx.globalCompositeOperation = 'source-over'; mctx.clearRect(0, 0, W, H);
  document.body.classList.add('done');
  $('#plaque').hidden = false;
  layout();
  save();
  chime(392, 0.07); setTimeout(() => chime(523, 0.07), 180); setTimeout(() => chime(659, 0.07), 360);
}

function reset() {
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* storage may be unavailable */ }
  mctx.globalCompositeOperation = 'source-over'; mctx.globalAlpha = 1;
  mctx.fillStyle = '#000'; mctx.fillRect(0, 0, W, H);
  zonesDone.fill(false);
  for (const el of zonesEl.children) el.className = 'left';
  swab.load = 0; swab.used = 0; swab.warned = false;
  flags.done = false; lamp.moved = false;
  setFlag('uv', false); setFlag('compare', false); setFlag('hint', false);
  document.body.classList.remove('done');
  $('#plaque').hidden = true;
  v.s = 1;
  showSwab(); layout(); updateLow(); requestRender();
}

// ------------------------------------------------------------------- save ---

let saveTimer = 0;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const sw = 160, sh = Math.round(160 * H / W), s = mk(sw, sh);
      s.getContext('2d').drawImage(mask, 0, 0, sw, sh);
      localStorage.setItem(SAVE_KEY, JSON.stringify({ m: s.toDataURL('image/png'), used: swab.used, load: swab.load }));
    } catch (e) { /* playing without saved progress is fine */ }
  }, 250);
}

function restore() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { data = null; }
  if (!data || !data.m) return;
  swab.used = data.used || 0; swab.load = data.load || 0; showSwab();
  const img = new Image();
  img.onload = () => {
    mctx.globalCompositeOperation = 'copy'; mctx.globalAlpha = 1;
    mctx.drawImage(img, 0, 0, W, H);
    mctx.globalCompositeOperation = 'source-over';
    quietZones = true; updateLow(); quietZones = false;   // finished zones should not flash again
    requestRender();
  };
  img.src = data.m;
}

// ---------------------------------------------------------------- pointer ---

const pointers = new Map();
let pinch = null;

stage.addEventListener('pointerdown', (e) => {
  if (!flags.ready || e.target === lampEl || e.target.closest('#split') || e.target === fitBtn) return;
  stage.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  wakeAudio();
  if (pointers.size === 2) {
    endStroke();
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, s: v.s, x: v.x, y: v.y };
  } else if (pointers.size === 1 && !flags.done && !flags.compare) {
    stroking = true;
    last = toCanvas(e.clientX, e.clientY);
    lastMoveAt = performance.now();
    strokeTo(last.x + 0.01, last.y);
  }
});

stage.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  p.x = e.clientX; p.y = e.clientY;
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const r = stage.getBoundingClientRect();
    const s2 = clamp(pinch.s * d / pinch.d, 1, 6);
    const lx = (pinch.mx - r.left - fit.bx - pinch.x) / pinch.s, ly = (pinch.my - r.top - fit.by - pinch.y) / pinch.s;
    v.s = s2; v.x = mx - r.left - fit.bx - lx * s2; v.y = my - r.top - fit.by - ly * s2;
    applyView();
  } else if (stroking) {
    const events = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (events.length ? events : [e])) {
      const c = toCanvas(ev.clientX, ev.clientY);
      strokeTo(c.x, c.y);
    }
  }
});

function endStroke() {
  if (!stroking) return;
  stroking = false; rub(0, 0);
  updateLow(); save();
}
const release = (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (pointers.size === 0) endStroke();
};
stage.addEventListener('pointerup', release);
stage.addEventListener('pointercancel', release);

stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (!flags.ready || flags.done) return;
  const r = stage.getBoundingClientRect();
  const s2 = clamp(v.s * Math.exp(-e.deltaY * 0.0015), 1, 6);
  const lx = (e.clientX - r.left - fit.bx - v.x) / v.s, ly = (e.clientY - r.top - fit.by - v.y) / v.s;
  v.x = e.clientX - r.left - fit.bx - lx * s2; v.y = e.clientY - r.top - fit.by - ly * s2; v.s = s2;
  applyView();
}, { passive: false });

fitBtn.addEventListener('click', () => { v.s = 1; applyView(); });

// lamp
lampEl.addEventListener('pointerdown', (e) => { lampEl.setPointerCapture(e.pointerId); lampEl.dataset.drag = '1'; e.stopPropagation(); });
lampEl.addEventListener('pointermove', (e) => {
  if (!lampEl.dataset.drag) return;
  const r = stage.getBoundingClientRect();
  lamp.x = clamp(e.clientX - r.left, 12, r.width - 12); lamp.y = clamp(e.clientY - r.top, 12, r.height - 12);
  lamp.moved = true;
  lampEl.style.transform = `translate(${lamp.x}px, ${lamp.y}px)`;
  requestRender();
});
const lampUp = () => { delete lampEl.dataset.drag; };
lampEl.addEventListener('pointerup', lampUp); lampEl.addEventListener('pointercancel', lampUp);

// before / after divider
splitEl.addEventListener('pointerdown', (e) => { splitEl.setPointerCapture(e.pointerId); splitEl.dataset.drag = '1'; e.stopPropagation(); });
splitEl.addEventListener('pointermove', (e) => {
  if (!splitEl.dataset.drag) return;
  split = clamp(toCanvas(e.clientX, e.clientY).x / W, 0.03, 0.97);
  splitEl.style.left = (split * 100) + '%';
  requestRender();
});
const splitUp = () => { delete splitEl.dataset.drag; };
splitEl.addEventListener('pointerup', splitUp); splitEl.addEventListener('pointercancel', splitUp);

// ------------------------------------------------------------------ tools ---

function setFlag(name, on) {
  flags[name] = on;
  if (name === 'uv') { document.body.classList.toggle('uv', on); $('#uv').setAttribute('aria-pressed', on); }
  if (name === 'hint') { document.body.classList.toggle('hinting', on); $('#hint').setAttribute('aria-pressed', on); }
  if (name === 'compare') {
    $('#before').setAttribute('aria-pressed', on);
    splitEl.hidden = !on; splitEl.style.left = (split * 100) + '%';
    $('#pCompare').textContent = on ? 'Hide the comparison' : 'Compare with before';
  }
  requestRender();
}

$('#swab').addEventListener('click', freshSwab);
$('#uv').addEventListener('click', () => {
  setFlag('uv', !flags.uv);
  if (flags.uv) toast('Under ultraviolet, old varnish glows green. Dark areas are clean.');
});
$('#before').addEventListener('click', () => {
  setFlag('compare', !flags.compare);
  if (flags.compare) toast('Drag the divider. Left is how it arrived.');
});
$('#hint').addEventListener('click', () => setFlag('hint', !flags.hint));
$('#pCompare').addEventListener('click', () => { split = 0.5; setFlag('compare', !flags.compare); });
$('#pAgain').addEventListener('click', reset);

let restartArmed = 0;
$('#restart').addEventListener('click', () => {
  const b = $('#restart');
  if (Date.now() - restartArmed < 3000) { restartArmed = 0; b.textContent = 'Start over'; reset(); return; }
  restartArmed = Date.now(); b.textContent = 'Tap again to confirm';
  setTimeout(() => { if (restartArmed) { restartArmed = 0; b.textContent = 'Start over'; } }, 3000);
});

let toastTimer = 0;
function toast(text, ms = 3200) {
  toastEl.textContent = text; toastEl.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms);
}

function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* not supported */ } }

// ------------------------------------------------------------------ sound ---

let audio = null, rubGain = null, soundOn = true;
function wakeAudio() {
  if (audio || !soundOn) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    audio = new AC();
    const len = audio.sampleRate * 2, buf = audio.createBuffer(1, len, audio.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { b = (b + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = b * 3 + (Math.random() * 2 - 1) * 0.25; }
    const src = audio.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = audio.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 0.6;
    rubGain = audio.createGain(); rubGain.gain.value = 0;
    src.connect(bp).connect(rubGain).connect(audio.destination); src.start();
  } catch (e) { audio = null; }
}
function rub(speed, wet) {                                // speed in CSS px per ms
  if (!audio || !rubGain) return;
  const target = soundOn ? clamp(speed * 0.05, 0, 0.07) * (0.35 + 0.65 * wet) : 0;
  rubGain.gain.setTargetAtTime(target, audio.currentTime, 0.06);
}
function chime(freq, vol) {
  if (!audio || !soundOn) return;
  try {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.6);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.62);
  } catch (e) { /* sound is optional */ }
}
$('#sound').addEventListener('click', () => {
  soundOn = !soundOn;
  $('#sound').setAttribute('aria-pressed', soundOn);
  $('#sound').textContent = soundOn ? 'Sound on' : 'Sound off';
  if (soundOn) wakeAudio(); else rub(0, 0);
});

// ------------------------------------------------------------------- boot ---

window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 200));
document.addEventListener('gesturestart', (e) => e.preventDefault());   // iOS page zoom
window.__conservator = { flags, swab, zonesDone, get progress() { return progress; }, get size() { return { W, H }; } };

start();
