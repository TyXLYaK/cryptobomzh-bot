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

type EngineInstance = typeof import('./soundFxEngine')['soundFxEngine'];

let engineInstance: EngineInstance | null = null;
let enginePromise: Promise<EngineInstance | null> | null = null;
let pendingMusicEnabled: boolean | null = null;
let pendingSfxVol: number | null = null;
let pendingMusicVol: number | null = null;

function loadEngine(): Promise<EngineInstance | null> {
  if (engineInstance) return Promise.resolve(engineInstance);
  if (!enginePromise) {
    enginePromise = import('./soundFxEngine')
      .then((m) => {
        engineInstance = m.soundFxEngine;
        if (pendingSfxVol !== null) {
          engineInstance.setSfxVolume(pendingSfxVol);
          pendingSfxVol = null;
        }
        if (pendingMusicVol !== null) {
          engineInstance.setMusicVolume(pendingMusicVol);
          pendingMusicVol = null;
        }
        if (pendingMusicEnabled !== null) {
          engineInstance.syncMusic(pendingMusicEnabled);
        }
        return engineInstance;
      })
      .catch(() => {
        enginePromise = null;
        return null;
      });
  }
  return enginePromise;
}

class SoundFxFacade {
  ensureContext(): AudioContext | null {
    if (engineInstance) return engineInstance.ensureContext();
    void loadEngine().then((eng) => eng?.ensureContext());
    return null;
  }

  getSfxVolume(): number {
    if (engineInstance) return engineInstance.getSfxVolume();
    if (pendingSfxVol !== null) return pendingSfxVol;
    return readStoredVolume(SFX_VOL_KEY, 0.85);
  }

  setSfxVolume(vol: number): number {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.85));
    if (engineInstance) return engineInstance.setSfxVolume(clamped);
    pendingSfxVol = clamped;
    try {
      localStorage.setItem(SFX_VOL_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
    void loadEngine();
    return clamped;
  }

  getMusicVolume(): number {
    if (engineInstance) return engineInstance.getMusicVolume();
    if (pendingMusicVol !== null) return pendingMusicVol;
    return readStoredVolume(MUSIC_VOL_KEY, 0.75);
  }

  setMusicVolume(vol: number): number {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.75));
    if (engineInstance) return engineInstance.setMusicVolume(clamped);
    pendingMusicVol = clamped;
    try {
      localStorage.setItem(MUSIC_VOL_KEY, String(clamped));
    } catch {
      // ignore storage errors
    }
    void loadEngine();
    return clamped;
  }

  syncMusic(enabled: boolean) {
    pendingMusicEnabled = enabled;
    if (engineInstance) {
      engineInstance.syncMusic(enabled);
      return;
    }
    if (enabled) {
      void loadEngine();
    }
  }

  play(
    kind: SoundKind,
    enabled: boolean,
    extra: { mult?: number } = {},
    hapticsEnabled = true
  ) {
    if (!enabled && !hapticsEnabled) return;
    if (engineInstance) {
      engineInstance.play(kind, enabled, extra, hapticsEnabled);
      return;
    }
    void loadEngine().then((eng) => {
      eng?.play(kind, enabled, extra, hapticsEnabled);
    });
  }
}

export const soundFx = new SoundFxFacade();
