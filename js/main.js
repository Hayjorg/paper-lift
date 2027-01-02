// Paper Lift: the big screen. Runs the 3D flights, the hangar and pairing with phones.
import { PLANES, SPOTS, UPGRADES, PLAYER_COLORS, PLAYER_NAMES, planeStats, scrapsFor } from './data.js?v=1798907950';
import { makeWorld, makePlane, stepPlane, ensureAround, updateTeam, autopilot, liftAt, addTownPiece } from './sim.js?v=1798907950';
import { createScene } from './scene.js?v=1798907950';
import { drawPlaneShape } from './planeicon.js?v=1798907950';
import { unlock, sfx, ambience, setMusic, setSfx, weatherSound, thunder } from './sound.js?v=1798907950';
import { load, save } from './save.js?v=1798907950';
import { joinRoom, canPair, makeCode, nightResult, ranksFrom } from './net.js?v=1798907950';
import { distance, toLocal, toLatLon, aimPoint, tilesAround, stepJourney, cruiseSpeed, prepRoute, routeAim, KX, KZ } from './journey.js?v=1798907950';
import { geocode, fetchTown, shapeTown, cacheKey, tilesNeeded, fetchTile, addWays } from './town.js?v=1798907950';
import { getMap, putMap, moveOld, prune } from './mapstore.js?v=1798907950';

const $ = id => document.getElementById(id);
const online = () => navigator.onLine !== false;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const cv = $('game');
const V = createScene(cv, globalThis.__paperLiftRenderer ? { renderer: globalThis.__paperLiftRenderer } : {});
let S = load(); setMusic(S.music); setSfx(S.sfx);
let W = innerWidth, H = innerHeight;
addEventListener('resize', () => { W = innerWidth; H = innerHeight; });

/* ---------- game state ---------- */
const G = { mode: 'title', paused: false, world: null, spot: null, planes: [], seats: [], time: 0, endT: 0, results: null, flyT: 0, views: [], wins: {} };
const spotOf = id => SPOTS.find(s => s.id === id) || SPOTS[0];

/* ---------- input: keyboard, mouse, gamepads, phones ---------- */
const keys = new Set(); let localBoost = 0, localUsedT = -1e9, mouse = { x: 0.5, y: 0.5, used: -1e9, down: false };
const now = () => performance.now();
addEventListener('keydown', e => {
  unlock();
  if (e.repeat) { if (e.code === 'Space') e.preventDefault(); return; }
  keys.add(e.code); localUsedT = now();
  if (e.code === 'Space') { e.preventDefault(); if (G.mode !== 'hangar') localBoost++; }
  if (/^Arrow/.test(e.code)) e.preventDefault();
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  if (e.code === 'Enter') primary();
  if (e.code === 'KeyH' && (G.mode === 'title' || G.mode === 'results')) openHangar();
  if (G.journey) { if (e.code === 'KeyC') tripCam(); if (e.code === 'BracketRight' || e.code === 'Equal') tripSpeed(1); if (e.code === 'BracketLeft' || e.code === 'Minus') tripSpeed(-1); }
});
addEventListener('keyup', e => keys.delete(e.code));
cv.addEventListener('pointermove', e => { mouse.x = e.clientX / W; mouse.y = e.clientY / H; mouse.used = now(); });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => { unlock(); if (e.button === 2) { mouse.right = true; mouse.used = now(); return; } mouse.down = true; mouse.used = now(); localUsedT = now(); localBoost++; });
addEventListener('pointerup', e => { if (e.button === 2) mouse.right = false; else mouse.down = false; });
addEventListener('blur', () => { keys.clear(); mouse.down = false; mouse.right = false; if ((G.mode === 'fly' || G.mode === 'ready') && !G.journey) { G.paused = true; showPause(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && (G.mode === 'fly' || G.mode === 'ready')) { G.paused = true; showPause(); } });

const pads = new Map();
function readGamepads() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of list) {
    if (!gp) continue;
    let p = pads.get(gp.index); if (!p) { p = { boost: 0, prevA: false, prevStart: false, prevB: false, used: -1e9, pitch: 0, steer: 0, throw: false }; pads.set(gp.index, p); }
    const btn = i => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const a = btn(0), st = btn(9), b = btn(1), x = gp.axes[0] || 0, y = gp.axes[1] || 0;
    p.steer = Math.abs(x) > 0.12 ? x : btn(15) ? 1 : btn(14) ? -1 : 0;
    p.pitch = Math.abs(y) > 0.12 ? -y : btn(12) ? 1 : btn(13) ? -1 : 0;
    if (a && !p.prevA) { p.boost++; p.used = now(); unlock(); }
    if (st && !p.prevStart) primary();
    if (b && !p.prevB && G.mode === 'hangar') closeHangar();
    if (Math.abs(p.pitch) + Math.abs(p.steer) > 0.3) p.used = now();
    p.prop = btn(1) || btn(7) || btn(5); p.throw = a; p.prevA = a; p.prevStart = st; p.prevB = b;
  }
}
function localInput() {
  let pitch = 0, steer = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) pitch += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) pitch -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) steer += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) steer -= 1;
  // the mouse points like a remote: where it sits in your view is where the plane heads
  if (!pitch && !steer && now() - mouse.used < 5000) {
    const v = G.views[G.seats.indexOf('local')] || [0, 0, W, H], cx = (v[0] + v[2] / 2) / W, cy = 1 - (v[1] + v[3] / 2) / H;
    steer = clamp((mouse.x - cx) / (v[2] / W * 0.32), -1, 1); pitch = clamp((cy - mouse.y) / (v[3] / H * 0.32), -1, 1);
  }
  const g = pads.get(0);
  let thr = keys.has('Space') || mouse.down, boost = localBoost, prop = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyE') || mouse.right;
  if (g) { if (!pitch) pitch = g.pitch; if (!steer) steer = g.steer; thr = thr || g.throw; boost += g.boost; prop = prop || g.prop; }
  return { steer, pitch, throw: thr, boost, prop };
}
// phones
const phones = new Map(), phoneOrder = []; let room = null, code = '';
const phoneUrl = () => new URL('phone.html#' + code, location.href).href;
function setupPairing() {
  if (!canPair()) { $('pairBox').innerHTML = '<p>Phones pair on the GitHub Pages version of this game. Here, fly with the keyboard (arrows or WASD, hold Space to throw), the mouse or a gamepad.</p>'; return; }
  let kept = null; try { kept = JSON.parse(localStorage.getItem('paperlift.code')); } catch (e) {}
  code = kept && Date.now() - kept.t < 6 * 3600e3 ? kept.code : makeCode();
  try { localStorage.setItem('paperlift.code', JSON.stringify({ code, t: Date.now() })); } catch (e) {}
  $('pCode').textContent = code; $('pUrl').textContent = phoneUrl();
  try { if (window.qrcode) { const q = window.qrcode(0, 'M'); q.addData(phoneUrl()); q.make(); $('pQR').innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } } catch (e) {}
  room = joinRoom(code, 'tv', onPad, () => pairState());
  setInterval(tellPhones, 400);
}
function tellPhones() {
  if (!room) return;
  const seats = G.seats.length ? G.seats : activeSeats();
  room.send({ k: 'tv', mode: G.mode, paused: G.paused, seats, info: seats.map(id => { const p = G.planes.find(q => q.ctl === id); return p ? { st: p.state, puffs: p.puffs, dist: Math.round(p.dist), prop: p.st.prop > 0 || G.free } : null; }), free: !!G.free, hasProp: (S.up.prop | 0) > 0, trip: G.journey ? { to: G.journey.dest.name.split(',')[0], km: Math.round((G.journey.left || G.journey.total) / 1000), mul: G.journey.mul || 1, cam: CAMS[G.journey.cam || 0] } : null });
  pairState();
}
function onPad(m) {
  if (!m || typeof m.id !== 'string' || m.id.length > 40) return;
  if (m.k === 'ping' && Number.isFinite(m.t)) { room.send({ k: 'pong', id: m.id, t: m.t }); return; }
  if (m.k !== 'pad') return;
  let p = phones.get(m.id); const fresh = !p;
  if (!p) { p = { bs: m.bs | 0, go: m.go | 0, ps: m.ps | 0, hg: m.hg | 0, cm: m.cm | 0, sf: m.sf | 0, ss: m.ss | 0 }; phones.set(m.id, p); }
  if ((m.cm | 0) > p.cm && G.journey) tripCam(); p.cm = m.cm | 0;
  if ((m.sf | 0) > p.sf && G.journey) tripSpeed(1); p.sf = m.sf | 0;
  if ((m.ss | 0) > p.ss && G.journey) tripSpeed(-1); p.ss = m.ss | 0;
  p.pitch = clamp(+m.p || 0, -1, 1); p.steer = clamp(+m.s || 0, -1, 1); p.throw = !!m.th; p.prop = !!m.pr; p.last = now(); p.boost = m.bs | 0;
  if ((m.go | 0) > p.go) primary(); p.go = m.go | 0;
  if ((m.ps | 0) > p.ps) togglePause(); p.ps = m.ps | 0;
  if ((m.hg | 0) > p.hg) { if (G.mode === 'hangar') closeHangar(); else if (G.mode === 'title' || G.mode === 'results') openHangar(); } p.hg = m.hg | 0;
  if (fresh && !phoneOrder.includes(m.id)) phoneOrder.push(m.id);
  if (fresh) { toast(`A phone joined. ${phoneCount()} connected.`); sfx.click(); pairState(); if (G.mode === 'ready') joinMidFlight(m.id); }
}
const livePhones = () => phoneOrder.filter(id => phones.get(id) && now() - phones.get(id).last < 3000);
const phoneCount = () => livePhones().length;
function pairState() {
  if (!canPair()) return;
  const n = phoneCount();
  const ps = $('pSeats'); if (ps && ps.dataset.n !== String(n)) ps.dataset.n = n, ps.innerHTML = PLAYER_NAMES.map((nm, i) => `<span class="seat${i < n ? ' on' : ''}" style="--c:${PLAYER_COLORS[i]}">${i < n ? nm : 'P' + (i + 1)}</span>`).join('');
  $('pState').textContent = !online() && !n ? 'No internet, so phones can\'t pair right now. Keyboard, mouse and gamepads still work.' : !room || !room.up ? 'Connecting to the pairing server…' : n ? `${n} phone${n > 1 ? 's' : ''} connected` : 'Ready for phones';
}
function buzz(ctl, ms) { if (room && ctl && ctl !== 'local' && !ctl.startsWith('pad')) room.send({ k: 'buzz', id: ctl, ms }); }
// Who flies: every connected phone, plus the keyboard / mouse / first gamepad if used lately or if no phone is here.
function activeSeats() {
  const s = [], ph = livePhones();
  if (!ph.length || now() - localUsedT < 60000 || (pads.get(0) && now() - pads.get(0).used < 60000)) s.push('local');
  for (const [i, p] of pads) if (i > 0 && now() - p.used < 60000) s.push('pad' + i);
  for (const id of ph) s.push(id);
  return s.slice(0, 4);
}
function inputFor(ctl) {
  if (ctl === 'local') return localInput();
  if (ctl.startsWith('pad')) { const p = pads.get(+ctl.slice(3)); return p ? { steer: p.steer, pitch: p.pitch, throw: p.throw, boost: p.boost, prop: p.prop } : { steer: 0, pitch: 0, throw: false, boost: 0 }; }
  const p = phones.get(ctl); if (!p || now() - p.last > 3000) return { steer: 0, pitch: 0, throw: false, boost: p ? p.boost : 0 };
  return { steer: p.steer, pitch: p.pitch, throw: p.throw, boost: p.boost, prop: p.prop };
}

