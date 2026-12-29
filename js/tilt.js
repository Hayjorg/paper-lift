// Phone held flat like a tray, screen up. Reads absolute tilt from the orientation sensor and
// turns it into a stick: x = right, y = forward (far edge down), each -1..1.
// Recenter saves the current pose as flat. Sensitivity = degrees of phone tilt for a full tray tilt.
//
// Which phone edge counts as "forward" is fixed when you start or tap Recenter. If the screen turns
// by itself later (a steep tilt can make the phone think it was flipped), the steering does NOT change,
// so it can never suddenly reverse. hold can also be set to 'upright' or 'sideways' to fix it for good.
const screenAngle = () => {
  const a = ((typeof screen !== 'undefined' && screen.orientation && screen.orientation.angle) ?? (typeof window !== 'undefined' && window.orientation) ?? 0) % 360;
  return (a + 360) % 360;
};
export function tiltReader() {
  let beta = 0, gamma = 0, got = false, base = { r: 0, f: 0 }, needCenter = true, angle = screenAngle();
  const o = { sens: 25, dead: 2, flipX: false, flipY: false, live: false, hold: 'auto', turned: false, onTurn: null };
  // upright: the phone's top edge is forward. sideways: the phone's left edge (top of a landscape screen) is forward.
  const useAngle = () => o.hold === 'upright' ? 0 : o.hold === 'sideways' ? 90 : o.hold === 'sideways2' ? 270 : angle;
  function raw() {
    const ang = useAngle();
    if (ang === 90) return { r: beta, f: gamma };
    if (ang === 180) return { r: -gamma, f: beta };
    if (ang === 270) return { r: -beta, f: -gamma };
    return { r: gamma, f: -beta };
  }
  function onOri(e) {
    if (e.beta == null || e.gamma == null) return;
    beta = e.beta; gamma = e.gamma; got = true; o.live = true;
    if (needCenter) { base = raw(); needCenter = false; }
  }
  const shape = (deg) => {
    const m = Math.abs(deg) - o.dead;
    if (m <= 0) return 0;
    let v = Math.min(1, m / Math.max(5, o.sens - o.dead));
    v = v * (0.55 + 0.45 * v);
    return Math.sign(deg) * v;
  };
  // the screen turned: keep steering exactly as it was and let the page offer a Recenter
  const onScreenTurn = () => { if (screenAngle() !== angle && o.hold === 'auto') { o.turned = true; if (o.onTurn) o.onTurn(); } };
  o.start = async () => {
    try {
      const D = window.DeviceOrientationEvent;
      if (D && typeof D.requestPermission === 'function') { if (await D.requestPermission() !== 'granted') return false; }
    } catch (e) { return false; }
    angle = screenAngle();
    window.addEventListener('deviceorientation', onOri);
    try { screen.orientation && screen.orientation.addEventListener && screen.orientation.addEventListener('change', onScreenTurn); } catch (e) {}
    window.addEventListener('orientationchange', onScreenTurn);
    await new Promise(r => setTimeout(r, 900));
    return got;
  };
  // Recenter: this pose is flat, and the way the screen faces now is the way you steer
  o.recenter = () => { angle = screenAngle(); o.turned = false; if (got) base = raw(); else needCenter = true; };
  o.setHold = h => { o.hold = h; o.turned = false; if (got) base = raw(); else needCenter = true; };
  o.read = () => {
    if (!got) return { x: 0, y: 0 };
    const p = raw();
    let dr = p.r - base.r, df = p.f - base.f;
    if (dr > 180) dr -= 360; if (dr < -180) dr += 360;
    return { x: shape(dr) * (o.flipX ? -1 : 1), y: shape(df) * (o.flipY ? -1 : 1) };
  };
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
