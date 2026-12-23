// 소리는 모두 그 자리에서 만들어 낸다.
let ctx = null, noise = null, on = true, hum = null;
const last = {};
export function wake() {
  if (!on) return;
  try {
    ctx = ctx || new AudioContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    if (!hum) hum = setInterval(() => { if (ctx.state === 'running' && Math.random() < 0.3) { hiss(2400, 0.04, 0.035, 3); hiss(2600, 0.04, 0.02, 3, 0.18 + Math.random() * 0.3); } }, 2600);
  } catch { ctx = null; }
}
export function enable(v) { on = v; if (!v) { clearInterval(hum); hum = null; } else wake(); }
const ok = () => ctx && on && ctx.state === 'running';
function env(g, t, vol, len, rise = 0.001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + len); }
function hiss(freq, len, vol, q = 1, delay = 0, to = freq, rise) {
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + len); env(g, t, vol, len, rise);
  s.connect(f).connect(g).connect(ctx.destination); s.start(t, Math.random() * 0.4); s.stop(t + len + 0.02);
}
function tone(freq, len, vol, type = 'sine', delay = 0, to = freq, rise) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len); env(g, t, vol, len, rise);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + 0.02);
}
export function play(kind, v = 1) {
  if (!ok()) return;
  const now = ctx.currentTime;
  if (now - (last[kind] || 0) < 0.014) return; last[kind] = now;
  const k = Math.min(1, v / 3.5) ** 0.8;
  switch (kind) {
    case 'ball': if (k < 0.01) return; hiss(2700, 0.035, k * 1.1, 4); tone(3300, 0.03, k * 0.22, 'triangle'); tone(1500, 0.045, k * 0.16); break;
    case 'rail': if (k < 0.02) return; hiss(170, 0.12, k * 1.1, 1.2); tone(85, 0.12, k * 0.35); break;
    case 'pocket': hiss(240, 0.13, 0.7, 1); hiss(130, 0.24, 0.9, 1, 0.09); tone(95, 0.2, 0.25, 'sine', 0.1); break;
    case 'cue': hiss(1250, 0.045, 0.25 + k * 0.7, 2.5); tone(620, 0.04, 0.1 + k * 0.2, 'triangle'); break;
    case 'miss': tone(1900, 0.13, 0.3, 'sawtooth', 0, 900); hiss(3200, 0.1, 0.6, 2); break;
    case 'step': hiss(210 + Math.random() * 80, 0.08, 0.16, 1.4); break;
    case 'bead': hiss(1900, 0.03, 0.55, 5); hiss(2100, 0.03, 0.4, 5, 0.06); break;
    case 'chalk': for (let i = 0; i < 4; i++) hiss(3600, 0.11, 0.13, 3, i * 0.15, 4600, 0.03); break;
    case 'cough': for (const d of [0, 0.26]) { hiss(620, 0.17, 1.1, 0.9, d, 330, 0.01); tone(170, 0.14, 0.24, 'sawtooth', d, 110); } break;
    case 'knock': for (const d of [0, 0.2]) { hiss(320, 0.07, 1.1, 2, d); tone(150, 0.08, 0.35, 'sine', d); } break;
    case 'talk': for (let i = 0; i < 5; i++) tone(150 + Math.random() * 90, 0.09, 0.13, 'sawtooth', i * 0.11, 130 + Math.random() * 70, 0.02); break;
    case 'slurp': hiss(900, 0.55, 0.55, 2.5, 0, 2900, 0.12); break;
    case 'bell': tone(1050, 0.5, 0.2); tone(840, 0.7, 0.2, 'sine', 0.24); break;
    case 'lighter': hiss(4200, 0.05, 0.5, 2); hiss(4200, 0.05, 0.4, 2, 0.16); hiss(700, 0.6, 0.1, 0.8, 0.2); break;
    case 'puff': hiss(1100, 0.9, 0.13, 0.7, 0, 500, 0.3); break;
    case 'laugh': for (let i = 0; i < 6; i++) { tone(270 - i * 14, 0.09, 0.2, 'sawtooth', i * 0.13, 210 - i * 12, 0.015); hiss(900, 0.08, 0.2, 1, i * 0.13); } break;
    case 'sneeze': tone(260, 0.5, 0.12, 'sawtooth', 0, 430, 0.3); hiss(2600, 0.32, 1.3, 0.8, 0.68, 700, 0.01); tone(330, 0.2, 0.3, 'sawtooth', 0.68, 120); break;
    case 'ring': for (let i = 0; i < 6; i++) tone([784, 988, 1175, 988, 784, 659][i], 0.13, 0.2, 'square', i * 0.14); break;
    case 'door': tone(420, 0.35, 0.07, 'sawtooth', 0, 610, 0.1); hiss(160, 0.12, 0.8, 1, 0.4); break;
    case 'burp': tone(120, 0.55, 0.4, 'sawtooth', 0, 62, 0.05); hiss(190, 0.5, 0.3, 1.5); break;
    case 'clap': for (let i = 0; i < 9; i++) hiss(1300 + Math.random() * 500, 0.05, 0.35, 1, i * 0.11 + Math.random() * 0.04); break;
  }
}