/* ---------- flow ---------- */
const spotFor = sp => town && town.launchH > 0 ? Object.assign({}, sp, { h: Math.max(sp.h, Math.round(town.launchH * 10) / 10), onRoof: town.launchH >= sp.h }) : sp;
function newWorld(spot, seed) { const w = makeWorld(spot, seed, town); if (V.spotKey !== spot.id + '|' + spot.h + '|' + (town ? town.lat : '')) { V.setSpot(spot, town); V.spotKey = spot.id + '|' + spot.h + '|' + (town ? town.lat : ''); } else V.sync({ added: [], removed: [] }); clearWorldObjs(); V.clearPlanes(); V.resetCams(); return w; }
function clearWorldObjs() { for (const [id, o] of V.objs) { V.scene.remove(o); } V.objs.clear(); }
function startFlight(free = false) {
  unlock(); G.free = !!free;
  G.spot = spotFor(spotOf(S.spot)); G.world = newWorld(G.spot, ((Date.now() & 0xffff) + S.flights * 7) || 1); G.world.free = G.free;
  G.seats = activeSeats();
  G.planes = G.seats.map((ctl, i) => { const p = makePlane(i, S.plane, S.up, G.spot); p.ctl = ctl; p.boosts = inputFor(ctl).boost | 0; return p; });
  G.mode = 'ready'; G.time = 0; G.endT = 0; G.paused = false; G.flyT = 0; demo = null;
  hideAll(); $('hud').hidden = false; $('hint').hidden = false;
  $('hint').innerHTML = G.planes.length > 1
    ? 'Everyone: hold your throw button to wind up, let go to throw. Point your phone where you want to fly. Tap again in the air to puff. Circle inside an updraft to climb.'
    : 'Hold <b>Space</b>, the mouse or the phone\'s big button to wind up, let go to throw. Steer with the <b>arrows</b>, the mouse or by pointing the phone. Circle inside an updraft to climb.';
  if (G.free) $('hint').innerHTML = '<b>Free fly.</b> No scores and no crashes: explore your town as long as you like. Throw to start, hold <b>Prop</b> (Shift, right mouse button, or the phone\'s Prop button) to climb anywhere. Pause and pick Menu to stop.';
  hud();
}
function joinMidFlight(ctl) {
  if (G.mode !== 'ready' || G.seats.includes(ctl) || G.seats.length >= 4) return;
  if (G.planes.some(p => p.state !== 'hold')) return;
  G.seats.push(ctl); const p = makePlane(G.planes.length, S.plane, S.up, G.spot); p.ctl = ctl; p.boosts = inputFor(ctl).boost | 0; G.planes.push(p); hud();
}
function primary() {
  unlock();
  if (G.mode === 'title' || G.mode === 'results') startFlight(G.mode === 'results' && G.free);
  else if (G.mode === 'hangar') closeHangar();
  else if (G.paused) togglePause();
}
function togglePause() {
  if (G.mode !== 'fly' && G.mode !== 'ready') return;
  G.paused = !G.paused; if (G.paused) showPause(); else $('pause').hidden = true;
}
function showPause() { $('pause').hidden = false; }
function endFlight() {
  G.mode = 'results'; $('hint').hidden = true;
  const res = G.planes.map(p => ({ seat: p.seat, dist: p.dist, maxY: p.maxY, balloons: p.balloons, rides: p.rides, bestStreak: p.bestStreak, perfect: p.perfect, scraps: scrapsFor(p), climbed: p.climbed }));
  const total = res.reduce((a, r) => a + r.scraps, 0), team = res.reduce((a, r) => a + r.dist, 0);
  const best = Math.max(...res.map(r => r.dist)), old = S.best[G.spot.id] || 0, newBest = best > old + 0.5;
  const coop = res.length > 1 ? Math.round(total * 0.1 * (res.length - 1)) : 0;
  S.scraps += total + coop; S.flights++; S.total += team; if (newBest) S.best[G.spot.id] = best;
  save(S);
  G.results = { res, total, coop, team, best, newBest };
  // inside Game Night, tell the hub who flew farthest (phones only)
  if (!G.free) nightResult(ranksFrom(G.planes.filter(p => typeof p.ctl === 'string' && !/^(local|pad\d+)$/.test(p.ctl)).map(p => ({ id: p.ctl, score: p.dist }))));
  showResults();
  if (newBest) sfx.best(); else sfx.coin();
}

