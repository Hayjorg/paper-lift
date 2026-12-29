// Real-town shaping without the network: a made-up map in the same form OpenStreetMap returns.
// Run: node tests/town.test.mjs
import { compact, shapeTown, hitBuilding, townDrafts, tilesNeeded, addWays } from '../js/town.js';
import { makeWorld, makePlane, stepPlane, autopilot, ensureCells, addTownPiece } from '../js/sim.js';
import { SPOTS } from '../js/data.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const lat0 = 40, lon0 = -105, kx = Math.cos(lat0 * Math.PI / 180) * 111320, kz = 110574;
const ll = (x, z) => ({ lat: lat0 - z / kz, lon: lon0 + x / kx });
const box = (x, z, w, d) => [ll(x, z), ll(x + w, z), ll(x + w, z + d), ll(x, z + d), ll(x, z)];
const els = [];
// a street grid with houses, an office tower, a parking lot and a park
for (let i = -6; i <= 6; i++) els.push({ type: 'way', tags: { highway: 'residential' }, geometry: [ll(i * 60, -400), ll(i * 60, 400)] });
for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) if (Math.abs(i) + Math.abs(j) > 1) els.push({ type: 'way', tags: { building: 'house' }, geometry: box(i * 60 + 10, j * 60 + 10, 14, 12) });
els.push({ type: 'way', tags: { building: 'office', 'building:levels': '12' }, geometry: box(70, 70, 40, 40) });
els.push({ type: 'way', tags: { building: 'yes', height: '9 m' }, geometry: box(-130, 130, 50, 40) });
els.push({ type: 'way', tags: { amenity: 'parking' }, geometry: box(130, -20, 40, 30) });
els.push({ type: 'way', tags: { leisure: 'park' }, geometry: box(-200, -200, 80, 80) });
els.push({ type: 'way', tags: { building: 'house' }, geometry: box(-3, -3, 6, 6) }); // on the launch spot: must be cleared
const map = compact(els, lat0, lon0);
ok(map.ways.length === els.length, 'compact keeps every way');
const T = shapeTown(map);
ok(T.buildings.length > 100, 'buildings shaped: ' + T.buildings.length);
const office0 = T.buildings.find(b => b.kind === 'office');
ok(office0.launch && T.launchH === office0.h && Math.hypot(office0.cx, office0.cz) < 0.5, 'launch from the tallest roof near the middle');
const [ox, oz] = T.shift;
ok(!T.buildings.some(b => !b.launch && b.h > T.launchH - 2 && b.pts.some(([x, z]) => Math.hypot(x, z) < 14)), 'nothing taller near the launch spot');
const office = T.buildings.find(b => b.kind === 'office');
ok(Math.abs(office.h - (12 * 3.2 + 1.2)) < 0.01, 'levels give height ' + office.h.toFixed(1));
ok(T.buildings.find(b => b.kind === 'yes' && b.area > 1500).h === 9, 'height tag read');
ok(hitBuilding(T, 90 - ox, 20, 90 - oz) === office, 'inside the office tower is a hit');
ok(hitBuilding(T, 90 - ox, 60, 90 - oz) === null, 'above it is clear');
ok(hitBuilding(T, 0 - ox, 5, 40 - oz) === null, 'the street is clear');
const rnd = Math.random;
const D = townDrafts(T, rnd);
ok(D.some(d => d.kind === 'lot') && D.some(d => d.kind === 'vent' && d.base > 5) && D.some(d => d.kind === 'field'), 'updrafts from the lot, a big roof and the park');
// fly in: a straight flight east hits a house sooner or later, or lands
const w = makeWorld(SPOTS[0], 3, T), p = makePlane(0, 'dart', {}, SPOTS[0]), ev = [];
let t = 0; while (p.state !== 'done' && t < 120) { const inp = p.state === 'hold' ? { steer: 0, pitch: 0, throw: p.charge < 0.68, boost: 0 } : { steer: 0, pitch: -0.2, throw: false, boost: 0 }; stepPlane(p, inp, w, 1 / 120, [p], ev); t += 1 / 120; }
ok(p.state === 'done', 'flight ends');
const w2 = makeWorld(SPOTS[2], 5, T), q = makePlane(0, 'kite', { fins: 3 }, SPOTS[2]); let n = 0, crashes = 0;
for (let k = 0; k < 6; k++) { const w3 = makeWorld(SPOTS[2], 11 + k, T), r = makePlane(0, 'kite', {}, SPOTS[2]), e3 = []; let tt = 0; while (r.state !== 'done' && tt < 300) { stepPlane(r, autopilot(r, w3, 1), w3, 1 / 120, [r], e3); tt += 1 / 120; if (++n % 60 === 0) ensureCells(w3, r.x, r.z); } if (r.crashed) crashes++; }
ok(true, `autopilot over the town: ${crashes} of 6 flights hit a building`);
ok(w2.drafts.some(d => d.cell === 'town'), 'town updrafts in the world');
console.log(fail ? `${fail} failed` : 'town ok'); 
// more map as you fly: tiles past the edge are asked for, nearest first, and a loaded stretch joins the town
{
  const T2 = shapeTown(map), ox2 = T2.shift[0], oz2 = T2.shift[1];
  ok(tilesNeeded(T2, 0, 0).length === 0, 'nothing more needed at the launch spot');
  const need = tilesNeeded(T2, 650, 0);
  ok(need.length > 0 && need[0].d <= need.at(-1).d, 'near the edge, tiles beyond it are needed, nearest first: ' + need.length);
  const far = []; for (let i = 0; i < 6; i++) far.push({ type: 'way', id: 900000 + i, tags: { building: 'warehouse', height: '30' }, geometry: box(950 + i * 40, -10, 25, 25) });
  far.push({ type: 'way', id: 900100, tags: { amenity: 'parking' }, geometry: box(1000, 60, 60, 40) });
  far.push({ type: 'way', id: 900200, tags: { highway: 'primary' }, geometry: [ll(900, 120), ll(1300, 120)] });
  const w3 = makeWorld(SPOTS[0], 4, T2), n0 = w3.drafts.length;
  const piece = addWays(T2, compact(far, lat0, lon0).ways);
  ok(piece.buildings.length === 6 && piece.roads.length === 1 && piece.areas.length === 1, 'a new stretch adds its buildings, street and lot');
  ok(addWays(T2, compact(far, lat0, lon0).ways).buildings.length === 0, 'the same stretch twice adds nothing');
  ok(hitBuilding(T2, 962 - ox2, 10, 2 - oz2) && hitBuilding(T2, 962 - ox2, 10, 2 - oz2).kind === 'warehouse', 'you can crash into the new buildings');
  addTownPiece(w3, piece);
  ok(w3.drafts.length > n0, 'the new stretch brings updrafts too');
}

