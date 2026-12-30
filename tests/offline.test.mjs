// Offline check, no browser needed: sw.js lists every file the game loads, the pages pull nothing
// from other sites (no fonts, scripts or trackers), and with the network cut the service worker
// still answers the page, a versioned script and the phone page from its copy.
// Run: node tests/offline.test.mjs  (after sh tools/bump.sh)
import fs from 'fs';
import vm from 'vm';
const root = new URL('../', import.meta.url);
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const sw = fs.readFileSync(new URL('sw.js', root), 'utf8');
const files = JSON.parse(sw.match(/^const FILES = (\[.*\]);$/m)[1].replace(/'/g, '"'));
const walk = d => fs.readdirSync(new URL(d, root), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(d + e.name + '/') : [d + e.name]);
const need = [...fs.readdirSync(root).filter(f => /\.(html|webmanifest)$/.test(f)), 'icon.svg', ...['js/', 'vendor/', 'fonts/', 'textures/', 'games/'].filter(d => fs.existsSync(new URL(d, root))).flatMap(walk)].filter(f => !/\.(md|txt|mjs)$/.test(f) && !/\/\./.test(f) && !/\/tests\//.test(f));
const missing = need.filter(f => !files.includes(f));
ok(!missing.length, 'the offline copy lists every game file' + (missing.length ? ': missing ' + missing.join(', ') : ` (${files.length})`));
const gone = files.filter(f => f !== './' && !fs.existsSync(new URL(f, root)));
ok(!gone.length, 'every listed file exists' + (gone.length ? ': ' + gone.join(', ') : ''));
for (const page of ['index.html', 'phone.html']) {
  const h = fs.readFileSync(new URL(page, root), 'utf8');
  const ext = [...h.matchAll(/<(?:script|link)[^>]+(?:src|href)="(https?:[^"]+)"/g)].map(m => m[1]);
  ok(!ext.length, `${page} loads nothing from other sites` + (ext.length ? ': ' + ext.join(', ') : ''));
  ok(/serviceWorker\.register\('sw\.js'\)/.test(h), `${page} turns on the offline copy`);
}
const all = need.filter(f => /\.(js|html)$/.test(f) && !f.startsWith('vendor/')).map(f => fs.readFileSync(new URL(f, root), 'utf8')).join('\n');
ok(!/google-analytics|googletagmanager|\bgtag\(|plausible|mixpanel|posthog|sentry|hotjar|segment\.io|clarity\.ms|facebook\.net/i.test(all), 'no tracking or analytics code');

// run sw.js with a fake browser: install online, then go offline
const base = 'https://hayjorg.github.io/game/';
const store = new Map(); let online = true, lastFetch = null;
class Req { constructor(u, o = {}) { this.url = new URL(u, base).href; this.method = o.method || 'GET'; this.cache = o.cache; } }
class Res { constructor(body, o = {}) { this.body = body; this.ok = true; this.type = o.type || 'basic'; this.status = 200; } clone() { return new Res(this.body, { type: this.type }); } static error() { const r = new Res(null, { type: 'error' }); r.ok = false; return r; } }
const strip = u => u.split('?')[0];
const cacheObj = name => ({
  addAll: async reqs => { for (const r of reqs) store.set(name + ' ' + r.url, await fetchFake(r)); },
  put: async (k, r) => { store.set(name + ' ' + (typeof k === 'string' ? new URL(k, base).href : k.url), r); },
  match: async (k, o = {}) => { const u = typeof k === 'string' ? new URL(k, base).href : k.url; for (const [key, v] of store) { if (!key.startsWith(name + ' ')) continue; const ku = key.slice(name.length + 1); if (ku === u || (o.ignoreSearch && strip(ku) === strip(u))) return v; } }
});
const fetchFake = async r => { const u = typeof r === 'string' ? r : r.url; lastFetch = u; if (!online) throw new TypeError('Failed to fetch'); const p = strip(u).slice(base.length) || 'index.html'; if (!fs.existsSync(new URL(p, root))) { const x = new Res(null); x.ok = false; return x; } return new Res('file:' + p); };
const handlers = {};
const ctx = { self: { addEventListener: (t, f) => handlers[t] = f, skipWaiting() {}, clients: { claim() {} } }, location: new URL(base + 'sw.js'), URL, Request: Req, Response: Res, setTimeout, clearTimeout, Promise, fetch: fetchFake,
  caches: { open: async n => cacheObj(n), keys: async () => [...new Set([...store.keys()].map(k => k.split(' ')[0]))], delete: async n => { for (const k of [...store.keys()]) if (k.startsWith(n + ' ')) store.delete(k); return true; }, match: async (k, o) => { for (const n of new Set([...store.keys()].map(k => k.split(' ')[0]))) { const r = await cacheObj(n).match(k, o); if (r) return r; } } } };
ctx.self.location = ctx.location;
vm.runInNewContext(sw, ctx);
const fire = async (type, data = {}) => { let p; handlers[type]({ ...data, waitUntil: x => p = x, respondWith: x => p = x }); return await p; };
await fire('install'); await fire('activate');
online = false;
const get = async u => { const r = new Req(base + u); return fire('fetch', { request: r }); };
const js = files.find(f => /^js\/.*\.js$/.test(f));
for (const [u, want] of [['', 'index.html'], ['?c=ABCD', 'index.html'], ['phone.html?c=ABCD', 'phone.html'], [js + '?v=123', js], ['manifest.webmanifest', 'manifest.webmanifest']]) {
  const r = await get(u); ok(r && r.ok && r.body === 'file:' + want, `offline: ${u || '(start page)'} comes from the copy`);
}
console.log(fails ? `${fails} failed` : 'offline ok'); process.exit(fails ? 1 : 0);
