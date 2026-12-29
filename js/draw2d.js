// Drawing for Paper Lift: sky, parallax scenery, updrafts, balloons, paper planes and little effects.
// Everything is drawn with plain canvas shapes, so the look is all ours and needs no art files.
import { PLAYER_COLORS } from './data.js?v=1798518886';

const TAU = Math.PI * 2;
const hash = n => { n = (n | 0) * 374761393; n = (n ^ (n >>> 13)) * 1274126177; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

export const THEMES = {
  yard:  { sky: ['#7cc8f6', '#dff4ff'], far: '#9fd49a', far2: '#bfe5b4', mid: '#6fae63', ground: '#79c25e', ground2: '#5ea74a', sun: '#fff4c2', cloud: 'rgba(255,255,255,.9)' },
  barn:  { sky: ['#f6b26b', '#fff0cf'], far: '#e1b770', far2: '#efcf8f', mid: '#b8853f', ground: '#d4ad55', ground2: '#b98f3c', sun: '#fff1b8', cloud: 'rgba(255,245,225,.85)' },
  town:  { sky: ['#8fb6f2', '#f4efff'], far: '#a5afd0', far2: '#c4cbe4', mid: '#7f8bb1', ground: '#93a46c', ground2: '#7a8b56', sun: '#fffbe6', cloud: 'rgba(255,255,255,.85)' },
  city:  { sky: ['#3d4c9a', '#ffae86'], far: '#3a4478', far2: '#55609a', mid: '#2c335c', ground: '#575d73', ground2: '#43485b', sun: '#ffd7a8', cloud: 'rgba(255,214,200,.55)', night: true },
  sea:   { sky: ['#5fbef5', '#e3f7ff'], far: '#3d93d6', far2: '#7cc0ea', mid: '#8b7d6b', ground: '#2f86c8', ground2: '#1f6aa6', sun: '#fffbe0', cloud: 'rgba(255,255,255,.92)', water: true },
};

/* ---------- camera ---------- */
export function camera(W, H) { const c = { x: 0, y: 12, viewH: 28, k: H / 28, W, H }; c.y = c.viewH / 2 - Math.min(H * 0.1, 80) / c.k; return c; }
export const toScreen = (cam, x, y) => [cam.W / 2 + (x - cam.x) * cam.k, cam.H / 2 - (y - cam.y) * cam.k];

/* ---------- effects ---------- */
export function effects() { return { parts: [], texts: [], shake: 0 }; }
export function burst(fx, kind, x, y, color, n = 14) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = kind === 'pop' ? 4 + Math.random() * 7 : kind === 'puff' ? 1 + Math.random() * 2 : 2 + Math.random() * 3;
    fx.parts.push({ kind, x, y, vx: Math.cos(a) * s - (kind === 'puff' ? 3 : 0), vy: Math.sin(a) * s + (kind === 'dust' ? 2 : 0), life: kind === 'pop' ? 1.1 : 0.7, t: 0, color: kind === 'pop' && i % 3 ? ['#fff', '#ffe066', color][i % 3] : color, spin: Math.random() * TAU });
  }
}
export function floatText(fx, text, x, y, color = '#fff', big = false) { fx.texts.push({ text, x, y, t: 0, life: 1.4, color, big }); }
export function stepEffects(fx, dt) {
  for (const p of fx.parts) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'pop') p.vy -= 6 * dt; if (p.kind === 'puff') { p.vx *= 0.96; p.vy *= 0.96; } p.spin += dt * 6; }
  fx.parts = fx.parts.filter(p => p.t < p.life);
  for (const t of fx.texts) { t.t += dt; t.y += dt * 1.4; }
  fx.texts = fx.texts.filter(t => t.t < t.life);
  fx.shake = Math.max(0, fx.shake - dt * 3);
}

/* ---------- the frame ---------- */
export function drawFrame(ctx, cam, s) {
  const { W, H } = cam, th = THEMES[s.spot.theme] || THEMES.yard, t = s.time;
  ctx.save();
  if (s.fx.shake > 0) ctx.translate((Math.random() - 0.5) * s.fx.shake * 10, (Math.random() - 0.5) * s.fx.shake * 10);
  sky(ctx, cam, th, t);
  farLayer(ctx, cam, th);
  midLayer(ctx, cam, th, s.spot.theme);
  ground(ctx, cam, th, t, s);
  launchPad(ctx, cam, s.spot, th);
  for (const d of s.world.drafts) if (onScreen(cam, d.x, d.w + 10)) draftSource(ctx, cam, d, th, t);
  for (const d of s.world.drafts) if (onScreen(cam, d.x, d.w + 10)) draftColumn(ctx, cam, d, t, s.planes);
  for (const b of s.world.balloons) if (!b.popped && onScreen(cam, b.x, 4)) balloon(ctx, cam, b, t);
  for (const p of s.planes) trail(ctx, cam, p);
  for (const p of s.planes) plane(ctx, cam, p, s.multi, t);
  parts(ctx, cam, s.fx);
  texts(ctx, cam, s.fx);
  ctx.restore();
  offscreenArrows(ctx, cam, s.planes);
}
const onScreen = (cam, x, pad) => Math.abs(x - cam.x) * cam.k < cam.W / 2 + pad * cam.k + 40;

