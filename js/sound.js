/*
 * Karty na stół — dźwięki syntezowane w Web Audio (bez plików).
 * Na iPhonie dźwięk odblokowuje się dopiero po pierwszym dotknięciu ekranu.
 */
(function (G) {
  'use strict';
  let ctx = null;
  let enabled = true;

  function ac() {
    if (!enabled) return null;
    if (!ctx) {
      const A = G.AudioContext || G.webkitAudioContext;
      if (!A) return null;
      ctx = new A();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, opts) {
    const c = ac(); if (!c) return;
    opts = opts || {};
    const t = c.currentTime + (opts.delay || 0);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = opts.type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opts.vol || 0.12, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function swish(delay, vol) {
    const c = ac(); if (!c) return;
    const t = c.currentTime + (delay || 0);
    const len = Math.floor(c.sampleRate * 0.09);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2400;
    f.Q.value = 0.8;
    const g = c.createGain();
    g.gain.value = vol || 0.35;
    src.connect(f).connect(g).connect(c.destination);
    src.start(t);
  }

  G.PAN.Sound = {
    setEnabled(v) { enabled = !!v; },
    unlock() { ac(); },
    tap() { tone(880, 0.05, { vol: 0.05, type: 'triangle' }); },
    card() { swish(0, 0.35); tone(180, 0.06, { vol: 0.05, type: 'triangle', delay: 0.02 }); },
    quad() { for (let i = 0; i < 4; i++) swish(i * 0.06, 0.3); tone(660, 0.25, { vol: 0.08, delay: 0.2 }); },
    draw() { for (let i = 0; i < 3; i++) swish(i * 0.07, 0.22); },
    wrong() { tone(220, 0.15, { vol: 0.08, type: 'square', to: 160 }); },
    back() { tone(500, 0.12, { vol: 0.07, type: 'triangle', to: 300 }); },
    out() { [660, 880, 1100].forEach((f, i) => tone(f, 0.15, { vol: 0.08, delay: i * 0.08, type: 'triangle' })); },
    letter() { [400, 300, 200].forEach((f, i) => tone(f, 0.25, { vol: 0.1, delay: i * 0.15, type: 'sawtooth' })); },
    win() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.2, { vol: 0.09, delay: i * 0.11, type: 'triangle' })); },
    lose() { [392, 370, 349, 262].forEach((f, i) => tone(f, 0.35, { vol: 0.09, delay: i * 0.22, type: 'triangle' })); },
  };
})(typeof window !== 'undefined' ? window : globalThis);
