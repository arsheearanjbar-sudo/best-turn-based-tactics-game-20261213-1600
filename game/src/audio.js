// audio.js — synthesized WebAudio sound for LANTERNFALL. No audio files: every cue
// is oscillators and filtered noise shaped into bells, splashes, thuds and stings.
// The context is created lazily on the first user gesture; M toggles mute.

let ctx = null;
let master = null;
let muted = false;

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

function ensureContext() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  // A gentle feedback delay gives the shrine its stone echo.
  const delay = ctx.createDelay(0.6);
  delay.delayTime.value = 0.16;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.22;
  const wet = ctx.createGain();
  wet.gain.value = 0.18;
  master.connect(ctx.destination);
  master.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(ctx.destination);
  return ctx;
}

/** Call from any click/key handler so the browser allows sound. */
export function unlockAudio() {
  ensureContext();
}

function tone({ freq = 440, freqEnd = null, type = 'sine', dur = 0.2, gain = 0.2, delay = 0 }) {
  if (!ensureContext() || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noise({ dur = 0.25, gain = 0.2, freq = 1200, freqEnd = null, q = 0.8, delay = 0, type = 'bandpass' }) {
  if (!ensureContext() || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, t0);
  if (freqEnd) filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + dur);
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(master);
  src.start(t0);
}

/** A struck shrine bell: inharmonic partials over a long decay. */
function bell(base = 523, gain = 0.22, delay = 0) {
  const partials = [[1, 1], [2.02, 0.55], [2.94, 0.32], [4.2, 0.16], [5.43, 0.08]];
  for (const [mult, amp] of partials) {
    tone({ freq: base * mult, type: 'sine', dur: 1.6 / mult, gain: gain * amp, delay });
  }
}

export const sfx = {
  select() { tone({ freq: 880, freqEnd: 1174, type: 'triangle', dur: 0.09, gain: 0.08 }); },
  move() { noise({ dur: 0.16, gain: 0.05, freq: 500, freqEnd: 900, q: 1.4 }); },
  step() { noise({ dur: 0.05, gain: 0.03, freq: 700, q: 2 }); },
  swing() { noise({ dur: 0.14, gain: 0.10, freq: 2400, freqEnd: 500, q: 1.2 }); },
  hit() {
    noise({ dur: 0.16, gain: 0.22, freq: 900, freqEnd: 220, q: 0.7 });
    tone({ freq: 160, freqEnd: 70, type: 'triangle', dur: 0.18, gain: 0.20 });
  },
  crit() {
    noise({ dur: 0.22, gain: 0.26, freq: 1600, freqEnd: 300, q: 0.8 });
    tone({ freq: 220, freqEnd: 55, type: 'sawtooth', dur: 0.25, gain: 0.12 });
    bell(1046, 0.10);
  },
  miss() { noise({ dur: 0.18, gain: 0.07, freq: 3000, freqEnd: 1200, q: 2 }); },
  splash() { noise({ dur: 0.45, gain: 0.20, freq: 1400, freqEnd: 350, q: 0.5, type: 'lowpass' }); },
  push() { noise({ dur: 0.2, gain: 0.14, freq: 600, freqEnd: 1400, q: 1 }); },
  heal() {
    tone({ freq: 659, type: 'sine', dur: 0.35, gain: 0.10 });
    tone({ freq: 988, type: 'sine', dur: 0.45, gain: 0.09, delay: 0.09 });
    tone({ freq: 1318, type: 'sine', dur: 0.5, gain: 0.06, delay: 0.18 });
  },
  shield() { tone({ freq: 392, freqEnd: 587, type: 'triangle', dur: 0.25, gain: 0.12 }); },
  bell() { bell(392, 0.26); },
  toll() { bell(196, 0.34); bell(294, 0.16, 0.05); },
  flare() {
    noise({ dur: 0.5, gain: 0.16, freq: 3000, freqEnd: 700, q: 0.6, type: 'highpass' });
    tone({ freq: 1568, freqEnd: 2093, type: 'sine', dur: 0.4, gain: 0.07 });
  },
  net() { noise({ dur: 0.25, gain: 0.12, freq: 1800, freqEnd: 600, q: 2.4 }); },
  arrow() { noise({ dur: 0.16, gain: 0.10, freq: 3200, freqEnd: 900, q: 2 }); },
  wraithDie() {
    tone({ freq: 740, freqEnd: 110, type: 'sine', dur: 0.7, gain: 0.14 });
    noise({ dur: 0.6, gain: 0.08, freq: 900, freqEnd: 200, q: 0.6 });
  },
  heroDown() { bell(262, 0.24); tone({ freq: 196, freqEnd: 98, type: 'triangle', dur: 0.9, gain: 0.14, delay: 0.1 }); },
  tide() {
    noise({ dur: 1.1, gain: 0.16, freq: 500, freqEnd: 1100, q: 0.4, type: 'lowpass' });
    bell(330, 0.10, 0.15);
  },
  lanternOut() {
    tone({ freq: 1174, freqEnd: 587, type: 'sine', dur: 0.5, gain: 0.10 });
    noise({ dur: 0.3, gain: 0.08, freq: 2400, freqEnd: 500, q: 1 });
  },
  victory() {
    bell(523, 0.22);
    bell(659, 0.20, 0.16);
    bell(784, 0.22, 0.32);
    bell(1046, 0.26, 0.5);
  },
  defeat() {
    bell(392, 0.22);
    bell(330, 0.20, 0.35);
    bell(262, 0.26, 0.75);
  },
  turn() { tone({ freq: 587, freqEnd: 880, type: 'triangle', dur: 0.12, gain: 0.07 }); },
  denied() { tone({ freq: 196, freqEnd: 147, type: 'square', dur: 0.14, gain: 0.05 }); },
};
