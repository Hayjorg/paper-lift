// Real towns from OpenStreetMap: look up a place by name, fetch its buildings, streets, parks, water and
// parking lots around the middle, and turn them into simple game shapes in meters.
// Map data © OpenStreetMap contributors (ODbL). The game shows that credit whenever a town is loaded.
// Pure logic except for the two fetch calls, so the shaping and collision run in tests too.

export const RADIUS = 700;   // meters of real town around the launch spot
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

export async function geocode(name) {
  const r = await fetch(`${NOMINATIM}?format=json&limit=1&q=${encodeURIComponent(name)}`, { headers: { 'Accept-Language': 'en' } });
  if (!r.ok) throw new Error('The place search is busy. Try again in a minute.');
  const a = await r.json();
  if (!a.length) throw new Error(`Couldn't find "${name}". Try adding the state or country.`);
  return { lat: +a[0].lat, lon: +a[0].lon, name: a[0].display_name.split(',').slice(0, 3).join(',') };
}

const query = A => `[out:json][timeout:30];(way["building"]${A};way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service|pedestrian)$"]${A};way["leisure"~"^(park|pitch|garden|playground)$"]${A};way["landuse"~"^(grass|recreation_ground|forest|meadow)$"]${A};way["natural"~"^(water|wood)$"]${A};way["amenity"="parking"]${A};);out geom qt;`;
async function overpass(q, lat0, lon0) {
  let last = null;
  for (const url of OVERPASS) {
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (!r.ok) { last = new Error('The map server is busy (' + r.status + '). Try again in a minute.'); continue; }
      const d = await r.json();
      return compact(d.elements || [], lat0, lon0);
    } catch (e) { last = e; }
  }
  throw last || new Error('Could not reach the map server.');
}
export const fetchTown = (lat, lon, radius = RADIUS) => overpass(query(`(around:${radius},${lat},${lon})`), lat, lon);

/* ---------- more map as you fly: square tiles beyond the first circle ---------- */
export const TILE = 400;
const KX = lat => Math.cos(lat * Math.PI / 180) * 111320, KZ = 110574;
// the tiles a point at (x, z) will soon need, nearest first, that are neither loaded, loading nor inside the first circle
export function tilesNeeded(T, x, z, reach = 420) {
  // well inside the first circle there is nothing to fetch yet
  if (Math.hypot(x - T.center[0], z - T.center[1]) < T.radius - reach * 0.6) return [];
  const out = [], i0 = Math.floor((x - reach) / TILE), i1 = Math.floor((x + reach) / TILE), j0 = Math.floor((z - reach) / TILE), j1 = Math.floor((z + reach) / TILE);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const key = i + ',' + j; if (T.tiles.has(key)) continue;
    const cx = (i + 0.5) * TILE, cz = (j + 0.5) * TILE;
    if (Math.hypot(cx - x, cz - z) > reach + TILE * 0.71) continue;
    // a tile whose corners all sit inside the first circle came with the town
    const corners = [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].map(([a, c]) => Math.hypot(a * TILE - T.center[0], c * TILE - T.center[1]));
    if (Math.max(...corners) < T.radius - 10) { T.tiles.set(key, 'done'); continue; }
    out.push({ key, i, j, d: Math.hypot(cx - x, cz - z) });
  }
  return out.sort((a, b) => a.d - b.d);
}
export function fetchTile(T, i, j) {
  const kx = KX(T.lat), [sx, sz] = T.shift;
  const w = T.lon + (i * TILE + sx) / kx, e = T.lon + ((i + 1) * TILE + sx) / kx;
  const n = T.lat - (j * TILE + sz) / KZ, s2 = T.lat - ((j + 1) * TILE + sz) / KZ;
  return overpass(query(`(${s2.toFixed(6)},${w.toFixed(6)},${n.toFixed(6)},${e.toFixed(6)})`), T.lat, T.lon);
}

// Keep only what the game uses, already in meters, so it is small enough to remember in the browser.
const KEEP = ['building', 'height', 'building:levels', 'min_height', 'building:min_level', 'highway', 'leisure', 'landuse', 'natural', 'amenity', 'roof:colour', 'building:colour'];
export function compact(elements, lat0, lon0) {
  const kx = Math.cos(lat0 * Math.PI / 180) * 111320, kz = 110574;
  const out = [];
  for (const e of elements) {
    if (e.type !== 'way' || !e.geometry || e.geometry.length < 2) continue;
    const tags = {}; for (const k of KEEP) if (e.tags && e.tags[k] != null) tags[k] = e.tags[k];
    // x = east, z = south (so that +z is to your right when you face east, the way you throw)
    const pts = e.geometry.map(p => [Math.round((p.lon - lon0) * kx * 10) / 10, Math.round(-(p.lat - lat0) * kz * 10) / 10]);
    out.push({ id: e.id, tags, pts });
  }
  return { lat: lat0, lon: lon0, ways: out };
}

