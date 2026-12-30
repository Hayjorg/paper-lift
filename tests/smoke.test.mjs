// Big-screen smoke test in jsdom (node-canvas for textures, a fake WebGL renderer): title, a solo flight on the keyboard,
// results and scraps, the hangar, and a 3-player co-op flight with two simulated phones.
// Run: DEV=/path/with/node_modules/package.json node tests/smoke.test.mjs
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(process.env.DEV || import.meta.url);
const { JSDOM } = require('jsdom');
const root = new URL('../', import.meta.url);
const html = fs.readFileSync(new URL('index.html', root), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { url: 'https://hayjorg.github.io/paper-lift/', pretendToBeVisual: true, runScripts: 'outside-only' });
const w = dom.window;
const { createCanvas } = require('canvas');
w.HTMLCanvasElement.prototype.getContext = function () { if (!this._c) this._c = createCanvas(this.width || 300, this.height || 150); if (this._c.width !== this.width) { this._c.width = this.width; this._c.height = this.height; } return this._c.getContext('2d'); };
w.eval(fs.readFileSync(new URL('vendor/qrcode.js', root), 'utf8'));
const sockets = [];
w.WebSocket = class { constructor(u) { this.u = u; this.readyState = 1; sockets.push(this); setTimeout(() => this.onopen && this.onopen(), 0); } send(s) { this.sent = (this.sent || 0) + 1; this.last = s; } close() {} };
let clock = 0; const perf = { now: () => clock };
for (const k of ['window', 'document', 'navigator', 'localStorage', 'location', 'screen', 'WebSocket', 'getComputedStyle', 'HTMLElement', 'KeyboardEvent', 'Event']) { try { Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true }); } catch (e) {} }
Object.defineProperty(globalThis, 'performance', { value: perf, configurable: true });
globalThis.addEventListener = w.addEventListener.bind(w); globalThis.devicePixelRatio = 1; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.confirm = () => true;
const draws = []; globalThis.__paperLiftRenderer = () => ({ setPixelRatio() {}, setSize() {}, setViewport(...a) { draws.push(a); }, setScissor() {}, setScissorTest() {}, render() {} });
let rafs = []; globalThis.requestAnimationFrame = f => rafs.push(f);
const errors = []; w.addEventListener('error', e => errors.push(e.message));
const step = (sec) => { for (let i = 0; i < sec * 60; i++) { clock += 1000 / 60; const f = rafs; rafs = []; f.forEach(fn => { try { fn(clock); } catch (e) { errors.push(e.stack); } }); } };
// load the modules with their real relative imports
const src = fs.readFileSync(new URL('js/main.js', root), 'utf8').replace(/from '\.\/(\w+)\.js(?:\?v=\d+)?'/g, (m, n) => `from '${new URL('js/' + n + '.js', root).href}'`);
const tmp = new URL('js/.main-run.mjs', root); fs.writeFileSync(tmp, src);
try { await import(tmp.href); } finally { fs.unlinkSync(tmp); }
await new Promise(r => setTimeout(r, 20));
const PL = w.__paperLift || globalThis.window.__paperLift;
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const key = (type, code) => w.dispatchEvent(new w.KeyboardEvent(type, { code, bubbles: true }));
const $ = id => w.document.getElementById(id);
step(0.5);
ok(!$('title').hidden, 'title shows');
ok(sockets.length > 0, 'pairing socket opened on the GitHub address');
ok($('pQR').innerHTML.includes('<svg'), 'QR code drawn');
// solo flight: hold space 0.65 s, release, then steer a bit and puff
key('keydown', 'Enter'); step(0.3);
ok(PL.G.mode === 'ready' && PL.G.planes.length === 1, 'flight starts with one plane');
key('keydown', 'Space'); step(0.65); key('keyup', 'Space'); step(0.2);
ok(PL.G.mode === 'fly' && PL.G.planes[0].state === 'fly', 'plane thrown');
const v0 = PL.G.planes[0].v; ok(v0 > 10, 'throw had power ' + v0.toFixed(1));
key('keydown', 'Space'); key('keyup', 'Space'); step(0.1);
ok(PL.G.planes[0].puffs < PL.G.planes[0].st.puffs, 'puff used');
const psi0 = PL.G.planes[0].psi; key('keydown', 'ArrowRight'); step(0.8); key('keyup', 'ArrowRight'); ok(PL.G.planes[0].psi > psi0 + 0.3, 'right arrow turns right ' + (PL.G.planes[0].psi - psi0).toFixed(2));
ok(PL.V.objs.size > 20, '3D world built: ' + PL.V.objs.size + ' objects');
let t = 0; while (PL.G.mode !== 'results' && t < 200) { step(1); t++; }
ok(PL.G.mode === 'results', `flight ended after ${t} s, ${Math.round(PL.G.planes[0].dist)} m`);
ok(PL.S().scraps > 0, 'earned scraps: ' + PL.S().scraps);
ok(/scraps/.test($('rTotal').textContent), 'results text: ' + $('rTotal').textContent);
// hangar: give scraps, buy the glider and the barn
const S = PL.S(); S.scraps = 500;
PL.openHangar(); step(0.1);
$('hList').querySelector('[data-buy-plane="glider"]').click(); step(0.1);
ok(S.planes.includes('glider') && S.plane === 'glider', 'bought and picked the Wide Glider');
$('hangar').querySelector('[data-tab="spots"]').click();
$('hList').querySelector('[data-buy-spot="barn"]').click();
ok(S.spot === 'barn' && S.scraps === 500 - 120 - 200, 'unlocked the Barn Loft, scraps ' + S.scraps);
$('hangar').querySelector('[data-tab="upgrades"]').click();
$('hList').querySelector('[data-buy-up="snap"]').click();
ok((S.up.snap | 0) === 1, 'bought a launcher level');
PL.closeHangar(); step(0.1);
ok(!$('title').hidden && /Wide Glider from the Barn Loft/.test($('tSel').textContent), 'title shows the new pick');
// co-op: two phones join, everyone throws
const relay = sockets[0];
const fromPad = (m) => relay.onmessage({ data: JSON.stringify({ t: `planes/v1/${$('pCode').textContent}/pad`, m }) });
const ph = { a: { bs: 0, go: 0 }, b: { bs: 0, go: 0 } };
const sendPad = (pid, th) => fromPad({ k: 'pad', id: pid, p: 0.1, th: th ? 1 : 0, bs: ph[pid].bs, go: ph[pid].go, ps: 0, hg: 0 });
key('keydown', 'KeyW'); key('keyup', 'KeyW');
sendPad('a', 0); sendPad('b', 0); step(0.2);
ph.a.go++; sendPad('a', 0); step(0.2);
ok(PL.G.mode === 'ready' && PL.G.planes.length === 3, 'co-op flight: keyboard + 2 phones = ' + PL.G.planes.length);
// phones hold throw for 0.6 s, keep sending
for (let i = 0; i < 36; i++) { sendPad('a', 1); sendPad('b', 1); step(1 / 60); }
sendPad('a', 0); sendPad('b', 0);
key('keydown', 'Space'); step(0.6); key('keyup', 'Space');
for (let i = 0; i < 30; i++) { sendPad('a', 0); sendPad('b', 0); step(1 / 60); }
ok(PL.G.planes.every(p => p.state === 'fly'), 'all three planes flying');
draws.length = 0; step(0.1); ok(draws.length >= 3 && draws.at(-1)[2] === 640, 'split screen: 3 views of 640 px');
await new Promise(r => setTimeout(r, 450));
const tvMsg = JSON.parse(relay.last); ok(tvMsg.m && tvMsg.m.k === 'tv' && tvMsg.m.seats.length === 3, 'tv tells phones their seats');
t = 0; while (PL.G.mode !== 'results' && t < 240) { for (let i = 0; i < 60; i++) { sendPad('a', 0); sendPad('b', 0); step(1 / 60); } t++; }
ok(PL.G.mode === 'results', `co-op flight ended after ${t} s: ${PL.G.planes.map(p => Math.round(p.dist) + ' m').join(', ')}`);
ok(PL.G.results.coop > 0, 'co-op bonus ' + PL.G.results.coop);
ok(/flew farthest/.test(w.document.getElementById('rTitle').textContent) && /Wins tonight/.test(w.document.getElementById('rSub').textContent), 'party results name a winner: ' + w.document.getElementById('rTitle').textContent);
ok(w.document.querySelectorAll('#pSeats .seat').length === 4, 'the phone card shows 4 player spots');
ok($('rRows').children.length === 3, 'three result rows');
// four players: a third phone joins and everyone flies again
ph.c = { bs: 0, go: 0 };
for (let i = 0; i < 10; i++) { sendPad('a', 0); sendPad('b', 0); sendPad('c', 0); step(1 / 60); }
key('keydown', 'Enter'); key('keyup', 'Enter'); step(0.3);
for (let i = 0; i < 10; i++) { sendPad('a', 0); sendPad('b', 0); sendPad('c', 0); step(1 / 60); }
ok(PL.G.planes.length === 4, 'four players: keyboard + 3 phones = ' + PL.G.planes.length);
for (let i = 0; i < 36; i++) { sendPad('a', 1); sendPad('b', 1); sendPad('c', 1); step(1 / 60); }
sendPad('a', 0); sendPad('b', 0); sendPad('c', 0);
key('keydown', 'Space'); step(0.6); key('keyup', 'Space');
for (let i = 0; i < 30; i++) { sendPad('a', 0); sendPad('b', 0); sendPad('c', 0); step(1 / 60); }
ok(PL.G.planes.every(p => p.state === 'fly'), 'all four planes flying');
draws.length = 0; step(0.1); ok(draws.length >= 4 && draws.slice(-4).every(d => d[2] === 640 && d[3] === 360), 'split screen: 4 views of 640 x 360');
t = 0; while (PL.G.mode !== 'results' && t < 240) { for (let i = 0; i < 60; i++) { sendPad('a', 0); sendPad('b', 0); sendPad('c', 0); step(1 / 60); } t++; }
ok(PL.G.mode === 'results' && $('rRows').children.length === 4 && /flew farthest/.test($('rTitle').textContent), 'four-player flight ends with 4 rows and a winner');
// a real town, with the map servers stubbed out
const lat0 = 40, lon0 = -105, kx = Math.cos(lat0 * Math.PI / 180) * 111320, kz = 110574, ll = (x, z) => ({ lat: lat0 - z / kz, lon: lon0 + x / kx });
const els = []; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (i || j) els.push({ type: 'way', tags: { building: 'apartments' }, geometry: [ll(i * 50, j * 50), ll(i * 50 + 20, j * 50), ll(i * 50 + 20, j * 50 + 20), ll(i * 50, j * 50 + 20), ll(i * 50, j * 50)] });
for (let i = -4; i <= 4; i++) els.push({ type: 'way', tags: { highway: 'residential' }, geometry: [ll(i * 50 - 15, -250), ll(i * 50 - 15, 250)] });
globalThis.fetch = async (url) => ({ ok: true, json: async () => String(url).includes('nominatim') ? [{ lat: String(lat0), lon: String(lon0), display_name: 'Testville, Somewhere, Earth' }] : { elements: els } });
PL.showTitle(); await PL.loadTown('Testville');
ok(PL.town() && PL.town().buildings.length === 80, 'town loaded: ' + (PL.town() && PL.town().buildings.length) + ' buildings');
ok(/Testville/.test($('townState').textContent) && !$('osm').hidden, 'town named, map credit shown');
key('keydown', 'Enter'); step(0.5);
ok(PL.V.townHas(), '3D town built');
key('keydown', 'Space'); step(0.6); key('keyup', 'Space');
t = 0; while (PL.G.mode !== 'results' && t < 120) { step(1); t++; }
ok(PL.G.mode === 'results', 'town flight ended: ' + Math.round(PL.G.planes[0].dist) + ' m' + (PL.G.planes[0].crashed ? ', hit a building' : ''));
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
console.log(fail ? `${fail} failed` : 'smoke ok');
process.exit(fail ? 1 : 0);