/* ---------- main loop ---------- */
const DT = 1 / 120; let acc = 0, last = now(), cellT = 0;
function frame() {
  const t = now(), dt = Math.min(0.1, (t - last) / 1000); last = t;
  readGamepads();
  if (!G.paused) { acc += dt; while (acc >= DT) { tick(DT); acc -= DT; } }
  render(G.paused ? 0 : dt);
  requestAnimationFrame(frame);
}
function tick(dt) {
  G.time += dt;
  if (G.mode === 'title' || G.mode === 'hangar') { demoTick(dt); return; }
  if (G.mode !== 'ready' && G.mode !== 'fly' && G.mode !== 'results') return;
  const ev = [];
  updateTeam(G.planes);
  if (G.journey) { journeyTick(dt); return; }
  for (const p of G.planes) {
    let inp = G.mode === 'results' ? { steer: 0, pitch: 0, throw: false, boost: p.boosts } : inputFor(p.ctl);
    if (p.state === 'hold' && G.mode === 'fly' && G.flyT > 15) inp = { steer: 0, pitch: 0.3, throw: p.charge < 0.5, boost: p.boosts };
    stepPlane(p, inp, G.world, dt, G.planes, ev);
  }
  if (G.mode === 'ready' && G.planes.some(p => p.state !== 'hold')) { G.mode = 'fly'; G.flyT = 0; $('hint').hidden = true; }
  if (G.mode === 'fly') {
    G.flyT += dt;
    if (G.planes.every(p => p.state === 'done')) { G.endT += dt; if (G.endT > 1.5) endFlight(); }
  }
  cellT += dt; if (cellT > 0.5) { cellT = 0; ensureAround(G.world, G.planes); moreTown(G.planes); }
  for (const e of ev) onEvent(e);
}
/* ---------- more real map as you fly past the edge of the town ---------- */
// one stretch at a time, nearest to a flying plane first, kept in the browser so the next flight is instant
let tileBusy = false;
function moreTown(planes) {
  if (!town || tileBusy || !planes.length) return;
  let next = null;
  for (const p of planes) { if (p.state === 'done') continue; const t = tilesNeeded(town, p.x, p.z)[0]; if (t && (!next || t.d < next.d)) next = t; }
  if (!next) return;
  const T = town, key = 'paperlift.tile2.' + T.lat.toFixed(5) + ',' + T.lon.toFixed(5) + '.' + next.key;
  T.tiles.set(next.key, 'loading'); tileBusy = true;
  getMap(key).then(cached => cached || (online() ? fetchTile(T, next.i, next.j).then(m => { putMap(key, m); return m; }) : Promise.reject(new Error('offline'))))
    .then(m => {
      if (town !== T) return;
      T.tiles.set(next.key, 'done');
      const piece = addWays(T, m.ways);
      if (G.world && G.world.town === T) addTownPiece(G.world, piece);
      V.addTownPiece(T, piece);
    })
    .catch(() => { T.tiles.set(next.key, 'failed'); setTimeout(() => { if (T.tiles.get(next.key) === 'failed') T.tiles.delete(next.key); }, 20000); })
    .finally(() => { tileBusy = false; });
}
function onEvent(e) {
  const p = G.planes[e.seat], ctl = p && p.ctl;
  if (e.t === 'pop') { V.popFx(e.x, e.y, e.z, e.color); V.shake(e.seat, 0.45); say(e.seat, G.planes.length > 1 ? '+1 puff for everyone' : '+1 puff'); sfx.pop(); buzz(ctl, 60); }
  else if (e.t === 'bonk') { V.shake(e.seat, 0.4); sfx.empty(); buzz(ctl, 40); }
  else if (e.t === 'kick') { V.shake(e.seat, 0.3); sfx.gust(); buzz(ctl, 35); }
  else if (e.t === 'ride') { say(e.seat, e.streak > 1 ? `Updraft chain x${e.streak}!` : 'Updraft! Circle to climb', e.streak > 2); sfx.ride(e.streak); buzz(ctl, e.streak > 1 ? 50 : 30); }
  else if (e.t === 'boost') { V.burst('puff', e.x, e.y, e.z, '#ffffff', 12); sfx.puff(); buzz(ctl, 40); }
  else if (e.t === 'empty') { sfx.empty(); say(e.seat, 'No puffs left. Pop a balloon!'); }
  else if (e.t === 'throw') { sfx.throw(e.perfect); if (e.perfect) say(e.seat, 'Perfect throw!', true); buzz(ctl, e.perfect ? 80 : 30); }
  else if (e.t === 'touch') { V.burst('dust', e.x, 0.3, e.z, G.spot.theme === 'sea' ? '#d8f1ff' : '#e9dcc0', 14); sfx.land(); buzz(ctl, 120); }
  else if (e.t === 'crash') { V.burst('pop', e.x, e.y, e.z, '#fffdf6', 30); V.shake(e.seat, 0.6); sfx.land(); buzz(ctl, 220); say(e.seat, 'Smack! You hit a building', true); p.sayLock = now(); }
  else if (e.t === 'land') { if (!(p.sayLock && now() - p.sayLock < 1500)) say(e.seat, `Landed: ${Math.round(p.dist)} m`, true); }
}

