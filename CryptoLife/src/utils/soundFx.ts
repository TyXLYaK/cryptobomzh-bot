import { telegram } from './telegram';

export type SoundKind =
  // Core UI & navigation
  | 'click'
  | 'nav'
  | 'toggle'
  | 'cancel'
  | 'error'
  | 'copy'
  // Economy, market & life-sim
  | 'trade'
  | 'cash'
  | 'pay'
  | 'consume'
  | 'equip'
  | 'upgrade'
  | 'home_unlock'
  | 'car_buy'
  | 'work'
  | 'sleep'
  | 'reward'
  | 'price_alert'
  | 'win'
  | 'loss'
  // Social & chat
  | 'chat'
  | 'dm_notify'
  | 'friend_add'
  // Mafia
  | 'mafia_deal'
  | 'mafia_day'
  | 'mafia_vote'
  | 'mafia_eliminated'
  // Battleship
  | 'ship_place'
  | 'sonar'
  | 'torpedo'
  | 'splash'
  | 'explosion'
  | 'ship_sunk'
  | 'turn_mine'
  // Crypto Grand Prix racing
  | 'race'
  | 'race_lobby'
  | 'race_countdown'
  | 'race_start'
  | 'race_shift'
  | 'race_ers'
  | 'race_defend'
  | 'race_drs'
  | 'race_overtake'
  | 'race_pit_queue'
  | 'race_pit_enter'
  | 'race_pit_exit'
  | 'race_puncture'
  | 'race_sc'
  | 'race_rain'
  | 'race_fastest_lap'
  | 'race_finish_podium';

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
const SFX_VOL_KEY = 'cryptohobo_sfx_vol_v1';
const MUSIC_VOL_KEY = 'cryptohobo_music_vol_v1';

function readStoredVolume(key: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const n = Number(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(1, n));
  } catch {
    return fallback;
  }
}

class SoundSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly gainBoost = 1.4;
  private sfxVolume = readStoredVolume(SFX_VOL_KEY, 0.85);
  private musicVolume = readStoredVolume(MUSIC_VOL_KEY, 0.75);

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
    gain.gain.linearRampToValueAtTime(
      Math.max(0.0001, MUSIC_TARGET_GAIN * this.musicVolume),
      now + 0.65
    );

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

  /** Independent SFX volume (0..1), persisted locally. */
  getSfxVolume(): number {
    return this.sfxVolume;
  }

  setSfxVolume(vol: number): number {
    const next = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.85));
    this.sfxVolume = next;
    try {
      localStorage.setItem(SFX_VOL_KEY, next.toFixed(2));
    } catch {
      // ignore
    }
    return next;
  }

  /** Independent background music volume (0..1), persisted locally & applied smoothly in real time. */
  getMusicVolume(): number {
    return this.musicVolume;
  }

  setMusicVolume(vol: number): number {
    const next = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.75));
    this.musicVolume = next;
    try {
      localStorage.setItem(MUSIC_VOL_KEY, next.toFixed(2));
    } catch {
      // ignore
    }
    const ac = this.ctx;
    if (ac && this.musicMasterGain && this.musicRunning && this.musicDesired) {
      try {
        const now = ac.currentTime;
        this.musicMasterGain.gain.cancelScheduledValues(now);
        this.musicMasterGain.gain.setValueAtTime(
          Math.max(0.0001, this.musicMasterGain.gain.value),
          now
        );
        this.musicMasterGain.gain.linearRampToValueAtTime(
          Math.max(0.0001, MUSIC_TARGET_GAIN * next),
          now + 0.12
        );
      } catch {
        // ignore
      }
    }
    return next;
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

    if (this.sfxVolume <= 0.001) return;
    const attack = Math.min(0.02, dur * 0.25);
    const scaledPeak = Math.min(0.24, Math.max(0.0005, peakGain * this.gainBoost * this.sfxVolume));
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

    if (this.sfxVolume <= 0.001) return;
    const scaledPeak = Math.min(0.16, Math.max(0.0005, peakGain * this.gainBoost * this.sfxVolume));
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(scaledPeak, t0 + Math.min(0.01, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ac.destination);
    src.start(t0, Math.random() * 0.12, dur + 0.02);
    src.stop(t1 + 0.02);
  }

  private lastPlayAt: Record<string, number> = {};

  play(kind: SoundKind, enabled: boolean, extra: { mult?: number } = {}, hapticsEnabled = true) {
    const nowWall = Date.now();
    const prevWall = this.lastPlayAt[kind] || 0;
    if (nowWall - prevWall < 28) return;
    this.lastPlayAt[kind] = nowWall;

    if (hapticsEnabled) {
      if (
        kind === 'win' ||
        kind === 'trade' ||
        kind === 'cash' ||
        kind === 'work' ||
        kind === 'reward' ||
        kind === 'upgrade' ||
        kind === 'home_unlock' ||
        kind === 'car_buy' ||
        kind === 'friend_add' ||
        kind === 'race_overtake' ||
        kind === 'race_fastest_lap' ||
        kind === 'race_finish_podium'
      ) {
        telegram.haptic('success');
      } else if (
        kind === 'loss' ||
        kind === 'ship_sunk' ||
        kind === 'mafia_eliminated' ||
        kind === 'race_puncture'
      ) {
        telegram.haptic('error');
      } else if (kind === 'error' || kind === 'race_sc') {
        telegram.haptic('warning');
      } else if (
        kind === 'explosion' ||
        kind === 'torpedo' ||
        kind === 'race' ||
        kind === 'race_start' ||
        kind === 'race_ers' ||
        kind === 'race_pit_enter'
      ) {
        telegram.haptic('medium');
      } else if (
        kind === 'nav' ||
        kind === 'toggle' ||
        kind === 'copy' ||
        kind === 'equip' ||
        kind === 'race_shift' ||
        kind === 'race_pit_queue'
      ) {
        telegram.haptic('selection');
      } else {
        telegram.haptic('light');
      }
    }

    if (!enabled) return;
    const ac = this.ensureContext();
    if (!ac) return;

    try {
      const j = this.jitter(0.035);
      const mult = typeof extra?.mult === 'number' && Number.isFinite(extra.mult) ? extra.mult : 1;

      if (kind === 'click') {
        // Crisp tactile tap with organic micro-pitch variance
        this.playSynthVoice(ac, {
          freq: 310 * j,
          endFreq: 175 * j,
          duration: 0.048,
          peakGain: 0.042,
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
          peakGain: 0.014,
          filterFreq: 1450,
          q: 0.8,
        });
      } else if (kind === 'nav') {
        // Airy low-mid tab switch / navigation glide
        this.playSynthVoice(ac, {
          freq: 230 * j,
          endFreq: 350 * j,
          duration: 0.065,
          type: 'sine',
          peakGain: 0.034,
          filterFreq: 1200,
          filterEndFreq: 1700,
          q: 0.9,
        });
        this.playFilteredNoise(ac, {
          duration: 0.028,
          filterFreq: 1550,
          filterEndFreq: 2100,
          q: 1.5,
          peakGain: 0.008,
        });
      } else if (kind === 'toggle') {
        // Crisp mechanical switch detent (switches, filters, settings)
        this.playSynthVoice(ac, {
          freq: 560 * j,
          endFreq: 420 * j,
          duration: 0.034,
          type: 'triangle',
          peakGain: 0.034,
          filterFreq: 1750,
          filterEndFreq: 950,
          q: 1.2,
        });
        this.playSynthVoice(ac, {
          freq: 820 * j,
          endFreq: 700 * j,
          startOffset: 0.012,
          duration: 0.024,
          type: 'sine',
          peakGain: 0.018,
          filterFreq: 2200,
          q: 0.9,
        });
      } else if (kind === 'cancel') {
        // Soft downward unlatch (cancel order, close dialog, decline invite, leave)
        this.playSynthVoice(ac, {
          freq: 360 * j,
          endFreq: 210 * j,
          duration: 0.07,
          type: 'triangle',
          peakGain: 0.034,
          filterFreq: 1100,
          filterEndFreq: 480,
          q: 1.0,
        });
      } else if (kind === 'error') {
        // Muted double-tick rejection (insufficient cash, cooldown, invalid cell)
        this.playSynthVoice(ac, {
          freq: 195,
          endFreq: 160,
          duration: 0.055,
          type: 'triangle',
          peakGain: 0.042,
          filterFreq: 680,
          q: 1.3,
        });
        this.playSynthVoice(ac, {
          freq: 165,
          endFreq: 132,
          startOffset: 0.068,
          duration: 0.075,
          type: 'triangle',
          peakGain: 0.044,
          filterFreq: 560,
          q: 1.3,
        });
      } else if (kind === 'copy') {
        // Crisp glass clipboard tick
        this.playSynthVoice(ac, {
          freq: 1046.5 * j,
          endFreq: 1318.5 * j,
          duration: 0.045,
          type: 'sine',
          peakGain: 0.032,
          filterFreq: 2600,
          q: 0.85,
        });
      } else if (kind === 'trade') {
        // Electronic order execution confirmation
        this.playSynthVoice(ac, {
          freq: 440,
          endFreq: 466,
          duration: 0.1,
          peakGain: 0.046,
          filterFreq: 1600,
          filterEndFreq: 1950,
          q: 0.9,
        });
        this.playSynthVoice(ac, {
          freq: 659.25,
          endFreq: 698.46,
          startOffset: 0.07,
          duration: 0.15,
          peakGain: 0.05,
          filterFreq: 1850,
          filterEndFreq: 2250,
          q: 0.9,
        });
      } else if (kind === 'cash') {
        // Crisp dual coin / cash-register shimmer (income, payout, loan received)
        this.playSynthVoice(ac, {
          freq: 1174.66, // D6
          endFreq: 1185,
          duration: 0.085,
          type: 'sine',
          peakGain: 0.042,
          filterFreq: 2800,
          q: 0.8,
        });
        this.playSynthVoice(ac, {
          freq: 1567.98, // G6
          endFreq: 1585,
          startOffset: 0.055,
          duration: 0.17,
          type: 'triangle',
          peakGain: 0.04,
          filterFreq: 3200,
          filterEndFreq: 1800,
          q: 0.75,
        });
      } else if (kind === 'pay') {
        // Crisp coin-out / debt repayment / fee stamp (descending ledger chime)
        this.playSynthVoice(ac, {
          freq: 698.46, // F5
          endFreq: 523.25, // C5
          duration: 0.085,
          type: 'triangle',
          peakGain: 0.04,
          filterFreq: 1600,
          filterEndFreq: 900,
          q: 1.0,
        });
        this.playSynthVoice(ac, {
          freq: 392.0, // G4
          endFreq: 329.63, // E4
          startOffset: 0.055,
          duration: 0.11,
          type: 'sine',
          peakGain: 0.036,
          filterFreq: 1200,
          q: 0.9,
        });
      } else if (kind === 'consume') {
        // Refreshing sip / energy boost / stress relief puff
        this.playFilteredNoise(ac, {
          duration: 0.07,
          filterFreq: 2600,
          filterEndFreq: 4200,
          q: 2.2,
          peakGain: 0.018,
        });
        this.playSynthVoice(ac, {
          freq: 392 * j,
          endFreq: 587.33 * j,
          startOffset: 0.02,
          duration: 0.11,
          type: 'sine',
          peakGain: 0.042,
          filterFreq: 2100,
          q: 0.9,
        });
        this.playSynthVoice(ac, {
          freq: 783.99 * j,
          endFreq: 987.77 * j,
          startOffset: 0.075,
          duration: 0.11,
          type: 'sine',
          peakGain: 0.03,
          filterFreq: 2400,
          q: 0.85,
        });
      } else if (kind === 'equip') {
        // Clean zipper / gear snap detent
        this.playFilteredNoise(ac, {
          duration: 0.042,
          filterFreq: 1800,
          filterEndFreq: 2900,
          q: 2.0,
          peakGain: 0.016,
        });
        this.playSynthVoice(ac, {
          freq: 480 * j,
          endFreq: 740 * j,
          startOffset: 0.012,
          duration: 0.055,
          type: 'triangle',
          peakGain: 0.034,
          filterFreq: 2000,
          q: 1.0,
        });
      } else if (kind === 'upgrade') {
        // Cyber-tech ascending 3-step install arpeggio
        [392.0, 523.25, 783.99].forEach((freq, idx) => {
          this.playSynthVoice(ac, {
            freq,
            endFreq: freq * 1.03,
            startOffset: idx * 0.052,
            duration: 0.14,
            type: idx === 2 ? 'sine' : 'triangle',
            peakGain: 0.04,
            filterFreq: 1800 + idx * 450,
            q: 0.9,
          });
        });
      } else if (kind === 'home_unlock') {
        // Warm major-9th keys/hearth milestone chord
        [261.63, 329.63, 392.0, 587.33].forEach((freq, idx) => {
          this.playSynthVoice(ac, {
            freq,
            startOffset: idx * 0.055,
            duration: 0.36,
            type: idx < 2 ? 'triangle' : 'sine',
            peakGain: 0.036,
            filterFreq: 1900,
            filterEndFreq: 1200,
            q: 0.85,
          });
        });
      } else if (kind === 'car_buy') {
        // Ignition starter click + sporty engine purr & rev
        this.playSynthVoice(ac, {
          freq: 82.41,
          endFreq: 196.0,
          duration: 0.24,
          type: 'sawtooth',
          peakGain: 0.055,
          filterFreq: 420,
          filterEndFreq: 1650,
          q: 1.3,
        });
        this.playSynthVoice(ac, {
          freq: 196.0,
          endFreq: 128.0,
          startOffset: 0.21,
          duration: 0.24,
          type: 'sawtooth',
          peakGain: 0.045,
          filterFreq: 1400,
          filterEndFreq: 480,
          q: 1.1,
        });
        this.playFilteredNoise(ac, {
          startOffset: 0.02,
          duration: 0.28,
          filterFreq: 750,
          filterEndFreq: 1500,
          q: 1.4,
          peakGain: 0.018,
        });
      } else if (kind === 'work') {
        // Upbeat punchy start-shift / hustle cue
        this.playSynthVoice(ac, {
          freq: 293.66,
          endFreq: 329.63,
          duration: 0.075,
          type: 'triangle',
          peakGain: 0.045,
          filterFreq: 1350,
          q: 1.0,
        });
        this.playSynthVoice(ac, {
          freq: 440.0,
          endFreq: 493.88,
          startOffset: 0.065,
          duration: 0.12,
          type: 'triangle',
          peakGain: 0.048,
          filterFreq: 1700,
          q: 0.9,
        });
      } else if (kind === 'reward') {
        // Bright 3-note achievement / quest / season pass chime
        [587.33, 739.99, 1046.5].forEach((freq, idx) => {
          this.playSynthVoice(ac, {
            freq,
            endFreq: freq * 1.01,
            startOffset: idx * 0.06,
            duration: 0.22,
            type: idx === 2 ? 'sine' : 'triangle',
            peakGain: 0.042,
            filterFreq: 2400,
            q: 0.85,
          });
        });
      } else if (kind === 'price_alert') {
        // Crisp double metallic bell ping for price alerts
        [0, 0.12].forEach((offset, idx) => {
          this.playSynthVoice(ac, {
            freq: idx === 0 ? 1174.66 : 1396.91,
            startOffset: offset,
            duration: 0.2,
            type: 'sine',
            peakGain: 0.045,
            filterFreq: 3200,
            filterEndFreq: 1800,
            q: 1.2,
          });
        });
      } else if (kind === 'win') {
        // Triumphant 4-note victory fanfare
        [523.25, 659.25, 783.99, 1046.5].forEach((noteFreq, idx) => {
          this.playSynthVoice(ac, {
            freq: noteFreq,
            endFreq: noteFreq * 1.01,
            startOffset: idx * 0.065,
            duration: 0.28,
            peakGain: 0.045 - idx * 0.004,
            filterFreq: 1500,
            filterEndFreq: 2400,
            q: 0.85,
          });
        });
      } else if (kind === 'loss') {
        // Deep downward impact thud for real financial loss / match defeat
        this.playSynthVoice(ac, {
          freq: 175,
          endFreq: 86,
          duration: 0.24,
          type: 'sawtooth',
          peakGain: 0.065,
          filterFreq: 420,
          filterEndFreq: 150,
          q: 1.4,
        });
        this.playSynthVoice(ac, {
          freq: 130.81,
          endFreq: 98.0,
          startOffset: 0.08,
          duration: 0.22,
          type: 'triangle',
          peakGain: 0.045,
          filterFreq: 360,
          q: 1.1,
        });
      } else if (kind === 'sleep') {
        [392.0, 329.63, 246.94].forEach((noteFreq, idx) => {
          this.playSynthVoice(ac, {
            freq: noteFreq,
            endFreq: noteFreq * 0.92,
            startOffset: idx * 0.14,
            duration: 0.52,
            peakGain: 0.038,
            filterFreq: 1080,
            filterEndFreq: 520,
            q: 0.8,
          });
        });
      } else if (kind === 'chat') {
        // Crisp outgoing chat bubble pop
        this.playSynthVoice(ac, {
          freq: 480 * j,
          endFreq: 720 * j,
          duration: 0.075,
          peakGain: 0.038,
          filterFreq: 1900,
          filterEndFreq: 2400,
          q: 1.0,
        });
      } else if (kind === 'dm_notify') {
        // Custom cyber-terminal 3-note chime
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
      } else if (kind === 'friend_add') {
        // Warm friendly 2-note ding
        this.playSynthVoice(ac, {
          freq: 523.25,
          startOffset: 0,
          duration: 0.09,
          type: 'sine',
          peakGain: 0.042,
          filterFreq: 2000,
          q: 0.9,
        });
        this.playSynthVoice(ac, {
          freq: 783.99,
          startOffset: 0.07,
          duration: 0.16,
          type: 'sine',
          peakGain: 0.044,
          filterFreq: 2400,
          q: 0.9,
        });
      } else if (kind === 'mafia_deal') {
        // Mysterious low-mid nocturnal minor shimmer (night falls / game start)
        [220.0, 261.63, 311.13].forEach((freq, idx) => {
          this.playSynthVoice(ac, {
            freq,
            endFreq: freq * 0.985,
            startOffset: idx * 0.075,
            duration: 0.34,
            type: idx === 0 ? 'triangle' : 'sine',
            peakGain: 0.036,
            filterFreq: 1200,
            filterEndFreq: 680,
            q: 0.9,
          });
        });
      } else if (kind === 'mafia_day') {
        // Bright dawn bell chime (day discussion starts)
        [392.0, 493.88, 587.33].forEach((freq, idx) => {
          this.playSynthVoice(ac, {
            freq,
            startOffset: idx * 0.06,
            duration: 0.24,
            type: 'sine',
            peakGain: 0.038,
            filterFreq: 2200,
            q: 0.9,
          });
        });
      } else if (kind === 'mafia_vote') {
        // Wooden gavel / dossier stamp thud (vote / night action / vote phase)
        this.playSynthVoice(ac, {
          freq: 240 * j,
          endFreq: 115 * j,
          duration: 0.085,
          type: 'triangle',
          peakGain: 0.055,
          filterFreq: 900,
          filterEndFreq: 350,
          q: 1.3,
        });
        this.playFilteredNoise(ac, {
          duration: 0.032,
          filterFreq: 1200,
          filterEndFreq: 550,
          q: 1.8,
          peakGain: 0.022,
        });
      } else if (kind === 'mafia_eliminated') {
        // Somber low minor toll (player eliminated)
        this.playSynthVoice(ac, {
          freq: 196.0,
          endFreq: 130.81,
          duration: 0.42,
          type: 'triangle',
          peakGain: 0.052,
          filterFreq: 750,
          filterEndFreq: 300,
          q: 1.1,
        });
        this.playSynthVoice(ac, {
          freq: 233.08,
          endFreq: 155.56,
          startOffset: 0.04,
          duration: 0.38,
          type: 'sine',
          peakGain: 0.034,
          filterFreq: 950,
          q: 0.9,
        });
      } else if (kind === 'ship_place') {
        // Hollow naval hull clunk + soft water displacement
        this.playSynthVoice(ac, {
          freq: 210 * j,
          endFreq: 135 * j,
          duration: 0.075,
          type: 'triangle',
          peakGain: 0.046,
          filterFreq: 850,
          filterEndFreq: 420,
          q: 1.2,
        });
        this.playFilteredNoise(ac, {
          startOffset: 0.015,
          duration: 0.05,
          filterFreq: 950,
          filterEndFreq: 480,
          q: 1.6,
          peakGain: 0.018,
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
      } else if (kind === 'torpedo') {
        // Underwater pneumatic tube launch + whoosh
        this.playFilteredNoise(ac, {
          duration: 0.22,
          filterFreq: 600,
          filterEndFreq: 1850,
          q: 2.0,
          peakGain: 0.055,
        });
        this.playSynthVoice(ac, {
          freq: 180,
          endFreq: 95,
          duration: 0.18,
          type: 'triangle',
          peakGain: 0.048,
          filterFreq: 650,
          q: 1.2,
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
        // Naval hit impact + crackle
        this.playSynthVoice(ac, {
          freq: 135,
          endFreq: 46,
          duration: 0.24,
          type: 'sawtooth',
          peakGain: 0.072,
          filterFreq: 540,
          filterEndFreq: 145,
          q: 1.2,
        });
        this.playFilteredNoise(ac, {
          duration: 0.19,
          filterFreq: 980,
          filterEndFreq: 260,
          q: 1.1,
          peakGain: 0.062,
        });
      } else if (kind === 'ship_sunk') {
        // Heavy depth-charge double boom + descending hull groan
        this.playSynthVoice(ac, {
          freq: 110,
          endFreq: 36,
          duration: 0.36,
          type: 'sawtooth',
          peakGain: 0.085,
          filterFreq: 460,
          filterEndFreq: 110,
          q: 1.3,
        });
        this.playFilteredNoise(ac, {
          duration: 0.3,
          filterFreq: 860,
          filterEndFreq: 180,
          q: 1.0,
          peakGain: 0.075,
        });
        this.playSynthVoice(ac, {
          freq: 146.83,
          endFreq: 55,
          startOffset: 0.14,
          duration: 0.34,
          type: 'triangle',
          peakGain: 0.065,
          filterFreq: 380,
          filterEndFreq: 120,
          q: 1.2,
        });
      } else if (kind === 'turn_mine') {
        // Crisp naval bridge intercom chime ("Your turn!")
        this.playSynthVoice(ac, {
          freq: 659.25,
          startOffset: 0,
          duration: 0.075,
          type: 'sine',
          peakGain: 0.036,
          filterFreq: 2100,
          q: 1.0,
        });
        this.playSynthVoice(ac, {
          freq: 880.0,
          startOffset: 0.065,
          duration: 0.11,
          type: 'sine',
          peakGain: 0.036,
          filterFreq: 2300,
          q: 1.0,
        });
      } else if (kind === 'race' || kind === 'race_lobby') {
        // Crisp motorsport pit-wall telemetry ready chirp
        this.playSynthVoice(ac, {
          freq: 520,
          endFreq: 760,
          duration: 0.07,
          type: 'triangle',
          peakGain: 0.038,
          filterFreq: 1700,
          filterEndFreq: 2300,
          q: 1.1,
        });
        this.playSynthVoice(ac, {
          freq: 880,
          endFreq: 1046.5,
          startOffset: 0.055,
          duration: 0.095,
          type: 'sine',
          peakGain: 0.036,
          filterFreq: 2200,
          q: 0.9,
        });
      } else if (kind === 'race_countdown') {
        // F1 red-light start gantry beep
        this.playSynthVoice(ac, {
          freq: 440,
          duration: 0.13,
          type: 'triangle',
          peakGain: 0.05,
          filterFreq: 1600,
          q: 1.3,
        });
      } else if (kind === 'race_start') {
        // Lights out! High-pitch green chirp + sporty launch rev roar
        this.playSynthVoice(ac, {
          freq: 880,
          duration: 0.16,
          type: 'sine',
          peakGain: 0.048,
          filterFreq: 2500,
          q: 1.0,
        });
        this.playSynthVoice(ac, {
          freq: 92,
          endFreq: 255,
          startOffset: 0.03,
          duration: 0.38,
          type: 'sawtooth',
          peakGain: 0.058,
          filterFreq: 480,
          filterEndFreq: 2100,
          q: 1.3,
        });
        this.playFilteredNoise(ac, {
          startOffset: 0.04,
          duration: 0.34,
          filterFreq: 900,
          filterEndFreq: 2200,
          q: 1.2,
          peakGain: 0.028,
        });
      } else if (kind === 'race_shift') {
        // Sequential gearbox shift blip (pitch scaled by extra.mult: <1 downshift, >1 upshift)
        const base = 240 * Math.max(0.75, Math.min(1.45, mult));
        this.playSynthVoice(ac, {
          freq: base * j,
          endFreq: base * (mult >= 1 ? 1.38 : 0.78) * j,
          duration: 0.068,
          type: 'sawtooth',
          peakGain: 0.042,
          filterFreq: 1350,
          filterEndFreq: mult >= 1 ? 1950 : 900,
          q: 1.25,
        });
        this.playFilteredNoise(ac, {
          duration: 0.025,
          filterFreq: 1800,
          filterEndFreq: 1200,
          q: 1.8,
          peakGain: 0.015,
        });
      } else if (kind === 'race_ers') {
        // Electric KERS turbine whine + boost surge
        this.playSynthVoice(ac, {
          freq: 360,
          endFreq: 1240,
          duration: 0.28,
          type: 'sawtooth',
          peakGain: 0.046,
          filterFreq: 1100,
          filterEndFreq: 3100,
          q: 1.5,
        });
        this.playSynthVoice(ac, {
          freq: 620,
          endFreq: 1580,
          startOffset: 0.03,
          duration: 0.24,
          type: 'sine',
          peakGain: 0.036,
          filterFreq: 2600,
          q: 1.1,
        });
        this.playFilteredNoise(ac, {
          duration: 0.22,
          filterFreq: 1200,
          filterEndFreq: 3000,
          q: 1.6,
          peakGain: 0.026,
        });
      } else if (kind === 'race_defend') {
        // Heavy magnetic shield / ERS aero barrier engagement hum
        this.playSynthVoice(ac, {
          freq: 260,
          endFreq: 165,
          duration: 0.19,
          type: 'triangle',
          peakGain: 0.055,
          filterFreq: 1100,
          filterEndFreq: 550,
          q: 1.4,
        });
        this.playSynthVoice(ac, {
          freq: 390,
          endFreq: 330,
          startOffset: 0.04,
          duration: 0.16,
          type: 'sine',
          peakGain: 0.038,
          filterFreq: 1400,
          q: 1.1,
        });
      } else if (kind === 'race_drs') {
        // Active aero wing flap + slipstream air whoosh
        this.playFilteredNoise(ac, {
          duration: 0.16,
          filterFreq: 1100,
          filterEndFreq: 2800,
          q: 2.0,
          peakGain: 0.026,
        });
        this.playSynthVoice(ac, {
          freq: 680,
          endFreq: 960,
          startOffset: 0.02,
          duration: 0.1,
          type: 'sine',
          peakGain: 0.028,
          filterFreq: 2200,
          q: 1.0,
        });
      } else if (kind === 'race_overtake') {
        // Punchy ascending pass cue + air swoosh (position gained!)
        this.playFilteredNoise(ac, {
          duration: 0.12,
          filterFreq: 1600,
          filterEndFreq: 680,
          q: 1.5,
          peakGain: 0.024,
        });
        this.playSynthVoice(ac, {
          freq: 523.25,
          endFreq: 587.33,
          startOffset: 0.01,
          duration: 0.08,
          type: 'triangle',
          peakGain: 0.044,
          filterFreq: 2100,
          q: 1.0,
        });
        this.playSynthVoice(ac, {
          freq: 783.99,
          endFreq: 1046.5,
          startOffset: 0.07,
          duration: 0.13,
          type: 'sine',
          peakGain: 0.044,
          filterFreq: 2600,
          q: 0.9,
        });
      } else if (kind === 'race_pit_queue') {
        // Crisp pit-wall radio confirm blip
        this.playSynthVoice(ac, {
          freq: 740 * j,
          startOffset: 0,
          duration: 0.045,
          type: 'sine',
          peakGain: 0.034,
          filterFreq: 2200,
          q: 1.0,
        });
        this.playSynthVoice(ac, {
          freq: 987.77 * j,
          startOffset: 0.048,
          duration: 0.06,
          type: 'sine',
          peakGain: 0.032,
          filterFreq: 2400,
          q: 0.9,
        });
      } else if (kind === 'race_pit_enter') {
        // Pneumatic wheel-gun bursts ("brrrt-brrrt!") + pit limiter tone
        [0, 0.13].forEach((offset) => {
          this.playSynthVoice(ac, {
            freq: 290,
            endFreq: 215,
            startOffset: offset,
            duration: 0.09,
            type: 'sawtooth',
            peakGain: 0.048,
            filterFreq: 1950,
            filterEndFreq: 1200,
            q: 2.2,
          });
          this.playFilteredNoise(ac, {
            startOffset: offset,
            duration: 0.085,
            filterFreq: 2400,
            filterEndFreq: 1500,
            q: 2.0,
            peakGain: 0.032,
          });
        });
      } else if (kind === 'race_pit_exit') {
        // Green pit-release chirp + throttle surge back onto track
        this.playSynthVoice(ac, {
          freq: 987.77,
          duration: 0.075,
          type: 'sine',
          peakGain: 0.038,
          filterFreq: 2600,
          q: 1.0,
        });
        this.playSynthVoice(ac, {
          freq: 130.81,
          endFreq: 245,
          startOffset: 0.04,
          duration: 0.22,
          type: 'sawtooth',
          peakGain: 0.044,
          filterFreq: 680,
          filterEndFreq: 1850,
          q: 1.2,
        });
      } else if (kind === 'race_puncture') {
        // Tire blowout hiss + rubber thump + urgent cockpit alert
        this.playFilteredNoise(ac, {
          duration: 0.26,
          filterFreq: 3200,
          filterEndFreq: 750,
          q: 1.3,
          peakGain: 0.065,
        });
        this.playSynthVoice(ac, {
          freq: 155,
          endFreq: 48,
          duration: 0.2,
          type: 'sawtooth',
          peakGain: 0.072,
          filterFreq: 420,
          filterEndFreq: 120,
          q: 1.3,
        });
        this.playSynthVoice(ac, {
          freq: 784,
          endFreq: 523,
          startOffset: 0.14,
          duration: 0.11,
          type: 'triangle',
          peakGain: 0.042,
          filterFreq: 1800,
          q: 1.2,
        });
      } else if (kind === 'race_sc') {
        // Safety Car amber double caution strobe
        [0, 0.14].forEach((offset) => {
          this.playSynthVoice(ac, {
            freq: 622.25,
            endFreq: 587.33,
            startOffset: offset,
            duration: 0.1,
            type: 'triangle',
            peakGain: 0.044,
            filterFreq: 1750,
            q: 1.2,
          });
        });
      } else if (kind === 'race_rain') {
        // Soft atmospheric rain shower hiss + wiper sweep (distinct from Battleship splash)
        this.playFilteredNoise(ac, {
          duration: 0.34,
          filterFreq: 2100,
          filterEndFreq: 1250,
          q: 0.9,
          peakGain: 0.032,
        });
        this.playSynthVoice(ac, {
          freq: 330,
          endFreq: 260,
          startOffset: 0.05,
          duration: 0.18,
          type: 'sine',
          peakGain: 0.018,
          filterFreq: 900,
          q: 0.8,
        });
      } else if (kind === 'race_fastest_lap') {
        // Purple-sector telemetry 3-note chime
        [783.99, 987.77, 1318.51].forEach((freq, idx) => {
          this.playSynthVoice(ac, {
            freq,
            startOffset: idx * 0.052,
            duration: 0.16,
            type: 'sine',
            peakGain: 0.04,
            filterFreq: 2800,
            q: 0.9,
          });
        });
      } else if (kind === 'race_finish_podium') {
        // Warm P2 / P3 podium chord (P1 uses 'win', P4 uses 'loss')
        [440.0, 554.37, 659.25].forEach((freq, idx) => {
          this.playSynthVoice(ac, {
            freq,
            startOffset: idx * 0.065,
            duration: 0.28,
            type: 'triangle',
            peakGain: 0.04,
            filterFreq: 2000,
            q: 0.9,
          });
        });
      }
    } catch {
      // Ignore audio failures when autoplay is blocked
    }
  }
}

export const soundFx = new SoundSynth();
