// Road trips without the network: the autopilot follows the great circle, the anchor moves along, and it arrives.
// Run: node tests/journey.test.mjs
import { distance, toLocal, toLatLon, aimPoint, tilesAround, stepJourney, cruiseSpeed, prepRoute, routeAim } from '../js/journey.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const mp = { lat: 42.0664, lon: -87.9373 }, bf = { lat: 39.9205, lon: -105.0867 };
const total = distance(mp, bf);
ok(total > 1400e3 && total < 1500e3, 'Mount Prospect to Broomfield is about 1,450 km: ' + Math.round(total / 1000));
const speed = cruiseSpeed(total, 3); ok(speed > 120 && speed < 150, 'three hours means about 135 m/s: ' + speed.toFixed(0));
const [x, z] = toLocal(mp, 42.0764, -87.9273), back = toLatLon(mp, x, z); ok(Math.abs(back.lat - 42.0764) < 1e-9 && Math.abs(back.lon + 87.9273) < 1e-9, 'local meters and lat/lon round-trip');
const tiles = tilesAround(mp, 0, 0, 15000, 12); ok(tiles.length > 9 && tiles.length < 40 && tiles[0].d === 0, 'tiles around: ' + tiles.length + ', nearest first');
// fly the whole way at 1 s steps, moving the anchor like the game does
let an = { ...mp }; const p = { x: 0, y: 30, z: 0, v: 14, th: 0.1, psi: 0, bank: 0, airT: 0, maxY: 0 };
const J = { dest: bf, speed, alt: 600, big: true, arrived: false, circle: 2200, tx: 0, tz: 0 };
let t = 0, maxOff = 0, here = mp;
while (t < 6 * 3600) {
  here = toLatLon(an, p.x, p.z); const left = distance(here, bf);
  if (left < 4000) break;
  [J.tx, J.tz] = aimPoint(an, here, bf);
  stepJourney(p, { steer: 0, pitch: 0 }, J, 1); t += 1;
  if (Math.hypot(p.x, p.z) > 5000) { an = toLatLon(an, p.x, p.z); p.x = 0; p.z = 0; }
  // how far off the straight great circle are we? (distance to start + distance to end vs total)
  maxOff = Math.max(maxOff, distance(mp, here) + distance(here, bf) - total);
}
ok(distance(here, bf) < 4000, 'it arrives');
ok(t > 2.7 * 3600 && t < 3.4 * 3600, 'in about three hours: ' + (t / 3600).toFixed(2) + ' h');
ok(maxOff < 2000, 'it stays on the great circle: never more than ' + Math.round(maxOff) + ' m of detour');
ok(Math.abs(p.y - 600) < 30, 'it holds its cruising height: ' + Math.round(p.y) + ' m');

// following a road: an L-shaped route east then north; the plane should stay near it and arrive
{
  const pts = []; for (let i = 0; i <= 60; i++) pts.push([-88 + i * 0.002, 42]); for (let i = 1; i <= 60; i++) pts.push([-88 + 0.12, 42 + i * 0.0015]);
  const R = prepRoute(pts); ok(R.length > 15000 && R.length < 21000, 'route length ' + Math.round(R.length) + ' m');
  let an = { lat: 42, lon: -88 }; const q = { x: 0, y: 60, z: 0, v: 40, th: 0, psi: 0, bank: 0, airT: 0, maxY: 0 };
  const JJ = { speed: 40, alt: 60, big: false, arrived: false, circle: 450, tx: 0, tz: 0 };
  let worst = 0, t = 0, left = 1e9;
  while (t < 2000) {
    const here = toLatLon(an, q.x, q.z), a = routeAim(R, here, 250); left = a.left; if (left < 300) break;
    [JJ.tx, JJ.tz] = toLocal(an, a.lat, a.lon); stepJourney(q, {}, JJ, 0.25); t += 0.25; if (t > 20) worst = Math.max(worst, a.off);
  }
  ok(left < 300, 'it follows the road to the end in ' + Math.round(t) + ' s');
  ok(worst < 200, 'it stays over the road, at most ' + Math.round(worst) + ' m off (corners included)');
}
console.log(fail ? fail + ' failed' : 'journey ok'); process.exit(fail ? 1 : 0);