// title screen: a quiet demo flight behind the menu
let demo = null;
function demoTick(dt) {
  if (!demo || demo.p.state === 'done' || demo.t > 40) {
    const spot = spotFor(spotOf(S.spot)); demo = { spot, w: newWorld(spot, (Math.random() * 1e6) | 1), p: makePlane(0, S.plane, S.up, spot), t: 0 };
  }
  demo.t += dt;
  const ev = []; stepPlane(demo.p, autopilot(demo.p, demo.w, 1), demo.w, dt, [demo.p], ev);
  for (const e of ev) if (e.t === 'pop') V.popFx(e.x, e.y, e.z, e.color);
  if (((demo.t * 120) | 0) % 60 === 0) ensureAround(demo.w, [demo.p]);
}
/* ---------- road trips ---------- */
// The ground on a trip is OpenFreeMap vector tiles (OpenMapTiles schema, OpenStreetMap data): free, no key,
// no request limits. Far tiles give land, water and big roads; close tiles add every street and the buildings.
const FAR_Z = 12, FAR_REACH = 16000, NEAR_Z = 14, NEAR_REACH = 2800;
let tripT = 0, tripSave = 0, vtUrl = null, vtWorker = null, vtSeq = 0, vtBusy = 0;
const vtPend = new Map(), vtWant = new Set();
async function vtTemplate() {
  if (vtUrl) return vtUrl;
  const r = await fetch('https://tiles.openfreemap.org/planet'); const j = await r.json();
  if (!j || !Array.isArray(j.tiles) || !/^https:\/\/tiles\.openfreemap\.org\//.test(j.tiles[0])) throw new Error('map tiles unavailable');
  return (vtUrl = j.tiles[0]);
}
function vtWorkerGet() {
  if (vtWorker) return vtWorker;
  vtWorker = new Worker(new URL('./vtworker.js?v=1798907950', import.meta.url), { type: 'module' });
  vtWorker.onmessage = e => {
    const d = e.data, P = vtPend.get(d.id); if (!P) return; vtPend.delete(d.id); vtWant.delete(P.t.key);
    if (d.error || G.journey !== P.J) return;
    V.journeyVTile(P.t, P.J.anchor, d, P.near);
  };
  return vtWorker;
}
function vtLoad(J, t, near) {
  vtWant.add(t.key); vtBusy++;
  vtTemplate().then(u => fetch(u.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y))).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))
    .then(buf => {
      vtBusy--; if (G.journey !== J) { vtWant.delete(t.key); return; }
      const b = t.b, lat = (b.n + b.s) / 2, Wm = (b.e - b.w) * KX(lat), Hm = (b.n - b.s) * KZ;
      // keep the start town's own buildings: no map buildings on top of them
      const skip = null;
      const id = ++vtSeq; vtPend.set(id, { t, J, near }); vtWorkerGet().postMessage({ id, buf, Wm, Hm, near, skip }, [buf]);
    })
    .catch(() => { vtBusy--; setTimeout(() => vtWant.delete(t.key), 15000); });
}
function vtFeed(J, lead) {
  const ax = lead.x + Math.cos(lead.psi) * 900, az = lead.z + Math.sin(lead.psi) * 900;
  const near = tilesAround(J.anchor, ax, az, NEAR_REACH, NEAR_Z), far = tilesAround(J.anchor, lead.x + Math.cos(lead.psi) * 4000, lead.z + Math.sin(lead.psi) * 4000, FAR_REACH, FAR_Z);
  for (const [list, isNear] of [[near, true], [far, false]]) for (const t of list) {
    if (vtBusy >= 4 || vtPend.size > 8) return;
    if (V.journeyHas(t.key) || vtWant.has(t.key)) continue;
    // near the start the town's own streets and buildings are already there
    if (isNear && !J.moved) { const [x0, z0] = toLocal(J.anchor, t.b.n, t.b.w), [x1, z1] = toLocal(J.anchor, t.b.s, t.b.e); if (Math.hypot(Math.max(x0, Math.min(0, x1)), Math.max(z0, Math.min(0, z1))) < 950) continue; }
    vtLoad(J, t, isNear);
  }
}
// one driving route per trip from the FOSSGIS routing server (light use, one request)
async function fetchRoute(a, b) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${a.lon.toFixed(5)},${a.lat.toFixed(5)};${b.lon.toFixed(5)},${b.lat.toFixed(5)}?overview=full&geometries=geojson`, { signal: ctl.signal });
    const j = await r.json(); const c = j && j.routes && j.routes[0] && j.routes[0].geometry && j.routes[0].geometry.coordinates;
    return Array.isArray(c) && c.length > 1 ? prepRoute(c) : null;
  } catch (e) { return null; } finally { clearTimeout(tm); }
}
async function startTrip(resume = false) {
  unlock();
  const st = $('tripState');
  if (!town) { st.textContent = 'Load a start town above first.'; return; }
  if (!online()) { st.textContent = 'Road trips need internet for the map along the way. Free fly and towns you\'ve flown before work offline.'; return; }
  let dest, from = null, alt0 = null;
  try {
    if (resume && S.trip) { dest = S.trip.dest; from = S.trip.here; alt0 = S.trip.alt; $('tripHours').value = String(S.trip.hours); $('tripPlane').value = S.trip.big ? 'big' : 'paper'; }
    else { const q = $('tripTo').value.trim(); if (!q) { st.textContent = 'Type where you want to go.'; return; } st.textContent = 'Looking up ' + q + '…'; const g = await geocode(q); dest = { lat: g.lat, lon: g.lon, name: g.name }; }
  } catch (e) { st.textContent = e.message || "Couldn't find that place."; return; }
  const origin = { lat: town.lat - town.shift[1] / KZ, lon: town.lon + town.shift[0] / KX(town.lat) };
  const big = $('tripPlane').value === 'big', hours = +$('tripHours').value || 3;
  const start = from || origin;
  st.textContent = 'Finding the highways…';
  const route = await fetchRoute(start, dest), total = route ? route.length : distance(start, dest);
  startFlight(true);
  const wxPick = $('tripWx').value;
  S.tripPrefs = { to: $('tripTo').value, hours: $('tripHours').value, plane: $('tripPlane').value, wx: wxPick }; save(S);
  const J = { wxPick, wx: { cloud: 0, rain: 0, storm: 0 }, wxT: 0, wxGoal: null, dest, anchor: from ? { ...from } : origin, total, route, speed: cruiseSpeed(total, hours), hours, big, alt: alt0 || (big ? 600 : 60), arrived: false, circle: big ? 2200 : 450, tx: 0, tz: 0, startTown: town, moved: false, clock: new Date().getHours() + new Date().getMinutes() / 60 };
  // keep the screen awake for a long trip, where the browser allows it
  try { if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { J.lock = l; }).catch(() => {}); } catch (e) {}
  J.baseSpeed = J.speed; J.mul = 1; J.cam = 0; J.towns = []; J.elapsed = 0; V.tripCam(0);
  G.journey = J; G.world.drafts.length = 0; G.world.balloons.length = 0; G.world.added = []; clearWorldObjs();
  if (from) { V.dropTown(); J.moved = true; G.world.town = null; }
  V.journeyStart();
  const a0 = route ? routeAim(route, J.anchor, 400) : null, [ax, az] = a0 ? toLocal(J.anchor, a0.lat, a0.lon) : aimPoint(J.anchor, J.anchor, dest);
  for (const p of G.planes) { p.state = 'fly'; p.big = big; p.journey = true; p.hasProp = false; p.v = 14; p.psi = Math.atan2(az, ax); p.th = 0.15; if (from) p.y = J.alt; }
  G.mode = 'fly'; $('hint').innerHTML = `<b>Road trip to ${esc(dest.name)}.</b> Sit back. Steer or climb any time; let go and it heads back on course. Pause and pick Menu to stop; Continue trip picks up where you left off.`; $('hint').hidden = false; setTimeout(() => { if (G.journey === J) $('hint').hidden = true; }, 12000);
  st.textContent = route ? `${Math.round(total / 1000).toLocaleString()} km of road to ${dest.name}.` : `${Math.round(total / 1000).toLocaleString()} km to ${dest.name}, as the crow flies (the highway route didn't load).`;
  $('osm').innerHTML = 'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors · tiles <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · route FOSSGIS OSRM · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">fix the map</a>'; $('osm').hidden = false;
}
// camera views and speed while on a trip
const CAMS = ['Drifting', 'Behind', 'Side', 'Overhead', 'Nose'];
function tripCam() { const J = G.journey; J.cam = ((J.cam || 0) + 1) % CAMS.length; V.tripCam(J.cam); toast(CAMS[J.cam] + ' view'); sfx.click(); }
function tripSpeed(d) { const J = G.journey, steps = [0.25, 0.5, 1, 2, 4, 8]; let i = steps.indexOf(J.mul || 1); i = Math.max(0, Math.min(steps.length - 1, i + d)); J.mul = steps[i]; J.speed = J.baseSpeed * J.mul; toast(J.mul === 1 ? 'Normal speed' : `Speed x${J.mul}`); sfx.click(); }
function stopTrip() {
  const J = G.journey; if (!J) return; G.journey = null; vtPend.clear(); vtWant.clear(); $('osm').innerHTML = 'Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'; try { J.lock && J.lock.release(); } catch (e) {} V.journeyStop(); town = J.startTown; V.spotKey = '';
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function journeyTick(dt) {
  const J = G.journey, lead = G.planes[0]; if (!lead) return;
  for (const p of G.planes) stepJourney(p, inputFor(p.ctl), J, dt);
  tripT += dt; if (tripT < 0.5) return; tripT = 0;
  const here = toLatLon(J.anchor, lead.x, lead.z);
  const aim = J.route && !J.arrived ? routeAim(J.route, here, Math.max(300, Math.min(1500, J.speed * 5))) : null;
  const left = aim ? aim.left : distance(here, J.dest);
  J.left = left; J.here = here;
  // a slow day: an hour of sky every five minutes, starting from the time on your clock
  J.clock = (J.clock + 0.5 * 12 / 3600) % 24;
  const h = J.clock, day = h < 5 || h > 21 ? 0 : h < 7 ? (h - 5) / 2 : h > 19 ? (21 - h) / 2 : 1, dusk = Math.max(0, 1 - Math.abs(h - 6.3) / 1.2, 1 - Math.abs(h - 19.7) / 1.2);
  // weather drifts between clear, cloudy, rain and storms every several minutes (or stays as picked)
  const PRESET = { clear: { cloud: 0, rain: 0, storm: 0 }, cloudy: { cloud: 0.55, rain: 0, storm: 0 }, rain: { cloud: 0.8, rain: 0.75, storm: 0 }, storm: { cloud: 1, rain: 1, storm: 1 } };
  J.wxT -= 0.5;
  if (!J.wxGoal || (J.wxPick === 'auto' && J.wxT <= 0)) {
    const r = Math.random(), k = J.wxPick !== 'auto' ? J.wxPick : r < 0.35 ? 'clear' : r < 0.6 ? 'cloudy' : r < 0.88 ? 'rain' : 'storm';
    J.wxGoal = PRESET[k]; J.wxT = 360 + Math.random() * 480; if (!J.wxStarted) { J.wxStarted = true; Object.assign(J.wx, J.wxGoal); }
  }
  for (const k of ['cloud', 'rain', 'storm']) J.wx[k] += (J.wxGoal[k] - J.wx[k]) * 0.5 / 75;
  V.setWeather(J.wx.cloud, J.wx.rain, J.wx.storm);
  if (J.wx.storm > 0.5 && Math.random() < 0.5 / 14) { V.lightning(); const far = Math.random(); setTimeout(() => thunder(far), 600 + far * 3500); }
  V.setDaylight(day, dusk);
  // move the anchor along with you so the numbers stay small
  if (!J.arrived && Math.hypot(lead.x, lead.z) > 5000) {
    const dx = lead.x, dz = lead.z; J.anchor = here;
    for (const p of G.planes) { p.x -= dx; p.z -= dz; }
    V.journeyAnchor(J.anchor, dx, dz);
    if (!J.moved) { J.moved = true; V.dropTown(); G.world.town = null; }
  }
  if (!J.arrived) { const [ax, az] = aim ? toLocal(J.anchor, aim.lat, aim.lon) : aimPoint(J.anchor, here, J.dest); J.tx = ax; J.tz = az; }
  // the map under you: nearest tiles first, a few at a time, and the ones far behind let go
  vtFeed(J, lead); J.over = V.nearestPlace(lead.x, lead.z, 5000); J.elapsed = (J.elapsed || 0) + 0.5;
  // a quiet hello to each new town along the way
  if (J.over && !J.towns.includes(J.over)) { J.towns.push(J.over); if (J.elapsed - (J.hiT || -99) > 25) { J.hiT = J.elapsed; say(0, J.over); } }
  V.journeyDropFar(J.anchor, lead.x, lead.z, FAR_REACH + 8000, NEAR_REACH + 2500);
  // arriving: slow down, circle the town and raise its real buildings
  if (!J.arrived && left < (J.big ? 4000 : 1500)) arrive(J);
  tripSave += 0.5; if (tripSave > 20 && !J.arrived) { tripSave = 0; S.trip = { dest: J.dest, here, alt: J.alt, hours: J.hours, big: J.big }; save(S); }
}
function arrive(J) {
  J.arrived = true; say(0, `Welcome to ${J.dest.name.split(',')[0]}!`, true); sfx.best(); S.trip = null; save(S);
  const h = Math.floor(J.elapsed / 3600), m = Math.round(J.elapsed % 3600 / 60);
  $('tcTitle').textContent = `You made it to ${J.dest.name.split(',')[0]}!`;
  $('tcBody').textContent = `${Math.round(J.total / 1000).toLocaleString()} km in ${h ? h + ' h ' : ''}${m} min, over ${J.towns.length} town${J.towns.length === 1 ? '' : 's'}${J.towns.length ? ', from ' + J.towns[0] + ' to ' + J.towns[J.towns.length - 1] : ''}.`;
  $('tripCard').hidden = false;
  const [cx, cz] = toLocal(J.anchor, J.dest.lat, J.dest.lon); J.tx = cx; J.tz = cz; J.alt = Math.max(J.alt, J.big ? 400 : 90);
}
// rain on the window: drops land on the glass, sit a moment, then run down
const wet = $('wet'), wg = wet.getContext('2d'), drops = []; let wetOn = false;
function wetFrame(dt, rn) {
  wetOn = rn > 0.01 || drops.length > 0; wet.style.opacity = rn > 0.05 ? 1 : 0;
  if (wet.width !== W || wet.height !== H) { wet.width = W; wet.height = H; }
  if (Math.random() < rn * dt * 22) drops.push({ x: Math.random() * W, y: Math.random() * H, r: 2 + Math.random() * 5 * (0.5 + rn), t: 0, run: Math.random() < 0.35, v: 0, trail: [] });
  wg.clearRect(0, 0, W, H);
  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i]; d.t += dt;
    if (d.run && d.t > 0.6) { d.v = Math.min(220, d.v + 180 * dt); d.y += d.v * dt; d.x += Math.sin(d.t * 3 + d.r) * 8 * dt; d.trail.push([d.x, d.y]); if (d.trail.length > 18) d.trail.shift(); }
    const life = d.run ? 4 : 2.5 + d.r * 0.3; if (d.t > life || d.y > H + 10) { drops.splice(i, 1); continue; }
    const a = Math.min(1, (life - d.t) / 0.8) * 0.55;
    if (d.trail.length > 1) { wg.strokeStyle = `rgba(210,225,240,${a * 0.35})`; wg.lineWidth = d.r * 0.5; wg.beginPath(); wg.moveTo(d.trail[0][0], d.trail[0][1]); for (const [x, y] of d.trail) wg.lineTo(x, y); wg.stroke(); }
    const gr = wg.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.3, 0, d.x, d.y, d.r);
    gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.6, `rgba(200,215,232,${a * 0.35})`); gr.addColorStop(1, `rgba(60,70,90,${a * 0.5})`);
    wg.fillStyle = gr; wg.beginPath(); wg.ellipse(d.x, d.y, d.r * 0.9, d.r, 0, 0, 7); wg.fill();
  }
  if (drops.length > 260) drops.splice(0, drops.length - 260);
}
function render(dt) {
  const flying = G.mode === 'title' || G.mode === 'hangar' ? (demo ? [demo.p] : []) : G.planes;
  const world = G.mode === 'title' || G.mode === 'hangar' ? (demo && demo.w) : G.world;
  if (!world || !flying.length) return;
  V.sync(world);
  if (G.journey) { V.journeyFrame(flying, dt, G.time); weatherSound(G.journey.wx.rain, G.journey.wx.storm, dt); wetFrame(dt, G.journey.wx.rain); } else if (wetOn) { weatherSound(0, 0, dt); wetFrame(dt, 0); }
  V.update(flying, G.time, dt, G.mode === 'title' || G.mode === 'hangar' ? 0 : (S.best[G.spot.id] || 0));
  G.views = V.render(flying, W, H);
  if (G.mode === 'ready' || G.mode === 'fly') {
    const live = G.planes.filter(p => p.state === 'fly');
    ambience(live.length ? Math.min(G.journey ? 14 : 99, Math.max(...live.map(p => p.v))) : 0, live.length ? Math.max(...live.map(p => p.inLift)) : 0, dt, live.some(p => p.propOn));
    hud();
  } else ambience(0, 0, dt);
}

