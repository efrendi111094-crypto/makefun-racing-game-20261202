// audio.js — all sound is synthesized with WebAudio: engine hum, skid noise,
// countdown beeps, UI clicks and a small sunset chiptune loop. No audio files.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.skidSrc = null;
    this.skidGain = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.musicOn = false;
  }

  // Call from a user gesture (button click / first keypress).
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.buildEngine();
      this.buildSkid();
    } catch (e) { this.ctx = null; }
  }

  buildEngine() {
    const ctx = this.ctx;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 900;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc1 = ctx.createOscillator();
    this.engineOsc1.type = 'sawtooth';
    this.engineOsc1.frequency.value = 60;
    this.engineOsc2 = ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 90;
    const g2 = ctx.createGain();
    g2.gain.value = 0.4;
    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc2.connect(g2);
    g2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(ctx.destination);
    this.engineOsc1.start();
    this.engineOsc2.start();
  }

  buildSkid() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 1;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.skidSrc = ctx.createBufferSource();
    this.skidSrc.buffer = buf;
    this.skidSrc.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 0.8;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSrc.connect(bp);
    bp.connect(this.skidGain);
    this.skidGain.connect(ctx.destination);
    this.skidSrc.start();
  }

  // Per-frame: engine pitch follows speed, skid follows drifting.
  update(speedNorm, drifting, racing) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    if (this.engineGain) {
      const target = racing ? 0.05 + speedNorm * 0.075 : 0;
      this.engineGain.gain.setTargetAtTime(target, t, 0.08);
      const f = 55 + speedNorm * 165 + (drifting ? 18 : 0);
      this.engineOsc1.frequency.setTargetAtTime(f, t, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(f * 1.5, t, 0.06);
      this.engineFilter.frequency.setTargetAtTime(700 + speedNorm * 2200, t, 0.1);
    }
    if (this.skidGain) {
      this.skidGain.gain.setTargetAtTime(drifting ? 0.06 : 0, t, 0.05);
    }
  }

  beep(freq, dur, type = 'sine', vol = 0.16) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  }

  countdownTick(final) {
    this.beep(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.14);
  }

  click() { this.beep(660, 0.07, 'triangle', 0.1); }
  overtake() { this.beep(1200, 0.12, 'sine', 0.07); }
  fanfare() {
    if (!this.ctx || this.muted) return;
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.beep(f, 0.35, 'triangle', 0.15), i * 130);
    });
  }

  setMuted(m) {
    this.muted = m;
    if (this.ctx && this.engineGain) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  // A gentle sunset loop: bass note + plucked arpeggio, scheduled step by step.
  startMusic() {
    if (!this.ctx || this.musicOn) return;
    this.musicOn = true;
    const bass = [110, 110, 130.8, 98, 110, 110, 146.8, 164.8]; // A A C G A A D E
    const arp = [220, 277.2, 329.6, 440, 329.6, 277.2];
    const step = () => {
      if (!this.musicOn || !this.ctx || this.muted) {
        this.musicTimer = setTimeout(step, 240);
        return;
      }
      const i = this.musicStep % 8;
      this.pluck(bass[i], 0.5, 0.05);
      const a = arp[this.musicStep % 6];
      this.pluck(a, 0.22, 0.035);
      this.musicStep++;
      this.musicTimer = setTimeout(step, 240);
    };
    step();
  }

  pluck(freq, dur, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + dur + 0.02);
  }

  stopMusic() {
    this.musicOn = false;
    if (this.musicTimer) clearTimeout(this.musicTimer);
  }
}
