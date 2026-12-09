import { telegram } from './telegram';

export type SoundKind =
  | 'click'
  | 'trade'
  | 'win'
  | 'loss'
  | 'sleep'
  | 'chat'
  | 'dm_notify';

class SoundSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly gainBoost = 1.4;

  ensureContext(): AudioContext | null {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ac: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ac.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ac.sampleRate * 0.35);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.65;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private playSynthVoice(
    ac: AudioContext,
    opts: {
      freq?: number;
      endFreq?: number | null;
      startOffset?: number;
      duration?: number;
      type?: OscillatorType;
      peakGain?: number;
      filterType?: BiquadFilterType;
      filterFreq?: number;
      filterEndFreq?: number | null;
      q?: number;
    }
  ) {
    const {
      freq = 440,
      endFreq = null,
      startOffset = 0,
      duration = 0.12,
      type = 'sine',
      peakGain = 0.045,
      filterType = 'lowpass',
      filterFreq = 1800,
      filterEndFreq = null,
      q = 1.0,
    } = opts;

    const t0 = ac.currentTime + Math.max(0, startOffset);
    const dur = Math.max(0.015, duration);
    const t1 = t0 + dur;

    const osc = ac.createOscillator();
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(28, freq), t0);
    if (endFreq && endFreq > 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(28, endFreq), t1);
    }

    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(60, filterFreq), t0);
    if (filterEndFreq && filterEndFreq > 0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, filterEndFreq), t1);
    }
    filter.Q.setValueAtTime(Math.max(0.2, q), t0);

    const attack = Math.min(0.02, dur * 0.25);
    const scaledPeak = Math.min(0.22, Math.max(0.0005, peakGain * this.gainBoost));
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(scaledPeak, t0 + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    osc.start(t0);
    osc.stop(t1 + 0.015);
  }

  private playFilteredNoise(
    ac: AudioContext,
    opts: {
      startOffset?: number;
      duration?: number;
      filterFreq?: number;
      filterEndFreq?: number;
      q?: number;
      peakGain?: number;
    }
  ) {
    const {
      startOffset = 0,
      duration = 0.05,
      filterFreq = 1100,
      filterEndFreq = 650,
      q = 2.0,
      peakGain = 0.022,
    } = opts;
    const src = ac.createBufferSource();
    src.buffer = this.getNoiseBuffer(ac);
    const filter = ac.createBiquadFilter();
    const gain = ac.createGain();
    const t0 = ac.currentTime + Math.max(0, startOffset);
    const dur = Math.max(0.015, duration);
    const t1 = t0 + dur;

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(Math.max(80, filterFreq), t0);
    if (filterEndFreq > 0) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterEndFreq), t1);
    }
    filter.Q.setValueAtTime(Math.max(0.2, q), t0);

    const scaledPeak = Math.min(0.15, Math.max(0.0005, peakGain * this.gainBoost));
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(scaledPeak, t0 + Math.min(0.01, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start(t0, Math.random() * 0.12, dur + 0.02);
    src.stop(t1 + 0.02);
  }

  play(kind: SoundKind, enabled: boolean, _extra: { mult?: number } = {}, hapticsEnabled = true) {
    if (hapticsEnabled) {
      if (kind === 'win' || kind === 'trade') {
        telegram.haptic('success');
      } else if (kind === 'loss') {
        telegram.haptic('error');
      } else {
        telegram.haptic('light');
      }
    }

    if (!enabled) return;
    const ac = this.ensureContext();
    if (!ac) return;

    try {
      if (kind === 'click') {
        this.playSynthVoice(ac, { freq: 290, endFreq: 170, duration: 0.05, peakGain: 0.05, filterFreq: 950, filterEndFreq: 420, q: 1.2 });
        this.playSynthVoice(ac, { freq: 620, endFreq: 520, startOffset: 0.004, duration: 0.028, type: 'triangle', peakGain: 0.016, filterFreq: 1400, q: 0.8 });
      } else if (kind === 'trade') {
        this.playSynthVoice(ac, { freq: 440, endFreq: 466, duration: 0.11, peakGain: 0.05, filterFreq: 1600, filterEndFreq: 1900, q: 0.9 });
        this.playSynthVoice(ac, { freq: 659.25, endFreq: 698.46, startOffset: 0.075, duration: 0.16, peakGain: 0.055, filterFreq: 1850, filterEndFreq: 2200, q: 0.9 });
      } else if (kind === 'win') {
        [523.25, 659.25, 783.99, 987.77].forEach((noteFreq, idx) => {
          this.playSynthVoice(ac, { freq: noteFreq, endFreq: noteFreq * 1.01, startOffset: idx * 0.065, duration: 0.28, peakGain: 0.045 - idx * 0.004, filterFreq: 1400, filterEndFreq: 2200, q: 0.85 });
        });
      } else if (kind === 'loss') {
        this.playSynthVoice(ac, { freq: 175, endFreq: 92, duration: 0.22, peakGain: 0.07, filterFreq: 420, filterEndFreq: 170, q: 1.4 });
      } else if (kind === 'sleep') {
        [392.0, 329.63, 246.94].forEach((noteFreq, idx) => {
          this.playSynthVoice(ac, { freq: noteFreq, endFreq: noteFreq * 0.92, startOffset: idx * 0.14, duration: 0.52, peakGain: 0.04, filterFreq: 1080, filterEndFreq: 520, q: 0.8 });
        });
      } else if (kind === 'chat') {
        this.playSynthVoice(ac, { freq: 480, endFreq: 720, duration: 0.085, peakGain: 0.044, filterFreq: 1900, filterEndFreq: 2400, q: 1.0 });
      } else if (kind === 'dm_notify') {
        // Custom cyber-terminal 3-note chime distinct from standard OS phone notifications
        this.playSynthVoice(ac, { freq: 493.88, endFreq: 523.25, startOffset: 0, duration: 0.07, type: 'triangle', peakGain: 0.045, filterFreq: 1650, filterEndFreq: 2100, q: 1.1 });
        this.playSynthVoice(ac, { freq: 739.99, endFreq: 783.99, startOffset: 0.068, duration: 0.075, type: 'triangle', peakGain: 0.048, filterFreq: 1900, filterEndFreq: 2400, q: 1.0 });
        this.playSynthVoice(ac, { freq: 987.77, endFreq: 1046.5, startOffset: 0.135, duration: 0.16, type: 'sine', peakGain: 0.042, filterFreq: 2200, filterEndFreq: 1500, q: 0.9 });
      }
    } catch {
      // Ignore audio failures when autoplay is blocked
    }
  }
}

export const soundFx = new SoundSynth();
