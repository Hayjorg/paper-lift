// Game Night hub: the big screen keeps one room open for the whole night. Phones join once with the
// Game Night remote, then point and click through the game shelf, into a game, through its menus
// and back, without pairing again. Games open inside this page, so the phones stay connected.
import { joinNight, canPair, makeCode } from './relay.js?v=1798864882';
import { oneEuro, steadyCutoff, COLORS, NAMES, SHAPES } from './aim.js?v=1798864882';
import { pointerUI } from './pointer-ui.js?v=1798864882';

const $ = id => document.getElementById(id);
const now = () => performance.now();
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const W0 = 1920, H0 = 1080; // filter units
const seats = [null, null, null, null], pads = new Map();
let room = null, code = '', game = null, frame = null, gameMenu = true, lastTv = null, shelfUI = pointerUI(document);

/* ---------- room ---------- */
export function start(opts = {}) {
  if (!canPair()) { $('joinBox').innerHTML = '<b>Phones join on the GitHub Pages version.</b><div class="small">Here, play each game with the keyboard, mouse or a gamepad.</div>'; }
  else {
    let kept = null; try { kept = JSON.parse(localStorage.getItem('night.code')); } catch (e) {}
    code = kept && Date.now() - kept.t < 6 * 3600e3 && /^[A-Z]{4}$/.test(kept.code) ? kept.code : makeCode();
    try { localStorage.setItem('night.code', JSON.stringify({ code, t: Date.now() })); } catch (e) {}
    const url = new URL('remote.html#' + code, location.href).href;
    $('jCode').textContent = code; $('jUrl').textContent = url.replace(/^https:\/\//, '').replace(/#.*/, '');
    try { if (window.qrcode) { const q = window.qrcode(0, 'M'); q.addData(url); q.make(); $('jQR').innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } } catch (e) {}
    room = (opts.join || joinNight)(code, 'tv', onPad, showSeats);
    setInterval(tellPhones, 400);
  }
  addEventListener('message', onFrame);
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('[data-game]'); if (a) { e.preventDefault(); open(a.dataset.game, a.getAttribute('href'), a.dataset.title); } });
  addEventListener('keydown', e => { if (e.code === 'Home' && game) home(); });
  requestAnimationFrame(loop); showSeats();
}

function onPad(m) {
  if (!m || typeof m.id !== 'string' || m.id.length > 40) return;
  if (m.k === 'ping' && Number.isFinite(m.t)) { room.send({ k: 'pong', id: m.id, t: m.t }); return; }
  if (m.k !== 'rm') return;
  let p = pads.get(m.id);
  if (!p) {
    p = { id: m.id, ac: m.ac | 0, bc: m.bc | 0, hc: m.hc | 0, fx: oneEuro(), fy: oneEuro(), x: 0, y: 0, sx: 0, sy: 0, moveT: now() };
    pads.set(m.id, p);
  }
  let s = seats.indexOf(m.id);
  if (s < 0) { s = seats.findIndex(v => v == null); if (s < 0) s = seats.findIndex(v => now() - (pads.get(v)?.last || 0) > 60000); if (s >= 0) seats[s] = m.id; showSeats(); }
  p.seat = s; p.last = now();
  const x = clamp(+m.x || 0, -1, 1), y = clamp(+m.y || 0, -1, 1);
  if (Math.abs(x - p.x) + Math.abs(y - p.y) > 0.004) p.moveT = now();
  p.x = x; p.y = y; p.a = !!m.a;
  p.fx.mc = p.fy.mc = steadyCutoff(+m.st || 3);
  if ((m.hc | 0) > p.hc && s >= 0 && game) home();
  p.hc = m.hc | 0;
  if (!game && s >= 0) {
    for (; p.ac < (m.ac | 0); p.ac++) { const sp = scr(p); shelfUI.click(sp.x, sp.y); }
    p.bc = m.bc | 0;
  }
  p.wantAc = m.ac | 0; p.wantBc = m.bc | 0;
}
const scr = p => ({ x: (p.sx + 1) / 2 * innerWidth, y: (p.sy + 1) / 2 * innerHeight });
const live = () => seats.map(id => id && pads.get(id)).filter(p => p && now() - p.last < 20000);

function tellPhones() {
  if (!room) return;
  const label = !game ? 'Click' : gameMenu ? 'Click / ' + game.play : game.play;
  room.send({ k: 'hub', seats, game: game ? game.title : null, label, menu: !game || gameMenu });
}

