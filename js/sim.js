// Flight model and world for Paper Lift, in 3D. Pure logic: no drawing, no DOM, so it runs in tests.
// Meters and seconds, y is up. The launch spot's edge is the origin and you throw along +x.
// Heading psi turns from +x toward +z (to the right as you look forward).
import { planeStats } from './data.js?v=1798518886';
import { hitBuilding, townDrafts } from './town.js?v=1798518886';

export const G = 6.4;            // arcade gravity: floatier than real, still reads as falling
export const CEIL = 300;         // updrafts fade out above this height
export const CELL = 70;          // the world is made in square cells as you fly into them
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const cellSeed = (seed, i, j) => (((seed * 73856093) ^ (i * 19349663) ^ (j * 83492791)) >>> 0) || 7;
const BALLOON_COLORS = ['#ff5d73', '#ffb627', '#3ec1ff', '#7bd389', '#c78bff', '#ff8fd1'];

/* ---------- world ---------- */
// town: an optional real town from town.js (shapeTown). Its buildings stand in the middle of the world,
// its parking lots, big roofs and parks make the updrafts there, and the made-up world carries on around it.
export function makeWorld(spot, seed = 1, town = null) {
  const w = { spot, seed, town, cells: new Map(), drafts: [], balloons: [], props: [], id: 0, added: [], removed: [] };
  const r = rng(seed * 2654435761);
  if (town) addTownPiece(w, town, r);
  // a first updraft straight ahead, so every first flight can find one
  if (!town || !w.drafts.some(d => d.x > 15 && d.x < 70 && Math.abs(d.z) < 30)) addDraft(w, 'start', 32 + r() * 10, (r() < 0.5 ? -1 : 1) * (11 + r() * 8), r, 1.1); // off to one side: steer to it
  ensureCells(w, 0, 0);
  return w;
}

function addDraft(w, cell, x, z, r, boost = 1, kind = null) {
  const s = w.spot, dist = Math.hypot(x, z), fade = Math.max(0.35, 1 - dist / 1300);
  const d = { id: w.id++, x, z, r: 8 + r() * 6, base: 0, top: (14 + r() * 20) * s.top + s.h * 0.55, str: (2.4 + r() * 2.0) * s.lift * fade * boost,
    kind: kind || s.kinds[(r() * s.kinds.length) | 0], phase: r() * 6.28, cell };
  w.drafts.push(d); w.added.push(d);
  if (r() < 0.75 * s.balloons) addBalloon(w, cell, x + (r() - 0.5) * d.r, d.top - 2 - r() * 6, z + (r() - 0.5) * d.r, r);
  return d;
}
function addBalloon(w, cell, x, y, z, r) {
  const b = { id: w.id++, x, y: Math.max(3, y), z, r: 1.4, color: BALLOON_COLORS[(r() * BALLOON_COLORS.length) | 0], popped: false, bob: r() * 6.28, cell };
  w.balloons.push(b); w.added.push(b);
}

