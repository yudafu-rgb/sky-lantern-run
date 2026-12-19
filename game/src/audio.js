// audio.js — every sound is synthesised with WebAudio: a puttering
// piston engine, wind that rises with speed, a warm chime through a ring
// and a soft paper-lantern pop. No audio files, nothing to download.

export class SkyAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;

    // Engine: two detuned saws through a low-pass, chopped by an LFO so it
    // putters like a small radial instead of humming like a synth pad.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 620; filter.Q.value = 2;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    const sub = ctx.createOscillator(); sub.type = 'square';
    const subGain = ctx.createGain(); subGain.gain.value = 0.5;
    const chop = ctx.createOscillator(); chop.type = 'square'; chop.frequency.value = 13;
    const chopGain = ctx.createGain(); chopGain.gain.value = 0.35;
    const chopBase = ctx.createConstantSource(); chopBase.offset.value = 0.65;
    chop.connect(chopGain); chopGain.connect(this.engineGain.gain);
    chopBase.connect(this.engineGain.gain);
    this.engineOsc.connect(filter); sub.connect(subGain); subGain.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(ctx.destination);
    this.subOsc = sub; this.chopOsc = chop;
    this.engineOsc.start(); sub.start(); chop.start(); chopBase.start();

    // Wind: filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const band = ctx.createBiquadFilter(); band.type = 'bandpass';
    band.frequency.value = 900; band.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(band); band.connect(this.windGain); this.windGain.connect(ctx.destination);
    noise.start();
  }

  update(plane, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const on = flying && !this.muted;
    const rpm = 52 + plane.throttle * 96 + plane.speed * 0.12;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.subOsc.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.chopOsc.frequency.setTargetAtTime(7 + plane.throttle * 15, t, 0.1);
    this.engineGain.gain.setTargetAtTime(on ? 0.05 + plane.throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(on ? Math.min(0.11, plane.speed / 1400) : 0, t, 0.2);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  ring(combo) {
    const base = 660 * Math.pow(1.059, Math.min(combo, 8));
    this.tone(base, 0.5, 'sine', 0.18);
    this.tone(base * 1.5, 0.65, 'sine', 0.13, null, 0.07);
    this.tone(base * 2, 0.8, 'triangle', 0.09, null, 0.14);
  }

  lantern() {
    this.tone(920, 0.22, 'triangle', 0.14, 1380);
    this.tone(1840, 0.3, 'sine', 0.07, null, 0.05);
  }

  scrape() { this.tone(140, 0.35, 'sawtooth', 0.16, 60); }
  crash() { this.tone(90, 0.9, 'sawtooth', 0.22, 34); this.tone(55, 1.1, 'square', 0.14, 28, 0.05); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.7, 'triangle', 0.15, null, i * 0.13));
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
