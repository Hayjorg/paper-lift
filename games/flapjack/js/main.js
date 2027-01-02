// Flapjack Stack, the big screen: lobby, rounds, drawing, phones, keys and gamepads.
import { H, SEATS, newPlayer, drop, height, top, score, makeRound, stepRound, ranking, makeBot } from './sim.js?v=1798907950';
import { unlock, sfx, music, setMusic } from './sound.js?v=1798907950';
import { joinRoom, canPair, makeCode, inParty, nightResult, ranksFrom } from './net.js?v=1798907950';

const $ = id => document.getElementById(id);
const cv = $('c'), cx = cv.getContext('2d');
const now = () => performance.now();
// a party playlist in Game Night plays one quick round, so the night keeps moving
const ROUNDS = inParty() ? 1 : 3, KEYS = ['KeyA', 'KeyF', 'KeyJ', 'KeyL'], KEYLABEL = ['A', 'F', 'J', 'L'];
const FACES = ['🍓', '🫐', '🍌', '🍵'];
const store = { get(k, d) { try { const v = localStorage.getItem('flapjack.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('flapjack.' + k, JSON.stringify(v)); } catch (e) {} } };
const opts = Object.assign({ bots: true, skill: 'normal', music: true }, store.get('opts', {}));
setMusic(opts.music);

// seats: up to 4 of { id, kind: key|phone|pad|mouse|bot, ready }
const G = { mode: 'lobby', seats: [], round: null, roundN: 0, wins: [0, 0, 0, 0], totals: [0, 0, 0, 0], t: 0, count: 0, fx: [], cols: [], startAt: 0, nextAt: 0, lastTick: -1 };
const bots = [];
let W = 0, Hh = 0, dpr = 1;
function resize() { dpr = Math.min(2, devicePixelRatio || 1); W = innerWidth; Hh = innerHeight; cv.width = W * dpr; cv.height = Hh * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
addEventListener('resize', resize); resize();

/* ---------- seats and joining ---------- */
const seatOf = id => G.seats.findIndex(s => s.id === id);
const humans = () => G.seats.filter(s => s.kind !== 'bot');
function join(id, kind) {
  let i = seatOf(id);
  if (i >= 0) return i;
  // a human takes a bot's place
  const b = G.seats.findIndex(s => s.kind === 'bot');
  if (G.seats.length >= 4 && b < 0) { toast('All 4 seats are taken'); return -1; }
  const seat = { id, kind, ready: kind !== 'phone', label: kind === 'key' ? KEYLABEL[+id.slice(3)] || 'Space' : '' };
  if (b >= 0 && G.seats.length >= 4) { G.seats[b] = seat; i = b; } else { G.seats.push(seat); i = G.seats.length - 1; }
  sfx.join(i); G.startAt = 0; renderLobby(); return i;
}
function leave(i) { G.seats.splice(i, 1); renderLobby(); }
function fillBots() {
  G.seats = G.seats.filter(s => s.kind !== 'bot');
  if (opts.bots) { const want = Math.max(2, Math.min(4, humans().length + 3)); while (G.seats.length < want) G.seats.push({ id: 'bot' + G.seats.length, kind: 'bot', ready: true }); }
}
function renderLobby() {
  if (G.mode !== 'lobby') return;
  const el = $('seats'); el.innerHTML = '';
  for (let i = 0; i < 4; i++) {
    const s = G.seats[i], d = document.createElement('div'), S = SEATS[i];
    d.className = 'seat' + (s ? ' on' : '') + (s && s.kind === 'bot' ? ' bot' : ''); d.style.setProperty('--c', S.color);
    if (!s) d.innerHTML = i === G.seats.length ? `<div class="face" style="opacity:.45">${FACES[i]}</div><div>Press <span class="key">A</span> <span class="key">F</span> <span class="key">J</span> <span class="key">L</span></div><div class="small">or scan with a phone</div>` : `<div class="face" style="opacity:.3">${FACES[i]}</div><div class="small">Open seat</div>`;
    else d.innerHTML = `<div class="face">${FACES[i]}</div><b>${S.name}</b><div class="tag">${s.kind === 'bot' ? 'Computer' : s.ready ? 'Ready!' : 'Press to get ready'}</div><div class="small">${({ key: 'Key ' + s.label, phone: 'Phone', pad: 'Gamepad', mouse: 'Mouse or tap', bot: opts.skill })[s.kind]}</div>`;
    if (s && s.kind !== 'bot') { d.title = 'Click to leave'; d.onclick = () => leave(i); }
    el.appendChild(d);
  }
  const h = humans(), wait = h.filter(s => !s.ready).length;
  $('startBtn').disabled = !h.length && !opts.bots;
  $('startBtn').textContent = h.length ? 'Start' : opts.bots ? 'Watch the bots' : 'Start';
  $('lobbyMsg').textContent = !h.length ? 'Waiting for players.' : wait ? `Waiting for ${wait} player${wait > 1 ? 's' : ''} to press ready.` : G.startAt ? 'Everyone is ready. Starting…' : '';
  $('botBtn').textContent = opts.bots ? 'Bots: fill empty seats' : 'Bots: off';
  $('skillBtn').textContent = 'Bots: ' + opts.skill; $('skillBtn').hidden = !opts.bots;
  $('musicBtn').textContent = 'Music: ' + (opts.music ? 'on' : 'off');
  // everyone who joined pressed ready: start in 2 seconds
  if (h.length && !wait && !G.startAt) G.startAt = now() + 3000;
  if (wait) G.startAt = 0;
}

/* ---------- presses from every kind of controller ---------- */
function press(id, kind) {
  unlock();
  if (G.mode === 'lobby') {
    const i = seatOf(id);
    if (i < 0) { join(id, kind); return; }
    if (!G.seats[i].ready) { G.seats[i].ready = true; sfx.join(i); renderLobby(); }
    return;
  }
  if (G.mode === 'results') { if (now() > G.nextAt - 6000) nextRound(); return; }
  const i = seatOf(id);
  if (i < 0 || G.mode !== 'play') return;
  dropFor(i);
}
function dropFor(i) {
  const P = G.round.players[i]; if (!P || P.out) return;
  const prevTop = top(P), e = drop(P); if (!e) return;
  const C = G.cols[i]; C.land = 1; C.bump = Math.min(1, C.bump + 0.35);
  if (e.t === 'miss') {
    // the whole stack topples off the plate
    const dir = Math.sign(e.x - prevTop.x || 1);
    G.fx.push({ col: i, kind: 'piece', x: e.x, y: (e.level - 1) * H + H * 2.4, w: e.w, vx: dir * 0.6, vy: 0.2, r: 0, vr: dir * 5, life: 2.2 });
    P.stack.slice(1).slice(-30).forEach((p, k, a) => { const lvl = P.stack.length - a.length + k; G.fx.push({ col: i, kind: 'piece', x: p.x, y: lvl * H, w: p.w, vx: dir * (0.15 + 0.5 * k / a.length) + (Math.random() - 0.5) * 0.2, vy: 0.1 + Math.random() * 0.3, r: 0, vr: dir * (1 + Math.random() * 3), life: 2.2 }); });
    float(i, e.lost ? `Oops! Lost ${e.lost}` : 'Oops!', '#fff'); sfx.miss(); buzz(i, 300); C.shake = 0.6;
  } else {
    sfx.plop(e.level);
    const newBest = P.best > 0 && height(P) === P.best + 1;
    if (newBest) { float(i, 'New best!', '#ffffff'); sfx.butter(); buzz(i, 80); }
    if (e.t === 'cut') { G.fx.push({ col: i, kind: 'piece', x: e.cut.x, y: e.level * H, w: e.cut.w, vx: Math.sign(e.cut.x - top(P).x) * 0.35, vy: 0.3, r: 0, vr: Math.sign(e.cut.x - top(P).x) * 4, life: 2 }); sfx.cut(); buzz(i, 25); }
    else {
      top(P).syrup = true; if (e.butter) top(P).butter = true;
      if (!newBest) float(i, e.butter ? 'Butter! Wider!' : e.streak > 1 ? `Perfect x${e.streak}` : 'Perfect!', '#fff3b0');
      for (let k = 0; k < 14; k++) G.fx.push({ col: i, kind: 'spark', x: top(P).x + (Math.random() - 0.5) * top(P).w, y: e.level * H + H, vx: (Math.random() - 0.5) * 0.8, vy: 0.4 + Math.random() * 0.8, life: 0.7 + Math.random() * 0.4 });
      if (e.butter) sfx.butter(); else sfx.perfect(e.streak); buzz(i, e.butter ? 120 : 50);
    }
  }
}
// keyboard: A F J L are the four seats; Space and Enter also work for one player
addEventListener('keydown', e => {
  if (e.repeat) return;
  const k = KEYS.indexOf(e.code);
  if (k >= 0) { e.preventDefault(); press('key' + k, 'key'); return; }
  if (e.code === 'Space') { e.preventDefault(); const own = G.seats.find(s => s.kind === 'key'); press(own ? own.id : 'key' + G.seats.length, 'key'); }
  if (e.code === 'Enter') { if (G.mode === 'lobby') startMatch(); else if (G.mode === 'results') nextRound(); }
  if (e.code === 'Escape' && G.mode !== 'lobby') toLobby();
});
cv.addEventListener('pointerdown', () => press('mouse', 'mouse'));
// gamepads: any button
const padPrev = {};
function readPads() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const p of pads) {
    if (!p) continue;
    const down = p.buttons.some(b => b.pressed), id = 'pad' + p.index;
    if (down && !padPrev[id]) press(id, 'pad');
    padPrev[id] = down;
  }
}

/* ---------- phones ---------- */
const phones = new Map(); let room = null, code = '';
const phoneUrl = () => new URL('phone.html#' + code, location.href).href;
function setupPairing() {
  if (!canPair()) { $('qrBox').innerHTML = '<div class="small"><b>Phones</b> join on the GitHub Pages version of this game. Here, use the keys, a gamepad or the mouse.</div>'; return; }
  const kept = store.get('code', null);
  code = kept && Date.now() - kept.t < 6 * 3600e3 ? kept.code : makeCode(); store.set('code', { code, t: Date.now() });
  $('pCode').textContent = code;
  try { const q = window.qrcode(0, 'M'); q.addData(phoneUrl()); q.make(); $('pQR').innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) {}
  room = joinRoom(code, 'tv', onPad, pairState);
  setInterval(tellPhones, 300);
  addEventListener('online', pairState); addEventListener('offline', pairState);
}
function pairState() {
  const el = $('pState'); if (!el || !room) return;
  const n = G.seats.filter(s => s.kind === 'phone').length;
  el.textContent = navigator.onLine === false && !n ? 'No internet, so phones can\'t join. Keys, gamepads and the mouse still work.' : !room.up ? 'Connecting…' : n ? `${n} phone${n > 1 ? 's' : ''} in` : 'Scan with your camera';
}
function onPad(m) {
  if (!m || typeof m.id !== 'string' || m.id.length > 40) return;
  if (m.k === 'ping' && Number.isFinite(m.t)) { room.send({ k: 'pong', id: m.id, t: m.t }); return; }
  if (m.k !== 'pad') return;
  let p = phones.get(m.id); const fresh = !p;
  if (!p) { p = { d: m.d | 0 }; phones.set(m.id, p); }
  p.last = now();
  if (fresh || seatOf(m.id) < 0) { if (G.mode === 'lobby' || G.mode === 'results') { join(m.id, 'phone'); pairState(); } }
  if ((m.d | 0) > p.d) press(m.id, 'phone');
  p.d = m.d | 0;
}
function tellPhones() {
  if (!room) return;
  // a phone that went quiet for 8 seconds in the lobby gives its seat back
  if (G.mode === 'lobby') { const gone = G.seats.findIndex(s => s.kind === 'phone' && (!phones.get(s.id) || now() - phones.get(s.id).last > 8000)); if (gone >= 0) { phones.delete(G.seats[gone].id); leave(gone); } }
  const R = G.round;
  room.send({ k: 'tv', mode: G.mode, full: G.seats.length >= 4 && !G.seats.some(s => s.kind === 'bot'), seats: G.seats.map(s => s.kind === 'phone' ? s.id : null), info: G.seats.map((s, i) => { const P = R && R.players[i]; return { ready: !!s.ready, h: P && !P.out ? height(P) : 0, b: P ? score(P) : 0, out: !!(P && P.out), wins: G.wins[i] }; }) });
  pairState();
}
function buzz(i, ms) { const s = G.seats[i]; if (room && s && s.kind === 'phone') room.send({ k: 'buzz', id: s.id, ms }); }

/* ---------- rounds ---------- */
function startMatch() {
  unlock(); fillBots();
  if (!G.seats.length) return;
  G.wins = [0, 0, 0, 0]; G.totals = [0, 0, 0, 0]; G.roundN = 0; G.startAt = 0;
  nextRound();
}
function nextRound() {
  if (G.roundN >= ROUNDS) { toLobby(); return; }
  G.roundN++;
  G.round = makeRound(G.seats.map((_, i) => i)); G.fx = [];
  G.cols = G.seats.map(() => ({ cam: 0, land: 0, bump: 0, shake: 0, floats: [] }));
  bots.length = 0; G.seats.forEach((s, i) => bots[i] = s.kind === 'bot' ? makeBot(opts.skill) : null);
  G.mode = 'count'; G.count = 3.2; G.lastTick = -1;
  $('lobby').hidden = true; $('results').hidden = true;
  hint(`Round ${G.roundN} of ${ROUNDS}. Drop when the pancake is right over your stack.`);
  if (opts.music) music(true);
}
function endRound() {
  G.mode = 'results'; music(false);
  const R = G.round, order = ranking(R), best = score(order[0]);
  const winners = order.filter(P => score(P) === best && P.perfects === order[0].perfects && P.misses === order[0].misses);
  winners.forEach(P => G.wins[P.seat]++);
  R.players.forEach(P => G.totals[P.seat] += score(P));
  const last = G.roundN >= ROUNDS;
  const names = winners.map(P => SEATS[P.seat].name);
  let title = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} tie round ${G.roundN}!` : `${names[0]} wins round ${G.roundN}!`;
  if (last) {
    const top2 = [...G.seats.keys()].sort((a, b) => G.wins[b] - G.wins[a] || G.totals[b] - G.totals[a]);
    const champs = top2.filter(i => G.wins[i] === G.wins[top2[0]] && G.totals[i] === G.totals[top2[0]]).map(i => SEATS[i].name);
    title = champs.length > 1 ? `${champs.join(' and ')} share the Flapjack crown!` : `${champs[0]} is the Flapjack Champion!`;
  }
  $('rTitle').textContent = title;
  $('rSub').textContent = best ? `Tallest stack: ${best} pancake${best > 1 ? 's' : ''}.` : 'Nobody kept a pancake on. Rematch!';
  $('rRows').innerHTML = order.map((P, k) => `<div class="rrow${k === 0 ? ' first' : ''}" style="--c:${SEATS[P.seat].color}"><span class="pl">${k === 0 ? '♛' : k + 1}</span><b>${FACES[P.seat]} ${SEATS[P.seat].name}${G.seats[P.seat].kind === 'bot' ? ' <span class="small">(computer)</span>' : ''}</b><span class="small">${P.perfects} perfect${P.perfects === 1 ? '' : 's'}, ${P.misses} miss${P.misses === 1 ? '' : 'es'}</span><span class="h">${score(P)}</span></div>`).join('');
  $('rTally').innerHTML = G.seats.map((s, i) => `<span style="--c:${SEATS[i].color}">${SEATS[i].name} ${G.wins[i]} win${G.wins[i] === 1 ? '' : 's'}</span>`).join('');
  $('nextBtn').textContent = last ? 'Play again' : 'Next round';
  G.nextAt = now() + (last ? 15000 : 9000);
  $('results').hidden = false; hint('');
  sfx.win(); confetti(order[0].seat);
  if (last) G.roundN = ROUNDS; // the next press starts a new match
  if (last) nightResult(ranksFrom(G.seats.map((s, i) => ({ id: s.id, kind: s.kind, score: G.wins[i] * 1e6 + G.totals[i] })).filter(s => s.kind === 'phone')));
}
function toLobby() {
  G.mode = 'lobby'; G.round = null; G.seats = G.seats.filter(s => s.kind !== 'bot'); G.seats.forEach(s => { s.ready = false; }); G.startAt = 0;
  music(false); $('results').hidden = true; $('lobby').hidden = false; hint(''); renderLobby();
}
$('startBtn').onclick = startMatch;
$('botBtn').onclick = () => { opts.bots = !opts.bots; store.set('opts', opts); renderLobby(); };
$('skillBtn').onclick = () => { opts.skill = { easy: 'normal', normal: 'tricky', tricky: 'easy' }[opts.skill]; store.set('opts', opts); renderLobby(); };
$('musicBtn').onclick = () => { opts.music = !opts.music; setMusic(opts.music); store.set('opts', opts); renderLobby(); };
$('nextBtn').onclick = () => { if (G.roundN >= ROUNDS) { G.wins = [0, 0, 0, 0]; G.totals = [0, 0, 0, 0]; G.roundN = 0; } nextRound(); };
$('menuBtn').onclick = toLobby;

/* ---------- little screen helpers ---------- */
let hintT = 0;
function hint(t) { const h = $('hint'); h.textContent = t; h.hidden = !t; clearTimeout(hintT); if (t) hintT = setTimeout(() => h.hidden = true, 6000); }
function toast(t) { hint(t); }
function float(i, text, color) { G.cols[i].floats = [{ text, color, t: 0 }]; }
function confetti(seat) {
  for (let k = 0; k < 160; k++) G.fx.push({ kind: 'conf', sx: Math.random() * W, sy: -20 - Math.random() * Hh * 0.5, vx: (Math.random() - 0.5) * 120, vy: 80 + Math.random() * 160, r: Math.random() * 6, vr: (Math.random() - 0.5) * 10, c: k % 3 ? SEATS[seat].color : ['#fff3b0', '#ffffff', '#f2a65a'][k % 3], life: 6 });
}

/* ---------- drawing ---------- */
function bg() {
  const g = cx.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, '#f6d7a8'); g.addColorStop(0.62, '#f1c48a'); g.addColorStop(0.62, '#c2463a'); g.addColorStop(1, '#8e2a22');
  cx.fillStyle = g; cx.fillRect(0, 0, W, Hh);
  // diner checks on the counter front and a soft window glow
  const y0 = Hh * 0.62, sq = Math.max(18, Hh * 0.035);
  for (let y = 0; y < 3; y++) for (let x = 0; x * sq < W; x++) if ((x + y) % 2 === 0) { cx.fillStyle = 'rgba(255,255,255,.12)'; cx.fillRect(x * sq, y0 + y * sq, sq, sq); }
}
function rr(x, y, w, h, r) { cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); }
function pancake(px, py, pw, ph, lvl, opt = {}) {
  if (pw < 1) return;
  const g = cx.createLinearGradient(0, py, 0, py + ph); g.addColorStop(0, '#f8cf7a'); g.addColorStop(0.45, '#e9a54a'); g.addColorStop(1, '#a8601f');
  cx.fillStyle = g; rr(px, py, pw, ph, Math.min(ph * 0.48, pw / 2)); cx.fill();
  cx.fillStyle = 'rgba(255,240,200,.5)'; cx.fillRect(px + ph * 0.4, py + ph * 0.12, Math.max(0, pw - ph * 0.8), Math.max(1, ph * 0.12));
  // a few cooked bubbles on the side, the same for each pancake every frame
  cx.fillStyle = 'rgba(120,60,15,.35)';
  for (let k = 0; k < 4; k++) { const f = ((lvl * 37 + k * 71) % 97) / 97; cx.beginPath(); cx.arc(px + ph * 0.5 + f * Math.max(0, pw - ph), py + ph * 0.62, ph * 0.08, 0, 7); cx.fill(); }
  if (opt.syrup) { cx.fillStyle = 'rgba(150,62,10,.55)'; rr(px + pw * 0.12, py - ph * 0.08, pw * 0.76, ph * 0.32, ph * 0.16); cx.fill(); const dx = px + pw * (0.2 + ((lvl * 13) % 60) / 100); cx.beginPath(); cx.ellipse(dx, py + ph * 0.55, ph * 0.13, ph * 0.38, 0, 0, 7); cx.fill(); }
  if (opt.butter) { cx.fillStyle = '#fff2a8'; rr(px + pw / 2 - ph * 0.6, py - ph * 0.42, ph * 1.2, ph * 0.5, ph * 0.12); cx.fill(); cx.fillStyle = 'rgba(255,255,255,.7)'; cx.fillRect(px + pw / 2 - ph * 0.45, py - ph * 0.36, ph * 0.5, ph * 0.1); }
}
function drawColumn(i, n, dt) {
  const P = G.round.players[i], C = G.cols[i], S = SEATS[i];
  const cw = W / n, x0 = i * cw, sc = Math.min(cw * 0.6, Hh * 0.34), ph = H * sc, ground = Hh * 0.8, mid = x0 + cw / 2;
  const topY = height(P) * H, want = Math.max(0, topY - (ground - Hh * 0.46) / sc);
  C.cam += (want - C.cam) * Math.min(1, dt * 4);
  C.land = Math.max(0, C.land - dt * 8); C.bump = Math.max(0, C.bump - dt * 2); C.shake = Math.max(0, C.shake - dt * 2);
  const sh = C.shake ? (Math.random() - 0.5) * 12 * C.shake : 0;
  const sy = wy => ground - (wy - C.cam) * sc, sx = wx => mid + wx * sc + sh;
  cx.save(); cx.beginPath(); cx.rect(x0, 0, cw, Hh); cx.clip();
  // the player's lane
  cx.fillStyle = S.color + (P.out ? '28' : '48'); rr(x0 + 8, 8, cw - 16, Hh - 16, 26); cx.fill();
  // plate on the counter
  const py = sy(0);
  if (py < Hh + 40) { cx.fillStyle = 'rgba(0,0,0,.18)'; cx.beginPath(); cx.ellipse(mid, py + ph * 1.1, sc * 0.62, ph * 0.7, 0, 0, 7); cx.fill(); cx.fillStyle = '#ffffff'; rr(mid - sc * 0.6, py, sc * 1.2, ph * 0.7, ph * 0.35); cx.fill(); cx.fillStyle = S.color; cx.fillRect(mid - sc * 0.5, py + ph * 0.22, sc, ph * 0.12); }
  // the stack, bottom up, only the part on screen (none while it topples)
  const from = Math.max(0, Math.floor((C.cam - 1) / H));
  for (let k = Math.max(from, 0); k < (P.out ? 1 : P.stack.length); k++) {
    const p = P.stack[k], yy = sy((k + 1) * H) + (k === P.stack.length - 1 && k > 0 ? -C.land * ph * 1.6 : 0);
    if (yy > Hh + ph) continue;
    pancake(sx(p.x - p.w / 2), yy, p.w * sc, ph, k, p);
  }
  // a little steam off the fresh top pancake
  if (!P.out && P.stack.length > 1) {
    const tp = top(P), ty = sy(P.stack.length * H) - 4;
    cx.strokeStyle = 'rgba(255,255,255,.35)'; cx.lineWidth = 3; cx.lineCap = 'round';
    for (let k = -1; k <= 1; k++) { const bx = sx(tp.x + k * tp.w * 0.25), ph2 = G.t * 1.6 + k * 2 + i; cx.beginPath(); for (let j = 0; j <= 8; j++) { const yy = ty - j * ph * 0.22, xx = bx + Math.sin(ph2 + j * 0.8) * ph * 0.18; j ? cx.lineTo(xx, yy) : cx.moveTo(xx, yy); } cx.globalAlpha = 0.5 + 0.3 * Math.sin(ph2); cx.stroke(); cx.globalAlpha = 1; }
  }
  // the sliding pancake, with its shadow on the stack
  if (!P.out && (G.mode === 'play' || G.mode === 'count')) {
    const m = P.mover, my = sy((P.stack.length + 1.6) * H) - Math.sin(G.t * 6) * 2;
    const t0 = top(P), l = Math.max(t0.x - t0.w / 2, m.x - m.w / 2), r = Math.min(t0.x + t0.w / 2, m.x + m.w / 2);
    if (r > l) { cx.fillStyle = 'rgba(0,0,0,.12)'; cx.fillRect(sx(l), sy(P.stack.length * H) - 2, (r - l) * sc, 3); }
    pancake(sx(m.x - m.w / 2), my, m.w * sc, ph, P.stack.length);
  }
  // cut-off pieces, sparkles
  for (const f of G.fx) if (f.col === i && f.kind === 'piece') { cx.save(); cx.translate(sx(f.x), sy(f.y)); cx.rotate(f.r); cx.globalAlpha = Math.min(1, f.life); pancake(-f.w * sc / 2, -ph / 2, f.w * sc, ph, 3); cx.restore(); }
  for (const f of G.fx) if (f.col === i && f.kind === 'spark') { cx.globalAlpha = Math.min(1, f.life * 1.5); cx.fillStyle = '#fff6c2'; cx.beginPath(); cx.arc(sx(f.x), sy(f.y), 3 + f.life * 3, 0, 7); cx.fill(); cx.globalAlpha = 1; }
  // floating words
  for (const f of C.floats) { f.t += dt; const a = 1 - f.t / 1.1; if (a <= 0) continue; cx.globalAlpha = a; cx.fillStyle = f.color; cx.strokeStyle = 'rgba(60,25,5,.6)'; cx.lineWidth = 5; cx.font = `800 ${Math.round(Math.min(cw * 0.12, 44))}px 'Baloo 2', sans-serif`; cx.textAlign = 'center'; const yy = sy((P.stack.length + 3) * H) - f.t * 50; cx.strokeText(f.text, mid, yy); cx.fillText(f.text, mid, yy); cx.globalAlpha = 1; }
  C.floats = C.floats.filter(f => f.t < 1.1);
  // name and height
  const fs = Math.round(Math.min(cw * 0.1, 34));
  cx.textAlign = 'center'; cx.fillStyle = '#fff'; rr(mid - cw * 0.36, 22, cw * 0.72, fs * 1.5, fs * 0.6); cx.fillStyle = S.color; cx.fill();
  cx.fillStyle = '#2a1405'; cx.font = `800 ${fs}px 'Baloo 2', sans-serif`; cx.fillText(`${SEATS[i].name}${G.seats[i].kind === 'bot' ? ' (CPU)' : ''}`, mid, 22 + fs * 1.1);
  cx.font = `800 ${Math.round(fs * 2.3 * (1 + C.bump * 0.25))}px 'Baloo 2', sans-serif`; cx.fillStyle = '#fff'; cx.strokeStyle = 'rgba(80,30,5,.5)'; cx.lineWidth = 6;
  const shown = P.out ? 0 : height(P);
  cx.strokeText(String(shown), mid, 22 + fs * 4.1); cx.fillText(String(shown), mid, 22 + fs * 4.1);
  if (P.best > 0) { cx.font = `800 ${Math.round(fs * 0.75)}px 'Baloo 2', sans-serif`; cx.fillStyle = 'rgba(58,29,14,.8)'; cx.fillText(`Best ${P.best}`, mid, 22 + fs * 5.2); }
  if (P.out) { cx.fillStyle = 'rgba(40,15,5,.55)'; rr(mid - cw * 0.34, Hh * 0.5 - fs, cw * 0.68, fs * 2, fs * 0.6); cx.fill(); cx.fillStyle = '#fff'; cx.font = `800 ${fs}px 'Baloo 2', sans-serif`; cx.fillText('New plate…', mid, Hh * 0.5 + fs * 0.35); }
  else if (G.mode === 'play' && G.seats[i].kind !== 'bot' && G.round.t < 6 && height(P) === 0) { cx.fillStyle = 'rgba(255,255,255,.85)'; cx.font = `700 ${Math.round(fs * 0.8)}px 'Baloo 2', sans-serif`; cx.fillText(({ key: 'Press ' + G.seats[i].label, phone: 'Tap your phone', pad: 'Press any button', mouse: 'Click' })[G.seats[i].kind] + ' to drop', mid, Hh * 0.93); }
  cx.restore();
}
function drawTimer() {
  const R = G.round, left = Math.max(0, R.time - R.t), r = Math.min(W, Hh) * 0.055, x = W / 2, y = Hh - r - 16;
  cx.fillStyle = 'rgba(255,246,230,.95)'; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fill();
  cx.strokeStyle = left < 10 ? '#e2483d' : '#b5531f'; cx.lineWidth = r * 0.18; cx.beginPath(); cx.arc(x, y, r * 0.8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left / R.time); cx.stroke();
  cx.fillStyle = left < 10 ? '#e2483d' : '#3a1d0e'; cx.font = `800 ${Math.round(r * (left < 10 ? 0.9 + 0.1 * Math.sin(G.t * 12) : 0.85))}px 'Baloo 2', sans-serif`; cx.textAlign = 'center'; cx.fillText(String(Math.ceil(left)), x, y + r * 0.3);
}
function drawHurry() {
  const R = G.round, left = R.time - R.t; if (left > 10 || left < 7.6) return;
  const a = Math.min(1, (left - 7.6) / 0.6) * Math.min(1, (10 - left) / 0.3);
  cx.globalAlpha = a; cx.textAlign = 'center'; cx.font = `800 ${Math.round(Math.min(W, Hh) * 0.09)}px 'Baloo 2', sans-serif`;
  cx.lineWidth = 9; cx.strokeStyle = 'rgba(80,30,5,.65)'; cx.fillStyle = '#fff3b0';
  cx.strokeText('Last 10 seconds!', W / 2, Hh * 0.36); cx.fillText('Last 10 seconds!', W / 2, Hh * 0.36); cx.globalAlpha = 1;
}
function drawCount() {
  const go = G.mode === 'play', n = Math.ceil(G.count - 0.2), txt = go || n <= 0 ? 'Stack!' : String(n), f = go ? 1 - G.round.t / 0.7 : G.count % 1;
  if (go) cx.globalAlpha = Math.max(0, f);
  cx.fillStyle = '#fff'; cx.strokeStyle = 'rgba(80,30,5,.6)'; cx.lineWidth = 10; cx.textAlign = 'center';
  cx.font = `800 ${Math.round(Math.min(W, Hh) * (0.22 + 0.06 * f))}px 'Baloo 2', sans-serif`;
  cx.strokeText(txt, W / 2, Hh * 0.5); cx.fillText(txt, W / 2, Hh * 0.5); cx.globalAlpha = 1;
}
function drawLobbyBack(dt) {
  // two demo stacks build at the sides of the screen behind the lobby card
  G.demos = G.demos || [0, 1].map(() => ({ P: newPlayer(0), bot: makeBot('tricky') }));
  const sc = Math.min(W * 0.16, Hh * 0.22), ph = H * sc, ground = Hh * 0.97;
  G.demos.forEach((d, n) => {
    if (d.P.out || height(d.P) > 18) { d.P = newPlayer(0); d.bot = makeBot(n ? 'normal' : 'tricky'); }
    const P = d.P; if (d.bot(P, dt)) drop(P);
    const m = P.mover, t = top(P), r = (t.w + m.w) / 2 + 0.06; m.x += m.dir * 0.8 * dt; if (m.x > t.x + r) { m.x = t.x + r; m.dir = -1; } if (m.x < t.x - r) { m.x = t.x - r; m.dir = 1; }
    const mid = n ? W - sc * 0.75 : sc * 0.75, cam = Math.max(0, height(P) * H - (Hh * 0.75) / sc);
    cx.fillStyle = '#fff'; rr(mid - sc * 0.6, ground - (0 - cam) * sc, sc * 1.2, ph * 0.7, ph * 0.35); cx.fill();
    for (let k = 0; k < P.stack.length; k++) { const p = P.stack[k]; pancake(mid + (p.x - p.w / 2) * sc, ground - ((k + 1) * H - cam) * sc, p.w * sc, ph, k, p); }
    pancake(mid + (m.x - m.w / 2) * sc, ground - ((P.stack.length + 1.6) * H - cam) * sc, m.w * sc, ph, P.stack.length);
  });
}

/* ---------- main loop ---------- */
let last = now();
function frame() {
  const t = now(), dt = Math.min(0.05, (t - last) / 1000); last = t; G.t += dt;
  readPads();
  if (G.mode === 'lobby' && G.startAt && t > G.startAt) startMatch();
  if (G.mode === 'results' && t > G.nextAt) { if (G.roundN >= ROUNDS) toLobby(); else nextRound(); }
  if (G.mode === 'results') $('rAuto').textContent = `${G.roundN >= ROUNDS ? 'Back to the menu' : 'Next round'} in ${Math.max(0, Math.ceil((G.nextAt - t) / 1000))}`;
  if (G.mode === 'count') { const before = Math.ceil(G.count - 0.2); G.count -= dt; const n = Math.ceil(G.count - 0.2); if (n !== before) sfx.tick(n <= 0); if (G.count <= 0) G.mode = 'play'; }
  if (G.mode === 'play') {
    const R = G.round; stepRound(R, dt);
    R.players.forEach((P, i) => { if (bots[i] && bots[i](P, dt)) dropFor(i); });
    const left = Math.ceil(R.time - R.t); if (left <= 10 && left !== G.lastTick && left > 0) { G.lastTick = left; sfx.hurry(); if (left === 10) music(opts.music, true); }
    if (R.over) endRound();
  }
  // effects
  for (const f of G.fx) {
    f.life -= dt;
    if (f.kind === 'piece') { f.vy -= 2.2 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.r += f.vr * dt; }
    else if (f.kind === 'spark') { f.vy -= 1.2 * dt; f.x += f.vx * dt; f.y += f.vy * dt; }
    else if (f.kind === 'conf') { f.sx += f.vx * dt; f.sy += f.vy * dt; f.r += f.vr * dt; }
  }
  G.fx = G.fx.filter(f => f.life > 0);
  // draw
  bg();
  if (G.mode === 'lobby') drawLobbyBack(dt);
  else if (G.round) { const n = G.round.players.length; for (let i = 0; i < n; i++) drawColumn(i, n, dt); if (G.mode !== 'results') { drawTimer(); if (G.mode === 'play') drawHurry(); } if (G.mode === 'count' || (G.mode === 'play' && G.round.t < 0.7)) drawCount(); }
  for (const f of G.fx) if (f.kind === 'conf') { cx.save(); cx.translate(f.sx, f.sy); cx.rotate(f.r); cx.fillStyle = f.c; cx.fillRect(-5, -3, 10, 6); cx.restore(); }
  requestAnimationFrame(frame);
}
window.__flapjack = { G, press, startMatch, nextRound, toLobby, opts, dropFor };
renderLobby();
setupPairing();
requestAnimationFrame(frame);