const hash = (n) => { n = (n | 0) * 374761393; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const num = v => { const m = String(v || '').match(/[\d.]+/); return m ? parseFloat(m[0]) : NaN; };
const ROAD_W = { motorway: 14, trunk: 12, primary: 11, secondary: 9, tertiary: 8, residential: 6.5, unclassified: 6, living_street: 5, service: 4, pedestrian: 5 };
const BUILDING_H = { house: 7, detached: 7, semidetached_house: 7, residential: 8, terrace: 9, apartments: 14, garage: 3, garages: 3, shed: 2.6, roof: 4, commercial: 10, retail: 7, office: 18, industrial: 9, warehouse: 9, church: 16, cathedral: 30, school: 10, university: 14, hospital: 20, hotel: 20, civic: 12, public: 12, parking: 10, stadium: 18, train_station: 12, barn: 8, farm_auxiliary: 6, greenhouse: 4, hut: 3, cabin: 4, kiosk: 3 };
const WALLS = ['#e9e1d3', '#dfe5ec', '#efd9c6', '#d8d2c4', '#c9b8a6', '#b9c4cf', '#e8e8e8', '#cfa58c', '#a8705a', '#d9c7a0'];
const ROOFS = ['#7b8088', '#8a5a44', '#5f6670', '#9a8f84', '#6d4b3d', '#4f565e'];

export function polyArea(p) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return a / 2; }
export function inPoly(x, z, p) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i], [xj, zj] = p[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// Turn the compact map into buildings with heights, streets with widths, open areas, and a collision grid.
// clear: keep the launch spot itself free of anything taller than the launch.
export function shapeTown(map, { clear = 14 } = {}) {
  const T = { lat: map.lat, lon: map.lon, buildings: [], roads: [], areas: [], grid: new Map(), cell: 25, radius: RADIUS, maxH: 0, seen: new Set(), shift: [0, 0], center: [0, 0], launchH: 0, tiles: new Map() };
  addWays(T, map.ways, false);
  // throw from the tallest roof near the middle of town: move everything so that roof's middle is the launch spot
  const near = T.buildings.filter(b => Math.hypot(b.cx, b.cz) < 160 && b.area > 120 && b.minH === 0).sort((a, b) => b.h - a.h)[0];
  if (near) {
    const ox = near.cx, oz = near.cz;
    for (const b of T.buildings) moveBuilding(b, ox, oz);
    for (const r of T.roads) r.pts = r.pts.map(p => [p[0] - ox, p[1] - oz]);
    for (const a of T.areas) a.pts = a.pts.map(p => [p[0] - ox, p[1] - oz]);
    near.launch = true; T.launchH = near.h; T.shift = [ox, oz]; T.center = [-ox, -oz];
  }
  T.buildings = T.buildings.filter(b => b.launch || !b.pts.some(([x, z]) => Math.hypot(x, z) < clear) || b.h < T.launchH - 2);
  for (const b of T.buildings) gridAdd(T, b);
  return T;
}
function moveBuilding(b, ox, oz) { b.pts = b.pts.map(p => [Math.round((p[0] - ox) * 10) / 10, Math.round((p[1] - oz) * 10) / 10]); b.box = [b.box[0] - ox, b.box[1] - oz, b.box[2] - ox, b.box[3] - oz]; b.cx -= ox; b.cz -= oz; }
function gridAdd(T, b) {
  const [mnx, mnz, mxx, mxz] = b.box;
  for (let i = Math.floor(mnx / T.cell); i <= Math.floor(mxx / T.cell); i++) for (let j = Math.floor(mnz / T.cell); j <= Math.floor(mxz / T.cell); j++) { const k = i + ',' + j; if (!T.grid.has(k)) T.grid.set(k, []); T.grid.get(k).push(b); }
}
// Add ways to the town and return just the new pieces (for drawing and for new updrafts).
// live: a stretch loaded later, so shift it like the first part and put it in the collision grid now.
export function addWays(T, ways, live = true) {
  const piece = { buildings: [], roads: [], areas: [] }, [sx, sz] = live ? T.shift : [0, 0];
  for (const w of ways) {
    if (w.id != null) { if (T.seen.has(w.id)) continue; T.seen.add(w.id); }
    const t = w.tags, P = live ? w.pts.map(p => [p[0] - sx, p[1] - sz]) : w.pts;
    const closed = P.length > 3 && P[0][0] === P.at(-1)[0] && P[0][1] === P.at(-1)[1];
    if (t.building && closed) {
      let pts = P.slice(0, -1); if (pts.length < 3) continue;
      const area = Math.abs(polyArea(pts)); if (area < 6) continue;
      if (polyArea(pts) < 0) pts = pts.reverse(); // keep one winding
      const seed = Math.round(pts[0][0] * 7 + pts[0][1] * 13);
      let h = num(t.height);
      if (!(h > 0)) { const lv = num(t['building:levels']); h = lv > 0 ? lv * 3.2 + 1.2 : (BUILDING_H[t.building] || 7) * (0.85 + hash(seed) * 0.35); }
      h = Math.min(h, 320);
      let minH = num(t.min_height); if (!(minH >= 0)) { const ml = num(t['building:min_level']); minH = ml > 0 ? ml * 3.2 : 0; }
      if (minH >= h) minH = 0;
      const b = { id: T.buildings.length, pts, h, minH, area, kind: t.building, wall: safeColor(t['building:colour']) || WALLS[(hash(seed) * WALLS.length) | 0], roof: safeColor(t['roof:colour']) || ROOFS[(hash(seed + 1) * ROOFS.length) | 0], seed };
      let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9; for (const [x, z] of pts) { mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mnz = Math.min(mnz, z); mxz = Math.max(mxz, z); }
      b.box = [mnx, mnz, mxx, mxz]; b.cx = (mnx + mxx) / 2; b.cz = (mnz + mxz) / 2;
      b.style = h < 11 && area < 450 ? 'house' : 'block';
      if (live && Math.hypot(b.cx, b.cz) < 30) continue; // never drop a building onto the launch spot
      T.buildings.push(b); piece.buildings.push(b); T.maxH = Math.max(T.maxH, h);
      if (live) gridAdd(T, b);
    } else if (t.highway) {
      const r = { pts: P, w: ROAD_W[t.highway] || 6, kind: t.highway }; T.roads.push(r); piece.roads.push(r);
    } else if (closed) {
      const kind = t.amenity === 'parking' ? 'parking' : t.natural === 'water' ? 'water' : (t.natural === 'wood' || t.landuse === 'forest') ? 'wood' : 'park';
      const pts = P.slice(0, -1); if (pts.length < 3) continue;
      const a = { pts: polyArea(pts) < 0 ? pts.reverse() : pts, kind, area: Math.abs(polyArea(pts)) }; T.areas.push(a); piece.areas.push(a);
    }
  }
  return piece;
}
function safeColor(c) { return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c.trim()) ? c.trim() : null; }

