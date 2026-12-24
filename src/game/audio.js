/** 全程序化音效與配樂（WebAudio），不需要任何音檔 */
export class GameAudio {
  constructor() { this.muted = false; this.mood = 0; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = (this.ctx = new C());
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    // 殘響
    const len = c.sampleRate * 2.8, ir = c.createBuffer(2, len, c.sampleRate);
    for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.32; this.rev.connect(rg); rg.connect(this.master);
    const nb = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1; this.noise = nb;
    const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.master); s.start(); return { fl, g }; };
    this.wind = loop('bandpass', 400, 0.7); this.sea = loop('lowpass', 420, 0.3);
    this.next = c.currentTime + 0.4; this.bar = 0;
  }
  setMuted(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }
  tone(f, { t = 0, dur = 0.6, type = 'sine', vol = 0.15, a = 0.008, slide = 1, wet = 0.6 } = {}) {
    if (!this.ctx) return; const c = this.ctx, n = c.currentTime + t, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, n); if (slide !== 1) o.frequency.exponentialRampToValueAtTime(f * slide, n + dur);
    g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(vol, n + a); g.gain.exponentialRampToValueAtTime(0.0001, n + dur);
    o.connect(g); g.connect(this.master); const w = c.createGain(); w.gain.value = wet; g.connect(w); w.connect(this.rev); o.start(n); o.stop(n + dur + 0.05);
  }
  whoosh(vol = 0.2, f0 = 300, f1 = 900, dur = 0.35) {
    if (!this.ctx) return; const c = this.ctx, n = c.currentTime, s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; fl.type = 'bandpass'; fl.Q.value = 0.9; fl.frequency.setValueAtTime(f0, n); fl.frequency.exponentialRampToValueAtTime(f1, n + dur * 0.4); fl.frequency.exponentialRampToValueAtTime(f0 * 0.6, n + dur);
    g.gain.setValueAtTime(0.0001, n); g.gain.linearRampToValueAtTime(vol, n + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, n + dur); s.connect(fl); fl.connect(g); g.connect(this.master); s.start(n, Math.random() * 2, dur + 0.1);
  }
  flap(p) { this.whoosh(0.16 + p * 0.22, 130, 420, 0.32); }
  pick(n = 0) { [0, 4, 7, 12].forEach((s, i) => this.tone(660 * Math.pow(2, (s + n) / 12), { t: i * 0.06, dur: 0.6, vol: 0.09, type: 'triangle' })); }
  ring(i) { const s = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21][i % 10]; this.tone(523 * Math.pow(2, s / 12), { dur: 1.2, vol: 0.16, type: 'triangle' }); this.tone(1046 * Math.pow(2, s / 12), { dur: 0.9, vol: 0.07 }); this.whoosh(0.12, 600, 2400, 0.4); }
  note(i, who) { const f = [392, 523.25, 659.25][i]; if (who === 'dragon') { this.tone(f / 2, { dur: 0.7, vol: 0.17, type: 'triangle', a: 0.05, slide: 1.02 }); this.tone(f, { dur: 0.6, vol: 0.05, a: 0.06 }); } else { this.tone(f, { dur: 0.7, vol: 0.14, a: 0.03 }); this.tone(f * 2, { dur: 0.4, vol: 0.03, a: 0.03 }); } }
  bad() { this.tone(196, { dur: 0.5, vol: 0.12, type: 'triangle', slide: 0.75 }); }
  chirp() { this.tone(330, { dur: 0.22, vol: 0.1, type: 'triangle', slide: 1.7 }); this.tone(500, { t: 0.18, dur: 0.3, vol: 0.09, type: 'triangle', slide: 0.8 }); }
  roar() { for (const f of [92, 118, 139]) this.tone(f, { dur: 1.3, vol: 0.13, type: 'sawtooth', a: 0.12, slide: 0.6 }); this.whoosh(0.3, 250, 700, 1.1); }
  fire() { this.whoosh(0.42, 180, 1100, 0.7); this.tone(80, { dur: 0.5, vol: 0.2, slide: 0.5, type: 'triangle' }); }
  ignite() { this.whoosh(0.5, 120, 600, 1.4); [0, 7, 12, 16, 19].forEach((s, i) => this.tone(261.6 * Math.pow(2, s / 12), { t: i * 0.09, dur: 2.4, vol: 0.12, type: 'triangle' })); }
  fanfare() { [[0, 4, 7], [5, 9, 12], [7, 11, 14], [12, 16, 19, 24]].forEach((ch, i) => ch.forEach((s) => this.tone(261.6 * Math.pow(2, s / 12), { t: i * 0.42, dur: i === 3 ? 3.5 : 0.7, vol: 0.1, type: 'triangle', a: 0.02 }))); }
  hit(c) { this.tone(c ? 1250 : 880, { dur: 0.09, vol: c ? 0.1 : 0.055, type: 'square', slide: 0.6, wet: 0.2 }); }
  hurt() { this.tone(150, { dur: 0.35, vol: 0.24, type: 'sawtooth', slide: 0.45 }); this.whoosh(0.3, 300, 200, 0.3); }
  shot() { this.tone(520, { dur: 0.22, vol: 0.05, type: 'sawtooth', slide: 0.35, wet: 0.5 }); }
  boom() { this.whoosh(0.5, 90, 380, 0.8); this.tone(70, { dur: 0.6, vol: 0.24, slide: 0.4 }); }
  special() { this.whoosh(0.5, 150, 2600, 1.1); [0, 7, 12, 19, 24].forEach((s, i) => this.tone(196 * Math.pow(2, s / 12), { t: i * 0.05, dur: 1.3, vol: 0.1, type: 'sawtooth', slide: 1.01 })); }
  rare() { [0, 5, 9, 12, 17, 21, 24].forEach((s, i) => this.tone(784 * Math.pow(2, s / 12), { t: i * 0.075, dur: 1.1, vol: 0.07, type: 'triangle' })); }
  step() { this.whoosh(0.035, 700, 1100, 0.09); }
  /** mood: 0 地面寧靜 1 飛行昂揚 2 極光終章 3 戰鬥 */
  update(speed, alt, mood) {
    if (!this.ctx) return; const n = this.ctx.currentTime;
    this.wind.g.gain.setTargetAtTime(0.015 + Math.min(0.3, Math.pow(speed / 75, 1.6) * 0.42), n, 0.2); this.wind.fl.frequency.setTargetAtTime(260 + speed * 15, n, 0.2);
    this.sea.g.gain.setTargetAtTime(Math.max(0.01, 0.07 - alt * 0.0009), n, 0.5);
    if (n < this.next - 0.25) return;
    if (n > this.next + 1) this.next = n + 0.1; // 分頁切回來時不要追趕
    const prog = [[0, 7, 9, 5], [0, 5, 9, 7], [9, 5, 0, 7], [9, 9, 5, 7]][mood], root = prog[this.bar % 4], minor = root === 9, beat = [0.62, 0.4, 0.5, 0.24][mood], t0 = this.next - n;
    const ch = [0, minor ? 3 : 4, 7, 12, minor ? 15 : 16].map((s) => 130.8 * Math.pow(2, (root + s) / 12));
    for (const f of ch.slice(0, 3)) this.tone(f, { t: t0, dur: beat * 8.6, vol: 0.026, a: beat * 2, type: 'triangle', wet: 1 });
    this.tone(ch[0] / 2, { t: t0, dur: beat * 7, vol: 0.075, a: 0.06 });
    const pat = mood === 1 ? [0, 2, 3, 4, 3, 2, 4, 3] : [0, 2, 4, 2, 3, 1, 2, 3];
    pat.forEach((k, i) => { if (mood === 0 && (i * 5 + this.bar * 3) % 4 === 0) return; this.tone(ch[k] * 2, { t: t0 + i * beat, dur: 1.3, vol: mood === 1 ? 0.042 : 0.034, type: 'triangle', wet: 1 }); });
    if (mood > 0 && this.bar % 2 === 0) [4, 3, 2, 4].forEach((k, i) => this.tone(ch[k] * 2, { t: t0 + i * beat * 2, dur: beat * 2.2, vol: 0.045, a: 0.09, wet: 1 }));
    if (mood === 3) for (let i = 0; i < 8; i++) { this.tone(i % 4 === 0 ? 58 : 82, { t: t0 + i * beat, dur: 0.18, vol: i % 4 === 0 ? 0.22 : 0.09, slide: 0.55, wet: 0.15 }); this.tone(ch[0] / 2, { t: t0 + i * beat, dur: 0.16, vol: 0.06, type: 'sawtooth', wet: 0.1 }); }
    if (mood === 1) for (let i = 0; i < 4; i++) this.tone(62, { t: t0 + i * beat * 2, dur: 0.22, vol: 0.13, slide: 0.6, wet: 0.2 });
    this.next += beat * 8; this.bar++;
  }
}
