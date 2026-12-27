// =============================================================================
// OMEGA PROTOCOL — Procedural Web Audio Synthesizer
// Layered sci-fi combat SFX + subtle adaptive dark-synth pulse (zero audio files)
// =============================================================================

'use strict';

class SoundEngine {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.noiseBuf = null;
        this.muted = false;
        this.droneGain = null;
        this.pulseTimer = null;
        this.pulseStep = 0;
        this.intensity = 0; // 0 = menu/idle, 1 = combat, 2 = boss
    }

    init() {
        if (this.ctx) {
            if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
            return;
        }
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.42;
        this.master.connect(this.ctx.destination);

        // Pre-build 1.5s white noise buffer for explosions/dashes/impacts
        const len = Math.floor(this.ctx.sampleRate * 1.5);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

        this.startPulse();
    }

    setMuted(m) {
        this.muted = m;
        if (this.master && this.ctx) {
            this.master.gain.setTargetAtTime(m ? 0 : 0.42, this.ctx.currentTime, 0.03);
        }
    }

    toggleMute() {
        this.setMuted(!this.muted);
        return this.muted;
    }

    setIntensity(level) {
        this.intensity = level;
    }

    startPulse() {
        if (this.pulseTimer) return;
        const notes = [55, 55, 65.41, 55, 73.42, 55, 65.41, 49]; // Dark cyber A1 bass
        const bossNotes = [41.2, 41.2, 49, 41.2, 55, 49, 41.2, 36.7]; // Heavy E1 boss
        this.pulseTimer = setInterval(() => {
            if (!this.ctx || this.muted || this.ctx.state !== 'running' || this.intensity <= 0) return;
            const t = this.ctx.currentTime;
            const freq = (this.intensity >= 2 ? bossNotes : notes)[this.pulseStep % 8];
            this.pulseStep++;

            const osc = this.ctx.createOscillator();
            const filt = this.ctx.createBiquadFilter();
            const g = this.ctx.createGain();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, t);
            filt.type = 'lowpass';
            filt.frequency.setValueAtTime(this.intensity >= 2 ? 320 : 210, t);
            filt.frequency.exponentialRampToValueAtTime(90, t + 0.19);
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(this.intensity >= 2 ? 0.13 : 0.08, t + 0.015);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

            osc.connect(filt);
            filt.connect(g);
            g.connect(this.master);
            osc.start(t);
            osc.stop(t + 0.24);
        }, 235);
    }

    _noise(t, duration, filterFreq, q, gainVal, filterType = 'bandpass', freqEnd = null) {
        if (!this.ctx || !this.noiseBuf || this.muted) return;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const filt = this.ctx.createBiquadFilter();
        filt.type = filterType;
        filt.frequency.setValueAtTime(filterFreq, t);
        if (freqEnd !== null) filt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t + duration);
        filt.Q.value = q;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(gainVal, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + duration);
        src.connect(filt);
        filt.connect(g);
        g.connect(this.master);
        src.start(t);
        src.stop(t + duration + 0.02);
    }

    _tone(t, type, f1, f2, duration, gainVal) {
        if (!this.ctx || this.muted) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f1, t);
        osc.frequency.exponentialRampToValueAtTime(Math.max(25, f2), t + duration);
        g.gain.setValueAtTime(gainVal, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + duration);
        osc.connect(g);
        g.connect(this.master);
        osc.start(t);
        osc.stop(t + duration + 0.02);
    }

    shoot(dmgBonus = 0) {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        const jitter = 0.94 + Math.random() * 0.12;
        const heavy = Math.min(1, dmgBonus / 28);
        this._tone(t, 'sawtooth', (760 - heavy * 180) * jitter, (140 - heavy * 35) * jitter, 0.085, 0.16);
        this._tone(t, 'triangle', 320 * jitter, 85, 0.07, 0.12);
        this._noise(t, 0.05, 1900, 1.5, 0.08, 'highpass', 600);
    }

    hit(combo = 1) {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        const p = Math.min(1.5, 1 + (combo - 1) * 0.06);
        this._tone(t, 'square', 680 * p, 980 * p, 0.04, 0.055);
    }

    dash() {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        this._tone(t, 'sine', 240, 720, 0.14, 0.18);
        this._noise(t, 0.18, 450, 1.2, 0.24, 'bandpass', 2800);
    }

    playerHit(shielded = false) {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        if (shielded) {
            this._tone(t, 'sine', 920, 320, 0.16, 0.22);
            this._noise(t, 0.12, 2200, 2.5, 0.12, 'bandpass', 800);
        } else {
            this._tone(t, 'sawtooth', 165, 42, 0.22, 0.34);
            this._noise(t, 0.2, 700, 0.9, 0.32, 'lowpass', 120);
        }
    }

    explosion(scale = 1.0) {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        const dur = Math.min(1.1, 0.26 * scale);
        this._tone(t, 'sine', 140 / Math.sqrt(scale), 28, dur * 1.15, Math.min(0.45, 0.26 * scale));
        this._noise(t, dur, 950 / Math.sqrt(scale), 0.7, Math.min(0.48, 0.28 * scale), 'lowpass', 75);
        if (scale > 1.8) {
            // Secondary crunch for titan/boss death
            this._tone(t + 0.08, 'sawtooth', 95, 24, 0.75, 0.28);
            this._noise(t + 0.1, 0.8, 1200, 0.8, 0.3, 'bandpass', 140);
        }
    }

    nova() {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        this._tone(t, 'sine', 520, 36, 0.78, 0.42);
        this._tone(t, 'sawtooth', 160, 42, 0.65, 0.22);
        this._noise(t, 0.75, 2600, 1.1, 0.35, 'bandpass', 180);
        // Shimmer tail
        this._tone(t + 0.05, 'triangle', 880, 1320, 0.45, 0.12);
    }

    sniperCharge() {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        this._tone(t, 'sine', 640, 1420, 0.18, 0.055);
    }

    sniperFire() {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        this._tone(t, 'sawtooth', 1450, 160, 0.18, 0.19);
        this._noise(t, 0.14, 3000, 1.0, 0.16, 'highpass', 500);
    }

    bossAlert() {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        for (let i = 0; i < 2; i++) {
            const s = t + i * 0.46;
            this._tone(s, 'sawtooth', 110, 82, 0.36, 0.22);
            this._tone(s, 'square', 220, 164, 0.32, 0.09);
        }
    }

    bossSlam() {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        this._tone(t, 'sine', 120, 26, 0.55, 0.45);
        this._noise(t, 0.48, 520, 0.8, 0.36, 'lowpass', 70);
    }

    special(kind = 'vanguard') {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        if (kind === 'vanguard') {
            this._tone(t, 'sawtooth', 420, 62, 0.42, 0.34);
            this._noise(t, 0.36, 1600, 1.0, 0.28, 'bandpass', 220);
        } else if (kind === 'spectre') {
            for (let i = 0; i < 4; i++) {
                this._tone(t + i * 0.04, 'triangle', 1280 - i * 90, 320, 0.14, 0.16);
            }
            this._noise(t, 0.22, 2800, 1.4, 0.18, 'highpass', 700);
        } else if (kind === 'bastion') {
            this._tone(t, 'sawtooth', 160, 48, 0.5, 0.35);
            this._noise(t, 0.44, 650, 0.9, 0.3, 'lowpass', 90);
        } else {
            // Seraphim solar beam!
            this._tone(t, 'sine', 880, 220, 0.58, 0.32);
            this._tone(t, 'sawtooth', 220, 110, 0.55, 0.22);
            this._noise(t, 0.48, 3200, 1.2, 0.28, 'bandpass', 420);
        }
    }

    pickup(kind = 'heal') {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        if (kind === 'heal') {
            this._tone(t, 'sine', 523, 784, 0.14, 0.18);
            this._tone(t + 0.07, 'sine', 784, 1046, 0.18, 0.16);
        } else if (kind === 'od') {
            this._tone(t, 'triangle', 440, 880, 0.18, 0.18);
            this._tone(t + 0.06, 'sine', 880, 1320, 0.2, 0.14);
        } else if (kind === 'coin') {
            this._tone(t, 'sine', 988, 1318, 0.08, 0.14);
            this._tone(t + 0.055, 'triangle', 1568, 1976, 0.13, 0.12);
        } else {
            this._tone(t, 'sine', 660, 990, 0.12, 0.16);
            this._tone(t + 0.05, 'triangle', 990, 1480, 0.18, 0.15);
        }
    }

    upgrade() {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        const chord = [440, 554.37, 659.25, 880];
        chord.forEach((f, i) => {
            this._tone(t + i * 0.055, 'triangle', f, f * 1.02, 0.32, 0.13);
        });
    }

    waveClear() {
        if (!this.ctx || this.muted) return;
        const t = this.ctx.currentTime;
        this._tone(t, 'triangle', 392, 392, 0.16, 0.16);
        this._tone(t + 0.12, 'triangle', 523.25, 523.25, 0.16, 0.16);
        this._tone(t + 0.24, 'triangle', 659.25, 783.99, 0.36, 0.2);
    }
}

window.SoundEngine = SoundEngine;