/* ---------- games ---------- */
const PLAY = { flapjack: 'Drop', paperlift: 'Throw / puff' };
export function open(id, href, title) {
  home(true);
  const u = new URL(href, location.href); u.searchParams.set('night', '1');
  frame = document.createElement('iframe');
  frame.id = 'game'; frame.src = u.href; frame.title = title || 'Game';
  frame.allow = 'autoplay; fullscreen; gamepad; screen-wake-lock';
  document.body.appendChild(frame);
  game = { id, title: title || id, play: PLAY[id] || 'Press' };
  gameMenu = true; lastTv = null;
  document.body.classList.add('playing'); shelfUI.clear();
  frame.addEventListener('load', () => { try { frame.contentWindow.focus(); } catch (e) {} });
  flashPill(); tellPhones();
}
export function home(quiet) {
  if (frame) { frame.remove(); frame = null; }
  if (game && !quiet) document.querySelector(`[data-game="${game.id}"]`)?.focus({ preventScroll: true });
  game = null; document.body.classList.remove('playing');
  for (const p of pads.values()) { p.ac = p.wantAc ?? p.ac; p.bc = p.wantBc ?? p.bc; }
  if (!quiet) tellPhones();
}
function onFrame(e) {
  if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin || !e.data) return;
  const d = e.data;
  if (d.night === 'home') home();
  else if (d.night === 'menu') gameMenu = !!d.on;
  else if (d.night === 'tv' && d.m) {
    const m = d.m;
    if (m.k === 'buzz' && room && typeof m.id === 'string') room.send({ k: 'buzz', id: m.id, ms: clamp(+m.ms || 0, 0, 400) });
    else if (m.k === 'tv') lastTv = m;
  }
}

/* ---------- drawing and the per-frame hand-off to the game ---------- */
let pillT = 0;
function flashPill() { pillT = now(); }
function loop() {
  const t = now(), c = $('cursors'), g = c.getContext('2d');
  if (c.width !== innerWidth || c.height !== innerHeight) { c.width = innerWidth; c.height = innerHeight; }
  g.clearRect(0, 0, c.width, c.height);
  const ps = live(), k = innerWidth / W0;
  for (const p of ps) {
    p.sx = p.fx.f(p.x * W0 / 2, t) / (W0 / 2); p.sy = p.fy.f(p.y * H0 / 2, t) / (H0 / 2);
    if (!game) shelfUI.hover(p.id, scr(p).x, scr(p).y, COLORS[p.seat]);
  }
  if (frame && frame.contentWindow) {
    const players = ps.map(p => ({ id: p.id, seat: p.seat, x: p.sx, y: p.sy, a: p.a, ac: p.wantAc ?? p.ac, bc: p.wantBc ?? p.bc, c: COLORS[p.seat], show: true }));
    try { frame.contentWindow.postMessage({ night: 'remote', players }, location.origin); } catch (e) {}
  }
  const showCur = !game || gameMenu;
  for (const p of ps) {
    if (!showCur) continue;
    const idle = t - p.moveT > 6000 ? 0.35 : 1, sp = scr(p);
    drawCursor(g, sp.x, sp.y, Math.max(18, 26 * k) * (p.a ? 0.82 : 1), COLORS[p.seat], SHAPES[p.seat], idle);
  }
  $('pill').classList.toggle('show', !!game && t - pillT < 7000);
  requestAnimationFrame(loop);
}
export function drawCursor(g, x, y, r, col, shape, alpha = 1) {
  g.save(); g.globalAlpha = alpha; g.translate(x, y); g.lineJoin = 'round';
  g.beginPath();
  if (shape === 'diamond') { g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(0, r); g.lineTo(-r, 0); g.closePath(); }
  else if (shape === 'triangle') { g.moveTo(0, -r); g.lineTo(r * 0.95, r * 0.7); g.lineTo(-r * 0.95, r * 0.7); g.closePath(); }
  else if (shape === 'square') g.rect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
  else g.arc(0, 0, r * 0.9, 0, Math.PI * 2);
  g.lineWidth = Math.max(6, r * 0.42); g.strokeStyle = 'rgba(0,0,0,.75)'; g.stroke();
  g.lineWidth = Math.max(3, r * 0.22); g.strokeStyle = col; g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, Math.max(3, r * 0.16), 0, Math.PI * 2); g.fill();
  g.restore();
}

function showSeats() {
  const el = $('jSeats'); if (!el) return;
  el.innerHTML = seats.map((id, i) => { const p = id && pads.get(id), on = p && now() - p.last < 20000;
    return `<span class="seat${on ? ' on' : ''}" style="--c:${COLORS[i]}">${on ? NAMES[i] : 'Player ' + (i + 1)}</span>`; }).join('');
  $('jState').textContent = !room ? '' : !room.up ? (navigator.onLine === false ? 'No internet, so phones can\'t join. Keys and gamepads still work inside each game.' : 'Connecting…') : live().length ? 'Point your phone at the screen and tap Center.' : 'Scan with your phone camera.';
}
setInterval(showSeats, 1000);
export const _test = { pads, seats, get game() { return game; }, get frame() { return frame; }, onPad, onFrame };