function sky(ctx, cam, th, t) {
  const g = ctx.createLinearGradient(0, 0, 0, cam.H);
  g.addColorStop(0, th.sky[0]); g.addColorStop(1, th.sky[1]);
  ctx.fillStyle = g; ctx.fillRect(-20, -20, cam.W + 40, cam.H + 40);
  // sun, fixed in the sky
  const sx = cam.W * 0.8, sy = cam.H * 0.2, sr = Math.min(cam.W, cam.H) * 0.07;
  const sg = ctx.createRadialGradient(sx, sy, sr * 0.2, sx, sy, sr * 3);
  sg.addColorStop(0, th.sun); sg.addColorStop(0.35, th.sun + '88'); sg.addColorStop(1, th.sun + '00');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, sr * 3, 0, TAU); ctx.fill();
  ctx.fillStyle = th.sun; ctx.beginPath(); ctx.arc(sx, sy, sr, 0, TAU); ctx.fill();
  // clouds drift slowly with a little parallax
  ctx.fillStyle = th.cloud;
  const par = 0.08, span = cam.W * 1.6;
  for (let i = 0; i < 7; i++) {
    const base = hash(i * 7 + 3) * span + t * (4 + hash(i) * 6);
    const x = ((base - cam.x * cam.k * par) % span + span) % span - cam.W * 0.3;
    const y = cam.H * (0.08 + hash(i * 3) * 0.35) + (cam.y * cam.k * 0.04) % 40;
    cloud(ctx, x, y, cam.H * (0.045 + hash(i * 11) * 0.04));
  }
}
function cloud(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU); ctx.arc(x + r * 1.1, y - r * 0.4, r * 1.25, 0, TAU); ctx.arc(x + r * 2.3, y, r * 0.95, 0, TAU);
  ctx.rect(x, y - r * 0.2, r * 2.3, r * 1.1); ctx.fill();
}
function groundY(cam) { return toScreen(cam, 0, 0)[1]; }

function farLayer(ctx, cam, th) {
  const gy = groundY(cam), par = 0.12, k = cam.k;
  for (const [col, amp, f, off] of [[th.far2, 0.34, 0.006, 0], [th.far, 0.24, 0.011, 2]]) {
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-10, cam.H + 10);
    for (let sx = -10; sx <= cam.W + 10; sx += 12) {
      const u = (sx - cam.W / 2) / k + cam.x * par + off * 100;
      const h = (Math.sin(u * f * 6) * 0.5 + Math.sin(u * f * 13 + off) * 0.3 + 1.1) * amp * cam.H * 0.5;
      ctx.lineTo(sx, Math.min(gy, cam.H) - h * Math.min(1, 26 / cam.viewH + 0.35));
    }
    ctx.lineTo(cam.W + 10, cam.H + 10); ctx.fill();
  }
}

