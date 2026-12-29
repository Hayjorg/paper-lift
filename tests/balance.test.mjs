// Flight balance: a skilled pilot (hunts updrafts and circles in them), a casual one and hands-off flights,
// for every plane at every spot. Run: node tests/balance.test.mjs
import { PLANES, SPOTS, scrapsFor } from '../js/data.js';
import { makeWorld, makePlane, stepPlane, autopilot, ensureCells } from '../js/sim.js';
const DT = 1 / 120;
export function fly(spot, planeId, up = {}, mode = 'auto', seed = 7) {
  const w = makeWorld(spot, seed), p = makePlane(0, planeId, up, spot), ev = [];
  let t = 0, n = 0;
  while (p.state !== 'done' && t < 600) {
    let inp;
    if (mode === 'auto') inp = autopilot(p, w, 1);
    else if (mode === 'casual') inp = autopilot(p, w, 0.6);
    else inp = { steer: 0, pitch: 0, throw: p.state === 'hold' && p.charge < 0.68, boost: 0 };
    stepPlane(p, inp, w, DT, [p], ev); t += DT;
    if (++n % 60 === 0) { ensureCells(w, p.x, p.z); w.added.length = 0; w.removed.length = 0; }
  }
  return { dist: p.dist, maxY: p.maxY, t, balloons: p.balloons, rides: p.rides, bestStreak: p.bestStreak, perfect: p.perfect, scraps: scrapsFor(p) };
}
const N = +(process.env.RUNS || 8);
const avg = (spot, pl, up, mode) => { const s = { dist: 0, maxY: 0, t: 0, scraps: 0, balloons: 0, rides: 0 }; for (let i = 1; i <= N; i++) { const r = fly(spot, pl, up, mode, i * 13); for (const k in s) s[k] += r[k] / N; } return s; };
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
const f0 = (v, w = 5) => v.toFixed(0).padStart(w);
const rows = [];
for (const s of SPOTS) for (const p of PLANES) {
  const a = avg(s, p.id, {}, 'auto'), cz = avg(s, p.id, {}, 'casual'), n = avg(s, p.id, {}, 'none');
  rows.push(`${s.id.padEnd(6)} ${p.id.padEnd(7)} skilled ${f0(a.dist)}m top ${f0(a.maxY, 4)}m ${f0(a.t, 4)}s rides ${a.rides.toFixed(1)} bal ${a.balloons.toFixed(1)} scraps ${f0(a.scraps, 4)} | casual ${f0(cz.dist)}m ${f0(cz.scraps, 3)} | hands-off ${f0(n.dist)}m ${f0(n.t, 3)}s`);
  ok(Number.isFinite(a.dist) && a.dist > 10, `${s.id} ${p.id} flies`);
  ok(a.t < 600, `${s.id} ${p.id} lands`);
}
console.log(rows.join('\n'));
const yard = avg(SPOTS[0], 'dart', {}, 'auto');
ok(yard.rides >= 1, 'first flight in the yard finds an updraft');
ok(avg(SPOTS[1], 'dart', {}, 'auto').dist > yard.dist, 'barn beats yard');
ok(avg(SPOTS[0], 'kite', {}, 'auto').dist > yard.dist, 'kite beats dart');
ok(avg(SPOTS[0], 'dart', { crease: 3, fins: 3 }, 'auto').dist > yard.dist * 1.1, 'upgrades help');
ok(avg(SPOTS[0], 'dart', {}, 'none').dist < yard.dist, 'steering pays: a piloted flight beats hands-off');
console.log(fail ? `${fail} failed` : 'balance ok');
process.exit(fail ? 1 : 0);
