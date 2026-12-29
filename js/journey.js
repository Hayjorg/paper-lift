// Road trips: fly yourself from one place to another over real map tiles, as long as it takes.
// The world keeps a moving anchor point (a real latitude and longitude); the plane flies in meters
// around it, and when it gets far the anchor jumps to where the plane is, so numbers stay small.
// Pure math and the autopilot live here; drawing the tiles is in scene.js.

export const KZ = 110574;
export const KX = lat => Math.cos(lat * Math.PI / 180) * 111320;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// great-circle distance in meters
export function distance(a, b) {
  const R = 6371000, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
// meters east (x) and south (z) of the anchor
export const toLocal = (an, lat, lon) => [(lon - an.lon) * KX(an.lat), -(lat - an.lat) * KZ];
export const toLatLon = (an, x, z) => ({ lat: an.lat - z / KZ, lon: an.lon + x / KX(an.lat) });
// The point toward the destination, a few kilometers out along the great circle. Following it
// keeps the course a true great circle even though each stretch is drawn flat.
export function aimPoint(an, here, dest, ahead = 6000) {
  const d = distance(here, dest);
  if (d < ahead * 1.2) return toLocal(an, dest.lat, dest.lon);
  const r = Math.PI / 180, f = ahead / d, φ1 = here.lat * r, λ1 = here.lon * r, φ2 = dest.lat * r, λ2 = dest.lon * r, δ = d / 6371000;
  const A = Math.sin((1 - f) * δ) / Math.sin(δ), B = Math.sin(f * δ) / Math.sin(δ);
  const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2), y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2), z = A * Math.sin(φ1) + B * Math.sin(φ2);
  const lat = Math.atan2(z, Math.hypot(x, y)) / r, lon = Math.atan2(y, x) / r;
  return toLocal(an, lat, lon);
}

/* ---------- map tiles (the standard OpenStreetMap ones) ---------- */
export function tileXY(lat, lon, z) {
  const n = 2 ** z, r = lat * Math.PI / 180;
  return [Math.floor((lon + 180) / 360 * n), Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n)];
}
export function tileBounds(x, y, z) {
  const n = 2 ** z, lat = t => Math.atan(Math.sinh(Math.PI * (1 - 2 * t / n))) * 180 / Math.PI;
  return { w: x / n * 360 - 180, e: (x + 1) / n * 360 - 180, n: lat(y), s: lat(y + 1) };
}
// tiles within reach of a point, nearest first
export function tilesAround(an, x, z, reach, zoom) {
  const here = toLatLon(an, x, z), [cx, cy] = tileXY(here.lat, here.lon, zoom), b0 = tileBounds(cx, cy, zoom);
  const tw = (b0.e - b0.w) * KX(here.lat), th = (b0.n - b0.s) * KZ, kx = Math.ceil(reach / tw) + 1, ky = Math.ceil(reach / th) + 1, out = [];
  for (let i = -kx; i <= kx; i++) for (let j = -ky; j <= ky; j++) {
    const tx = cx + i, ty = cy + j; if (ty < 0 || ty >= 2 ** zoom) continue;
    const b = tileBounds(((tx % 2 ** zoom) + 2 ** zoom) % 2 ** zoom, ty, zoom);
    const [x0, z0] = toLocal(an, b.n, b.w), [x1, z1] = toLocal(an, b.s, b.e);
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, d = Math.hypot(Math.max(0, Math.abs(mx - x) - (x1 - x0) / 2), Math.max(0, Math.abs(mz - z) - (z1 - z0) / 2));
    if (d <= reach) out.push({ key: zoom + '/' + (((tx % 2 ** zoom) + 2 ** zoom) % 2 ** zoom) + '/' + ty, z: zoom, x: ((tx % 2 ** zoom) + 2 ** zoom) % 2 ** zoom, y: ty, b, d });
  }
  return out.sort((a, b) => a.d - b.d);
}