// Mid layer: houses, barns, a skyline or cliffs, drawn as flat shapes that slide at half speed.
function midLayer(ctx, cam, th, theme) {
  const gy = groundY(cam), par = 0.45, m = Math.max(0.55, Math.min(1.4, 28 / cam.viewH)) * cam.k * 0.9;
  const step = 16, u0 = Math.floor((cam.x * par - cam.W / 2 / m) / step) - 1, u1 = Math.ceil((cam.x * par + cam.W / 2 / m) / step) + 1;
  for (let i = u0; i <= u1; i++) {
    const h = hash(i * 31 + theme.length), x = cam.W / 2 + (i * step - cam.x * par) * m + h * 8 * m;
    if (gy > cam.H + 400) break;
    ctx.fillStyle = th.mid;
    if (theme === 'yard') { if (h < 0.45) tree(ctx, x, gy, m * (5 + h * 5), th); else if (h < 0.8) house(ctx, x, gy, m * 7, m * 5, '#e9dccb', '#c8695a'); }
    else if (theme === 'barn') { if (h < 0.3) barn(ctx, x, gy, m * 9); else if (h < 0.5) { ctx.fillStyle = '#d9d2c2'; ctx.fillRect(x, gy - m * 12, m * 3.4, m * 12); ctx.beginPath(); ctx.arc(x + m * 1.7, gy - m * 12, m * 1.7, Math.PI, 0); ctx.fill(); } else if (h < 0.75) tree(ctx, x, gy, m * 6, th); }
    else if (theme === 'town') { if (h < 0.5) house(ctx, x, gy, m * 7, m * 5 + h * m * 6, ['#d7d9e8', '#e8d9cf', '#cfe0d6'][i & 1 + (i & 2 ? 1 : 0)] || '#d7d9e8', '#7d6a8f'); else if (h < 0.7) tree(ctx, x, gy, m * 6, th); }
    else if (theme === 'city') { const bh = m * (14 + h * 34), bw = m * (8 + hash(i * 5) * 6); ctx.fillStyle = th.mid; ctx.fillRect(x, gy - bh, bw, bh); windows(ctx, x, gy - bh, bw, bh, m, i); }
    else if (theme === 'sea') { if (h < 0.35) { ctx.fillStyle = '#9b8b74'; ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x + m * 3, gy - m * (3 + h * 6)); ctx.lineTo(x + m * 8, gy - m * (2 + h * 4)); ctx.lineTo(x + m * 11, gy); ctx.fill(); } else if (h > 0.9) sailboat(ctx, x, gy, m * 5); }
  }
}
function tree(ctx, x, gy, s, th) {
  ctx.fillStyle = '#7a5a3a'; ctx.fillRect(x - s * 0.06, gy - s * 0.5, s * 0.12, s * 0.5);
  ctx.fillStyle = th.mid; ctx.beginPath(); ctx.arc(x, gy - s * 0.7, s * 0.36, 0, TAU); ctx.arc(x - s * 0.22, gy - s * 0.52, s * 0.26, 0, TAU); ctx.arc(x + s * 0.24, gy - s * 0.55, s * 0.28, 0, TAU); ctx.fill();
}
function house(ctx, x, gy, w, h, wall, roof) {
  ctx.fillStyle = wall; ctx.fillRect(x, gy - h, w, h);
  ctx.fillStyle = roof; ctx.beginPath(); ctx.moveTo(x - w * 0.08, gy - h); ctx.lineTo(x + w / 2, gy - h - w * 0.42); ctx.lineTo(x + w * 1.08, gy - h); ctx.fill();
  ctx.fillStyle = 'rgba(60,90,130,.55)'; ctx.fillRect(x + w * 0.18, gy - h * 0.7, w * 0.2, h * 0.25); ctx.fillRect(x + w * 0.62, gy - h * 0.7, w * 0.2, h * 0.25);
}
function barn(ctx, x, gy, s) {
  ctx.fillStyle = '#b8452f'; ctx.beginPath(); ctx.moveTo(x, gy); ctx.lineTo(x, gy - s * 0.6); ctx.lineTo(x + s * 0.2, gy - s * 0.85); ctx.lineTo(x + s * 0.5, gy - s); ctx.lineTo(x + s * 0.8, gy - s * 0.85); ctx.lineTo(x + s, gy - s * 0.6); ctx.lineTo(x + s, gy); ctx.fill();
  ctx.strokeStyle = '#f3e7d3'; ctx.lineWidth = Math.max(1.5, s * 0.03); ctx.strokeRect(x + s * 0.32, gy - s * 0.45, s * 0.36, s * 0.45);
  ctx.beginPath(); ctx.moveTo(x + s * 0.32, gy - s * 0.45); ctx.lineTo(x + s * 0.68, gy); ctx.moveTo(x + s * 0.68, gy - s * 0.45); ctx.lineTo(x + s * 0.32, gy); ctx.stroke();
}
function windows(ctx, x, y, w, h, m, i) {
  const cols = Math.max(2, Math.floor(w / (m * 2.2))), rows = Math.floor(h / (m * 2.6));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (hash(i * 97 + r * 13 + c) < 0.45) continue;
    ctx.fillStyle = hash(i + r * 7 + c * 3) < 0.7 ? 'rgba(255,214,140,.75)' : 'rgba(150,170,230,.5)';
    ctx.fillRect(x + (c + 0.3) * (w / cols), y + (r + 0.4) * (h / rows), w / cols * 0.4, h / rows * 0.4);
  }
}
function sailboat(ctx, x, gy, s) {
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x, gy - s * 0.3); ctx.lineTo(x + s * 0.5, gy - s * 1.3); ctx.lineTo(x + s * 0.55, gy - s * 0.3); ctx.fill();
  ctx.fillStyle = '#e85d4a'; ctx.fillRect(x - s * 0.2, gy - s * 0.3, s, s * 0.22);
}