/* ---------- HUD and screens ---------- */
let hudKey = '';
const sayT = [0, 0, 0, 0], sayTxt = ['', '', '', ''], sayBig = [false, false, false, false];
function say(seat, text, big = false) { sayTxt[seat] = text; sayT[seat] = now(); sayBig[seat] = big; }
function arrowTo(p) {
  // a little arrow toward the nearest updraft ahead, so you can hunt the next one
  let best = null, bd = 1e9;
  for (const d of G.world.drafts) { const dist = Math.hypot(d.x - p.x, d.z - p.z); if (dist < bd && dist > d.r && p.y < d.top + 6) { bd = dist; best = d; } }
  if (!best || bd > 220) return '';
  const ang = Math.atan2(best.z - p.z, best.x - p.x) - p.psi, deg = ((ang * 180 / Math.PI) % 360 + 540) % 360 - 180;
  return `<span class="arrow" style="transform:rotate(${deg.toFixed(0)}deg)">➤</span><span class="small">${Math.round(bd)} m</span>`;
}
function hud() {
  if (G.mode !== 'ready' && G.mode !== 'fly') { $('hud').hidden = true; return; }
  const multi = G.planes.length > 1;
  const html = G.planes.map((p, i) => {
    const v = G.views[i] || [0, 0, W, H], col = PLAYER_COLORS[p.seat];
    const dots = G.free ? 'free fly' : '●'.repeat(Math.max(0, p.puffs)) + '○'.repeat(Math.max(0, p.st.puffs - p.puffs));
    const prop = p.st.propMax && !G.free ? `<span class="prop" title="Propeller wind"><i style="width:${Math.round(p.wind / p.st.propMax * 100)}%"></i></span>` : '';
    const msg = now() - sayT[i] < 1800 ? `<div class="say${sayBig[i] ? ' big' : ''}">${sayTxt[i]}</div>` : '';
    const lift = p.state === 'fly' && p.inLift > 0.6 ? `<span class="streak">rising ${p.inLift.toFixed(1)} m/s</span>` : '';
    const power = p.state === 'hold' && p.held ? `<div class="power"><i style="width:${Math.round(p.power * 100)}%;background:${p.power > 0.88 ? '#ffe14d' : p.power > 0.6 ? '#7ee081' : '#fff'}"></i></div>` : '';
    if (G.journey) {
      const J = G.journey, km = J.left != null ? J.left / 1000 : J.total / 1000, secs = J.arrived ? 0 : km * 1000 / Math.max(10, p.v);
      const eta = J.arrived ? 'you made it' : secs > 3600 ? `about ${Math.floor(secs / 3600)} h ${Math.floor(secs % 3600 / 60)} min left` : `about ${Math.max(1, Math.round(secs / 60))} min left`;
      const prog = Math.max(0, Math.min(1, 1 - km * 1000 / J.total));
      return `<div class="view" style="left:${v[0]}px;top:${H - v[1] - v[3]}px;width:${v[2]}px;height:${v[3]}px;--c:${col}"><div class="chip"><b>${esc(J.dest.name.split(',')[0])}</b><span>${Math.round(km).toLocaleString()} km, ${eta}</span><span>height ${Math.round(p.y)} m</span>${J.over ? `<span>over ${esc(J.over)}</span>` : ''}${J.mul && J.mul !== 1 ? `<span class="streak">x${J.mul}</span>` : ''}<span class="prop"><i style="width:${Math.round(prog * 100)}%;background:#5fb4f2"></i></span></div>${msg}</div>`;
    }
    return `<div class="view" style="left:${v[0]}px;top:${H - v[1] - v[3]}px;width:${v[2]}px;height:${v[3]}px;--c:${col}">
      <div class="chip"><b>${multi ? `P${p.seat + 1} ` : ''}${Math.round(p.dist)} m</b><span>height ${Math.round(p.y)} m</span><span class="puffs">${dots}</span>${prop}${p.propOn ? '<span class="streak">prop</span>' : ''}${lift}${p.streak > 1 && p.leftT < 5 ? `<span class="streak">chain x${p.streak}</span>` : ''}${p.drafting ? '<span class="streak">slipstream</span>' : ''}${p.state === 'fly' ? arrowTo(p) : ''}</div>
      ${msg}${power}</div>`;
  }).join('') + (multi ? `<div class="chip team">Team ${Math.round(G.planes.reduce((a, p) => a + p.dist, 0))} m</div>` : '');
  if (html !== hudKey) { $('hud').innerHTML = html; hudKey = html; }
  $('hud').hidden = false;
}
let toastT = null;
function toast(msg) { const el = $('toast'); el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => el.hidden = true, 2600); }
function hideAll() { for (const id of ['title', 'hangar', 'results', 'pause']) $(id).hidden = true; }
function showTitle() {
  stopTrip(); $('tripCard').hidden = true;
  if (S.tripPrefs && !showTitle.done) { showTitle.done = true; const t = S.tripPrefs; if (t.to) $('tripTo').value = t.to; if (t.hours) $('tripHours').value = t.hours; if (t.plane) $('tripPlane').value = t.plane; if (t.wx) $('tripWx').value = t.wx; }
  $('tripResume').hidden = !S.trip; if (S.trip) $('tripResume').textContent = 'Continue to ' + String(S.trip.dest.name).split(',')[0];
  G.mode = 'title'; hideAll(); $('title').hidden = false; $('hud').hidden = true; $('hint').hidden = true;
  townUI();
  const sp = spotOf(S.spot), pl = PLANES.find(p => p.id === S.plane);
  $('tSel').textContent = `${pl.name} from the ${sp.name}`;
  $('tScraps').textContent = S.scraps;
  $('tBest').textContent = S.best[sp.id] ? `Best here: ${Math.round(S.best[sp.id])} m` : 'No flights from here yet';
}
function showResults() {
  hideAll(); $('results').hidden = false; $('hud').hidden = true;
  const R = G.results, multi = R.res.length > 1;
  const rows = multi ? [...R.res].sort((a, b) => b.dist - a.dist) : R.res, top = rows[0];
  if (multi && !R.counted) { R.counted = true; G.wins[top.seat] = (G.wins[top.seat] || 0) + 1; }
  $('rTitle').textContent = multi ? `${PLAYER_NAMES[top.seat]} flew farthest: ${Math.round(top.dist)} m!` : R.newBest ? `New best: ${Math.round(R.best)} m!` : `${Math.round(R.best)} m`;
  $('rSub').textContent = multi ? `Team flight ${Math.round(R.team)} m${R.newBest ? ', and a new best for this spot' : ''}. Wins tonight: ${rows.map(r => r.seat).sort((a, b) => a - b).map(i => `${PLAYER_NAMES[i]} ${G.wins[i] || 0}`).join(' · ')}` : '';
  $('rSub').hidden = !multi;
  $('rRows').innerHTML = rows.map((r, i) => `<div class="rrow${multi && i === 0 ? ' win' : ''}" style="--c:${PLAYER_COLORS[r.seat]}"><b>${multi ? `${i === 0 ? '<span class="crown">♛</span> ' : ''}${PLAYER_NAMES[r.seat]}` : 'Your flight'}</b><span>${Math.round(r.dist)} m</span><span>top ${Math.round(r.maxY)} m</span><span>${r.rides} updraft${r.rides === 1 ? '' : 's'}${r.bestStreak > 1 ? `, chain x${r.bestStreak}` : ''}</span><span>${r.balloons} balloon${r.balloons === 1 ? '' : 's'}</span><span class="sc">+${r.scraps}</span></div>`).join('');
  $('rTotal').textContent = `+${R.total + R.coop} scraps${R.coop ? ` (includes ${R.coop} co-op bonus)` : ''}. You have ${S.scraps}.`;
  $('rNext').textContent = nextGoal();
}
function nextGoal() {
  const items = [...PLANES.filter(p => !S.planes.includes(p.id)).map(p => ({ n: p.name, c: p.cost })), ...SPOTS.filter(s => !S.spots.includes(s.id)).map(s => ({ n: s.name, c: s.cost })),
    ...UPGRADES.filter(u => (S.up[u.id] | 0) < u.costs.length).map(u => ({ n: u.name, c: u.costs[S.up[u.id] | 0] }))].sort((a, b) => a.c - b.c);
  const can = items.filter(i => i.c <= S.scraps);
  if (can.length) return `You can buy ${can.length === 1 ? can[0].n : `${can.length} things`} in the hangar now.`;
  return items.length ? `${items[0].c - S.scraps} more scraps for ${items[0].n}.` : 'You own everything. Go for distance!';
}

