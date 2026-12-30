// Flapjack Stack rules, with no drawing, so tests can play whole rounds.
// Miss the stack and it's lost: you get a fresh plate a moment later and start again.
// Your score for the round is your tallest stack.
// Sizes are in plate widths. A pancake slides back and forth over your stack; drop it.
// Whatever hangs over the edge is cut off, so the stack gets narrower unless you drop it dead center.
export const H = 0.11;             // pancake thickness
export const BASE_W = 0.9;         // the first pancake on the plate
export const PERFECT = 0.022;      // this close to centered counts as perfect
export const ROUND_TIME = 60;      // seconds
export const NEW_PLATE = 1.8;      // seconds after a miss before your fresh plate
export const SEATS = [
  { name: 'Strawberry', color: '#ff5e7a' },
  { name: 'Blueberry', color: '#5b7cff' },
  { name: 'Banana', color: '#ffc93c' },
  { name: 'Matcha', color: '#46c47a' },
];

export const speedAt = n => Math.min(2.9, 0.7 + 0.095 * n);
const reach = (top, w) => (top.w + w) / 2 + 0.06;

export function newPlayer(seat) {
  const base = { x: 0, w: BASE_W };
  return Object.assign(fresh(), { seat, perfects: 0, bestStreak: 0, drops: 0, misses: 0, best: 0, wait: 0 });
}
function fresh() { const base = { x: 0, w: BASE_W }; return { stack: [base], mover: { x: -reach(base, BASE_W), dir: 1, w: BASE_W }, out: false, streak: 0 }; }
export const score = P => Math.max(P.best, height(P));
export const height = P => P.stack.length - 1;
export const top = P => P.stack[P.stack.length - 1];

export function stepPlayer(P, dt) {
  if (P.out) { P.wait -= dt; if (P.wait <= 0) Object.assign(P, fresh()); return; }
  const t = top(P), m = P.mover, r = reach(t, m.w);
  m.x += m.dir * speedAt(height(P)) * dt;
  if (m.x > t.x + r) { m.x = t.x + r; m.dir = -1; }
  if (m.x < t.x - r) { m.x = t.x - r; m.dir = 1; }
}

// Drop the sliding pancake. Returns what happened, for the screen and sounds.
export function drop(P) {
  if (P.out) return null;
  const t = top(P), m = P.mover; P.drops++;
  const left = Math.max(t.x - t.w / 2, m.x - m.w / 2), right = Math.min(t.x + t.w / 2, m.x + m.w / 2);
  const ev = { seat: P.seat, x: m.x, w: m.w, level: height(P) + 1 };
  if (right - left < 0.012) { P.best = score(P); P.out = true; P.wait = NEW_PLATE; P.streak = 0; P.misses++; return Object.assign(ev, { t: 'miss', lost: height(P) }); }
  let next;
  if (Math.abs(m.x - t.x) <= PERFECT) {
    P.streak++; P.perfects++; P.bestStreak = Math.max(P.bestStreak, P.streak);
    next = { x: t.x, w: m.w };
    ev.t = 'perfect'; ev.streak = P.streak;
    if (P.streak % 3 === 0 && next.w < BASE_W) { next.w = Math.min(BASE_W, next.w + 0.08); ev.butter = true; }
  } else {
    P.streak = 0;
    next = { x: (left + right) / 2, w: right - left };
    const cutL = m.x - m.w / 2 < left; // the overhang is on the left
    ev.t = 'cut'; ev.cut = cutL ? { x: (m.x - m.w / 2 + left) / 2, w: left - (m.x - m.w / 2) } : { x: (right + m.x + m.w / 2) / 2, w: m.x + m.w / 2 - right };
  }
  P.stack.push(next);
  const side = P.stack.length % 2 ? -1 : 1;
  P.mover = { x: next.x + side * reach(next, next.w), dir: -side, w: next.w };
  return ev;
}

export function makeRound(seats) { return { t: 0, time: ROUND_TIME, players: seats.map(newPlayer), over: false }; }
export function stepRound(R, dt) {
  if (R.over) return;
  R.t += dt;
  for (const P of R.players) stepPlayer(P, dt);
  if (R.t >= R.time) { R.over = true; for (const P of R.players) P.best = score(P); }
}
// tallest stack wins; a tie goes to more perfect drops, then to fewer misses
export function ranking(R) {
  const key = P => [score(P), P.perfects, -P.misses];
  return [...R.players].sort((a, b) => { const A = key(a), B = key(b); return B[0] - A[0] || B[1] - A[1] || B[2] - A[2]; });
}

// Computer players: each pancake they pick a spot a little off center, by skill, and drop as it passes.
export const BOT_ERR = { easy: 0.15, normal: 0.085, tricky: 0.05 };
export function makeBot(skill = 'normal', rnd = Math.random) {
  let aim = null, last = null, wait = 0, prev = 0;
  return function think(P, dt) {
    if (P.out) return false;
    const m = P.mover, t = top(P);
    if (aim === null || last !== P.stack.length) { last = P.stack.length; aim = (rnd() * 2 - 1) * (BOT_ERR[skill] + speedAt(height(P)) * 0.03); wait = 0.25 + rnd() * 0.5; prev = m.x - t.x - aim; return false; }
    if (wait > 0) { wait -= dt; prev = m.x - t.x - aim; return false; }
    const d = m.x - t.x - aim, crossed = Math.sign(d) !== Math.sign(prev) && prev !== 0;
    prev = d;
    if (crossed) { aim = null; return true; }
    return false;
  };
}