function ground(ctx, cam, th, t, s) {
  const gy = groundY(cam);
  if (gy > cam.H + 5) return;
  ctx.fillStyle = th.ground; ctx.fillRect(-20, gy, cam.W + 40, cam.H - gy + 40);
  if (th.water) {
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2;
    for (let r = 0; r < 4; r++) { ctx.beginPath(); for (let sx = 0; sx <= cam.W; sx += 8) { const u = (sx - cam.W / 2) / cam.k + cam.x; ctx.lineTo(sx, gy + 6 + r * 14 + Math.sin(u * 0.6 + t * 1.5 + r) * 3); } ctx.stroke(); }
  } else {
    ctx.fillStyle = th.ground2; ctx.fillRect(-20, gy, cam.W + 40, Math.max(3, cam.k * 0.25));
    // grass tufts or street lines
    const step = s.spot.theme === 'city' ? 6 : 2.2, a = Math.floor((cam.x - cam.W / 2 / cam.k) / step), b = Math.ceil((cam.x + cam.W / 2 / cam.k) / step);
    for (let i = a; i <= b; i++) {
      const [sx] = toScreen(cam, i * step, 0);
      if (s.spot.theme === 'city') { ctx.fillStyle = 'rgba(255,230,150,.6)'; ctx.fillRect(sx, gy + cam.k * 1.2, cam.k * 2.6, Math.max(2, cam.k * 0.18)); }
      else { ctx.strokeStyle = th.ground2; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(sx, gy); ctx.lineTo(sx - 3 + hash(i) * 6, gy - 4 - hash(i * 3) * 6); ctx.stroke(); }
    }
  }
  // distance markers every 25 m, and the best distance
  const k = cam.k, a = Math.floor((cam.x - cam.W / 2 / k) / 25), b = Math.ceil((cam.x + cam.W / 2 / k) / 25);
  ctx.font = `700 ${Math.round(Math.max(12, Math.min(22, k * 0.9)))}px "Baloo 2", system-ui, sans-serif`; ctx.textAlign = 'center';
  for (let i = Math.max(1, a); i <= b; i++) {
    const [sx] = toScreen(cam, i * 25, 0);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.fillRect(sx - 1.5, gy - Math.max(10, k * 1.1), 3, Math.max(10, k * 1.1));
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillText(i * 25 + ' m', sx, gy + Math.max(16, k * 0.9) + 4);
  }
  if (s.best > 5) {
    const [bx] = toScreen(cam, s.best, 0), fh = Math.max(26, k * 3);
    if (bx > -40 && bx < cam.W + 40) {
      ctx.fillStyle = '#fff'; ctx.fillRect(bx - 1.5, gy - fh, 3, fh);
      ctx.fillStyle = '#ffcc33'; ctx.beginPath(); ctx.moveTo(bx + 1.5, gy - fh); ctx.lineTo(bx + fh * 0.6, gy - fh * 0.82); ctx.lineTo(bx + 1.5, gy - fh * 0.64); ctx.fill();
      ctx.fillStyle = '#3a2a00'; ctx.fillText('Best', bx + fh * 0.25, gy - fh - 6);
    }
  }
}