// Make the cells around a point, and forget far ones so memory stays small on long flights.
export function ensureCells(w, x, z, reach = 3) {
  const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), s = w.spot;
  for (let i = ci - reach; i <= ci + reach; i++) for (let j = cj - reach; j <= cj + reach; j++) {
    const key = i + ',' + j; if (w.cells.has(key)) continue;
    const r = rng(cellSeed(w.seed, i, j)), cell = { key, i, j };
    w.cells.set(key, cell);
    const cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL, dist = Math.hypot(cx, cz);
    // over a real town the map supplies the scenery and most updrafts, so made-up ones stay few and only beyond the first circle
    if (w.town && Math.hypot(cx - w.town.center[0], cz - w.town.center[1]) < w.town.radius + CELL * 0.3) continue;
    if (!w.town) { const np = 2 + ((r() * 4) | 0); for (let k = 0; k < np; k++) w.props.push({ id: w.id++, cell: key, x: (i + r()) * CELL, z: (j + r()) * CELL, h: r(), rot: r() * 6.28 }); }
    if (cx < -CELL * 0.5) continue; // no updrafts behind the launch spot
    // updrafts thin out the farther you get, so every flight has an end
    const p = clamp(0.85 - dist / 1300, 0.25, 0.85) * (s.density || 1) * (w.town ? 0.5 : 1);
    const n = r() < p ? (r() < 0.25 * (s.density || 1) ? 2 : 1) : 0;
    for (let k = 0; k < n; k++) addDraft(w, key, (i + 0.15 + r() * 0.7) * CELL, (j + 0.15 + r() * 0.7) * CELL, r);
    // a short line of balloons, to steer through
    if (r() < 0.45 * s.balloons) { const bx = (i + 0.2 + r() * 0.6) * CELL, bz = (j + 0.2 + r() * 0.6) * CELL, by = 4 + r() * (8 + s.h * 0.5), a = r() * 6.28, m = 2 + ((r() * 3) | 0);
      for (let k = 0; k < m; k++) addBalloon(w, key, bx + Math.cos(a) * k * 4, by - k * 0.6, bz + Math.sin(a) * k * 4, r); }
  }
  // drop cells far away
  for (const [key, c] of w.cells) {
    if (Math.abs(c.i - ci) > reach + 2 || Math.abs(c.j - cj) > reach + 2) {
      w.cells.delete(key);
      for (const arr of [w.drafts, w.balloons, w.props]) for (let k = arr.length - 1; k >= 0; k--) if (arr[k].cell === key) { w.removed.push(arr[k]); arr.splice(k, 1); }
    }
  }
}
// Updrafts and balloons for a piece of real town: the first town, or a stretch loaded later as you fly.
export function addTownPiece(w, piece, r = w.r || (w.r = rng(w.seed * 31 + 7))) {
  for (const t of townDrafts(piece, r, w.drafts)) { const d = addDraft(w, 'town', t.x, t.z, r, t.boost, t.kind); d.r = t.r; d.base = t.base; d.top += t.base * 0.9; }
  // balloons over the streets, at rooftop height and a bit above
  for (const rd of piece.roads) { if (r() > 0.18 || rd.pts.length < 2) continue; const k = (r() * (rd.pts.length - 1)) | 0, [x0, z0] = rd.pts[k], [x1, z1] = rd.pts[k + 1]; addBalloon(w, 'town', (x0 + x1) / 2, 5 + r() * (6 + w.spot.h * 0.4), (z0 + z1) / 2, r); }
}
// with several planes, keep the cells around each of them
export function ensureAround(w, planes) {
  for (const p of planes) ensureCells(w, p.x, p.z);
}

// Upward air speed (m/s) at a point, before the plane's grip.
export function liftAt(w, x, y, z) {
  let up = 0;
  for (const d of w.drafts) {
    const dx = x - d.x, dz = z - d.z; if (Math.abs(dx) > d.r || Math.abs(dz) > d.r) continue;
    const rr = (dx * dx + dz * dz) / (d.r * d.r); if (rr >= 1 || y < d.base - 1) continue;
    const vert = y <= d.top ? 1 : Math.max(0, 1 - (y - d.top) / 10);
    // a hard-edged column: nearly full push across its core, falling off fast only at the rim
    const core = rr < 0.72 ? 1 : (1 - rr) / 0.28;
    up += d.str * 1.12 * core * core * (2 - core) * vert;
  }
  if (y > CEIL) up *= Math.max(0, 1 - (y - CEIL) / 40);
  return up;
}
export function draftAt(w, x, y, z) {
  for (const d of w.drafts) { const dx = x - d.x, dz = z - d.z; if (dx * dx + dz * dz < d.r * d.r && y < d.top + 10 && y > d.base - 1) return d; }
  return null;
}

/* ---------- planes ---------- */
export function makePlane(seat, planeId, upgrades, spot) {
  const st = planeStats(planeId, upgrades);
  const z = (seat - 1.5) * 2.2;
  return {
    seat, planeId, st, x: -1.5, y: spot.h + 1, z, v: 0, th: 0, psi: 0, bank: 0, c: 0, s: 0,
    state: 'hold', charge: 0, power: 0, held: false, holdT: 0, launchY: spot.h, z0: z,
    puffs: st.puffs, boostT: 0, boosts: 0,
    dist: 0, maxY: spot.h, balloons: 0, rides: 0, streak: 0, bestStreak: 0, lastDraft: null, leftT: 99, climbed: 0,
    wind: st.propMax, propOn: false, propSpin: 0,
    inLift: 0, kickT: 0, kickS: 0, curDraft: null, used: {}, airT: 0, drafting: false, perfect: false, trail: [], doneT: 0,
  };
}
export const forward = p => [Math.cos(p.psi) * Math.cos(p.th), Math.sin(p.th), Math.sin(p.psi) * Math.cos(p.th)];

