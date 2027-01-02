// Point the phone like a TV remote. Reads where the phone's top edge points (or its back, when you hold it
// upright like a camera) and turns that into steer (left/right) and pitch (up/down), each -1..1.
// Recenter saves "straight ahead". Nothing drifts, because it is the phone's absolute orientation.
// Uses the orientation sensor's quaternion where the browser has one, else deviceorientation angles
// (W3C: R = Rz(alpha) Rx(beta) Ry(gamma)). Same math as the PhonePad kit.
const D = Math.PI / 180, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const AX = { top: [0, 1, 0], back: [0, 0, -1] };
const mul = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
export const fromQuat = ([x, y, z, w]) => [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
export const fromEuler = (a, b, g) => { const ca = Math.cos(a * D), sa = Math.sin(a * D), cb = Math.cos(b * D), sb = Math.sin(b * D), cg = Math.cos(g * D), sg = Math.sin(g * D);
  return [ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg, sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg, -cb * sg, sb, cb * cg]; };
// heading turns clockwise seen from above (pointing right = more), pitch is up
const angles = (M, ax) => { const v = mul(M, AX[ax]); return [Math.atan2(v[0], v[1]) / D, Math.asin(clamp(v[2], -1, 1)) / D]; };

export function pointer() {
  const o = { sens: 1, fovX: 30, fovY: 22, flipX: false, flipY: false, dead: 1.2, live: false, axis: 'top' };
  let M = null, h0 = 0, p0 = 0, centered = false, sensorT = 0, sensor = null;
  function recenter() { if (!M) { centered = false; return; } const t = Math.abs(mul(M, AX.top)[2]), b = Math.abs(mul(M, AX.back)[2]); o.axis = t <= b ? 'top' : 'back'; [h0, p0] = angles(M, o.axis); centered = true; }
  function take(m) { M = m; o.live = true; if (!centered) recenter(); }
  const onOri = e => { if (e.alpha == null || (sensorT && performance.now() - sensorT < 300)) return; take(fromEuler(e.alpha, e.beta, e.gamma)); };
  const shape = (deg, fov) => { const m = Math.abs(deg) - o.dead; if (m <= 0) return 0; let v = Math.min(1, m / (fov / o.sens)); v = v * (0.6 + 0.4 * v); return Math.sign(deg) * v; };
  o.start = async () => {
    try { const DO = globalThis.DeviceOrientationEvent; if (DO && typeof DO.requestPermission === 'function' && await DO.requestPermission() !== 'granted') return false; } catch (e) { return false; }
    addEventListener('deviceorientation', onOri);
    try { if ('RelativeOrientationSensor' in globalThis) { sensor = new RelativeOrientationSensor({ frequency: 60, referenceFrame: 'device' }); sensor.addEventListener('reading', () => { if (sensor.quaternion) { sensorT = performance.now(); take(fromQuat(sensor.quaternion)); } }); sensor.addEventListener('error', () => {}); sensor.start(); } } catch (e) {}
    await new Promise(r => setTimeout(r, 900));
    return o.live;
  };
  o.recenter = recenter;
  // degrees from "straight ahead": heading (right is more) and pitch (up is more), or null before any reading
  o.delta = () => { if (!M) return null; const [h, p] = angles(M, o.axis); return { dh: (((h - h0) + 540) % 360) - 180, dp: p - p0 }; };
  o.feed = take; // for tests
  o.read = () => {
    if (!M) return { steer: 0, pitch: 0 };
    const [h, p] = angles(M, o.axis);
    const dh = (((h - h0) + 540) % 360) - 180, dp = p - p0;
    return { steer: shape(dh, o.fovX) * (o.flipX ? -1 : 1), pitch: shape(dp, o.fovY) * (o.flipY ? -1 : 1) };
  };
  o.stop = () => { removeEventListener('deviceorientation', onOri); try { sensor && sensor.stop(); } catch (e) {} };
  return o;
}

// Ask the phone to stop turning the screen while you play: full screen, then lock to how it is held now
// (or to upright / sideways if you picked one). Phones that don't allow it just carry on unlocked.
export async function lockScreen(hold = 'auto') {
  try {
    const el = document.documentElement;
    const standalone = typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches;
    if (!standalone && !document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
    const so = screen.orientation; if (!so || !so.lock) return false;
    const type = hold === 'upright' ? 'portrait-primary' : hold === 'sideways' ? 'landscape-primary' : hold === 'sideways2' ? 'landscape-secondary' : so.type;
    await so.lock(type);
    return true;
  } catch (e) { return false; }
}
