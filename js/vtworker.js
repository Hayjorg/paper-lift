// Builds the 3D ground for road trips off the main thread: one map tile in, ready-to-draw shapes out.
// Tiles are OpenMapTiles vector tiles from OpenFreeMap (data from OpenStreetMap). Land, water and parks
// become flat colored shapes, roads become ribbons, and buildings rise to their mapped heights.
import { VectorTile, classifyRings } from '../vendor/vt/vector-tile.js?v=1798601326';
import Pbf from '../vendor/vt/pbf.js?v=1798601326';
import earcut from '../vendor/vt/earcut.js?v=1798601326';

const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const C = {
  base: hex('#a7bf7c'), water: hex('#4a87c5'), park: hex('#8fc06e'), wood: hex('#5f8f4e'), grass: hex('#9cc27a'), wetland: hex('#93b996'), sand: hex('#e2d6a6'), rock: hex('#b3ada3'), ice: hex('#eef2f5'),
  residential: hex('#b9c1a4'), commercial: hex('#cbbfba'), retail: hex('#cbbfba'), industrial: hex('#bfb8c6'), railway: hex('#bdb5ad'), cemetery: hex('#a9c79a'), school: hex('#d8cfae'), hospital: hex('#d9c6c6'), stadium: hex('#9fcf83'), pitch: hex('#7fbf6a'), runway: hex('#6b6e74'),
};
const FIELDS = ['#c8c27e', '#b5c27a', '#d3c690', '#a9bd6f', '#c2b77a', '#9fb86c'].map(hex);
const ROAD = { motorway: [22, '#4f545c'], trunk: [18, '#565b63'], primary: [14, '#60656d'], secondary: [11, '#6a6f77'], tertiary: [9, '#73777f'], minor: [7, '#7b7f86'], service: [4.5, '#8a8d93'], track: [3, '#a39a83'], rail: [4, '#6e6259'], transit: [3.5, '#6e6259'], raceway: [10, '#6a6f77'], busway: [7, '#7b7f86'] };
const BIG = new Set(['motorway', 'trunk', 'primary', 'secondary', 'rail']);
const WALLS = ['#e9e1d3', '#dfe5ec', '#efd9c6', '#d8d2c4', '#c9b8a6', '#b9c4cf', '#e8e8e8', '#cfa58c', '#b8735a', '#d9c7a0'].map(hex);
const TALL = ['#9fb3c4', '#b7c3cc', '#8fa3b5', '#c9cdd1', '#a7aeb6'].map(hex);
const ROOFS = ['#7b8088', '#8a5a44', '#5f6670', '#9a8f84', '#6d4b3d', '#4f565e', '#a9acb0'].map(hex);
const hash = n => { const s = Math.sin(n * 12.9898) * 43758.5453; return s - Math.floor(s); };

self.onmessage = e => {
  const { id, buf, Wm, Hm, near, skip } = e.data;
  try { const o = build(id, buf, Wm, Hm, near, skip); self.postMessage(o, [o.t.buffer, o.w.buffer, o.g.buffer, o.gc.buffer, o.r.buffer, o.rc.buffer, o.b.buffer, o.bn.buffer, o.bc.buffer]); }
  catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};