// input: { steer: -1..1 (right +), pitch: -1..1 (up +), throw: bool held, boost: counter }
export function stepPlane(p, inp, w, dt, team, ev) {
  p.hasProp = p.st.prop > 0 || !!w.free;
  if (p.state === 'hold') {
    if (inp.throw) { p.held = true; p.charge += dt; p.power = 0.5 - 0.5 * Math.cos(p.charge * Math.PI * 2 / 1.4); }
    else if (p.held) launch(p, inp, ev);
    p.holdT += dt; p.y = p.launchY + 1 + Math.sin(p.holdT * 3) * 0.05;
    p.c = inp.pitch || 0; p.s = inp.steer || 0; p.psi = clamp((inp.steer || 0) * 0.5, -0.6, 0.6);
    p.th = 0.12 + p.c * 0.3; p.bank = 0;
    p.boosts = inp.boost | 0;
    return;
  }
  if (p.state === 'done') return;
  if (p.state === 'skid') {
    p.x += p.v * Math.cos(p.psi) * dt; p.z += p.v * Math.sin(p.psi) * dt; p.v = Math.max(0, p.v - 9 * dt); p.y = 0; p.bank *= 0.9; p.th *= 0.9;
    p.dist = Math.max(p.dist, Math.hypot(p.x, p.z - p.z0));
    if (p.v <= 0.05) { p.state = 'done'; ev.push({ t: 'land', seat: p.seat, x: p.x, z: p.z }); }
    return;
  }
  const st = p.st;
  const b = inp.boost | 0;
  if (b > p.boosts) { if (p.puffs > 0) { p.puffs--; p.boostT = 0.45; p.th = Math.min(p.th + 0.1, 0.7); ev.push({ t: 'boost', seat: p.seat, x: p.x, y: p.y, z: p.z }); } else ev.push({ t: 'empty', seat: p.seat }); }
  p.boosts = b;

  // free flying: endless puffs and an endless wind on the propeller
  if (w.free) { p.puffs = Math.max(p.puffs, st.puffs); p.wind = Math.max(p.wind, 1); }
  const hasProp = st.prop > 0 || w.free;
  p.propOn = hasProp && !!inp.prop && p.wind > 0;
  if (p.propOn && !w.free) p.wind = Math.max(0, p.wind - dt);
  p.propSpin += (p.propOn ? 60 : 4) * dt;
  const resp = 5 * st.agile * (1 + 0.15 * st.clip);
  p.c += (clamp(inp.pitch || 0, -1, 1) - p.c) * Math.min(1, resp * dt);
  p.s += (clamp(inp.steer || 0, -1, 1) - p.s) * Math.min(1, resp * dt);
  // bank toward the steer, up to about 57 degrees
  p.bank += (p.s * 1.0 - p.bank) * Math.min(1, 6 * st.agile * dt);
  const c = p.c, v = Math.max(1.2, p.v);
  const liftK = G / (st.trim * st.trim), dragK = liftK / st.ld;
  const vStall = st.trim * 0.55 * (1 - 0.12 * st.clip);
  let liftMul = c >= 0 ? 1 + 0.85 * c : 1 + 1.15 * c;
  if (v < vStall) liftMul *= (v / vStall) ** 2;
  // nose down is clean and fast, so a dive builds speed you can spend on a climb
  let dragMul = (c < 0 ? 1 + 0.2 * c * c : 1 + 0.9 * c * c + 0.25 * c) + Math.abs(p.bank) * 0.35;
  if (p.th < -0.15) dragMul *= 0.85;
  if (p.drafting) dragMul *= 0.62;
  // banked lift turns you; only its upright part holds you up, so tight turns sink faster
  const cb = Math.cos(p.bank);
  let dth = liftK * v * liftMul * cb - G * Math.cos(p.th) / v + c * 0.55 * st.agile;
  dth = clamp(dth, -2.4, 2.0);
  dth -= (p.th + 0.08) * 0.25 * (1 + st.clip * 0.3) * (Math.abs(c) < 0.15 ? 1 : 0.3);
  p.th = clamp(p.th + dth * dt, -1.35, 1.2);
  p.psi = wrap(p.psi + (G * Math.tan(clamp(p.bank, -1.1, 1.1)) / Math.max(v, 8)) * 1.6 * Math.min(1, liftMul + 0.3) * dt);
  let dv = -G * Math.sin(p.th) - dragK * v * v * dragMul;
  if (p.boostT > 0) { p.boostT -= dt; dv += 15; }
  // the propeller pulls hard, enough to climb on if you point the nose up
  if (p.propOn) dv += 8 + 2 * (st.prop || 3);
  let up = liftAt(w, p.x, p.y, p.z) * st.grip;
  // the jolt of hitting a column: a hard shove up for a moment, on top of its steady lift
  if (p.kickT > 0) { up += p.kickS * (p.kickT / 0.45); p.kickT -= dt; }
  // a column you've ridden a while starts to give out, so you have to move on to the next one
  if (p.curDraft) { const u = (p.used[p.curDraft.id] || 0) + dt; p.used[p.curDraft.id] = u; up *= Math.max(0.3, Math.min(1, 1 - (u - 7) / 12)); }
  // after about four minutes aloft the air cools and the columns weaken, so even the best flight comes down
  if (p.airT > 240 && !w.free) up *= Math.max(0.35, 1 - (p.airT - 240) / 200);
  p.v = clamp(v + (dv + up * 0.08) * dt, 1.2, st.trim * 3.2);
  const ch = Math.cos(p.th);
  p.x += p.v * ch * Math.cos(p.psi) * dt;
  p.z += p.v * ch * Math.sin(p.psi) * dt;
  const y0 = p.y;
  p.y += (p.v * Math.sin(p.th) + up) * dt;
  p.airT += dt; p.inLift = up;
  if (up > 0.6 && p.y > y0) p.climbed += p.y - y0;
  if (p.y > p.maxY) p.maxY = p.y;
  p.dist = Math.max(p.dist, Math.hypot(p.x, p.z - p.z0));

  const d = up > 0.6 ? draftAt(w, p.x, p.y, p.z) : null;
  const inCol = up > 0.3 ? (d || draftAt(w, p.x, p.y, p.z)) : null;
  if (inCol && !p.curDraft) { if (st.propMax) p.wind = Math.min(st.propMax, p.wind + 0.4); p.kickT = 0.45; p.kickS = inCol.str * 1.5; p.th = Math.min(p.th + 0.14, 0.9); ev.push({ t: 'kick', seat: p.seat, x: p.x, y: p.y, z: p.z }); }
  p.curDraft = inCol;
  if (d && d !== p.lastDraft) {
    p.streak = p.leftT < 5 ? p.streak + 1 : 1; p.bestStreak = Math.max(p.bestStreak, p.streak);
    p.rides++; p.lastDraft = d; ev.push({ t: 'ride', seat: p.seat, streak: p.streak, x: p.x, y: p.y, z: p.z, kind: d.kind });
  }
  if (d) p.leftT = 0; else p.leftT += dt;

  for (const bl of w.balloons) {
    if (bl.popped || Math.abs(bl.x - p.x) > 4 || Math.abs(bl.z - p.z) > 4) continue;
    const by = bl.y + Math.sin(bl.bob + p.airT * 1.6) * 0.3;
    if (Math.hypot(bl.x - p.x, by - p.y, bl.z - p.z) < bl.r + 0.9) {
      bl.popped = true; p.balloons++; if (st.propMax) p.wind = Math.min(st.propMax, p.wind + 1.0);
      p.v = Math.min(p.v + 4.5, st.trim * 2.4); p.th = Math.min(p.th + 0.28, 0.85);
      p.puffs = Math.min(p.puffs + 1, st.puffs + 2);
      ev.push({ t: 'pop', seat: p.seat, x: bl.x, y: by, z: bl.z, color: bl.color, id: bl.id });
      for (const q of team) if (q !== p && q.state === 'fly') q.puffs = Math.min(q.puffs + 1, q.st.puffs + 2);
    }
  }
  // a real town's buildings are solid: fly into a wall and the flight is over
  if (w.free) {
    // nothing ends a free flight: bounce off walls, skim along the ground
    if (w.town && hitBuilding(w.town, p.x, p.y, p.z)) {
      const ch2 = Math.cos(p.th); p.x -= p.v * ch2 * Math.cos(p.psi) * dt * 3; p.z -= p.v * ch2 * Math.sin(p.psi) * dt * 3; p.y = y0;
      p.psi = wrap(p.psi + Math.PI); p.v = Math.max(4, p.v * 0.5); p.th = 0.25; ev.push({ t: 'bonk', seat: p.seat, x: p.x, y: p.y, z: p.z });
    }
    if (p.y < 0.6) { p.y = 0.6; if (p.th < 0.05) p.th = 0.05; p.v = Math.max(p.v, 5); }
    return;
  }
  if (w.town && hitBuilding(w.town, p.x, p.y, p.z)) { p.state = 'done'; p.v = 0; p.crashed = true; ev.push({ t: 'crash', seat: p.seat, x: p.x, y: p.y, z: p.z }); ev.push({ t: 'land', seat: p.seat, x: p.x, z: p.z }); return; }
  if (p.y <= 0) { p.y = 0; p.state = 'skid'; p.v = Math.max(0, p.v * Math.cos(p.th) * 0.55); ev.push({ t: 'touch', seat: p.seat, x: p.x, z: p.z }); }
}