// What you throw from: a fence, a barn loft, a water tower, a rooftop or a lighthouse.
function launchPad(ctx, cam, spot, th) {
  const [x0, gy] = toScreen(cam, 0, 0), [, ty] = toScreen(cam, 0, spot.h), k = cam.k, h = gy - ty;
  if (x0 < -400 || x0 > cam.W + 400) return;
  ctx.save();
  if (spot.theme === 'yard') {
    ctx.fillStyle = '#c98f55';
    for (let i = 0; i < 6; i++) { const px = x0 - (i + 0.5) * k * 1.1; ctx.fillRect(px - k * 0.45, ty, k * 0.9, h); ctx.beginPath(); ctx.moveTo(px - k * 0.45, ty); ctx.lineTo(px, ty - k * 0.5); ctx.lineTo(px + k * 0.45, ty); ctx.fill(); }
    ctx.fillStyle = '#a8713f'; ctx.fillRect(x0 - k * 6.8, ty + h * 0.25, k * 6.8, k * 0.35); ctx.fillRect(x0 - k * 6.8, ty + h * 0.7, k * 6.8, k * 0.35);
  } else if (spot.theme === 'barn') {
    const w = k * 14; ctx.fillStyle = '#b8452f'; ctx.fillRect(x0 - w, ty, w, h);
    ctx.beginPath(); ctx.moveTo(x0 - w - k, ty); ctx.lineTo(x0 - w * 0.5, ty - k * 6); ctx.lineTo(x0 + k, ty); ctx.fill();
    ctx.fillStyle = '#3d1e14'; ctx.fillRect(x0 - k * 3.2, ty + k * 0.2, k * 3, k * 2.6);
    ctx.fillStyle = '#e8c35a'; ctx.fillRect(x0 - k * 3, ty + k * 1.9, k * 2.6, k * 0.9);
    ctx.strokeStyle = '#f3e7d3'; ctx.lineWidth = Math.max(2, k * 0.25); ctx.strokeRect(x0 - w * 0.6, gy - h * 0.45, w * 0.36, h * 0.45);
  } else if (spot.theme === 'town') {
    ctx.strokeStyle = '#8a8fa6'; ctx.lineWidth = Math.max(2, k * 0.35);
    ctx.beginPath(); ctx.moveTo(x0 - k * 6, gy); ctx.lineTo(x0 - k * 4.5, ty + k * 3); ctx.moveTo(x0 + k * 0.5, gy); ctx.lineTo(x0 - k * 1, ty + k * 3); ctx.moveTo(x0 - k * 5.5, gy - h * 0.4); ctx.lineTo(x0, gy - h * 0.4); ctx.stroke();
    ctx.fillStyle = '#b9c2dd'; ctx.beginPath(); ctx.ellipse(x0 - k * 2.8, ty + k * 1.6, k * 4.2, k * 2.2, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e9eefc'; ctx.fillRect(x0 - k * 6.5, ty + k * 0.9, k * 7.4, k * 0.6);
    ctx.fillStyle = '#6a7399'; ctx.font = `800 ${Math.round(k * 1.1)}px system-ui`; ctx.textAlign = 'center'; ctx.fillText('LIFTON', x0 - k * 2.8, ty + k * 2.6);
  } else if (spot.theme === 'city') {
    const w = k * 18; ctx.fillStyle = '#2a3058'; ctx.fillRect(x0 - w, ty, w, h + 10); windows(ctx, x0 - w, ty, w, h, k, 999);
    ctx.fillStyle = '#c9ced9'; ctx.fillRect(x0 - w, ty - k * 0.4, w + k * 0.3, k * 0.4);
    ctx.fillStyle = '#ff5d5d'; ctx.fillRect(x0 - w * 0.7, ty - k * 5, k * 0.25, k * 5); ctx.beginPath(); ctx.arc(x0 - w * 0.7 + k * 0.12, ty - k * 5, k * 0.4, 0, TAU); ctx.fill();
  } else if (spot.theme === 'sea') {
    ctx.fillStyle = '#8b7d6b'; ctx.beginPath(); ctx.moveTo(x0 - k * 40, gy + 10); ctx.lineTo(x0 - k * 40, ty + k * 2); ctx.lineTo(x0 + k * 1, ty + k * 2); ctx.lineTo(x0 + k * 4, gy * 0.5 + ty * 0.5); ctx.lineTo(x0 + k * 2, gy + 10); ctx.fill();
    ctx.fillStyle = '#7bc26a'; ctx.fillRect(x0 - k * 40, ty + k * 1.6, k * 41, k * 0.7);
    const lx = x0 - k * 3; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(lx - k * 1.8, ty + k * 2); ctx.lineTo(lx - k * 1.1, ty - k * 9); ctx.lineTo(lx + k * 1.1, ty - k * 9); ctx.lineTo(lx + k * 1.8, ty + k * 2); ctx.fill();
    ctx.fillStyle = '#e2453c'; for (let i = 0; i < 3; i++) ctx.fillRect(lx - k * (1.6 - i * 0.22), ty - k * (i * 3.6 - 0.6), k * (3.2 - i * 0.44), k * 1.4);
    ctx.fillStyle = '#ffe27a'; ctx.fillRect(lx - k * 1.1, ty - k * 11, k * 2.2, k * 2);
    ctx.fillStyle = '#333'; ctx.fillRect(lx - k * 1.4, ty - k * 11.6, k * 2.8, k * 0.6);
  }
  ctx.restore();
}

// What makes the air rise: drawn on the ground under each updraft.
function draftSource(ctx, cam, d, th, t) {
  const [cx, gy] = toScreen(cam, d.x, 0), k = cam.k, w = d.w * k;
  ctx.save();
  switch (d.kind) {
    case 'grill': ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(cx, gy - k * 1.1, k * 0.8, 0, Math.PI); ctx.fill(); ctx.fillRect(cx - k * 0.06 - k * 0.5, gy - k * 1.1, k * 0.12, k * 1.1); ctx.fillRect(cx + k * 0.44, gy - k * 1.1, k * 0.12, k * 1.1); ctx.fillStyle = '#ff7b39'; ctx.fillRect(cx - k * 0.6, gy - k * 1.2, k * 1.2, k * 0.12); break;
    case 'patio': ctx.fillStyle = '#e8d6b5'; for (let i = -2; i <= 2; i++) ctx.fillRect(cx + i * w * 0.18 - w * 0.08, gy - 2, w * 0.16, 5); break;
    case 'dryer': house(ctx, cx - k * 3, gy, k * 6, k * 3.5, '#f0e6d8', '#6aa0c8'); ctx.fillStyle = '#999'; ctx.fillRect(cx + k * 2.4, gy - k * 2, k * 0.8, k * 0.6); break;
    case 'field': ctx.fillStyle = 'rgba(110,70,35,.55)'; ctx.fillRect(cx - w * 0.6, gy - 1, w * 1.2, Math.max(4, k * 0.4)); break;
    case 'hay': ctx.fillStyle = '#e6c35c'; for (const [ox, oy] of [[-1, 0], [0.1, 0], [-0.45, 1]]) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(cx + ox * k * 1.6, gy - (oy + 1) * k * 1.1, k * 1.5, k * 1.1, k * 0.3) : ctx.rect(cx + ox * k * 1.6, gy - (oy + 1) * k * 1.1, k * 1.5, k * 1.1); ctx.fill(); } break;
    case 'silo': ctx.fillStyle = '#cfc7b5'; ctx.fillRect(cx - k * 1.5, gy - k * 8, k * 3, k * 8); ctx.beginPath(); ctx.arc(cx, gy - k * 8, k * 1.5, Math.PI, 0); ctx.fill(); fan(ctx, cx, gy - k * 8.9, k * 0.9, t); break;
    case 'lot': ctx.fillStyle = '#4e5263'; ctx.fillRect(cx - w * 0.6, gy - 1, w * 1.2, Math.max(4, k * 0.3)); car(ctx, cx - k * 2, gy, k, '#e85d4a'); car(ctx, cx + k * 1.4, gy, k, '#3ea6ff'); break;
    case 'chimney': ctx.fillStyle = '#8c5a4a'; ctx.fillRect(cx - k * 0.9, gy - k * 11, k * 1.8, k * 11); ctx.fillStyle = '#6a3f33'; ctx.fillRect(cx - k * 1.1, gy - k * 11.5, k * 2.2, k * 0.8); break;
    case 'vent': ctx.fillStyle = '#aab2c4'; ctx.fillRect(cx - k * 1.6, gy - k * 2, k * 3.2, k * 2); fan(ctx, cx, gy - k * 1, k * 0.8, t); break;
    case 'grate': ctx.fillStyle = '#2b2f3c'; ctx.fillRect(cx - k * 1.6, gy - 1, k * 3.2, Math.max(4, k * 0.35)); break;
    case 'stack': ctx.fillStyle = '#ff8a3d'; ctx.fillRect(cx - k * 0.35, gy - k * 2.4, k * 0.7, k * 2.4); for (let i = 0; i < 3; i++) { ctx.fillStyle = '#fff'; ctx.fillRect(cx - k * 0.35, gy - k * (0.6 + i * 0.7), k * 0.7, k * 0.25); } break;
    case 'ridge': ctx.fillStyle = '#9b8b74'; ctx.beginPath(); ctx.moveTo(cx - w * 0.7, gy + 4); ctx.lineTo(cx - w * 0.1, gy - k * 4); ctx.lineTo(cx + w * 0.5, gy + 4); ctx.fill(); break;
    case 'spout': whale(ctx, cx, gy, k, t); break;
    case 'rocks': ctx.fillStyle = '#7d6f5e'; ctx.beginPath(); ctx.arc(cx - k, gy, k * 1.4, Math.PI, 0); ctx.arc(cx + k * 1.2, gy, k, Math.PI, 0); ctx.fill(); break;
  }
  ctx.restore();
}
function fan(ctx, x, y, r, t) { ctx.save(); ctx.translate(x, y); ctx.rotate(t * 9); ctx.fillStyle = '#5d6577'; for (let i = 0; i < 3; i++) { ctx.rotate(TAU / 3); ctx.beginPath(); ctx.ellipse(r * 0.45, 0, r * 0.5, r * 0.18, 0, 0, TAU); ctx.fill(); } ctx.restore(); }
function car(ctx, x, gy, k, col) { ctx.fillStyle = col; ctx.fillRect(x, gy - k * 1.1, k * 2.4, k * 0.7); ctx.fillRect(x + k * 0.5, gy - k * 1.6, k * 1.3, k * 0.6); ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x + k * 0.5, gy - k * 0.35, k * 0.3, 0, TAU); ctx.arc(x + k * 1.9, gy - k * 0.35, k * 0.3, 0, TAU); ctx.fill(); }
function whale(ctx, x, gy, k, t) {
  ctx.fillStyle = '#35597a'; ctx.beginPath(); ctx.ellipse(x, gy + k * 0.2, k * 3.2, k * 1.2, 0, Math.PI, 0); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - k * 3, gy); ctx.lineTo(x - k * 4.4, gy - k * 1.2); ctx.lineTo(x - k * 4.2, gy + k * 0.2); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x + k * 1.5, gy - k * 0.5, k * 0.18, 0, TAU); ctx.fill();
}