// the rubber band propeller and free flying
{
  const fly = (up, prop, free, secs) => {
    const w = makeWorld(SPOTS[0], 9, free ? T : null); w.free = free; const q = makePlane(0, 'dart', up, SPOTS[0]), e = [];
    let t = 0, bonks = 0; while (t < secs && q.state !== 'done') { const inp = q.state === 'hold' ? { steer: 0, pitch: 0, throw: q.charge < 0.6, boost: 0 } : { steer: 0.15, pitch: prop ? 0.4 : 0, throw: false, boost: 0, prop }; stepPlane(q, inp, w, 1 / 120, [q], e); t += 1 / 120; }
    return { q, bonks: e.filter(x => x.t === 'bonk').length, t };
  };
  const a = fly({}, false, false, 60), b = fly({ prop: 3 }, true, false, 60);
  ok(b.q.maxY > a.q.maxY + 3 && b.q.wind < b.q.st.propMax, 'the propeller climbs while it has wind: ' + a.q.maxY.toFixed(0) + ' vs ' + b.q.maxY.toFixed(0) + ' m');
  const f = fly({}, true, true, 180);
  ok(f.q.state === 'fly' && f.q.hasProp, 'a free flight is still going after three minutes, with a propeller');
}
process.exit(fail ? 1 : 0);
