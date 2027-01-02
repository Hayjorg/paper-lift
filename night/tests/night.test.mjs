// DEV=/path/package.json node night/tests/night.test.mjs  (needs jsdom)
import { createRequire } from 'module'; import fs from 'fs';
const require = createRequire(process.env.DEV || import.meta.url); const { JSDOM } = require('jsdom');
const root = new URL('../../', import.meta.url);
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
const rect = (el, l, t, w, h) => { el.getBoundingClientRect = () => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h, x: l, y: t }); };
const noCtx = new Proxy({}, { get: () => () => {} });
function env(html, url) {
  const dom = new JSDOM(html, { url, pretendToBeVisual: true });
  const w = dom.window; w.HTMLCanvasElement.prototype.getContext = () => noCtx;
  for (const k of ['window', 'document', 'navigator', 'localStorage', 'location', 'getComputedStyle', 'KeyboardEvent', 'MessageEvent', 'innerWidth', 'innerHeight']) { try { Object.defineProperty(globalThis, k, { get: () => w[k], configurable: true }); } catch (e) {} }
  globalThis.addEventListener = w.addEventListener.bind(w); globalThis.dispatchEvent = w.dispatchEvent.bind(w);
  globalThis.requestAnimationFrame = f => { rafs.push(f); return 1; };
  return w;
}
let rafs = []; const tick = async (n = 1) => { for (let i = 0; i < n; i++) { const f = rafs; rafs = []; f.forEach(fn => fn()); await new Promise(r => setTimeout(r, 20)); } };

/* ---------- the hub ---------- */
{
  const w = env(fs.readFileSync(new URL('night.html', root), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), 'https://hayjorg.github.io/paper-lift/night.html');
  const { start, _test } = await import(new URL('night/hub.js', root).href);
  let onPad = null; const sent = [];
  start({ join: (code, side, on) => { onPad = on; return { up: true, send: m => sent.push(m) }; } });
  ok(/^[A-Z]{4}$/.test(w.document.getElementById('jCode').textContent), 'hub shows a 4-letter code');
  const play = w.document.querySelector('[data-game="flapjack"]'); rect(play, 400, 300, 200, 60);
  // the phone points at the middle of the screen (1024 x 768 here): x 0 -> 512, y 0 -> 384
  const pad = { k: 'rm', id: 'p1', x: 0, y: 0, a: 0, ac: 0, bc: 0, hc: 0, st: 3 };
  onPad(pad); await tick(3);
  ok(_test.seats[0] === 'p1', 'first phone gets seat 1');
  ok(play.classList.contains('night-hover'), 'pointer hovers the Flapjack Play button');
  onPad({ ...pad, id: 'p2', x: -0.9, y: -0.9 }); await tick(1); ok(_test.seats[1] === 'p2', 'second phone gets seat 2');
  onPad({ k: 'ping', id: 'p1', t: 5 }); ok(sent.some(m => m.k === 'pong' && m.t === 5), 'hub answers pings');
  onPad({ ...pad, a: 1, ac: 1 }); await tick(1);
  ok(_test.game && _test.game.id === 'flapjack', 'A on Play opens Flapjack Stack');
  ok(_test.frame && /games\/flapjack\/\?night=1/.test(_test.frame.src), 'game opens inside the hub: ' + (_test.frame && _test.frame.src));
  ok(w.document.body.classList.contains('playing'), 'shelf is hidden while playing');
  // the game's messages reach the hub: buzz goes to the right phone, home goes back to the shelf
  _test.onFrame({ source: _test.frame.contentWindow, origin: 'https://hayjorg.github.io', data: { night: 'tv', m: { k: 'buzz', id: 'p1', ms: 60 } } });
  ok(sent.some(m => m.k === 'buzz' && m.id === 'p1' && m.ms === 60), 'game buzz reaches the phone');
  _test.onFrame({ source: {}, origin: 'https://hayjorg.github.io', data: { night: 'home' } }); ok(!!_test.frame, 'messages from other windows are ignored');
  onPad({ ...pad, a: 0, ac: 1, hc: 1 }); await tick(1);
  ok(!_test.frame && !_test.game && !w.document.body.classList.contains('playing'), 'house button goes back to the shelf');
  onPad({ ...pad, ac: 1, hc: 1 }); await tick(1); ok(!_test.game, 'presses made during the game do not click the shelf afterwards');
  const s = sent.filter(m => m.k === 'hub').pop(); ok(!s || Array.isArray(s.seats), 'hub tells phones their seats');
}