// The updraft itself: a soft rising column with chevrons and bits of stuff carried up.
const DRAFT_BITS = { grill: '#8d8d8d', patio: '#ffe7a3', dryer: '#ffffff', field: '#e0b65c', hay: '#f1d36a', silo: '#f0e6c8', lot: '#ffd98a', chimney: '#9a9a9a', vent: '#ffffff', grate: '#e6ecff', stack: '#ffffff', ridge: '#ffffff', spout: '#dff6ff', rocks: '#ffffff' };
function draftColumn(ctx, cam, d, t, planes) {
  const k = cam.k, [cx, gy] = toScreen(cam, d.x, 0), [, ty] = toScreen(cam, d.x, d.top + 6), w = d.w * k;
  const riding = planes.some(p => p.state === 'fly' && p.lastDraft === d && p.inLift > 0.6);
  ctx.save();
  const g = ctx.createLinearGradient(0, gy, 0, ty);
  const a = Math.min(0.3, 0.07 + d.str * 0.025) * (riding ? 1.6 : 1);
  g.addColorStop(0, `rgba(255,250,235,${a})`); g.addColorStop(0.8, `rgba(255,255,255,${a * 0.6})`); g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(cx - w / 2, gy);
  for (let sy = gy; sy >= ty; sy -= 12) { const wob = Math.sin(sy * 0.02 + t * 1.3 + d.phase) * w * 0.06; ctx.lineTo(cx - w / 2 * (1 + (gy - sy) / (gy - ty + 1) * 0.25) + wob, sy); }
  for (let sy = ty; sy <= gy; sy += 12) { const wob = Math.sin(sy * 0.02 + t * 1.3 + d.phase + 1) * w * 0.06; ctx.lineTo(cx + w / 2 * (1 + (gy - sy) / (gy - ty + 1) * 0.25) + wob, sy); }
  ctx.fill();
  // rising chevrons
  const hgt = (d.top + 6) * k, n = Math.max(4, Math.floor(hgt / Math.max(26, k * 2.6)));
  ctx.strokeStyle = `rgba(255,255,255,${riding ? 0.85 : 0.55})`; ctx.lineWidth = Math.max(2, k * 0.14); ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const f = ((t * d.str * 0.11 + i / n + d.phase) % 1), sy = gy - f * hgt, sx = cx + Math.sin(f * 9 + i * 2 + d.phase) * w * 0.18, s = Math.max(6, w * 0.12);
    ctx.globalAlpha = Math.sin(f * Math.PI);
    ctx.beginPath(); ctx.moveTo(sx - s, sy + s * 0.55); ctx.lineTo(sx, sy); ctx.lineTo(sx + s, sy + s * 0.55); ctx.stroke();
  }
  // bits carried up (smoke, chaff, steam, leaves)
  ctx.fillStyle = DRAFT_BITS[d.kind] || '#fff';
  for (let i = 0; i < 10; i++) {
    const f = ((t * d.str * 0.07 + hash(i + d.id * 17) + d.phase) % 1), sy = gy - f * hgt * 0.9, sx = cx + (hash(i * 7 + d.id) - 0.5) * w * 0.8 + Math.sin(t * 2 + i) * w * 0.05;
    ctx.globalAlpha = Math.sin(f * Math.PI) * 0.8; const r = Math.max(1.8, k * (d.kind === 'grill' || d.kind === 'chimney' || d.kind === 'vent' || d.kind === 'stack' ? 0.4 + f * 0.6 : 0.14));
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, TAU); ctx.fill();
  }
  ctx.restore();
}