// Is this point inside a building? Returns the building, or null.
export function hitBuilding(T, x, y, z) {
  if (!T) return null;
  const list = T.grid.get(Math.floor(x / T.cell) + ',' + Math.floor(z / T.cell)); if (!list) return null;
  for (const b of list) {
    if (y > b.h || y < b.minH) continue;
    const [a, c, d, e] = b.box; if (x < a || x > d || z < c || z > e) continue;
    if (inPoly(x, z, b.pts)) return b;
  }
  return null;
}

// Where the town makes rising air: over big parking lots, wide flat roofs, and sunny parks.
export function townDrafts(T, rnd, existing = []) {
  const out = [];
  const add = (x, z, r, base, kind, boost) => { if (Math.hypot(x, z) < 20) return; if (out.some(d => Math.hypot(d.x - x, d.z - z) < d.r + r + 8) || existing.some(d => Math.hypot(d.x - x, d.z - z) < d.r + r + 8)) return; out.push({ x, z, r, base, kind, boost }); };
  const lots = T.areas.filter(a => a.kind === 'parking' && a.area > 600).sort((a, b) => b.area - a.area);
  for (const a of lots.slice(0, 40)) { const c = centroid(a.pts); add(c[0], c[1], Math.min(16, 7 + Math.sqrt(a.area) * 0.15), 0, 'lot', 1.05); }
  const roofs = T.buildings.filter(b => b.area > 900).sort((a, b) => b.area - a.area);
  for (const b of roofs.slice(0, 50)) add(b.cx, b.cz, Math.min(15, 7 + Math.sqrt(b.area) * 0.12), b.h, 'vent', 1 + Math.min(0.4, b.h / 120));
  const parks = T.areas.filter(a => a.kind === 'park' && a.area > 2500);
  for (const a of parks.slice(0, 20)) { const c = centroid(a.pts); add(c[0], c[1], 10 + rnd() * 4, 0, 'field', 0.95); }
  return out;
}
function centroid(p) { let x = 0, z = 0; for (const q of p) { x += q[0]; z += q[1]; } return [x / p.length, z / p.length]; }

// Remember a loaded town in this browser, so the next visit doesn't fetch it again.
export function cacheKey(lat, lon) { return `paperlift.town.${lat.toFixed(4)},${lon.toFixed(4)}`; }
