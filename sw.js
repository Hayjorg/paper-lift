// Offline play: the first visit keeps every file of the game on this device, so after that it
// loads and plays with no internet. tools/bump.sh writes the version and the file list below.
// Nothing here tracks anyone: it only stores the game's own files.
const PREFIX = 'paperlift-v';
const V = PREFIX + '1798907950';
const FILES = ['./', 'fonts/baloo2-latin-ext.woff2','fonts/baloo2-latin.woff2','fonts/baloo2.css','games/flapjack/icon.svg','games/flapjack/index.html','games/flapjack/js/main.js','games/flapjack/js/net.js','games/flapjack/js/sim.js','games/flapjack/js/sound.js','games/flapjack/manifest.webmanifest','games/flapjack/phone.html','icon.svg','index.html','js/data.js','js/journey.js','js/main.js','js/mapstore.js','js/net.js','js/planeicon.js','js/point.js','js/save.js','js/scene.js','js/sim.js','js/sound.js','js/town.js','js/vtworker.js','manifest.webmanifest','night.html','night.webmanifest','night/aim.js','night/bridge.js','night/hub.js','night/party.js','night/pointer-ui.js','night/relay.js','phone.html','remote.html','vendor/qrcode.js','vendor/three.module.min.js','vendor/vt/earcut.js','vendor/vt/pbf.js','vendor/vt/point-geometry.js','vendor/vt/vector-tile.js'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
// drop older copies of the game, but leave any other storage (saved map data) alone
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const offline = (req) => caches.open(V).then(c => c.match(req, { ignoreSearch: true }));
const keep = (key, r) => { if (r && r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(V).then(c => c.put(key, copy)); } return r; };
self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin) return;
  if (u.searchParams.has('v') || /\/(vendor|fonts|textures)\//.test(u.pathname)) {
    // versioned code, libraries, fonts and pictures never change under the same name: use the kept copy
    e.respondWith(caches.open(V).then(c => c.match(req)).then(hit => hit || fetch(req).then(r => keep(req, r)).catch(() => offline(req))));
    return;
  }
  // pages and the app manifest: try the network for the newest version, fall back to the kept copy
  // after 4 seconds on a weak signal, or at once with no internet
  const key = u.origin + u.pathname;
  e.respondWith(new Promise(done => {
    let settled = false; const finish = r => { if (!settled && r) { settled = true; done(r); } };
    const slow = setTimeout(() => offline(req).then(finish), 4000);
    fetch(req, { cache: 'no-cache' }).then(r => { clearTimeout(slow); finish(keep(key, r)); })
      .catch(() => { clearTimeout(slow); offline(req).then(r => { if (r) finish(r); else if (!settled) { settled = true; done(Response.error()); } }); });
  }));
});
