import { telegram } from './telegram';

export type SoundKind =
  | 'click'
  | 'nav'
  | 'toggle'
  | 'trade'
  | 'cash'
  | 'work'
  | 'win'
  | 'loss'
  | 'sleep'
  | 'chat'
  | 'dm_notify'
  | 'sonar'
  | 'splash'
  | 'explosion'
  | 'race';

interface AmbientChord {
  bass: number;
  pad: number[];
  melody: Array<number | null>;
}

// Late-night CryptoHobo chill cyber-lo-fi progression (86 BPM, Am9 -> Fmaj7 -> Dm9 -> Em7)
const AMBIENT_LOOP: AmbientChord[] = [
  {
    bass: 110.0, // A2
    pad: [220.0, 261.63, 329.63, 493.88], // A3 C4 E4 B4
    melody: [null, 659.25, null, 523.25, 587.33, null, 493.88, null],
  },
  {
    bass: 87.31, // F2
    pad: [174.61, 220.0, 261.63, 329.63], // F3 A3 C4 E4
    melody: [null, 523.25, 659.25, null, 587.33, null, 440.0, null],
  },
  {
    bass: 146.83, // D3
    pad: [174.61, 220.0, 261.63, 329.63], // F3 A3 C4 E4 (Dm9 voicings)
    melody: [null, 587.33, null, 659.25, 783.99, null, 659.25, null],
  },
  {
    bass: 82.41, // E2
    pad: [164.81, 246.94, 293.66, 392.0], // E3 B3 D4 G4
    melody: [null, 493.88, null, 587.33, null, 659.25, 523.25, null],
  },
];

const MUSIC_STEP_MS = 348; // ~86 BPM 8th-note grid
const MUSIC_TARGET_GAIN = 0.36;
const AUDIO_OWNER_KEY = 'cryptohobo_audio_owner_v1';

class SoundSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly gainBoost = 1.4;

  // Ambient music sequencer state
  private musicDesired = false;
  private musicRunning = false;
  private musicTimerId: number | null = null;
  private musicStep = 0;
  private lastStepWallMs = 0;
  private musicMasterGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private listenersBound = false;

  // Cross-instance mutex: Telegram Android can keep 2-3 minimized Mini App WebViews alive at once.
  // Only the most recently active/focused instance is allowed to output background music.
  private readonly instanceId = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  private ownsAudio = true;
  private tgDeactivated = false;
  private audioChannel: BroadcastChannel | null = null;

  private isPageForeground(): boolean {
    if (typeof document !== 'undefined' && document.hidden) return false;
    if (this.tgDeactivated) return false;
    try {
      const w = window as unknown as {
        Telegram?: { WebApp?: { isActive?: boolean } };
      };
      if (w.Telegram?.WebApp?.isActive === false) return false;
    } catch {
      // ignore
    }
    return true;
  }

  private claimAudioOwnership() {
    this.ownsAudio = true;
    try {
      this.audioChannel?.postMessage({ type: 'claim', id: this.instanceId });
    } catch {
      // ignore BroadcastChannel errors
    }
    try {
      localStorage.setItem(AUDIO_OWNER_KEY, `${this.instanceId}:${Date.now()}`);
    } catch {
      // ignore storage quota/privacy errors
    }
  }

  private yieldAudioOwnership() {
    this.ownsAudio = false;
    this.stopMusicLoop(true, true);
  }

  ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended' && this.isPageForeground()) {
        void this.ctx.resume().then(() => {
          if (this.musicDesired && !this.musicRunning && this.ownsAudio && this.isPageForeground()) {
            this.startMusicLoop();
          }
        });
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private bindGlobalLifecycleListeners() {
    if (this.listenersBound || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.listenersBound = true;

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        this.audioChannel = new BroadcastChannel(AUDIO_OWNER_KEY);
        this.audioChannel.onmessage = (ev: MessageEvent) => {
          const data = ev.data as { type?: string; id?: string } | null;
          if (data?.type === 'claim' && data.id && data.id !== this.instanceId) {
            this.yieldAudioOwnership();
          }
        };
      }
    } catch {
      this.audioChannel = null;
    }

    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== AUDIO_OWNER_KEY || !ev.newValue) return;
      if (!ev.newValue.startsWith(`${this.instanceId}:`)) {
        this.yieldAudioOwnership();
      }
    };

    const tryUnlockMusic = () => {
      if (!this.musicDesired || !this.isPageForeground()) return;
      this.claimAudioOwnership();
      const ac = this.ensureContext();
      if (ac && ac.state === 'running' && !this.musicRunning && this.ownsAudio && this.isPageForeground()) {
        this.startMusicLoop();
      }
    };

    const onUserInteract = () => {
      this.tgDeactivated = false;
      tryUnlockMusic();
    };

    const onPauseBackground = () => {
      this.stopMusicLoop(true, true);
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        onPauseBackground();
      } else {
        tryUnlockMusic();
      }
    };

    const onWindowBlur = () => {
      onPauseBackground();
    };

    const onWindowFocus = () => {
      this.tgDeactivated = false;
      tryUnlockMusic();
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('pointerdown', onUserInteract, { passive: true });
    window.addEventListener('keydown', onUserInteract, { passive: true });
    window.addEventListener('touchstart', onUserInteract, { passive: true });
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);
    window.addEventListener('pagehide', onPauseBackground);
    window.addEventListener('pageshow', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('freeze', onPauseBackground);

    // Telegram Bot API 8.0+: fires immediately when Mini App is minimized to bottom bar or restored
    try {
      const w = window as unknown as {
        Telegram?: {
          WebApp?: {
            onEvent?: (event: string, cb: () => void) => void;
          };
        };
      };
      w.Telegram?.WebApp?.onEvent?.('deactivated', () => {
        this.tgDeactivated = true;
        onPauseBackground();
      });
      w.Telegram?.WebApp?.onEvent?.('activated', () => {
        this.tgDeactivated = false;
        tryUnlockMusic();
      });
    } catch {
      // ignore if Telegram WebApp is unavailable
    }
  }

  private ensureMusicBus(ac: AudioContext): { gain: GainNode; filter: BiquadFilterNode } {
    if (!this.musicMasterGain || !this.musicFilter || this.musicMasterGain.context !== ac) {
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1450, ac.currentTime);
      filter.Q.setValueAtTime(0.6, ac.currentTime);

      const master = ac.createGain();
      master.gain.setValueAtTime(0.0001, ac.currentTime);

      filter.connect(master);
      master.connect(ac.destination);

      this.musicFilter = filter;
      this.musicMasterGain = master;
    }
    return { gain: this.musicMasterGain, filter: this.musicFilter };
  }

  private playMusicNote(
    ac: AudioContext,
    dest: AudioNode,
    opts: {
      freq: number;
      type?: OscillatorType;
      attack?: number;
      duration: number;
      peakGain: number;
      detuneCents?: number;
    }
  ) {
    const t0 = ac.currentTime + 0.015;
    const attack = Math.max(0.012, opts.attack ?? 0.04);
    const dur = Math.max(attack + 0.04, opts.duration);
    const t1 = t0 + dur;

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(Math.max(32, opts.freq), t0);
    if (opts.detuneCents) {
      osc.detune.setValueAtTime(opts.detuneCents, t0);
    }

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, opts.peakGain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(g);
    g.connect(dest);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }

  private playMusicPulseBrush(ac: AudioContext, dest: AudioNode, peakGain: number) {
    const src = ac.createBufferSource();
    src.buffer = this.getNoiseBuffer(ac);
    const bp = ac.createBiquadFilter();
    const g = ac.createGain();
    const t0 = ac.currentTime + 0.015;
    const t1 = t0 + 0.065;

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1350, t0);
    bp.Q.setValueAtTime(2.6, t0);

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peakGain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    src.connect(bp);
    bp.connect(g);
    g.connect(dest);
    src.start(t0, Math.random() * 0.1, 0.08);
    src.stop(t1 + 0.02);
  }

  private scheduleMusicStep() {
    if (!this.musicRunning || !this.musicDesired || !this.ownsAudio) return;
    if (!this.isPageForeground()) {
      this.stopMusicLoop(true, true);
      return;
    }
    const ac = this.ctx;
    if (!ac || ac.state !== 'running') return;

    // Prevent WebView wake-up timer bursts from stacking multiple chords simultaneously
    const nowWall = Date.now();
    if (nowWall - this.lastStepWallMs < MUSIC_STEP_MS * 0.55) return;
    this.lastStepWallMs = nowWall;

    const { filter } = this.ensureMusicBus(ac);
    const stepInLoop = this.musicStep % (AMBIENT_LOOP.length * 8);
    const barIndex = Math.floor(stepInLoop / 8);
    const stepInBar = stepInLoop % 8;
    const chord = AMBIENT_LOOP[barIndex];

    // Warm pad chord on bar downbeat
    if (stepInBar === 0) {
      chord.pad.forEach((freq, idx) => {
        this.playMusicNote(ac, filter, {
          freq,
          type: idx % 2 === 0 ? 'triangle' : 'sine',
          attack: 0.28,
          duration: 2.55,
          peakGain: 0.036,
          detuneCents: idx % 2 === 0 ? -4 : 4,
        });
      });
    }

    // Mellow synth bass pulse
    if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6) {
      const bassGain = stepInBar === 0 ? 0.085 : 0.052;
      const bassDur = stepInBar === 0 ? 0.95 : 0.48;
      this.playMusicNote(ac, filter, {
        freq: chord.bass,
        type: 'sine',
        attack: 0.022,
        duration: bassDur,
        peakGain: bassGain,
      });
      if (stepInBar === 0) {
        this.playMusicNote(ac, filter, {
          freq: chord.bass * 2,
          type: 'triangle',
          attack: 0.03,
          duration: 0.72,
          peakGain: 0.018,
        });
      }
    }

    // Delicate lo-fi cyber pentatonic plucks
    const melodyFreq = chord.melody[stepInBar];
    if (melodyFreq) {
      this.playMusicNote(ac, filter, {
        freq: melodyFreq,
        type: 'sine',
        attack: 0.015,
        duration: 0.56,
        peakGain: 0.03,
      });
      this.playMusicNote(ac, filter, {
        freq: melodyFreq * 2,
        type: 'sine',
        attack: 0.02,
        duration: 0.34,
        peakGain: 0.008,
      });
    }

    // Gentle backbeat lo-fi texture brush
    if (stepInBar === 2 || stepInBar === 6) {
      this.playMusicPulseBrush(ac, filter, 0.0075);
    }

    this.musicStep = (this.musicStep + 1) % (AMBIENT_LOOP.length * 8);
  }

  private startMusicLoop() {
    if (typeof window === 'undefined' || this.musicRunning) return;
    if (!this.isPageForeground() || !this.ownsAudio) return;
    const ac = this.ensureContext();
    if (!ac || ac.state !== 'running') return;

    this.claimAudioOwnership();
    if (this.musicTimerId !== null) {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }

    const { gain } = this.ensureMusicBus(ac);
    const now = ac.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.linearRampToValueAtTime(MUSIC_TARGET_GAIN, now + 0.65);

    this.musicRunning = true;
    this.lastStepWallMs = 0;
    this.scheduleMusicStep();
    this.musicTimerId = window.setInterval(() => {
      this.scheduleMusicStep();
    }, MUSIC_STEP_MS);
  }

  private stopMusicLoop(keepStep = false, suspendCtx = false) {
    if (this.musicTimerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
    this.musicRunning = false;
    if (!keepStep) {
      this.musicStep = 0;
    }
    const ac = this.ctx;
    if (ac && this.musicMasterGain) {
      try {
        const now = ac.currentTime;
        this.musicMasterGain.gain.cancelScheduledValues(now);
        this.musicMasterGain.gain.setValueAtTime(
          Math.max(0.0001, this.musicMasterGain.gain.value),
          now
        );
        this.musicMasterGain.gain.exponentialRampToValueAtTime(0.0001, now + (suspendCtx ? 0.08 : 0.28));
      } catch {
        // Ignore ramp errors if AudioContext closed
      }
    }
    if (suspendCtx && ac && ac.state === 'running') {
      try {
        void ac.suspend().catch(() => {});
      } catch {
        // Ignore suspend errors
      }
    }
  }

  /** Syncs the ambient background melody with user preference & autoplay unlock. */
  syncMusic(enabled: boolean) {
    this.musicDesired = Boolean(enabled);
    this.bindGlobalLifecycleListeners();

    if (!this.musicDesired) {
      this.stopMusicLoop(false, false);
      return;
    }

    if (!this.isPageForeground()) return;
    this.claimAudioOwnership();
    const ac = this.ensureContext();
    if (ac && ac.state === 'running' && !this.musicRunning && this.ownsAudio) {
      this.startMusicLoop();
    }
  }

  private getNoiseBuffer(ac: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ac.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ac.sampleRate * 0.45);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.65;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private jitter(spread = 0.035): number {
    return 1 + (Math.random() * 2 - 1) * spread;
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
    const scaledPeak = Math.min(0.24, Math.max(0.0005, peakGain * this.gainBoost));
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

    const scaledPeak = Math.min(0.16, Math.max(0.0005, peakGain * this.gainBoost));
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
      if (kind === 'win' || kind === 'trade' || kind === 'cash' || kind === 'work') {
        telegram.haptic('success');
      } else if (kind === 'loss') {
        telegram.haptic('error');
      } else if (kind === 'explosion' || kind === 'race') {
        telegram.haptic('medium');
      } else if (kind === 'nav' || kind === 'toggle') {
        telegram.haptic('selection');
      } else {
        telegram.haptic('light');
      }
    }

    if (!enabled) return;
    const ac = this.ensureContext();
    if (!ac) return;

    try {
      const j = this.jitter(0.04);

      if (kind === 'click') {
        // Crisp tactile tap with organic micro-pitch variance
        this.playSynthVoice(ac, {
          freq: 310 * j,
          endFreq: 175 * j,
          duration: 0.048,
          peakGain: 0.045,
          filterFreq: 1000,
          filterEndFreq: 440,
          q: 1.15,
        });
        this.playSynthVoice(ac, {
          freq: 640 * j,
          endFreq: 510 * j,
          startOffset: 0.003,
          duration: 0.024,
          type: 'triangle',
          peakGain: 0.015,
          filterFreq: 1450,
          q: 0.8,
        });
      } else if (kind === 'nav') {
        // Airy low-mid tab switch / navigation glide
        this.playSynthVoice(ac, {
          freq: 220 * j,
          endFreq: 340 * j,
          duration: 0.068,
          type: 'sine',
          peakGain: 0.036,
          filterFreq: 1200,
          filterEndFreq: 1650,
          q: 0.9,
        });
        this.playFilteredNoise(ac, {
          duration: 0.03,
          filterFreq: 1600,
          filterEndFreq: 2100,
          q: 1.5,
          peakGain: 0.009,
        });
      } else if (kind === 'toggle') {
        // Crisp mechanical switch detent (switches, modals, filters, rotation)
        this.playSynthVoice(ac, {
          freq: 560 * j,
          endFreq: 410 * j,
          duration: 0.036,
          type: 'triangle',
          peakGain: 0.038,
          filterFreq: 1750,
          filterEndFreq: 900,
          q: 1.2,
        });
        this.playSynthVoice(ac, {
          freq: 820 * j,
          endFreq: 690 * j,
          startOffset: 0.012,
          duration: 0.026,
          type: 'sine',
          peakGain: 0.02,
          filterFreq: 2200,
          q: 0.9,
        });
      } else if (kind === 'trade') {
        this.playSynthVoice(ac, {
          freq: 440,
          endFreq: 466,
          duration: 0.11,
          peakGain: 0.05,
          filterFreq: 1600,
          filterEndFreq: 1900,
          q: 0.9,
        });
        this.playSynthVoice(ac, {
          freq: 659.25,
          endFreq: 698.46,
          startOffset: 0.075,
          duration: 0.16,
          peakGain: 0.055,
          filterFreq: 1850,
          filterEndFreq: 2200,
          q: 0.9,
        });
      } else if (kind === 'cash') {
        // Crisp dual coin / cash-register shimmer
        this.playSynthVoice(ac, {
          freq: 1174.66, // D6
          endFreq: 1185,
          duration: 0.09,
          type: 'sine',
          peakGain: 0.044,
          filterFreq: 2800,
          q: 0.8,
        });
        this.playSynthVoice(ac, {
          freq: 1567.98, // G6
          endFreq: 1585,
          startOffset: 0.055,
          duration: 0.18,
          type: 'triangle',
          peakGain: 0.042,
          filterFreq: 3200,
          filterEndFreq: 1800,
          q: 0.75,
        });
      } else if (kind === 'work') {
        // Upbeat punchy start-shift / action cue
        this.playSynthVoice(ac, {
          freq: 293.66,
          endFreq: 329.63,
          duration: 0.075,
          type: 'triangle',
          peakGain: 0.048,
          filterFreq: 1350,
          q: 1.0,
        });
        this.playSynthVoice(ac, {
          freq: 440.0,
          endFreq: 493.88,
          startOffset: 0.065,
          duration: 0.12,
          type: 'triangle',
          peakGain: 0.05,
          filterFreq: 1700,
          q: 0.9,
        });
      } else if (kind === 'win') {
        [523.25, 659.25, 783.99, 987.77].forEach((noteFreq, idx) => {
          this.playSynthVoice(ac, {
            freq: noteFreq,
            endFreq: noteFreq * 1.01,
            startOffset: idx * 0.065,
            duration: 0.28,
            peakGain: 0.045 - idx * 0.004,
            filterFreq: 1400,
            filterEndFreq: 2200,
            q: 0.85,
          });
        });
      } else if (kind === 'loss') {
        this.playSynthVoice(ac, {
          freq: 175,
          endFreq: 92,
          duration: 0.22,
          peakGain: 0.07,
          filterFreq: 420,
          filterEndFreq: 170,
          q: 1.4,
        });
      } else if (kind === 'sleep') {
        [392.0, 329.63, 246.94].forEach((noteFreq, idx) => {
          this.playSynthVoice(ac, {
            freq: noteFreq,
            endFreq: noteFreq * 0.92,
            startOffset: idx * 0.14,
            duration: 0.52,
            peakGain: 0.04,
            filterFreq: 1080,
            filterEndFreq: 520,
            q: 0.8,
          });
        });
      } else if (kind === 'chat') {
        this.playSynthVoice(ac, {
          freq: 480,
          endFreq: 720,
          duration: 0.085,
          peakGain: 0.044,
          filterFreq: 1900,
          filterEndFreq: 2400,
          q: 1.0,
        });
      } else if (kind === 'dm_notify') {
        // Custom cyber-terminal 3-note chime distinct from standard OS phone notifications
        this.playSynthVoice(ac, {
          freq: 493.88,
          endFreq: 523.25,
          startOffset: 0,
          duration: 0.07,
          type: 'triangle',
          peakGain: 0.045,
          filterFreq: 1650,
          filterEndFreq: 2100,
          q: 1.1,
        });
        this.playSynthVoice(ac, {
          freq: 739.99,
          endFreq: 783.99,
          startOffset: 0.068,
          duration: 0.075,
          type: 'triangle',
          peakGain: 0.048,
          filterFreq: 1900,
          filterEndFreq: 2400,
          q: 1.0,
        });
        this.playSynthVoice(ac, {
          freq: 987.77,
          endFreq: 1046.5,
          startOffset: 0.135,
          duration: 0.16,
          type: 'sine',
          peakGain: 0.042,
          filterFreq: 2200,
          filterEndFreq: 1500,
          q: 0.9,
        });
      } else if (kind === 'sonar') {
        // Submarine radar ping with soft echo repeat
        this.playSynthVoice(ac, {
          freq: 1046.5,
          endFreq: 1032,
          duration: 0.36,
          type: 'sine',
          peakGain: 0.055,
          filterFreq: 2400,
          filterEndFreq: 1200,
          q: 1.6,
        });
        this.playSynthVoice(ac, {
          freq: 1567.98,
          endFreq: 1545,
          startOffset: 0.16,
          duration: 0.3,
          type: 'sine',
          peakGain: 0.022,
          filterFreq: 2200,
          filterEndFreq: 1100,
          q: 1.3,
        });
      } else if (kind === 'splash') {
        // Water splash on Battleship miss
        this.playFilteredNoise(ac, {
          duration: 0.16,
          filterFreq: 1500,
          filterEndFreq: 420,
          q: 1.4,
          peakGain: 0.048,
        });
        this.playSynthVoice(ac, {
          freq: 190 * j,
          endFreq: 290 * j,
          startOffset: 0.02,
          duration: 0.08,
          type: 'sine',
          peakGain: 0.026,
          filterFreq: 700,
          q: 1.1,
        });
      } else if (kind === 'explosion') {
        // Naval hit / sunk deep impact + filtered crackle
        this.playSynthVoice(ac, {
          freq: 125,
          endFreq: 44,
          duration: 0.24,
          type: 'sawtooth',
          peakGain: 0.075,
          filterFreq: 520,
          filterEndFreq: 140,
          q: 1.2,
        });
        this.playFilteredNoise(ac, {
          duration: 0.19,
          filterFreq: 980,
          filterEndFreq: 260,
          q: 1.1,
          peakGain: 0.065,
        });
      } else if (kind === 'race') {
        // Motorsport telemetry / ERS shift blip
        this.playSynthVoice(ac, {
          freq: 520,
          endFreq: 780,
          duration: 0.085,
          type: 'sawtooth',
          peakGain: 0.036,
          filterFreq: 1500,
          filterEndFreq: 2300,
          q: 1.2,
        });
        this.playSynthVoice(ac, {
          freq: 880,
          endFreq: 1120,
          startOffset: 0.06,
          duration: 0.11,
          type: 'triangle',
          peakGain: 0.04,
          filterFreq: 2100,
          q: 1.0,
        });
      }
    } catch {
      // Ignore audio failures when autoplay is blocked
    }
  }
}

export const soundFx = new SoundSynth();
