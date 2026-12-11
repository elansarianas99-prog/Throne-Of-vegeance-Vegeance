import { rand } from './math';

export type MusicMood = 'calm' | 'guild' | 'tense' | 'horror' | 'mystic' | 'none';
export type AmbienceKind = 'morning' | 'city' | 'night' | 'cave' | null;

class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  compressor: DynamicsCompressorNode | null = null;
  ambG: GainNode | null = null;
  ambFilter: BiquadFilterNode | null = null;
  noise: AudioBuffer | null = null;
  on = true;
  volume = 1.0;
  mode: MusicMood = 'calm';
  amb: AmbienceKind = null;
  private started = false;
  private unlockBound = false;

  private updateGain() {
    if (!this.master || !this.ctx) return;
    const clamped = Math.max(0, Math.min(1.5, this.volume));
    const target = this.on ? clamped * 1.15 : 0;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
  }

  private bindUnlockOnce() {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      } else if (!this.ctx) {
        this.init();
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  init() {
    this.bindUnlockOnce();
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.updateGain();
      return;
    }
    try {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.on ? Math.min(1.5, this.volume) * 1.15 : 0;

      // Soft limiter/compressor so boosted SFX & ambience sound rich without clipping
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-14, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.005, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);

      this.master.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;

      this.ambFilter = this.ctx.createBiquadFilter();
      this.ambFilter.type = 'lowpass';
      this.ambFilter.frequency.value = 420;

      this.ambG = this.ctx.createGain();
      this.ambG.gain.value = 0.06;
      this.ambFilter.connect(this.ambG);
      this.ambG.connect(this.master);

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }

      if (!this.started) {
        this.started = true;
        this.startAmbience();
        this.startMusic();
      }
    } catch {
      this.ctx = null;
    }
  }

  setEnabled(enabled: boolean) {
    this.on = enabled;
    if (enabled) this.init();
    this.updateGain();
  }

  setVolume(vol01: number) {
    this.volume = Math.max(0, Math.min(1.5, vol01));
    this.updateGain();
  }

  tone(
    f: number,
    dur: number,
    type: OscillatorType = 'sine',
    vol = 0.2,
    slide = 1,
    delay = 0,
    dest?: AudioNode
  ) {
    if (!this.ctx || !this.on || !this.master) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (slide && slide !== 1) {
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f * slide), t + dur);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g);
    g.connect(dest || this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  nburst(
    dur: number,
    vol: number,
    f0: number,
    f1: number,
    q = 1,
    type: BiquadFilterType = 'bandpass',
    delay = 0
  ) {
    if (!this.ctx || !this.on || !this.noise || !this.master) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.playbackRate.value = rand(0.8, 1.2);
    const fl = this.ctx.createBiquadFilter();
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(f0, t);
    fl.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl);
    fl.connect(g);
    g.connect(this.master);
    s.start(t, rand(0, 1), dur + 0.05);
  }

  mumble(dur: number, pitch: number, vol = 0.08) {
    if (!this.ctx || !this.on || !this.master) return;
    const t = this.ctx.currentTime;
    const n = Math.max(2, Math.floor(dur * 4.5));
    const o = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const f1 = this.ctx.createBiquadFilter();
    const f2 = this.ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o2.type = 'square';
    o.frequency.value = pitch;
    o2.frequency.value = pitch * 1.005;
    f1.type = 'bandpass';
    f1.Q.value = 6;
    f2.type = 'bandpass';
    f2.Q.value = 8;
    g.gain.value = 0;
    o.connect(f1);
    o2.connect(f2);
    f1.connect(g);
    f2.connect(g);
    g.connect(this.master);
    for (let i = 0; i < n; i++) {
      const tt = t + i * (dur / n);
      f1.frequency.setValueAtTime(rand(400, 900), tt);
      f2.frequency.setValueAtTime(rand(1200, 2400), tt);
      o.frequency.setValueAtTime(pitch * rand(0.88, 1.15), tt);
      o2.frequency.setValueAtTime(pitch * rand(0.88, 1.15), tt);
      g.gain.setValueAtTime(0, tt);
      g.gain.linearRampToValueAtTime(vol * rand(0.65, 1), tt + 0.03);
      g.gain.linearRampToValueAtTime(0.005, tt + (dur / n) * 0.85);
    }
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.start(t);
    o2.start(t);
    o.stop(t + dur + 0.1);
    o2.stop(t + dur + 0.1);
  }

  scream(dur: number) {
    if (!this.ctx || !this.on || !this.master || !this.noise) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lg = this.ctx.createGain();
    const g = this.ctx.createGain();
    const f = this.ctx.createBiquadFilter();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, t);
    o.frequency.linearRampToValueAtTime(980, t + dur * 0.25);
    o.frequency.linearRampToValueAtTime(760, t + dur);
    lfo.frequency.value = 7;
    lg.gain.value = 45;
    lfo.connect(lg);
    lg.connect(o.frequency);
    f.type = 'bandpass';
    f.Q.value = 2.2;
    f.frequency.setValueAtTime(1300, t);
    f.frequency.linearRampToValueAtTime(2100, t + dur * 0.3);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.42, t + 0.06);
    g.gain.setValueAtTime(0.38, t + dur * 0.7);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f);
    f.connect(g);
    g.connect(this.master);
    o.start(t);
    lfo.start(t);
    o.stop(t + dur + 0.1);
    lfo.stop(t + dur + 0.1);

    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    const nf = this.ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = 2800;
    nf.Q.value = 1;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0, t);
    ng.gain.linearRampToValueAtTime(0.24, t + 0.1);
    ng.gain.linearRampToValueAtTime(0, t + dur);
    s.loop = true;
    s.connect(nf);
    nf.connect(ng);
    ng.connect(this.master);
    s.start(t);
    s.stop(t + dur + 0.1);
  }

  heartbeat(n: number, gap: number) {
    for (let i = 0; i < n; i++) {
      this.tone(58, 0.24, 'sine', 0.68, 0.58, i * gap);
      this.tone(52, 0.22, 'sine', 0.5, 0.58, i * gap + 0.2);
    }
  }

  private startAmbience() {
    if (!this.ctx || !this.noise || !this.ambFilter || !this.ambG) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.connect(this.ambFilter);
    s.start();

    window.setInterval(() => {
      if (!this.ctx || !this.on || !this.ambFilter || !this.ambG) return;
      const now = this.ctx.currentTime;
      const targetGain =
        this.amb === 'cave'
          ? 0.14
          : this.amb === 'night'
            ? 0.1
            : this.amb === 'city'
              ? 0.08
              : this.amb === 'morning'
                ? 0.065
                : 0.04;
      const targetFreq =
        this.amb === 'cave'
          ? 190
          : this.amb === 'night'
            ? 340
            : this.amb === 'city'
              ? 540
              : 660;
      this.ambG.gain.setTargetAtTime(targetGain, now, 0.4);
      this.ambFilter.frequency.setTargetAtTime(targetFreq, now, 0.4);

      if (this.amb === 'night') {
        for (let i = 0; i < 3; i++) this.tone(4200 + i * 70, 0.055, 'sine', 0.026, 1, i * 0.11);
        if (Math.random() < 0.12) SFX.owl();
        if (Math.random() < 0.22) this.nburst(0.9, 0.05, 420, 210, 1.1, 'bandpass');
      }
      if (this.amb === 'city') {
        if (Math.random() < 0.48) this.mumble(rand(0.5, 1.3), rand(110, 185), 0.025);
        if (Math.random() < 0.16) SFX.anvil();
        if (Math.random() < 0.18) SFX.chirp();
      }
      if (this.amb === 'morning') {
        if (Math.random() < 0.55) SFX.chirp();
        if (Math.random() < 0.2) this.nburst(0.8, 0.04, 650, 320, 1.2, 'bandpass');
      }
      if (this.amb === 'cave') {
        if (Math.random() < 0.52) SFX.drip();
        if (Math.random() < 0.35) this.nburst(1.3, 0.085, 190, 75, 1.5, 'lowpass');
      }
    }, 520);
  }

  private startMusic() {
    const DORIAN = [0, 2, 3, 5, 7, 9, 10];
    const root = 146.83;
    let step = 0;
    const bar = () => {
      if (!this.ctx || !this.on || !this.master) return;
      const m = this.mode;
      if (m === 'none') return;
      const t = this.ctx.currentTime;

      if (m === 'calm' || m === 'guild') {
        const chord = [0, 0, 3, 5, 7, 5, 3, 0][step % 8];
        if (step % 2 === 0) {
          [0, 7, 12].forEach((s) => {
            if (!this.ctx || !this.master) return;
            const o = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            o.type = 'sine';
            o.frequency.value = root * Math.pow(2, (s + chord) / 12) * 0.5;
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(0.065, t + 0.9);
            g.gain.linearRampToValueAtTime(0, t + 3.9);
            o.connect(g);
            g.connect(this.master);
            o.start(t);
            o.stop(t + 4.0);
          });
        }
        // Medieval lute / harp arpeggio
        const n = 3 + Math.floor(Math.random() * 2);
        for (let k = 0; k < n; k++) {
          const sc = DORIAN[(step * 2 + k + Math.floor(Math.random() * 3)) % DORIAN.length];
          this.tone(root * 2 * Math.pow(2, sc / 12), 0.78, 'triangle', 0.11, 0.98, k * 0.42);
        }
        if (m === 'guild') {
          // Tavern rhythm drum & warm flute accent
          this.tone(92, 0.16, 'sine', 0.12, 0.65, 0);
          this.tone(92, 0.14, 'sine', 0.09, 0.65, 1.0);
          if (Math.random() < 0.75) {
            this.tone(
              root * Math.pow(2, DORIAN[Math.floor(Math.random() * 7)] / 12) * 4,
              0.55,
              'triangle',
              0.055,
              1.01,
              0.8
            );
          }
        }
      } else if (m === 'mystic') {
        if (step % 2 === 0) {
          [0, 7, 14, 19].forEach((s, idx) => {
            this.tone(root * Math.pow(2, s / 12), 2.8, 'sine', 0.085, 1.01, idx * 0.32);
          });
        }
        if (Math.random() < 0.85) {
          const sc = DORIAN[Math.floor(Math.random() * 7)];
          this.tone(root * 4 * Math.pow(2, sc / 12), 1.3, 'triangle', 0.068, 1.0, rand(0.2, 1.1));
        }
      } else if (m === 'tense' || m === 'horror') {
        // War drum pulse + dark brass drone
        this.tone(m === 'horror' ? 54 : 64, 0.26, 'sine', 0.18, 0.58, 0);
        this.tone(m === 'horror' ? 54 : 64, 0.22, 'sine', 0.14, 0.6, 0.95);
        this.nburst(0.12, 0.07, 260, 90, 1.2, 'lowpass', 0);

        if (step % 2 === 0) {
          [0, 0.7].forEach((dt) => {
            if (!this.ctx || !this.master) return;
            const o = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            o.type = 'sawtooth';
            o.frequency.value = root * 0.5 * (1 + dt * 0.02);
            const f = this.ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = m === 'horror' ? 520 : 380;
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(m === 'horror' ? 0.13 : 0.085, t + 1.1);
            g.gain.linearRampToValueAtTime(0, t + 3.8);
            o.connect(f);
            f.connect(g);
            g.connect(this.master);
            o.start(t);
            o.stop(t + 4.0);
          });
        }
        if (Math.random() < 0.72) {
          this.tone(
            root * Math.pow(2, [1, 3, 6][Math.floor(Math.random() * 3)] / 12),
            1.6,
            'sine',
            0.075,
            0.99,
            rand(0.2, 1.2)
          );
        }
      }
      step++;
    };
    bar();
    window.setInterval(bar, 2000);
  }
}

