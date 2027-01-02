// The Game Night remote in jsdom: joins, points with a fake orientation sensor, presses A, centers.
// DEV=/path/package.json node night/tests/remote.test.mjs
import { createRequire } from 'module'; import fs from 'fs';
const require = createRequire(process.env.DEV || import.meta.url); const { JSDOM } = require('jsdom');
const root = new URL('../../', import.meta.url);
const src = fs.readFileSync(new URL('remote.html', root), 'utf8');
const mod = src.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/'\.\/((?:js|night)\/\w+)\.js(?:\?v=\d+)?'/g, (m, n) => `'${new URL(n + '.js', root).href}'`);
const dom = new JSDOM(src.replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'https://hayjorg.github.io/paper-lift/remote.html#ABCD', pretendToBeVisual: true });
const w = dom.window, sent = []; let sock;
w.WebSocket = class { constructor(u) { sock = this; this.url = u; setTimeout(() => this.onopen && this.onopen(), 0); } send(s) { if (s !== 'ping') sent.push(JSON.parse(s)); } close() {} };
w.navigator.vibrate = () => true;
for (const k of ['window', 'document', 'navigator', 'localStorage', 'location', 'screen', 'WebSocket', 'getComputedStyle']) { try { Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true }); } catch (e) {} }
globalThis.addEventListener = w.addEventListener.bind(w); globalThis.removeEventListener = w.removeEventListener.bind(w);
let rafs = []; globalThis.requestAnimationFrame = f => rafs.push(f);
const tmp = new URL('./.remote-run.mjs', import.meta.url); fs.writeFileSync(tmp, mod);
await import(tmp.href); fs.unlinkSync(tmp);
const $ = id => w.document.getElementById(id);
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tick = async n => { for (let i = 0; i < n; i++) { const f = rafs; rafs = []; f.forEach(fn => fn()); await sleep(36); } };
const ori = (beta, gamma, alpha = 0) => { const e = new w.Event('deviceorientation'); e.alpha = alpha; e.beta = beta; e.gamma = gamma; w.dispatchEvent(e); };
const last = () => sent.filter(o => o.m.k === 'rm').at(-1).m;
const down = () => { const e = new w.Event('pointerdown'); e.pointerId = 1; $('a').setPointerCapture = () => {}; $('a').dispatchEvent(e); };
const up = () => { const e = new w.Event('pointerup'); e.pointerId = 1; $('a').dispatchEvent(e); };

ok($('code').value === 'ABCD', 'code from the QR link');
const joining = $('join').onclick(); await sleep(50); ori(0, 0); await joining; $('ctr').onclick();
ok(!$('playCard').hidden, 'joined');
ok(/\/room\/ABCD$/.test(sock.url), 'joins the Game Night room');
await tick(3);
ok(sent.length && sent[0].t === 'night/v1/ABCD/pad', 'talks on the Game Night topic');
ok(Math.abs(last().x) < 0.02 && Math.abs(last().y) < 0.02, 'after Center the pointer is in the middle');
// flat phone, top edge toward the TV: turning left (alpha up) points left
ori(0, 0, 9); await tick(3); ok(last().x < -0.4 && last().x > -0.6, 'turn 9 degrees left: pointer halfway to the left edge (' + last().x + ')');
ori(0, 0, 40); await tick(3); ok(last().x === -1, 'turn far left: pointer stays on the left edge');
ori(0, 0, 36); await tick(3); ok(last().x > -0.9, 'turn back a little: pointer comes back at once (' + last().x + ')');
$('ctr').onclick(); await tick(2); ok(Math.abs(last().x) < 0.02, 'Center puts it back in the middle');
sock.onmessage({ data: JSON.stringify({ t: 'night/v1/ABCD/tv', m: { k: 'hub', seats: ['zz', JSON.parse(w.localStorage.getItem('night.pad.id'))], game: 'Flapjack Stack', label: 'Drop', menu: false } }) });
ok(/Player 2/.test($('seat').textContent) && $('aLab').textContent === 'Drop' && /Flapjack/.test($('where').textContent), 'shows seat, game and what A does');
const before = last().ac; down(); await sleep(5);
ok(last().ac === before + 1 && last().a === 1, 'A press is sent at once');
ori(0, 0, 42); await tick(1); ok(Math.abs(last().x) < 0.02, 'the jolt of the tap does not move the pointer');
await sleep(150); await tick(2); ok(last().x < -0.2, 'after the tap, pointing works again');
up(); await sleep(5); ok(last().a === 0, 'release is sent');
$('home').onclick(); ok(last().hc === 1, 'house button sent'); $('b').onclick(); ok(last().bc === 1, 'Back sent');
const n = sent.length; await tick(5); ok(sent.length === n, 'nothing is sent while the phone is still');
console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
