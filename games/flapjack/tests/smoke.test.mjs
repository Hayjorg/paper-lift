// Flapjack Stack big screen in jsdom with node-canvas: a key player and a phone join, bots fill the
// table, three full rounds play out, a champion is named, and pictures are saved for a look.
// Run: DEV=/path/with/node_modules/package.json node games/flapjack/tests/smoke.test.mjs [shots-folder]
import { createRequire } from 'module';
import fs from 'fs';
const require = createRequire(process.env.DEV || import.meta.url);
const { JSDOM } = require('jsdom');
const { createCanvas } = require('canvas');
const root = new URL('../', import.meta.url), shots = process.argv[2];
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const html = fs.readFileSync(new URL('index.html', root), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const dom = new JSDOM(html, { url: 'https://hayjorg.github.io/paper-lift/games/flapjack/', pretendToBeVisual: true, runScripts: 'outside-only' });
const w = dom.window;
let big = null;
w.HTMLCanvasElement.prototype.getContext = function () { if (!this._c) this._c = createCanvas(this.width || 300, this.height || 150); if (this._c.width !== this.width || this._c.height !== this.height) { this._c.width = this.width; this._c.height = this.height; } big = this._c; return this._c.getContext('2d'); };
for (const k of ['width', 'height']) Object.defineProperty(w.HTMLCanvasElement.prototype, k, { get() { return this['_' + k] || (k === 'width' ? 300 : 150); }, set(v) { this['_' + k] = v; if (this._c) this._c[k] = v; } });
w.eval(fs.readFileSync(new URL('../../vendor/qrcode.js', root), 'utf8'));
const sockets = [];
w.WebSocket = class { constructor(u) { this.u = u; sockets.push(this); setTimeout(() => this.onopen && this.onopen(), 0); } send(s) { this.last = s; } close() {} };
let clock = 0;
for (const k of ['window', 'document', 'navigator', 'localStorage', 'location', 'WebSocket', 'HTMLElement', 'KeyboardEvent', 'Event']) { try { Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true }); } catch (e) {} }
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
globalThis.addEventListener = w.addEventListener.bind(w); globalThis.devicePixelRatio = 1; globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
let rafs = []; globalThis.requestAnimationFrame = f => rafs.push(f);
const errors = []; w.addEventListener('error', e => errors.push(e.message));
const step = sec => { for (let i = 0; i < sec * 60; i++) { clock += 1000 / 60; const f = rafs; rafs = []; f.forEach(fn => { try { fn(clock); } catch (e) { errors.push(e.stack); } }); } };
const src = fs.readFileSync(new URL('js/main.js', root), 'utf8').replace(/from '\.\/(\w+)\.js(?:\?v=\d+)?'/g, (m, n) => `from '${new URL('js/' + n + '.js', root).href}'`);
const tmp = new URL('js/.main-run.mjs', root); fs.writeFileSync(tmp, src);
try { await import(tmp.href); } finally { fs.unlinkSync(tmp); }
await new Promise(r => setTimeout(r, 20));
const F = w.__flapjack || globalThis.__flapjack, $ = id => w.document.getElementById(id);
const snap = name => { if (shots && big) fs.writeFileSync(`${shots}/${name}.png`, big.toBuffer('image/png')); };
step(1);
const code = $('pCode').textContent;
ok(/^[A-Z]{4}$/.test(code) && $('pQR').innerHTML.includes('<svg'), 'lobby shows a join code and QR: ' + code);
const ws = sockets[0], fromPhone = m => ws.onmessage({ data: JSON.stringify({ t: `flapjack/v1/${code}/pad`, m }) });
// one key player and one phone
w.dispatchEvent(new w.KeyboardEvent('keydown', { code: 'KeyA' }));
fromPhone({ k: 'pad', id: 'phone1', d: 0 });
step(0.5);
ok(F.G.seats.length === 2 && F.G.seats[1].kind === 'phone' && !F.G.seats[1].ready, 'a key player and a phone join; the phone is not ready yet');
ok(/Waiting for 1 player/.test($('lobbyMsg').textContent), 'the lobby says who it waits for');
step(4); ok(F.G.mode === 'lobby', 'nothing starts while a phone is not ready');
await new Promise(r => setTimeout(r, 400));
const tv = () => JSON.parse(ws.last).m;
ok(tv().seats[1] === 'phone1', 'the phone is told its seat');
let pd = 0; fromPhone({ k: 'pad', id: 'phone1', d: ++pd }); step(0.5);
ok(F.G.startAt > 0, 'everyone ready: the start countdown begins');
snap('1-lobby');
step(3);
ok(F.G.mode === 'count' && F.G.round.players.length === 4, 'the round starts with 4 stacks (2 bots fill in)');
step(3.5); ok(F.G.mode === 'play', 'countdown done, playing');
// the key player and the phone drop when the pancake is close to center
const playRound = () => {
  let t = 0;
  while (F.G.mode === 'play' && t < 70) {
    const R = F.G.round;
    for (const i of [0, 1]) { const P = R.players[i]; if (P.out) continue; const top = P.stack[P.stack.length - 1]; if (Math.abs(P.mover.x - top.x) < 0.02) { if (i === 0) w.dispatchEvent(new w.KeyboardEvent('keydown', { code: 'KeyA' })); else fromPhone({ k: 'pad', id: 'phone1', d: ++pd }); } }
    step(1 / 60); t += 1 / 60;
    if (Math.abs(t - 20) < 0.01) snap('2-play');
  }
};
playRound();
ok(F.G.mode === 'results' && !$('results').hidden, 'round 1 ends with the results card');
ok(/(wins|tie) round 1/.test($('rTitle').textContent), 'a winner is named: ' + $('rTitle').textContent);
ok(F.G.round.players[0].stack.length > 8, 'the key player built a stack: ' + (F.G.round.players[0].stack.length - 1));
ok(F.G.round.players[1].stack.length > 8, 'the phone player built a stack: ' + (F.G.round.players[1].stack.length - 1));
step(0.6); snap('3-results');
fromPhone({ k: 'pad', id: 'phone1', d: ++pd }); step(0.2);
ok(F.G.mode === 'results', 'a press right away does not skip the results');
step(3); fromPhone({ k: 'pad', id: 'phone1', d: ++pd }); step(0.2);
ok(F.G.mode === 'count' && F.G.roundN === 2, 'a phone press moves on to round 2');
step(4); playRound(); step(10);
ok(F.G.mode === 'count' && F.G.roundN === 3, 'round 3 starts on its own after the results');
step(4); playRound();
ok(/Champion|crown/.test($('rTitle').textContent) && $('nextBtn').textContent === 'Play again', 'after 3 rounds a champion is named: ' + $('rTitle').textContent);
ok(F.G.wins.reduce((a, b) => a + b, 0) >= 3, 'wins tallied: ' + F.G.wins.join(' '));
step(16);
ok(F.G.mode === 'lobby' && F.G.seats.length === 2 && F.G.seats.every(s => !s.ready), 'back to the lobby, bots gone, everyone presses ready again');
// a phone that goes quiet gives its seat back
step(10); await new Promise(r => setTimeout(r, 400)); ok(F.G.seats.length === 1, 'a phone that left frees its seat');
// four phones, no bots: a fifth phone is turned away
F.toLobby(); F.G.seats.length = 0; step(0.2);
const pads = { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0 };
for (const id of Object.keys(pads)) fromPhone({ k: 'pad', id, d: 0 });
step(0.3);
ok(F.G.seats.length === 4 && F.G.seats.every(s => s.kind === 'phone') && !F.G.seats.some(s => s.id === 'p5'), 'four phones take the four seats; a fifth is turned away');
for (const id of ['p1', 'p2', 'p3', 'p4']) fromPhone({ k: 'pad', id, d: ++pads[id] });
step(3.5); step(4);
ok(F.G.mode === 'play' && F.G.round.players.length === 4 && F.G.seats.every(s => s.kind === 'phone'), 'a four-phone round with no bots');
// sloppy human timing: each phone drops about every 1.2 s wherever the pancake is
let tt = 0; while (F.G.mode === 'play' && tt < 70) { tt += 1 / 60; for (const [k, id] of ['p1', 'p2', 'p3', 'p4'].entries()) if (Math.random() < 1 / 72) fromPhone({ k: 'pad', id, d: ++pads[id] }); for (const id of ['p1', 'p2', 'p3', 'p4']) fromPhone({ k: 'pad', id, d: pads[id] }); step(1 / 60); }
const misses = F.G.round.players.reduce((a, P) => a + P.misses, 0);
ok(F.G.mode === 'results' && misses > 0 && F.G.round.players.every(P => !P.out || P.wait > 0), `sloppy players miss (${misses} misses) and keep getting fresh plates; the round still ends`);
ok($('rRows').children.length === 4, 'four rows in the results');
step(0.3); snap('4-four-phones');
ok(!errors.length, 'no page errors ' + errors.slice(0, 2).join(' | '));
console.log(fails ? `${fails} failed` : 'smoke ok'); process.exit(fails ? 1 : 0);
