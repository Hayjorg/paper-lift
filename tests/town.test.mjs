// Real-town shaping without the network: a made-up map in the same form OpenStreetMap returns.
// Run: node tests/town.test.mjs
import { compact, shapeTown, hitBuilding, townDrafts } from '../js/town.js';
import { makeWorld, makePlane, stepPlane, autopilot, ensureCells } from '../js/sim.js';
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
console.log(fail ? `${fail} failed` : 'town ok'); process.exit(fail ? 1 : 0);
