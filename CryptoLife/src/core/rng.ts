export interface Rng {
  next(): number;
}

export const defaultRng: Rng = { next: () => Math.random() };

export function createSeededRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

export interface CounterRng extends Rng {
  /** Position of the next draw; store it back into the state after use. */
  cursor(): number;
}

/**
 * Stateless-by-position RNG: draw N depends only on (seed, N). The game stores
 * `rngSeed` + `rngCounter`, so any command can be replayed on a server from
 * the seed and the counter logged with it.
 */
export function createCounterRng(seed: number, counter: number): CounterRng {
  let n = counter >>> 0;
  const base = seed >>> 0;
  return {
    next() {
      let t = (base + Math.imul(n, 0x6d2b79f5) + 0x9e3779b9) >>> 0;
      n = (n + 1) >>> 0;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    cursor: () => n,
  };
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 4294967296) >>> 0;
}

export function pickIndex(rng: Rng, length: number): number {
  return Math.min(length - 1, Math.floor(rng.next() * length));
}
