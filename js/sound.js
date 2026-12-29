// Sounds made on the fly with Web Audio: wind, the rising whistle of an updraft, pops and puffs.
// Nothing is loaded from files. Audio starts on the first tap or key press, as browsers require.
let ac = null, master = null, windG = null, windF = null, whistle = null, whistleG = null, musicG = null, noiseBuf = null, musicOn = true, sfxOn = true, musicT = 0, step = 0;
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const hz = n => 392 * Math.pow(2, n / 12);

export function unlock() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  const A = globalThis.AudioContext || globalThis.webkitAudioContext; if (!A) return;
  ac = new A(); master = ac.createGain(); master.gain.value = 0.7; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
  windF = ac.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 500; windF.Q.value = 0.8;
  windG = ac.createGain(); windG.gain.value = 0; n.connect(windF); windF.connect(windG); windG.connect(master); n.start();
  whistle = ac.createOscillator(); whistle.type = 'triangle'; whistle.frequency.value = 500;
  whistleG = ac.createGain(); whistleG.gain.value = 0; whistle.connect(whistleG); whistleG.connect(master); whistle.start();
  musicG = ac.createGain(); musicG.gain.value = musicOn ? 0.12 : 0; musicG.connect(master);
}
export function setMusic(on) { musicOn = on; if (musicG) musicG.gain.value = on ? 0.12 : 0; }
export function setSfx(on) { sfxOn = on; }

function tone(f, dur, type = 'sine', vol = 0.3, slide = 0, dest) {
  if (!ac || (!sfxOn && !dest)) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, f * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest || master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, type, f0, f1, vol = 0.3) {
  if (!ac || !sfxOn) return;
  const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = noiseBuf; fl.type = type; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
export const sfx = {
  // a balloon bursting: a sharp crack, a low thump of air, and a short rubbery rattle
  pop() { noise(0.05, 'highpass', 1400, 3200, 0.95); tone(120, 0.09, 'sine', 0.4, 0.45); noise(0.18, 'bandpass', 900, 500, 0.12); },
  // hitting an updraft: a rush of air from below
  gust() { noise(0.4, 'bandpass', 300, 1400, 0.4); },
  puff() { noise(0.35, 'lowpass', 1600, 300, 0.45); tone(160, 0.25, 'sine', 0.2, 0.6); },
  empty() { tone(220, 0.12, 'square', 0.08, 0.8); },
  throw(perfect) { noise(0.3, 'bandpass', 600, 3000, 0.35); if (perfect) { tone(hz(12), 0.2, 'triangle', 0.2); setTimeout(() => tone(hz(16), 0.3, 'triangle', 0.2), 90); } },
  ride(streak) { const i = Math.min(SCALE.length - 3, streak + 1); tone(hz(SCALE[i]), 0.35, 'triangle', 0.22); setTimeout(() => tone(hz(SCALE[i + 2]), 0.45, 'triangle', 0.2), 110); },
  land() { tone(120, 0.2, 'sine', 0.3, 0.5); noise(0.25, 'lowpass', 800, 200, 0.25); },
  coin() { tone(hz(19), 0.1, 'square', 0.08); setTimeout(() => tone(hz(24), 0.14, 'square', 0.08), 60); },
  click() { tone(660, 0.06, 'triangle', 0.15); },
  buy() { [0, 4, 7, 12].forEach((n, i) => setTimeout(() => tone(hz(n + 12), 0.2, 'triangle', 0.2), i * 70)); },
  best() { [0, 4, 7, 12, 16].forEach((n, i) => setTimeout(() => tone(hz(n + 7), 0.3, 'triangle', 0.22), i * 90)); },
};
// Called every frame: speed sets the wind, rising air sets the whistle.
let propO = null, propG = null, rainG = null, rainF = null, dripT = 0;
// rain: a soft hiss, with drops tapping on the window now and then; thunder far off
export function weatherSound(rn, storm, dt) {
  if (!ac) return;
  if (!rainG) { const n = ac.createBufferSource(); n.buffer = noiseBuf; n.loop = true; rainF = ac.createBiquadFilter(); rainF.type = 'lowpass'; rainF.frequency.value = 2600; const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 280; rainG = ac.createGain(); rainG.gain.value = 0; n.connect(hp); hp.connect(rainF); rainF.connect(rainG); rainG.connect(master); n.start(0, 0.7); }
  rainG.gain.setTargetAtTime(sfxOn ? rn * (0.16 + storm * 0.08) : 0, ac.currentTime, 0.6);
  rainF.frequency.setTargetAtTime(1800 + storm * 1600, ac.currentTime, 0.5);
  dripT -= dt;
  if (sfxOn && rn > 0.1 && dripT <= 0) { dripT = 0.04 + Math.random() * (0.5 / rn); const f = 2500 + Math.random() * 3500; noise(0.025 + Math.random() * 0.03, 'bandpass', f, f * 0.7, 0.05 + Math.random() * 0.08 * rn); }
}
export function thunder(far = 0.5) {
  if (!ac || !sfxOn) return;
  noise(2.8 + far * 2, 'lowpass', 260 - far * 120, 50, 0.6 - far * 0.3);
  setTimeout(() => noise(1.6, 'lowpass', 180, 40, 0.35 - far * 0.15), 250 + Math.random() * 500);
}
export function ambience(speed, lift, dt, prop = false) {
  if (!ac) return;
  const t = ac.currentTime;
  // the propeller's buzz while it spins
  if (!propO) { propO = ac.createOscillator(); propO.type = 'sawtooth'; propO.frequency.value = 70; propG = ac.createGain(); propG.gain.value = 0; const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; propO.connect(f); f.connect(propG); propG.connect(master); propO.start(); }
  propG.gain.setTargetAtTime(sfxOn && prop ? 0.07 : 0, t, 0.04); propO.frequency.setTargetAtTime(prop ? 95 + speed * 3 : 60, t, 0.15);
  windG.gain.setTargetAtTime(sfxOn ? Math.min(0.22, speed * 0.012) : 0, t, 0.1);
  windF.frequency.setTargetAtTime(300 + speed * 55, t, 0.1);
  whistleG.gain.setTargetAtTime(sfxOn && lift > 0.6 ? Math.min(0.06, lift * 0.01) : 0, t, 0.08);
  whistle.frequency.setTargetAtTime(420 + lift * 70, t, 0.2);
  // a slow, light arpeggio while you play
  musicT += dt;
  if (musicOn && musicT > 0.42) { musicT = 0; step++; const chord = [[0, 4, 7], [5, 9, 12], [7, 11, 14], [4, 7, 11]][Math.floor(step / 8) % 4], n = chord[step % 3] + (step % 8 > 3 ? 12 : 0); tone(hz(n - 12), 0.6, 'sine', 0.5, 0, musicG); }
}
