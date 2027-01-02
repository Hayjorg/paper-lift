// node night/tests/aim.test.mjs
import { oneEuro, clutch, steer, nearest, steadyCutoff, HALF_X } from '../aim.js';
let fail = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fail++; };
// clutch: center is 0, edges stick, coming back moves at once
{ const st = { ox: 0, oy: 0 };
  ok(Math.abs(clutch(st, 0, 0).x) < 1e-9, 'straight ahead is the middle');
  ok(Math.abs(clutch(st, HALF_X / 2, 0).x - 0.5) < 1e-9, 'half a screen turn is halfway');
  ok(clutch(st, 30, 0).x === 1, 'past the edge stays on the edge');
  const back = clutch(st, 29, 0).x; ok(back < 1 && back > 0.9, 'coming back from past the edge moves at once (' + back.toFixed(3) + ')');
  ok(clutch({ ox: 0, oy: 0 }, 0, 5).y < 0, 'pointing up moves the cursor up');
  ok(Math.abs(clutch({ ox: 0, oy: 0 }, 9, 0, 2).x - 1) < 1e-9, 'speed 2 crosses the screen with half the turn'); }
// steer: dead middle, full lock at the edge, odd
ok(steer(0.03) === 0 && steer(1) === 1 && steer(-1) === -1 && steer(0.5) > 0.2 && steer(0.5) < 0.5, 'steering curve');
// one-euro: a shaky still hand stays within a few pixels; a fast move is followed within 100 ms
{ const f = oneEuro(steadyCutoff(3)); let out = [], t = 0, seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
  for (let i = 0; i < 120; i++) { t += 33; out.push(f.f(500 + rnd() * 20, t)); }
  const sd = Math.max(...out.slice(30)) - Math.min(...out.slice(30)); ok(sd < 11, `still hand with 20 px shake wobbles ${sd.toFixed(1)} px`);
  const g = oneEuro(steadyCutoff(5)); const o2 = []; let t2 = 0; for (let i = 0; i < 120; i++) { t2 += 33; o2.push(g.f(500 + rnd() * 20, t2)); }
  const s5 = Math.max(...o2.slice(30)) - Math.min(...o2.slice(30)); ok(s5 < 8, `steadiness 5 wobbles ${s5.toFixed(1)} px`);
  let v; for (let i = 0; i < 3; i++) { t += 33; v = f.f(1400, t); } ok(1400 - v < 250, `fast move: ${Math.round(1400 - v)} px behind after 100 ms`);
  for (let i = 0; i < 12; i++) { t += 33; v = f.f(1400, t); } ok(1400 - v < 20, `settled within 0.5 s (${(1400 - v).toFixed(1)} px)`); }
// nearest: under the point wins, otherwise the closest within reach
{ const R = (l, t, w, h) => ({ left: l, top: t, right: l + w, bottom: t + h });
  const L = [{ n: 'a', r: R(0, 0, 100, 40) }, { n: 'b', r: R(200, 0, 100, 40) }];
  ok(nearest(L, 50, 20).n === 'a', 'point on a button'); ok(nearest(L, 125, 20).n === 'a', 'near miss snaps to the closest'); ok(nearest(L, 150, 200) === null, 'far from everything clicks nothing'); }
console.log(fail ? fail + ' failed' : 'all passed'); process.exit(fail ? 1 : 0);