/* ---------- a game inside the hub ---------- */
{
  const w = env('<body><button id="go">Start</button><a id="all" href="../../night.html">All games</a><div id="qr" data-pair>QR</div></body>', 'https://hayjorg.github.io/paper-lift/games/flapjack/?night=1');
  const { nightRoom } = await import(new URL('night/bridge.js?x', root).href);
  rect(w.document.getElementById('go'), 100, 100, 200, 80); rect(w.document.getElementById('all'), 100, 400, 200, 40);
  const got = [], posted = []; let clicks = 0, esc = 0;
  w.document.getElementById('go').addEventListener('click', () => clicks++);
  w.addEventListener('keydown', e => { if (e.code === 'Escape') esc++; });
  w.addEventListener('message', e => posted.push(e.data));
  const room = nightRoom(m => got.push(m), () => {}, r => ({ k: 'pad', id: r.id, d: r.n, a: r.a }));
  ok(w.document.documentElement.classList.contains('in-night'), 'game knows it is inside Game Night');
  const send = pl => w.dispatchEvent(new w.MessageEvent('message', { data: { night: 'remote', players: [pl] }, origin: 'https://hayjorg.github.io', source: w }));
  // the button is at 100..300 x 100..180 of a 1024 x 768 window: x -0.61, y -0.64 lands on it
  const on = { id: 'p1', x: -0.61, y: -0.64, a: 0, ac: 0, bc: 0, c: '#ff6b5e', show: true };
  send(on); ok(w.document.getElementById('go').classList.contains('night-hover'), 'hover ring on the game button');
  send({ ...on, a: 1, ac: 1 }); ok(clicks === 1 && got.at(-1).d === 0 && got.at(-1).a === false, 'press on a button clicks it and is not a game press');
  send({ ...on, a: 0, ac: 1 }); send({ ...on, x: 0.8, y: 0.8, a: 1, ac: 2 });
  ok(clicks === 1 && got.at(-1).d === 1 && got.at(-1).a === true, 'press away from buttons is a game press');
  send({ ...on, x: 0.8, y: 0.8, ac: 2, bc: 1 }); ok(esc === 1, 'Back presses Escape in the game');
  room.send({ k: 'tv', mode: 'lobby' }); await new Promise(r => setTimeout(r, 10));
  ok(posted.some(d => d && d.night === 'tv' && d.m.mode === 'lobby'), "game's messages go up to the hub");
  w.document.getElementById('all').click(); await new Promise(r => setTimeout(r, 10));
  ok(posted.some(d => d && d.night === 'home') && w.location.href.includes('flapjack'), 'All games link goes back to the hub');
  ok(w.getComputedStyle(w.document.getElementById('qr')).display === 'none', "game's own pairing code is hidden");
  w.dispatchEvent(new w.MessageEvent('message', { data: { night: 'remote', players: [{ ...on, ac: 9 }] }, origin: 'https://evil.example', source: w }));
  ok(clicks === 1, 'messages from another site are ignored');
}

/* ---------- the party playlist ---------- */
{
  const w = env(fs.readFileSync(new URL('night.html', root), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), 'https://hayjorg.github.io/paper-lift/night.html');
  const { start, _test } = await import(new URL('night/hub.js?party', root).href);
  let onPad = null; const sent = [];
  start({ join: (code, side, on) => { onPad = on; return { up: true, send: m => sent.push(m) }; }, wait: { show: 0, next: 0 } });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  onPad({ k: 'rm', id: 'p1', x: 0, y: 0, ac: 0, bc: 0, hc: 0 }); onPad({ k: 'rm', id: 'p2', x: 0, y: 0, ac: 0, bc: 0, hc: 0 }); await tick(1);
  w.document.querySelector('[data-party]').click();
  ok(_test.party && _test.game && _test.game.id === 'flapjack', 'Start the party opens the first game');
  ok(/party=1/.test(_test.frame.src), 'game knows it is in a party: ' + _test.frame.src);
  const from = () => ({ source: _test.frame.contentWindow, origin: 'https://hayjorg.github.io' });
  _test.onFrame({ ...from(), data: { night: 'result', ranks: [{ id: 'p1', place: 1 }, { id: 'p2', place: 2 }] } });
  await sleep(5); ok(!w.document.getElementById('party').hidden || _test.game.id === 'paperlift', 'scoreboard shows after a game');
  await sleep(10);
  ok(_test.game && _test.game.id === 'paperlift', 'party moves on to Paper Lift');
  _test.onFrame({ ...from(), data: { night: 'result', ranks: [{ id: 'p1', place: 1 }, { id: 'p2', place: 2 }] } });
  await sleep(20);
  ok(!_test.game && !w.document.getElementById('party').hidden && w.document.getElementById('pBtns').hidden === false, 'final board with Play again after the last game');
  ok(/Coral is the Game Night champion/.test(w.document.getElementById('pTitle').textContent), 'champion named: ' + w.document.getElementById('pTitle').textContent);
  ok(w.document.querySelector('.prow.lead') && w.document.querySelector('.prow.lead').textContent.includes('4'), 'leader has the crown and 4 points');
  w.document.querySelector('[data-party-close]').click();
  ok(!_test.party && w.document.getElementById('party').hidden && !w.document.querySelector('main').inert, 'All games closes the board');
  w.document.querySelector('[data-party]').click(); onPad({ k: 'rm', id: 'p1', x: 0, y: 0, ac: 0, bc: 0, hc: 1 }); await tick(1);
  ok(!_test.party && !_test.game, 'house button ends the party');
}
console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