function balloon(ctx, cam, b, t) {
  const [x, y] = toScreen(cam, b.x, b.y + Math.sin(b.bob + t * 1.6) * 0.3), r = Math.max(10, b.r * cam.k);
  ctx.save();
  ctx.strokeStyle = 'rgba(60,60,60,.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y + r * 1.15); ctx.quadraticCurveTo(x + r * 0.4, y + r * 1.8, x, y + r * 2.6); ctx.stroke();
  ctx.fillStyle = b.color; ctx.beginPath(); ctx.ellipse(x, y, r * 0.88, r * 1.05, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - r * 0.15, y + r * 1.2); ctx.lineTo(x + r * 0.15, y + r * 1.2); ctx.lineTo(x, y + r * 1.0); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.38, r * 0.2, r * 0.32, -0.5, 0, TAU); ctx.fill();
  ctx.restore();
}

function trail(ctx, cam, p) {
  if (!p.trail || p.trail.length < 2) return;
  const col = PLAYER_COLORS[p.seat % 4];
  ctx.save(); ctx.lineCap = 'round';
  for (let i = 1; i < p.trail.length; i++) {
    const [x0, y0] = toScreen(cam, p.trail[i - 1][0], p.trail[i - 1][1]), [x1, y1] = toScreen(cam, p.trail[i][0], p.trail[i][1]);
    ctx.globalAlpha = (i / p.trail.length) * 0.55; ctx.strokeStyle = p.trail[i][2] ? '#ffffff' : col; ctx.lineWidth = p.trail[i][2] ? 4 : 2.5;
    if (i % 2) { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); }
  }
  ctx.restore();
}

// A side view of a folded paper plane, nose to the right.
export function drawPlaneShape(ctx, x, y, L, ang, look, col) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.beginPath(); ctx.moveTo(L * 0.52, L * 0.06); ctx.lineTo(-L * 0.48, -L * 0.2); ctx.lineTo(-L * 0.46, L * 0.2); ctx.fill();
  // far wing
  ctx.fillStyle = look.fold; ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.lineTo(-L * 0.5, -L * 0.3); ctx.lineTo(-L * 0.36, -L * 0.04); ctx.closePath(); ctx.fill();
  // body keel
  ctx.fillStyle = look.fold; ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.lineTo(-L * 0.48, L * 0.02); ctx.lineTo(-L * 0.44, L * 0.16); ctx.closePath(); ctx.fill();
  // near wing
  ctx.fillStyle = look.color; ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.lineTo(-L * 0.5, -L * 0.16); ctx.lineTo(-L * 0.4, L * 0.05); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = Math.max(1, L * 0.025); ctx.stroke();
  // colored wing edge for the player
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, L * 0.06); ctx.beginPath(); ctx.moveTo(L * 0.42, -L * 0.012); ctx.lineTo(-L * 0.5, -L * 0.16); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = Math.max(1, L * 0.02); ctx.beginPath(); ctx.moveTo(L * 0.5, 0); ctx.lineTo(-L * 0.44, -L * 0.05); ctx.stroke();
  ctx.restore();
}
const MARKS = ['circle', 'diamond', 'triangle', 'square'];
function plane(ctx, cam, p, multi, t) {
  const [x, y] = toScreen(cam, p.x, p.y), L = Math.max(Math.min(64, cam.H * 0.075), 2.2 * cam.k), col = PLAYER_COLORS[p.seat % 4];
  const ang = p.state === 'done' || p.state === 'skid' ? 0.08 : -(p.th + (p.state === 'fly' ? p.c * 0.18 : 0.2));
  if (p.state === 'fly' && p.inLift > 0.6) { ctx.save(); ctx.globalAlpha = 0.35 + 0.2 * Math.sin(t * 10); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, L * 0.7, 0, TAU); ctx.fill(); ctx.restore(); }
  if (p.drafting) { ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x - L * (0.7 + i * 0.25), y - L * 0.2 + i * 6); ctx.lineTo(x - L * (1.1 + i * 0.25), y - L * 0.2 + i * 6); ctx.stroke(); } ctx.restore(); }
  drawPlaneShape(ctx, x, y, L, ang, p.st, col);
  if (p.state === 'hold' && p.held) powerMeter(ctx, x, y - L * 0.9, L * 0.55, p.power);
  if (multi || p.state === 'hold') marker(ctx, x, y - L * (p.state === 'hold' && p.held ? 1.7 : 0.85), Math.max(9, L * 0.17), MARKS[p.seat % 4], col, p.seat + 1);
}
function powerMeter(ctx, x, y, r, v) {
  ctx.save(); ctx.lineWidth = Math.max(5, r * 0.22); ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(x, y, r, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
  ctx.strokeStyle = v > 0.88 ? '#ffe14d' : v > 0.6 ? '#7ee081' : '#ffffff';
  ctx.beginPath(); ctx.arc(x, y, r, Math.PI * 0.8, Math.PI * (0.8 + 1.4 * v)); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,225,77,.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + ctx.lineWidth * 4, Math.PI * (0.8 + 1.4 * 0.88), Math.PI * 2.2); ctx.stroke();
  ctx.restore();
}
function marker(ctx, x, y, s, shape, col, n) {
  ctx.save(); ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath();
  if (shape === 'circle') ctx.arc(x, y, s, 0, TAU);
  else if (shape === 'diamond') { ctx.moveTo(x, y - s * 1.2); ctx.lineTo(x + s * 1.2, y); ctx.lineTo(x, y + s * 1.2); ctx.lineTo(x - s * 1.2, y); ctx.closePath(); }
  else if (shape === 'triangle') { ctx.moveTo(x, y - s * 1.2); ctx.lineTo(x + s * 1.15, y + s * 0.85); ctx.lineTo(x - s * 1.15, y + s * 0.85); ctx.closePath(); }
  else ctx.rect(x - s, y - s, s * 2, s * 2);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(s * 1.2)}px "Baloo 2", system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), x, y + 1);
  ctx.restore();
}