/* ---------- hangar ---------- */
let tab = 'planes';
function openHangar() { unlock(); G.mode = 'hangar'; hideAll(); $('hangar').hidden = false; renderHangar(); }
function closeHangar() { sfx.click(); showTitle(); }
function stat(label, v, max) { return `<div class="stat"><span>${label}</span><i><u style="width:${Math.round(clamp(v / max, 0.05, 1) * 100)}%"></u></i></div>`; }
function renderHangar() {
  $('hScraps').textContent = S.scraps;
  for (const b of document.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === tab);
  let html = '';
  if (tab === 'planes') html = PLANES.map(p => {
    const own = S.planes.includes(p.id), sel = S.plane === p.id, st = planeStats(p.id, S.up);
    return `<div class="card ${sel ? 'sel' : ''}"><canvas class="pic" data-plane="${p.id}" width="220" height="110"></canvas><h3>${p.name}</h3><p>${p.blurb}</p>
      ${stat('Glide', st.ld, 12)}${stat('Speed', st.trim, 16)}${stat('Updraft grip', st.grip, 2.4)}${stat('Puffs', st.puffs, 7)}
      ${sel ? '<button disabled>Flying this</button>' : own ? `<button data-pick-plane="${p.id}">Fly this</button>` : `<button data-buy-plane="${p.id}" ${S.scraps < p.cost ? 'disabled' : ''}>Buy for ${p.cost}</button>`}</div>`;
  }).join('');
  if (tab === 'spots') html = SPOTS.map(s => {
    const own = S.spots.includes(s.id), sel = S.spot === s.id;
    return `<div class="card ${sel ? 'sel' : ''}"><div class="spotpic th-${s.theme}"><b>${s.h} m up</b></div><h3>${s.name}</h3><p>${s.blurb}</p><p class="small">Best: ${S.best[s.id] ? Math.round(S.best[s.id]) + ' m' : 'none yet'}</p>
      ${sel ? '<button disabled>Launching here</button>' : own ? `<button data-pick-spot="${s.id}">Launch here</button>` : `<button data-buy-spot="${s.id}" ${S.scraps < s.cost ? 'disabled' : ''}>Unlock for ${s.cost}</button>`}</div>`;
  }).join('');
  if (tab === 'upgrades') html = UPGRADES.map(u => {
    const lv = S.up[u.id] | 0, max = u.costs.length, c = u.costs[lv];
    return `<div class="card"><h3>${u.name}</h3><p>${u.blurb}</p><p class="lvl">${'■'.repeat(lv)}${'□'.repeat(max - lv)} level ${lv} of ${max}</p>
      ${lv >= max ? '<button disabled>Maxed</button>' : `<button data-buy-up="${u.id}" ${S.scraps < c ? 'disabled' : ''}>Upgrade for ${c}</button>`}</div>`;
  }).join('');
  $('hList').innerHTML = html;
  for (const c of document.querySelectorAll('canvas[data-plane]')) { const g = c.getContext('2d'); if (!g) continue; g.clearRect(0, 0, c.width, c.height); drawPlaneShape(g, 110, 58, 150, -0.12, PLANES.find(p => p.id === c.dataset.plane), '#ff6b5e'); }
}
$('hangar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tab) { tab = b.dataset.tab; sfx.click(); renderHangar(); return; }
  const buy = (cost, fn) => { if (S.scraps < cost) return; S.scraps -= cost; fn(); save(S); sfx.buy(); renderHangar(); };
  if (b.dataset.buyPlane) { const p = PLANES.find(x => x.id === b.dataset.buyPlane); buy(p.cost, () => { S.planes.push(p.id); S.plane = p.id; demo = null; }); }
  if (b.dataset.pickPlane) { S.plane = b.dataset.pickPlane; save(S); sfx.click(); renderHangar(); demo = null; }
  if (b.dataset.buySpot) { const s = SPOTS.find(x => x.id === b.dataset.buySpot); buy(s.cost, () => { S.spots.push(s.id); S.spot = s.id; demo = null; }); }
  if (b.dataset.pickSpot) { S.spot = b.dataset.pickSpot; save(S); sfx.click(); renderHangar(); demo = null; }
  if (b.dataset.buyUp) { const u = UPGRADES.find(x => x.id === b.dataset.buyUp); buy(u.costs[S.up[u.id] | 0], () => { S.up[u.id] = (S.up[u.id] | 0) + 1; demo = null; }); }
  if (b.id === 'hBack') closeHangar();
});