export const AU = new AudioEngine();

export const SFX = {
  door: () => {
    AU.nburst(0.38, 0.48, 340, 110, 0.9, 'lowpass');
    AU.tone(92, 0.34, 'square', 0.2, 0.58);
    AU.tone(185, 0.2, 'triangle', 0.13, 0.78, 0.06);
  },
  step: () => {
    AU.nburst(0.085, 0.16, rand(420, 640), 160, 1.4);
    AU.tone(rand(72, 98), 0.06, 'sine', 0.1, 0.58);
  },
  crawl: () => {
    AU.nburst(0.24, 0.24, rand(340, 520), 120, 1.2, 'bandpass');
    AU.tone(rand(58, 76), 0.16, 'triangle', 0.12, 0.72, 0.03);
  },
  rooster: () =>
    [600, 780, 640, 820, 560].forEach((f, i) => AU.tone(f, 0.28, 'sawtooth', 0.11, 1.18, i * 0.22)),
  chirp: () => {
    AU.tone(rand(2600, 3800), 0.09, 'sine', 0.07, 1.4);
    AU.tone(rand(2600, 3800), 0.09, 'sine', 0.07, 1.3, 0.12);
  },
  owl: () => {
    AU.tone(410, 0.32, 'sine', 0.085, 0.85);
    AU.tone(360, 0.52, 'sine', 0.095, 0.78, 0.38);
  },
  anvil: () => {
    AU.tone(1280, 0.35, 'triangle', 0.08, 0.99);
    AU.tone(2560, 0.22, 'sine', 0.055, 0.98);
    AU.nburst(0.06, 0.08, 2200, 800, 2.0);
  },
  drip: () => {
    const f = rand(950, 1450);
    AU.tone(f, 0.13, 'sine', 0.11, 1.38);
    AU.tone(f * 1.18, 0.16, 'sine', 0.05, 1.22, 0.18);
  },
  slash: () => {
    AU.nburst(0.18, 0.48, 2100, 420, 1.6, 'bandpass');
    AU.tone(340, 0.14, 'triangle', 0.18, 0.42);
    AU.tone(920, 0.08, 'sine', 0.1, 1.25, 0.01);
  },
  katana: () => {
    AU.nburst(0.14, 0.52, 3400, 950, 2.1, 'bandpass');
    AU.tone(1350, 0.16, 'triangle', 0.18, 1.9);
    AU.tone(460, 0.12, 'sawtooth', 0.14, 0.48, 0.02);
  },
  bow: () => {
    AU.tone(260, 0.14, 'triangle', 0.22, 0.55);
    AU.nburst(0.22, 0.42, 2600, 850, 1.4, 'bandpass', 0.03);
  },
  hammer: () => {
    AU.nburst(0.45, 0.72, 420, 55, 0.8, 'lowpass');
    AU.tone(68, 0.55, 'sine', 0.65, 0.45);
    AU.tone(130, 0.3, 'square', 0.24, 0.5, 0.02);
  },
  stab: () => {
    AU.nburst(0.2, 0.75, 2500, 300, 1.5);
    AU.tone(80, 0.3, 'square', 0.45, 0.4);
    AU.tone(160, 0.16, 'sawtooth', 0.25, 0.3, 0.02);
  },
  hurt: () => {
    AU.tone(95, 0.22, 'sawtooth', 0.38, 0.48);
    AU.nburst(0.16, 0.42, 520, 140, 1.1, 'lowpass');
  },
  goblinDie: () => {
    AU.tone(480, 0.28, 'sawtooth', 0.22, 0.42);
    AU.nburst(0.22, 0.28, 1400, 380, 2.0, 'bandpass', 0.04);
  },
  coin: () => {
    AU.tone(1318.5, 0.09, 'sine', 0.15, 1.02);
    AU.tone(1760, 0.16, 'sine', 0.16, 1.0, 0.07);
  },
  thud: () => {
    AU.nburst(0.42, 0.75, 320, 50, 0.7, 'lowpass');
    AU.tone(55, 0.52, 'sine', 0.65, 0.5);
  },
  yelp: () => {
    AU.tone(900, 0.25, 'triangle', 0.24, 1.5);
    AU.tone(1200, 0.2, 'triangle', 0.2, 0.7, 0.15);
  },
  growl: () => {
    AU.nburst(0.8, 0.42, 220, 120, 2.8, 'bandpass');
    AU.tone(72, 0.8, 'sawtooth', 0.2, 0.9);
  },
  whistle: () => {
    AU.tone(1650, 0.22, 'sine', 0.24, 1.35);
    AU.tone(2200, 0.32, 'sine', 0.24, 0.86, 0.2);
  },
  creak: () => {
    AU.tone(rand(120, 190), 0.5, 'sawtooth', 0.1, rand(0.8, 1.3));
    AU.nburst(0.35, 0.1, 900, 500, 3);
  },
  click: () => {
    AU.init();
    AU.tone(680, 0.055, 'triangle', 0.14, 1.15);
  },
  choice: () => {
    AU.init();
    AU.tone(523.25, 0.1, 'triangle', 0.18, 1.05);
    AU.tone(783.99, 0.16, 'triangle', 0.18, 1.02, 0.07);
  },
  notify: () => {
    AU.init();
    AU.tone(587.33, 0.14, 'sine', 0.18, 1);
    AU.tone(880, 0.22, 'sine', 0.2, 1.02, 0.1);
  },
  sip: () => {
    AU.tone(1850, 0.06, 'sine', 0.11, 0.85);
    AU.nburst(0.24, 0.14, 1200, 600, 2.4, 'bandpass', 0.08);
  },
  breath: () => AU.nburst(0.65, 0.28, 720, 280, 0.7, 'bandpass'),
  crumble: () => {
    AU.nburst(1.25, 0.68, 620, 75, 0.6, 'lowpass');
    for (let i = 0; i < 8; i++) AU.nburst(0.11, 0.34, rand(300, 900), 150, 1.2, 'bandpass', i * 0.12);
  },
  magic: () => {
    AU.nburst(0.9, 0.42, 320, 3200, 2);
    AU.tone(320, 0.9, 'sawtooth', 0.18, 2.8);
    AU.tone(640, 0.7, 'sine', 0.14, 1.5, 0.05);
  },
  thunder: () => {
    AU.nburst(0.24, 0.78, 4200, 950, 1.2, 'bandpass');
    AU.nburst(1.45, 0.65, 240, 48, 0.8, 'lowpass', 0.05);
    AU.tone(48, 0.9, 'sine', 0.55, 0.55, 0.04);
  },
  fireball: () => {
    AU.nburst(0.65, 0.58, 950, 180, 1.1, 'lowpass');
    AU.tone(160, 0.45, 'sawtooth', 0.22, 0.5);
    AU.nburst(0.35, 0.25, 2400, 900, 2.2, 'bandpass', 0.08);
  },
  ice: () => {
    [1320, 1760, 2340].forEach((f, idx) => AU.tone(f, 0.26, 'sine', 0.14, 1.12, idx * 0.04));
    AU.nburst(0.28, 0.32, 3800, 1400, 2.5, 'bandpass');
  },
  shadow: () => {
    AU.nburst(0.75, 0.4, 480, 140, 2.2, 'bandpass');
    AU.tone(130, 0.65, 'sawtooth', 0.18, 0.68);
    AU.tone(260, 0.6, 'sine', 0.14, 1.25, 0.06);
  },
  levitate: () => {
    AU.nburst(1.8, 0.34, 240, 1400, 2.5, 'bandpass');
    AU.tone(180, 1.8, 'sine', 0.26, 2.2);
    AU.tone(270, 1.6, 'triangle', 0.18, 2.0, 0.15);
    [523, 659, 784, 1046].forEach((f, idx) => AU.tone(f, 0.45, 'sine', 0.13, 1.04, idx * 0.28));
  },
  heal: () => {
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, idx) => {
      AU.tone(f, 0.95, 'sine', 0.17, 1.02, idx * 0.18);
      AU.tone(f * 0.5, 1.1, 'triangle', 0.09, 1.0, idx * 0.18);
    });
    AU.nburst(1.2, 0.18, 900, 2600, 2, 'bandpass', 0.2);
  },
  levelUp: () => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      AU.tone(f, 0.42, 'triangle', 0.2, 1.02, idx * 0.11);
      AU.tone(f * 0.5, 0.45, 'sine', 0.14, 1.0, idx * 0.11);
    });
  },
  horn: () => {
    AU.tone(110, 1.05, 'sawtooth', 0.24, 1.04);
    AU.tone(165, 0.95, 'sawtooth', 0.18, 0.98, 0.08);
    AU.nburst(0.6, 0.22, 420, 220, 2.2, 'bandpass', 0.05);
  },
  jump: () => {
    AU.init();
    AU.tone(190, 0.14, 'triangle', 0.18, 1.75);
    AU.nburst(0.11, 0.16, 480, 1200, 1.5, 'bandpass');
  },
  sleep: () => {
    AU.init();
    [392, 493.88, 587.33, 783.99].forEach((f, idx) => {
      AU.tone(f, 0.8, 'sine', 0.13, 1.01, idx * 0.22);
    });
  },
};