function launch(p, inp, ev) {
  const pw = p.power;
  p.perfect = pw > 0.88;
  p.v = (5 + 11 * pw + (p.perfect ? 1.5 : 0)) * (1 + 0.15 * (p.st.snap | 0));
  p.th = clamp(0.12 + (inp.pitch || 0) * 0.45, -0.35, 0.6);
  p.state = 'fly'; p.held = false; p.y = p.launchY + 1;
  p.boosts = inp.boost | 0;
  ev.push({ t: 'throw', seat: p.seat, perfect: p.perfect, power: pw });
}

// Co-op slipstream: fly just behind a teammate and you slip through the air more easily.
export function updateTeam(team) {
  for (const p of team) {
    p.drafting = false;
    if (p.state !== 'fly') continue;
    for (const q of team) {
      if (q === p || q.state !== 'fly') continue;
      const dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, fx = Math.cos(q.psi), fz = Math.sin(q.psi);
      const along = dx * fx + dz * fz, side = Math.abs(-dx * fz + dz * fx);
      if (along > 0.6 && along < 9 && side < 2.6 && Math.abs(dy) < 2.6) { p.drafting = true; break; }
    }
  }
}

// A simple pilot for tests and the title-screen demo: hunt the next updraft ahead, circle in it, hold speed.
export function autopilot(p, w, skill = 1) {
  if (p.state === 'hold') return { steer: 0, pitch: 0.4, throw: p.charge < 0.68 * skill, boost: p.boosts };
  const up = p.inLift;
  let pitch = (p.st.trim * 0.95 - p.v) * -0.12 - p.th * 0.6, steer = 0;
  if (p.y < 4 && p.v > p.st.trim * 0.8) pitch = Math.max(pitch, 0.35);
  const d = draftAt(w, p.x, p.y, p.z);
  // give up on a column that has stopped lifting us (topped out, or too weak for this plane)
  if (d) { if (p._apD !== d) { p._apD = d; p._apY = p.y; p._apT = 0; } p._apT += 1 / 120; if (p._apT > 3) { if (p.y - p._apY < 1) p._apDone = d; p._apY = p.y; p._apT = 0; } }
  if (d && d !== p._apDone && p.y < d.top - 2 && skill > 0.7) {
    // circle to climb: orbit the middle of the column, where the air rises fastest
    const dx = p.x - d.x, dz = p.z - d.z, dist = Math.hypot(dx, dz), a = Math.atan2(dz, dx);
    const want = a + Math.PI / 2 + clamp((dist - d.r * 0.4) / d.r, -0.6, 0.6) * 1.2;
    steer = clamp(wrap(want - p.psi) * 2, -1, 1); pitch = Math.max(pitch, 0.15);
  }
  else {
    let best = null, bs = 1e9;
    for (const q of w.drafts) {
      if (q === d || q === p._apDone || (q === p.lastDraft && p.leftT < 8)) continue;
      const dx = q.x - p.x, dz = q.z - p.z, dist = Math.hypot(dx, dz); if (dist > 160 || dist < 2) continue;
      const ang = Math.abs(wrap(Math.atan2(dz, dx) - p.psi)); if (ang > 1.4) continue;
      const reach = p.y + 2 - dist / p.st.ld; if (reach < 1) continue;
      const score = dist * (1 + ang); if (score < bs) { bs = score; best = q; }
    }
    if (best) steer = clamp(wrap(Math.atan2(best.z - p.z, best.x - p.x) - p.psi) * 1.6 * skill, -1, 1);
  }
  // in a real town, look ahead and turn away from walls
  if (w.town) {
    const probe = (a, dist) => hitBuilding(w.town, p.x + Math.cos(p.psi + a) * dist, p.y + Math.sin(p.th) * dist - 0.5, p.z + Math.sin(p.psi + a) * dist);
    if (probe(0, 9) || probe(0, 16)) { const l = probe(-0.7, 12), r = probe(0.7, 12); steer = l && !r ? 1 : !l && r ? -1 : (p.seat % 2 ? 1 : -1); pitch = Math.max(pitch, 0.5); }
  }
  let boost = p.boosts;
  if (p.puffs > 0 && p.v < p.st.trim * 0.6 && up < 0.5) boost++;
  return { steer, pitch: clamp(pitch, -1, 1), throw: false, boost };
}