/* ---------- buttons ---------- */
$('bFly').onclick = () => { sfx.click(); startFlight(); };
$('bFree').onclick = () => { sfx.click(); startFlight(true); };
$('tripGo').onclick = () => { sfx.click(); startTrip(false); };
$('tcStay').onclick = () => { $('tripCard').hidden = true; };
$('tcMenu').onclick = () => { $('tripCard').hidden = true; showTitle(); };
$('tripResume').onclick = () => { sfx.click(); startTrip(true); };
$('tripTo').addEventListener('keydown', e => { e.stopPropagation(); if (e.code === 'Enter') startTrip(false); });
$('bHangar').onclick = () => { sfx.click(); openHangar(); };
$('rAgain').onclick = () => { sfx.click(); startFlight(); };
$('rHangar').onclick = () => { sfx.click(); openHangar(); };
$('rTitle2').onclick = () => { sfx.click(); showTitle(); };
$('pResume').onclick = () => togglePause();
$('pQuit').onclick = () => { G.paused = false; stopTrip(); showTitle(); };
$('bMusic').onclick = () => { S.music = !S.music; setMusic(S.music); save(S); $('bMusic').textContent = 'Music: ' + (S.music ? 'on' : 'off'); };
$('bSfx').onclick = () => { S.sfx = !S.sfx; setSfx(S.sfx); save(S); $('bSfx').textContent = 'Sound: ' + (S.sfx ? 'on' : 'off'); };
$('bMusic').textContent = 'Music: ' + (S.music ? 'on' : 'off'); $('bSfx').textContent = 'Sound: ' + (S.sfx ? 'on' : 'off');
let resetT = 0;
$('bReset').onclick = () => {
  if (now() - resetT > 4000) { resetT = now(); $('bReset').textContent = 'Tap again to start over'; setTimeout(() => $('bReset').textContent = 'Start over', 4000); return; }
  resetT = 0; $('bReset').textContent = 'Start over';
  S = Object.assign(load(), { scraps: 0, planes: ['dart'], plane: 'dart', spots: ['yard'], spot: 'yard', up: {}, best: {}, flights: 0, total: 0 }); save(S); demo = null; showTitle();
};