function parts(ctx, cam, fx) {
  ctx.save();
  for (const p of fx.parts) {
    const [x, y] = toScreen(cam, p.x, p.y), f = p.t / p.life;
    ctx.globalAlpha = 1 - f; ctx.fillStyle = p.color;
    if (p.kind === 'pop') { ctx.save(); ctx.translate(x, y); ctx.rotate(p.spin); ctx.fillRect(-4, -2, 8, 4); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(x, y, (p.kind === 'puff' ? 6 + f * 18 : 3 + f * 6), 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}
function texts(ctx, cam, fx) {
  ctx.save(); ctx.textAlign = 'center';
  for (const t of fx.texts) {
    const [x, y] = toScreen(cam, t.x, t.y), f = t.t / t.life, sz = (t.big ? 44 : 30) * Math.min(1, 0.6 + t.t * 4) * Math.min(1.4, cam.H / 700);
    ctx.globalAlpha = f < 0.75 ? 1 : 1 - (f - 0.75) * 4;
    ctx.font = `800 ${Math.round(sz)}px "Baloo 2", system-ui, sans-serif`;
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.strokeText(t.text, x, y); ctx.fillStyle = t.color; ctx.fillText(t.text, x, y);
  }
  ctx.restore();
}
function offscreenArrows(ctx, cam, planes) {
  for (const p of planes) {
    if (p.state === 'done') continue;
    let [x, y] = toScreen(cam, p.x, p.y);
    if (x > 20 && x < cam.W - 20 && y > 20 && y < cam.H - 20) continue;
    const cx = Math.max(28, Math.min(cam.W - 28, x)), cy = Math.max(28, Math.min(cam.H - 28, y)), a = Math.atan2(y - cy, x - cx);
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a); ctx.fillStyle = PLAYER_COLORS[p.seat % 4]; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(-10, -12); ctx.lineTo(-10, 12); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
}

/* ---------- camera follow ---------- */
export function followCamera(cam, planes, spot, dt) {
  const live = planes.filter(p => p.state !== 'done');
  const use = live.length ? live : planes;
  let minX = Infinity, maxX = -Infinity, maxY = spot.h;
  for (const p of use) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }
  if (!use.length) { minX = maxX = 0; }
  const lead = use.some(p => p.state === 'fly') ? 10 : 4;
  const aspect = cam.W / cam.H;
  let viewH = Math.max(24, Math.min(190, maxY * 1.35 + 10));
  const needW = (maxX - minX) + 26;
  viewH = Math.max(viewH, Math.min(190, needW / aspect));
  const tx = (minX + maxX) / 2 + lead * 0.6, ty = viewH / 2 - 3;
  const a = Math.min(1, dt * 2.2), az = Math.min(1, dt * 1.2);
  cam.x += (tx - cam.x) * a;
  cam.viewH += (viewH - cam.viewH) * az;
  cam.k = cam.H / cam.viewH;
  cam.y = cam.viewH / 2 - Math.min(cam.H * 0.1, 80) / cam.k;
  void ty;
}
