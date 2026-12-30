// Flapjack Stack rules and bots. Run: node games/flapjack/tests/sim.test.mjs
import { newPlayer, stepPlayer, drop, height, top, score, makeRound, stepRound, ranking, makeBot, BASE_W, PERFECT, NEW_PLATE } from '../js/sim.js';
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
// centered drop is perfect and keeps the width
{ const P = newPlayer(0); P.mover.x = 0.01; const e = drop(P); ok(e.t === 'perfect' && Math.abs(top(P).w - BASE_W) < 1e-9 && top(P).x === 0, 'a centered drop is perfect and keeps the full width'); }
// off-center drop cuts the overhang
{ const P = newPlayer(0); P.mover.x = 0.2; const e = drop(P); ok(e.t === 'cut' && Math.abs(top(P).w - (BASE_W - 0.2)) < 1e-9 && Math.abs(e.cut.w - 0.2) < 1e-9, 'an off-center drop cuts off exactly the overhang'); }
// total miss ends your stack
{ const P = newPlayer(0); for (let i = 0; i < 4; i++) { P.mover.x = top(P).x; drop(P); } P.mover.x = BASE_W + 0.05; const e = drop(P); ok(e.t === 'miss' && P.out && e.lost === 4 && score(P) === 4, 'a miss loses the stack but keeps it as your best (4)');
  for (let i = 0; i < (NEW_PLATE + 0.1) * 60; i++) stepPlayer(P, 1 / 60); ok(!P.out && height(P) === 0 && score(P) === 4, 'a fresh plate arrives and the best stays'); }
// three perfects in a row butter it back wider
{ const P = newPlayer(0); P.mover.x = 0.3; drop(P); const w = top(P).w; for (let i = 0; i < 3; i++) { P.mover.x = top(P).x; drop(P); } ok(top(P).w > w + 0.07, `three perfects in a row widen it again (${w.toFixed(2)} to ${top(P).w.toFixed(2)})`); }
// the slider always swings far enough to miss, so you have to time it
{ const P = newPlayer(0); let lo = 9, hi = -9; for (let i = 0; i < 600; i++) { stepPlayer(P, 1 / 60); lo = Math.min(lo, P.mover.x); hi = Math.max(hi, P.mover.x); } ok(lo < -BASE_W && hi > BASE_W, 'the pancake swings fully past both edges'); }
// whole rounds with bots: a contest, ends on time, skill matters
const play = (skills, seed) => {
  const rnd = seeded(seed), R = makeRound(skills.map((_, i) => i)), bots = skills.map(s => makeBot(s, rnd));
  while (!R.over) { stepRound(R, 1 / 60); R.players.forEach((P, i) => { if (bots[i](P, 1 / 60)) drop(P); }); }
  return R;
};
const wins = { easy: 0, normal: 0, tricky: 0 }, heights = { easy: 0, normal: 0, tricky: 0 }; let longest = 0, ties = 0;
for (let s = 1; s <= 60; s++) {
  const sk = ['easy', 'normal', 'tricky', 'normal'], R = play(sk, s * 7919), r = ranking(R);
  wins[sk[r[0].seat]]++; R.players.forEach((P, i) => heights[sk[i]] += score(P) / (sk[i] === 'normal' ? 120 : 60));
  longest = Math.max(longest, R.t); if (score(r[0]) === score(r[1])) ties++;
}
console.log('wins', wins, 'avg height', Object.fromEntries(Object.entries(heights).map(([k, v]) => [k, v.toFixed(1)])), 'longest round', longest.toFixed(1), 'ties for first', ties);
ok(heights.tricky > heights.normal && heights.normal > heights.easy, 'better bots build taller stacks');
ok(wins.easy > 0 || wins.normal > 0, 'the best bot does not win every round');
ok(longest <= 60.05, 'a round never runs past a minute');
ok(heights.normal > 6 && heights.normal < 40, `a normal stack is a fun size (${heights.normal.toFixed(1)})`);
console.log(fails ? `${fails} failed` : 'sim ok'); process.exit(fails ? 1 : 0);