function build(id, buf, Wm, Hm, near, skip) {
  const vt = new VectorTile(new Pbf(new Uint8Array(buf)));
  const gP = [], gC = [], rP = [], rC = [], bP = [], bN = [], bC = [], labels = [], trees = [], wP = [];
  let seedN = 1; const rnd = () => { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; };
  let ext = 4096;
  const sx = v => v * Wm / ext, sz = v => v * Hm / ext;
  // flat polygon at height y
  const fill = (rings, y, col) => {
    const flat = [], holes = [];
    for (let r = 0; r < rings.length; r++) { if (r) holes.push(flat.length / 2); for (const p of rings[r]) flat.push(sx(p.x), sz(p.y)); }
    const tri = earcut(flat, holes);
    // earcut winds them facing down in these coordinates; flip each triangle so it faces the sky
    for (let i = 0; i < tri.length; i += 3) for (const j of [0, 2, 1]) { const k = tri[i + j] * 2; gP.push(flat[k], y, flat[k + 1]); gC.push(col[0], col[1], col[2]); }
  };
  const polys = (layer, fn) => {
    const L = vt.layers[layer]; if (!L) return; ext = L.extent;
    for (let i = 0; i < L.length; i++) { const f = L.feature(i); if (f.type !== 3) continue; for (const rings of classifyRings(f.loadGeometry())) fn(f, rings, i); }
  };
  // the land under everything
  gP.push(0, 0, 0, Wm, 0, Hm, Wm, 0, 0, 0, 0, 0, 0, 0, Hm, Wm, 0, Hm); for (let i = 0; i < 6; i++) gC.push(...C.base);
  polys('landcover', (f, rings, i) => { const c = f.properties.class; fill(rings, 0.03, c === 'farmland' ? FIELDS[(hash(i * 7 + rings[0][0].x) * FIELDS.length) | 0] : C[c] || C.grass); });
  polys('landuse', (f, rings) => { const c = C[f.properties.class]; if (c) fill(rings, 0.06, c); });
  polys('park', (f, rings) => fill(rings, 0.08, C.park));
  // trees scattered through woods and parks on the close tiles
  const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  const scatter = (rings, per) => {
    let mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9; for (const p of rings[0]) { mnx = Math.min(mnx, p.x); mxx = Math.max(mxx, p.x); mny = Math.min(mny, p.y); mxy = Math.max(mxy, p.y); }
    mnx = Math.max(0, mnx); mny = Math.max(0, mny); mxx = Math.min(ext, mxx); mxy = Math.min(ext, mxy); if (mxx <= mnx || mxy <= mny) return;
    const area = sx(mxx - mnx) * sz(mxy - mny), n = Math.min(900, area / per);
    for (let k = 0; k < n && trees.length < 9000; k++) { const x = mnx + rnd() * (mxx - mnx), y = mny + rnd() * (mxy - mny); if (inRing(x, y, rings[0]) && !rings.slice(1).some(h => inRing(x, y, h))) trees.push(sx(x), sz(y), 0.7 + rnd() * 0.8); }
  };
  if (near) { polys('landcover', (f, rings) => { if (f.properties.class === 'wood') scatter(rings, 140); }); polys('park', (f, rings) => scatter(rings, 500)); }
  polys('aeroway', (f, rings) => fill(rings, 0.09, C.runway));
  polys('water', (f, rings) => fill(rings, 0.12, C.water));
  // roads and rails: ribbons, wider far away so the big ones still read from up high
  const ribbon = (pts, w, y, col) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const x0 = sx(pts[i].x), z0 = sz(pts[i].y), x1 = sx(pts[i + 1].x), z1 = sz(pts[i + 1].y), L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.01) continue;
      const nx = -(z1 - z0) / L * w / 2, nz = (x1 - x0) / L * w / 2;
      rP.push(x0 - nx, y, z0 - nz, x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz, x0 - nx, y, z0 - nz, x0 + nx, y, z0 + nz, x1 + nx, y, z1 + nz);
      for (let k = 0; k < 6; k++) rC.push(col[0], col[1], col[2]);
    }
  };
  const lines = (layer, fn) => { const L = vt.layers[layer]; if (!L) return; ext = L.extent; for (let i = 0; i < L.length; i++) { const f = L.feature(i); if (f.type !== 2) continue; for (const line of f.loadGeometry()) fn(f, line); } };
  lines('waterway', (f, line) => ribbon(line, f.properties.class === 'river' ? 16 : 5, 0.13, C.water));
  lines('transportation', (f, line) => {
    const cls = f.properties.class, r = ROAD[cls]; if (!r) return;
    if (f.properties.brunnel === 'tunnel') return;
    if (!near && !BIG.has(cls)) return;
    const w = r[0] * (f.properties.ramp ? 0.6 : 1) * (near ? 1 : 2), y = (cls === 'motorway' || cls === 'trunk' ? 0.2 : 0.16) + (f.properties.brunnel === 'bridge' ? 0.05 : 0);
    ribbon(line, w, y, hex(r[1]));
    // dashed lane lines down the big roads on close tiles
    if (near && (cls === 'motorway' || cls === 'trunk' || cls === 'primary') && !f.properties.ramp) {
      let run = 0;
      for (let i = 0; i < line.length - 1; i++) {
        const x0 = sx(line[i].x), z0 = sz(line[i].y), x1 = sx(line[i + 1].x), z1 = sz(line[i + 1].y), L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.01) continue;
        const ux = (x1 - x0) / L, uz = (z1 - z0) / L;
        for (let d = (12 - run % 12) % 12; d < L; d += 12) { const e = Math.min(L, d + 4); const a = [x0 + ux * d, z0 + uz * d], b = [x0 + ux * e, z0 + uz * e], nx = -uz * 0.18, nz = ux * 0.18, yy = y + 0.04;
          rP.push(a[0] - nx, yy, a[1] - nz, b[0] + nx, yy, b[1] + nz, b[0] - nx, yy, b[1] - nz, a[0] - nx, yy, a[1] - nz, a[0] + nx, yy, a[1] + nz, b[0] + nx, yy, b[1] + nz); for (let k = 0; k < 6; k++) rC.push(0.93, 0.92, 0.86); }
        run += L;
      }
    }
  });
  // buildings, only on the close tiles
  if (near) polys('building', (f, rings, i) => {
    const o = rings[0]; let cx = 0, cy = 0; for (const p of o) { cx += p.x; cy += p.y; } cx /= o.length; cy /= o.length;
    if (cx < 0 || cy < 0 || cx >= ext || cy >= ext) return; // each building belongs to one tile only
    const mx = sx(cx), mz = sz(cy);
    if (skip && Math.hypot(mx - skip[0], mz - skip[1]) < skip[2]) return;
    const h = Math.max(3, +f.properties.render_height || 6), h0 = Math.max(0, +f.properties.render_min_height || 0), seed = cx * 3.1 + cy * 7.7 + i;
    const wall = typeof f.properties.colour === 'string' && /^#[0-9a-f]{6}$/i.test(f.properties.colour) ? hex(f.properties.colour) : h > 24 ? TALL[(hash(seed) * TALL.length) | 0] : WALLS[(hash(seed) * WALLS.length) | 0];
    const roof = h > 24 ? hex('#8d939a') : ROOFS[(hash(seed + 1) * ROOFS.length) | 0];
    for (const ring of rings) for (let k = 0; k < ring.length - 1; k++) {
      const x0 = sx(ring[k].x), z0 = sz(ring[k].y), x1 = sx(ring[k + 1].x), z1 = sz(ring[k + 1].y), L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) continue;
      const nx = (z1 - z0) / L, nz = -(x1 - x0) / L;
      bP.push(x0, h0, z0, x1, h0, z1, x1, h, z1, x0, h0, z0, x1, h, z1, x0, h, z0);
      // a few windows on each wall that glow at night
      if (L > 5 && h > 6 && wP.length < 120000) for (let fl = h0 + 2.2; fl < h - 1.5; fl += 3.2) for (let d = 1.5; d < L - 1.5; d += 3.4) { if (rnd() > 0.32) continue; const ax = x0 + (x1 - x0) * d / L + nx * 0.08, az = z0 + (z1 - z0) * d / L + nz * 0.08, bx = ax + (x1 - x0) / L * 1.3, bz = az + (z1 - z0) / L * 1.3; wP.push(ax, fl, az, bx, fl, bz, bx, fl + 1.4, bz, ax, fl, az, bx, fl + 1.4, bz, ax, fl + 1.4, az); }
      for (const top of [0, 0, 1, 0, 1, 1]) { bN.push(nx, 0, nz); const s = top ? 1 : 0.72; bC.push(wall[0] * s, wall[1] * s, wall[2] * s); }
    }
    const flat = [], holes = [];
    for (let r = 0; r < rings.length; r++) { if (r) holes.push(flat.length / 2); for (const p of rings[r]) flat.push(sx(p.x), sz(p.y)); }
    const tri = earcut(flat, holes);
    for (let t = 0; t < tri.length; t += 3) for (const j of [0, 2, 1]) { const k = tri[t + j] * 2; bP.push(flat[k], h, flat[k + 1]); bN.push(0, 1, 0); bC.push(roof[0], roof[1], roof[2]); }
  });
  // town names for the far tiles
  if (!near) { const L = vt.layers.place; if (L) for (let i = 0; i < L.length; i++) { const f = L.feature(i), c = f.properties.class; if (!/^(city|town|village)$/.test(c) || !f.properties.name) continue; const p = f.loadGeometry()[0][0]; if (p.x < 0 || p.y < 0 || p.x >= L.extent || p.y >= L.extent) continue; labels.push({ name: String(f.properties['name:latin'] || f.properties.name).slice(0, 40), cls: c, x: p.x * Wm / L.extent, z: p.y * Hm / L.extent }); } }
  const out = { id, t: new Float32Array(trees), w: new Float32Array(wP), g: new Float32Array(gP), gc: new Float32Array(gC), r: new Float32Array(rP), rc: new Float32Array(rC), b: new Float32Array(bP), bn: new Float32Array(bN), bc: new Float32Array(bC), labels };
  return out;
}
