// Map data for real towns, kept on this device so towns you've flown before load with no internet.
// It lives in the browser's Cache Storage, which has room for many towns. (Older versions used
// localStorage, which fills up after two or three towns, and then saving your progress could fail.)
// Where Cache Storage isn't there, it falls back to localStorage. Nothing is sent anywhere.
const CACHE = 'paperlift-maps';
const OLD = ['paperlift.town2.', 'paperlift.tile2.'];
const url = k => new URL('./__maps/' + encodeURIComponent(k), location.href).href;
let box = null;
async function open() {
  if (box) return box;
  if (typeof caches === 'undefined') throw new Error('no cache storage');
  return (box = await caches.open(CACHE));
}
export async function getMap(k) {
  try { const r = await (await open()).match(url(k)); if (r) return await r.json(); } catch (e) {}
  try { const raw = localStorage.getItem(k); if (raw) return JSON.parse(raw); } catch (e) {}
  return null;
}
export async function putMap(k, v) {
  const s = JSON.stringify(v);
  try { await (await open()).put(url(k), new Response(s, { headers: { 'content-type': 'application/json' } })); return true; } catch (e) {}
  try { localStorage.setItem(k, s); return true; } catch (e) {}
  return false;
}
// move map data that older versions kept in localStorage over to Cache Storage
export async function moveOld() {
  let keys = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && OLD.some(p => k.startsWith(p))) keys.push(k); } } catch (e) { return; }
  try { await open(); } catch (e) { return; }
  for (const k of keys) {
    try { const raw = localStorage.getItem(k); if (raw && await putMap(k, JSON.parse(raw))) localStorage.removeItem(k); } catch (e) {}
  }
}
// keep the towns in `keep` (each {lat, lon}) and the stretches flown around them; drop the rest
export async function prune(keep) {
  let c; try { c = await open(); } catch (e) { return; }
  const ids = keep.filter(t => t && Number.isFinite(t.lat) && Number.isFinite(t.lon))
    .map(t => ['paperlift.town2.' + t.lat.toFixed(4) + ',' + t.lon.toFixed(4), 'paperlift.tile2.' + t.lat.toFixed(5) + ',' + t.lon.toFixed(5) + '.']);
  if (!ids.length) return;
  for (const req of await c.keys()) {
    const k = decodeURIComponent(req.url.split('/__maps/')[1] || '');
    if (!ids.some(([a, b]) => k === a || k.startsWith(b))) await c.delete(req);
  }
}
