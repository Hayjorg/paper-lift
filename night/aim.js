// Game Night pointer math, shared by the phone remote and the big screen. Pure functions, no page needed.

// One-euro filter: smooth when the hand is still, quick when it moves. Units are "screen pixels"
// on a 1920 x 1080 frame whatever the real screen size, so the numbers feel the same on every TV.
export function oneEuro(minCutoff = 1.0, beta = 0.004, dCutoff = 1) {
  let x = null, dx = 0, t0 = 0;
  const alpha = (c, dt) => { const r = 2 * Math.PI * c * dt; return r / (r + 1); };
  return {
    get mc() { return minCutoff; }, set mc(v) { minCutoff = v; },
    reset() { x = null; dx = 0; },
    f(v, t) {
      if (x == null) { x = v; t0 = t; return v; }
      const dt = Math.max(1e-3, (t - t0) / 1000); t0 = t;
      dx += alpha(dCutoff, dt) * ((v - x) / dt - dx);
      x += alpha(minCutoff + beta * Math.abs(dx), dt) * (v - x);
      return x;
    }
  };
}
// Steadiness 1 (snappy) to 5 (steady) picks the filter's resting cutoff in Hz.
export const STEADY = [2.0, 1.4, 1.0, 0.7, 0.45];
export const steadyCutoff = s => STEADY[Math.max(0, Math.min(4, Math.round(s) - 1))] ?? 1.0;

// How far you turn the phone to cross the whole screen. About 36 degrees wide and 22 high at
// speed 1, which is roughly how wide a TV looks from a couch.
export const HALF_X = 18, HALF_Y = 11;

// Turn "degrees from center" into a cursor spot (x right, y down, each -1..1). Pointing past an edge
// keeps the cursor on that edge and slides the center along (like lifting a mouse), so coming
// back moves the cursor at once and the pointer never ends up far off to one side.
export function clutch(st, dh, dp, speed = 1) {
  const hx = HALF_X / speed, hy = HALF_Y / speed;
  let x = (dh - st.ox) / hx, y = -(dp - st.oy) / hy;
  if (x > 1) { st.ox += (x - 1) * hx; x = 1; } else if (x < -1) { st.ox += (x + 1) * hx; x = -1; }
  if (y > 1) { st.oy -= (y - 1) * hy; y = 1; } else if (y < -1) { st.oy -= (y + 1) * hy; y = -1; }
  return { x, y };
}

// Cursor spot to steering (-1..1) for games you steer with: a small dead middle and a gentle
// curve, so small aims stay fine and a full aim still gives full lock.
export function steer(v, dead = 0.05) {
  const m = Math.abs(v) - dead; if (m <= 0) return 0;
  const u = Math.min(1, m / (1 - dead));
  return Math.sign(v) * u * (0.6 + 0.4 * u);
}

// Closest target to a point: the one under it, else the nearest within r pixels.
export function nearest(rects, x, y, r = 36) {
  let best = null, bd = r;
  for (const it of rects) {
    const R = it.r, dx = x < R.left ? R.left - x : x > R.right ? x - R.right : 0, dy = y < R.top ? R.top - y : y > R.bottom ? y - R.bottom : 0;
    const d = Math.hypot(dx, dy);
    if (d === 0) return it;
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}

export const COLORS = ['#ff6b5e', '#18c6a4', '#ffbf2e', '#8f6bff'], NAMES = ['Coral', 'Mint', 'Sunny', 'Violet'], SHAPES = ['circle', 'diamond', 'triangle', 'square'];
