// All sound is synthesized with WebAudio: no asset files needed.
export class Sfx {
    constructor() { this.ctx = null; }

    init() {
        if (this.ctx) { if (this.ctx.state !== "running") this.ctx.resume(); return; }
        const C = window.AudioContext || window.webkitAudioContext;
        this.ctx = new C();
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -14; comp.ratio.value = 6;
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.8;
        this.master.connect(comp); comp.connect(this.ctx.destination);
        const len = this.ctx.sampleRate * 2;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }

    get ok() { return !!this.ctx; }

    env(g, t, peak, attack, dur) {
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(peak, t + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }

    noise({ dur = 0.2, freq = 1000, to = null, type = "lowpass", q = 0.8, gain = 1, attack = 0.002, when = 0 } = {}) {
        if (!this.ok) return;
        const t = this.ctx.currentTime + when;
        const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
        const f = this.ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
        f.frequency.setValueAtTime(freq, t);
        if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
        const g = this.ctx.createGain(); this.env(g, t, gain, attack, dur);
        src.connect(f); f.connect(g); g.connect(this.master);
        src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
    }

    tone({ freq = 440, to = null, dur = 0.2, type = "sine", gain = 0.3, attack = 0.003, when = 0 } = {}) {
        if (!this.ok) return;
        const t = this.ctx.currentTime + when;
        const o = this.ctx.createOscillator(); o.type = type;
        o.frequency.setValueAtTime(freq, t);
        if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
        const g = this.ctx.createGain(); this.env(g, t, gain, attack, dur);
        o.connect(g); g.connect(this.master);
        o.start(t); o.stop(t + dur + 0.05);
    }

    pistol() {
        this.noise({ dur: 0.22, freq: 4000, to: 300, gain: 1.3 });
        this.tone({ freq: 160, to: 40, dur: 0.12, type: "square", gain: 0.45 });
    }
    shotgun() {
        this.noise({ dur: 0.45, freq: 2500, to: 120, gain: 1.6, q: 0.5 });
        this.tone({ freq: 110, to: 30, dur: 0.25, type: "sawtooth", gain: 0.5 });
        this.noise({ dur: 0.08, freq: 6000, type: "highpass", gain: 0.6 });
    }
    click(f = 1800, when = 0) { this.tone({ freq: f, dur: 0.025, type: "square", gain: 0.18, when }); }
    empty() { this.click(900); }
    dry() { this.click(600); }
    reload() {
        this.click(1400, 0); this.noise({ dur: 0.06, freq: 3000, type: "bandpass", gain: 0.4, when: 0.02 });
        this.click(2200, 0.16); this.noise({ dur: 0.08, freq: 2000, type: "bandpass", gain: 0.5, when: 0.17 });
    }
    pump() {
        this.noise({ dur: 0.09, freq: 1500, type: "bandpass", gain: 0.6 });
        this.noise({ dur: 0.1, freq: 2500, type: "bandpass", gain: 0.6, when: 0.14 });
    }
    shatter() {
        this.noise({ dur: 0.3, freq: 3500, type: "highpass", gain: 0.9 });
        for (let i = 0; i < 4; i++) this.tone({ freq: 2500 + Math.random() * 3000, dur: 0.06, type: "triangle", gain: 0.08, when: i * 0.025 });
    }
    hit() {
        this.noise({ dur: 0.12, freq: 900, type: "bandpass", gain: 1 });
        this.tone({ freq: 220, to: 70, dur: 0.15, type: "square", gain: 0.25 });
    }
    thunk() { this.noise({ dur: 0.1, freq: 500, type: "bandpass", q: 2, gain: 0.8 }); this.tone({ freq: 140, to: 90, dur: 0.08, gain: 0.3 }); }
    ricochet() { this.tone({ freq: 3000, to: 900, dur: 0.25, type: "sine", gain: 0.12 }); }
    enemyFire() { this.noise({ dur: 0.35, freq: 2000, to: 200, gain: 0.8 }); }
    hurt() {
        this.tone({ freq: 160, to: 40, dur: 0.45, type: "sawtooth", gain: 0.45 });
        this.noise({ dur: 0.3, freq: 400, gain: 0.8 });
    }
    explosion(gain = 1.6) {
        this.noise({ dur: 1.4, freq: 1400, to: 60, gain, q: 0.4, attack: 0.005 });
        this.tone({ freq: 70, to: 25, dur: 0.9, type: "sine", gain: 0.8 });
    }
    whoosh() { this.noise({ dur: 0.5, freq: 400, to: 2000, type: "bandpass", q: 3, gain: 0.35, attack: 0.2 }); }
    launch() { this.noise({ dur: 0.18, freq: 800, to: 300, type: "bandpass", gain: 0.5 }); this.tone({ freq: 90, dur: 0.1, gain: 0.3 }); }
    beep(freq = 880, dur = 0.08, gain = 0.2) { this.tone({ freq, dur, type: "square", gain }); }
    alarm() { this.beep(1200, 0.07, 0.15); this.beep(1600, 0.07, 0.15); }
    combo(n) { this.tone({ freq: 500 + n * 90, to: 900 + n * 120, dur: 0.12, type: "triangle", gain: 0.2 }); }
    bad() { this.tone({ freq: 300, to: 120, dur: 0.4, type: "square", gain: 0.25 }); }
    good() { [660, 880, 1320].forEach((f, i) => this.tone({ freq: f, dur: 0.12, type: "triangle", gain: 0.2, when: i * 0.07 })); }
    nvOn() { this.tone({ freq: 400, to: 3200, dur: 0.5, type: "sine", gain: 0.12, attack: 0.05 }); this.click(2400); }
    nvOff() { this.tone({ freq: 2000, to: 300, dur: 0.25, type: "sine", gain: 0.08 }); this.click(1200); }
    powerDown() {
        this.tone({ freq: 120, to: 30, dur: 1.2, type: "sawtooth", gain: 0.3 });
        this.noise({ dur: 0.15, freq: 3000, type: "highpass", gain: 0.5 }); this.noise({ dur: 0.1, freq: 3000, type: "highpass", gain: 0.4, when: 0.3 });
    }
    roar() {
        this.tone({ freq: 220, to: 90, dur: 0.9, type: "sawtooth", gain: 0.35, attack: 0.05 });
        this.tone({ freq: 330, to: 120, dur: 0.8, type: "square", gain: 0.12, attack: 0.05 });
        this.noise({ dur: 0.9, freq: 900, to: 300, type: "bandpass", q: 2, gain: 0.7, attack: 0.05 });
    }
    screech() { this.tone({ freq: 1800, to: 900, dur: 0.35, type: "sawtooth", gain: 0.15 }); this.noise({ dur: 0.3, freq: 2500, type: "bandpass", q: 4, gain: 0.4 }); }
    barrel() { this.explosion(2); this.tone({ freq: 50, to: 20, dur: 1.2, gain: 0.6 }); }
    rifle() {
        this.noise({ dur: 0.6, freq: 5000, to: 200, gain: 1.5, q: 0.6 });
        this.tone({ freq: 220, to: 50, dur: 0.18, type: "square", gain: 0.45 });
        this.noise({ dur: 1.0, freq: 900, to: 120, type: "bandpass", gain: 0.35, attack: 0.08, when: 0.05 }); // echo off the hills
    }
    rifleAR() {
        this.noise({ dur: 0.14, freq: 3500, to: 400, gain: 1.1 });
        this.tone({ freq: 140, to: 60, dur: 0.07, type: "square", gain: 0.35 });
    }
    bolt() { this.click(900, 0.12); this.noise({ dur: 0.07, freq: 1800, type: "bandpass", gain: 0.5, when: 0.14 }); this.click(1600, 0.3); this.noise({ dur: 0.06, freq: 2600, type: "bandpass", gain: 0.5, when: 0.31 }); }
    chip() { this.tone({ freq: 1800, to: 1200, dur: 0.06, type: "triangle", gain: 0.12 }); this.noise({ dur: 0.05, freq: 4000, type: "highpass", gain: 0.3 }); }
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone({ freq: f, dur: 0.22, type: "triangle", gain: 0.25, when: i * 0.11 })); }
}
