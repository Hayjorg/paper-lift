// Synth sounds and a little diner tune, made in Web Audio (no sound files).
let ac = null, master = null, musicGain = null, musicOn = true, sfxOn = true, beat = null, beatFast = null;
export function unlock() {
  if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC(); master = ac.createGain(); master.gain.value = 0.6; master.connect(ac.destination);
  musicGain = ac.createGain(); musicGain.gain.value = musicOn ? 0.16 : 0; musicGain.connect(master);
}
function tone(f, t0, dur, { type = 'sine', vol = 0.3, to = null, out = master } = {}) {
  if (!ac || (!sfxOn && out === master)) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + t0;
  o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
}
function noise(t0, dur, vol = 0.2, hp = 800) {
  if (!ac || !sfxOn) return;
  const n = ac.createBufferSource(), b = ac.createBuffer(1, Math.max(1, ac.sampleRate * dur), ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime + t0; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
  n.buffer = b; n.connect(f); f.connect(g); g.connect(master); n.start(t);
}
const NOTES = [523, 587, 659, 784, 880, 1047, 1175, 1319];
export const sfx = {
  plop: (lvl = 0) => { tone(140 + Math.min(lvl, 30) * 6, 0, 0.12, { vol: 0.4, to: 70 }); noise(0, 0.05, 0.12, 1500); },
  perfect: (streak = 1) => { const i = Math.min(streak - 1, NOTES.length - 2); tone(NOTES[i], 0, 0.16, { type: 'triangle', vol: 0.25 }); tone(NOTES[i + 1] * 2, 0.07, 0.22, { type: 'sine', vol: 0.15 }); },
  butter: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.05, 0.2, { type: 'triangle', vol: 0.18 })),
  cut: () => noise(0, 0.08, 0.18, 2500),
  miss: () => { tone(420, 0, 0.5, { type: 'sawtooth', vol: 0.12, to: 90 }); noise(0.35, 0.18, 0.2, 300); },
  tick: (hi = false) => tone(hi ? 1046 : 660, 0, 0.12, { type: 'square', vol: 0.1 }),
  join: (i = 0) => { tone(NOTES[i * 2], 0, 0.12, { type: 'triangle', vol: 0.22 }); tone(NOTES[i * 2 + 1], 0.08, 0.16, { type: 'triangle', vol: 0.22 }); },
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.3, { type: 'triangle', vol: 0.22 })),
  hurry: () => tone(880, 0, 0.08, { type: 'square', vol: 0.08 }),
};
// a bouncy four-chord loop on bass and plucks; tempo rises a little when time is short
export function music(on, fast = false) {
  if (!ac) return;
  if (!on) { clearInterval(beat); beat = null; beatFast = null; return; }
  if (beat && beatFast === fast) return;
  clearInterval(beat);
  const prog = [[262, 330, 392], [220, 262, 330], [175, 220, 262], [196, 247, 294]];
  let step = 0; const ms = fast ? 150 : 190;
  beat = setInterval(() => {
    if (!musicOn) return;
    const ch = prog[(step >> 3) % 4], s = step % 8;
    if (s % 4 === 0) tone(ch[0] / 2, 0, 0.25, { type: 'triangle', vol: 0.5, out: musicGain });
    if (s % 2 === 1) tone(ch[(s >> 1) % 3] * 2, 0, 0.12, { type: 'square', vol: 0.12, out: musicGain });
    if (s === 4) tone(ch[2], 0, 0.1, { type: 'sine', vol: 0.2, out: musicGain });
    step++;
  }, ms); beatFast = fast;
}
export function setMusic(on) { musicOn = on; if (musicGain) musicGain.gain.value = on ? 0.16 : 0; }
export function setSfx(on) { sfxOn = on; }