/* ---------- the autopilot ---------- */
// J: { tx, tz (where to aim, local), speed, alt, arrived, circle }
// Steering nudges the course while you hold it, then the plane drifts back on course.
// Pitch moves the cruising height up or down and it stays there.
export function stepJourney(p, inp, J, dt) {
  const steer = clamp(inp.steer || 0, -1, 1), pitch = clamp(inp.pitch || 0, -1, 1);
  J.alt = clamp(J.alt + pitch * (J.big ? 30 : 15) * dt, J.big ? 60 : 20, J.big ? 3000 : 1500);
  const dx = J.tx - p.x, dz = J.tz - p.z, dist = Math.hypot(dx, dz);
  let want = Math.atan2(dz, dx);
  // once there, circle the town: aim off to the side, more so the closer you are
  if (J.arrived) want -= Math.PI / 2 * clamp(J.circle / Math.max(1, dist), 0, 1.4);
  want += steer * 1.1;
  const d = wrap(want - p.psi);
  const cap = J.big ? 0.18 : 0.42, turn = clamp(d * 0.6, -cap, cap); // a steady turn: the big plane about 10 degrees a second, the paper plane quicker
  p.psi = wrap(p.psi + turn * dt);
  p.bank += (clamp(turn * 3, -0.5, 0.5) - p.bank) * Math.min(1, 1.5 * dt);
  const thT = clamp((J.alt - p.y) * 0.006, -0.2, 0.25);
  p.th += (thT - p.th) * Math.min(1, 0.7 * dt);
  const vT = J.arrived ? Math.min(J.speed, J.big ? 70 : 25) : J.speed;
  p.v += (vT - p.v) * Math.min(1, 0.12 * dt) + clamp(vT - p.v, -1, 1) * 2 * dt;
  const ch = Math.cos(p.th);
  p.x += p.v * ch * Math.cos(p.psi) * dt; p.z += p.v * ch * Math.sin(p.psi) * dt; p.y = Math.max(8, p.y + p.v * Math.sin(p.th) * dt);
  p.airT += dt; p.propOn = true; p.propSpin = (p.propSpin || 0) + 50 * dt; p.inLift = 0; p.maxY = Math.max(p.maxY, p.y);
  return dist;
}
// how fast to cruise for a trip of a given length and time; never slower than a lazy glide
export const cruiseSpeed = (meters, hours) => clamp(meters / (hours * 3600), 30, 900);

/* ---------- following the highways ---------- */
// A driving route from the free routing service, as [lon, lat] points, ready to follow.
export function prepRoute(coords) {
  const lat = [], lon = [], cum = [0];
  for (const [x, y] of coords) { lat.push(y); lon.push(x); }
  for (let i = 1; i < lat.length; i++) cum.push(cum[i - 1] + distance({ lat: lat[i - 1], lon: lon[i - 1] }, { lat: lat[i], lon: lon[i] }));
  return { lat, lon, cum, i: 0, length: cum[cum.length - 1] };
}
// The point a set distance further along the road from where you are, and how much road is left.
// It looks near where you were last time; if you have wandered off, it searches the whole route.
export function routeAim(R, here, ahead) {
  const kx = KX(here.lat), d2 = k => { const dx = (R.lon[k] - here.lon) * kx, dz = (R.lat[k] - here.lat) * KZ; return dx * dx + dz * dz; };
  let best = Infinity, bi = R.i;
  for (let k = Math.max(0, R.i - 20); k < Math.min(R.lat.length, R.i + 900); k++) { const d = d2(k); if (d < best) { best = d; bi = k; } }
  if (best > 9e6) for (let k = 0; k < R.lat.length; k++) { const d = d2(k); if (d < best) { best = d; bi = k; } }
  R.i = bi;
  const target = R.cum[bi] + ahead; let k = bi; while (k < R.cum.length - 1 && R.cum[k + 1] < target) k++;
  let lat = R.lat[k], lon = R.lon[k];
  if (k < R.cum.length - 1) { const f = clamp((target - R.cum[k]) / ((R.cum[k + 1] - R.cum[k]) || 1), 0, 1); lat += (R.lat[k + 1] - lat) * f; lon += (R.lon[k + 1] - lon) * f; }
  return { lat, lon, left: R.length - R.cum[bi] + Math.sqrt(best), off: Math.sqrt(best) };
}