/* ---------- real towns from map data ---------- */
let town = null, townBusy = false;
// towns and stretches saved by older versions of the game lack names and building types: clear them out
try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && (k.startsWith('paperlift.town.') || k.startsWith('paperlift.tile.'))) localStorage.removeItem(k); } } catch (e) {}
function townUI(msg) {
  $('townState').textContent = msg || (town ? `Flying over ${S.town.name}. Map data © OpenStreetMap contributors.` : 'Type a town or address, and its real buildings and streets rise up around your launch spot.');
  $('townClear').hidden = !town; $('osm').hidden = !town;
  if (S.town && !$('townName').value) $('townName').value = S.town.q || '';
}
const norm = v => String(v || '').trim().toLowerCase();
// towns flown lately, newest first; the home town always stays. Their map data is kept for offline flying.
function knownTown(q) { const n = norm(q); return (S.recent || []).find(t => norm(t.q) === n || norm(t.name) === n || norm(t.name).split(',')[0] === n) || null; }
function remember(t) {
  const same = x => Math.abs(x.lat - t.lat) < 1e-4 && Math.abs(x.lon - t.lon) < 1e-4;
  const home = norm(t.q) === norm(HOME_TOWN) || (S.recent || []).some(x => x.home && same(x));
  const rest = (S.recent || []).filter(x => !same(x));
  const homes = rest.filter(x => x.home).slice(0, 1), others = rest.filter(x => !x.home);
  S.recent = [{ q: t.q, name: t.name, lat: t.lat, lon: t.lon, home }, ...homes, ...others].slice(0, 9);
  save(S); prune(S.recent); recentUI();
}
function recentUI() {
  const box = $('townRecent'); if (!box) return;
  const list = (S.recent || []).filter(t => !S.town || Math.abs(t.lat - S.town.lat) > 1e-4 || Math.abs(t.lon - S.town.lon) > 1e-4).slice(0, 5);
  box.replaceChildren(...list.map(t => { const b = document.createElement('button'); b.className = 'q tiny'; b.textContent = String(t.name).split(',')[0]; b.title = 'Fly over ' + t.name; b.onclick = () => { $('townName').value = t.q; loadTown(t.q); }; return b; }));
  box.hidden = !list.length;
}
function offlineTowns() { const names = (S.recent || []).map(t => String(t.name).split(',')[0]); return names.length ? `You're offline. Towns you've flown before still load: ${names.slice(0, 4).join(', ')}.` : "You're offline. Real towns need internet the first time; after that they load anywhere."; }
async function loadTown(q) {
  if (townBusy) return; townBusy = true; $('townLoad').disabled = true;
  try {
    townUI('Looking up ' + q + '…');
    let g = knownTown(q);
    if (!g) { if (!online()) throw new Error(offlineTowns()); g = await geocode(q); }
    let map = await getMap(cacheKey(g.lat, g.lon));
    if (!map) {
      if (!online()) throw new Error(offlineTowns());
      townUI(`Found ${g.name}. Loading its buildings and streets…`); map = await fetchTown(g.lat, g.lon); await putMap(cacheKey(g.lat, g.lon), map);
    }
    town = shapeTown(map); S.town = { q, name: g.name, lat: g.lat, lon: g.lon }; S.townOff = false; remember(S.town); demo = null; V.spotKey = '';
    townUI(`Loaded ${town.buildings.length} buildings in ${g.name}. Map data © OpenStreetMap contributors.`); sfx.buy();
  } catch (e) { const m = String(e && e.message || e); townUI(!online() ? offlineTowns() : m.includes('fetch') ? "Couldn't reach the map servers. Real towns load on the GitHub Pages version of the game." : (m || 'Something went wrong loading that town.')); }
  townBusy = false; $('townLoad').disabled = false;
}
$('townLoad').onclick = () => { const q = $('townName').value.trim(); if (q) loadTown(q); };
$('townName').addEventListener('keydown', e => { e.stopPropagation(); if (e.code === 'Enter') { const q = $('townName').value.trim(); if (q) loadTown(q); } });
$('townClear').onclick = () => { town = null; S.town = null; S.townOff = true; save(S); demo = null; V.spotKey = ''; townUI(); recentUI(); };
// the home town of the game: Mount Prospect, Illinois, unless the player picked another town or the made-up world
const HOME_TOWN = 'Mount Prospect, Illinois';
(async () => {
  await moveOld();
  if (S.town) {
    const m = await getMap(cacheKey(S.town.lat, S.town.lon));
    if (m) { if (!town) { town = shapeTown(m); demo = null; V.spotKey = ''; } remember(S.town); if (G.mode === 'title') townUI(); }
    else loadTown(S.town.q || S.town.name);
  } else if (!S.townOff && canPair()) loadTown(HOME_TOWN);
  recentUI();
})();
addEventListener('online', () => { pairState(); if (G.mode === 'title') townUI(); });
addEventListener('offline', () => { pairState(); if (G.mode === 'title' && !town) townUI(offlineTowns()); });

window.__paperLift = { G, S: () => S, town: () => town, loadTown, startFlight, primary, openHangar, closeHangar, showTitle, inputFor, V, liftAt };
setupPairing();
showTitle();
requestAnimationFrame(frame);
