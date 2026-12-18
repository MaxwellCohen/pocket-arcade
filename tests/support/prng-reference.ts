// Reference pseudo-random generators, written from the published algorithms
// rather than from production. All arithmetic stays in unsigned 32-bit words,
// and the multiply is built from 16-bit halves, so the references share
// neither `Math.imul` nor production's signed-int tricks.

export const TWO_32 = 4294967296;

/** a·b mod 2^32 for unsigned 32-bit a and b. */
export function mulU32(a: number, b: number): number {
  // a·b mod 2^32 = (a_lo·b + a_hi·b_lo·2^16) mod 2^32; both terms stay below 2^49.
  return ((a & 0xffff) * b + (a >>> 16) * (b & 0xffff) * 65536) % TWO_32;
}

/** The integer `seed` reduced modulo 2^32 into an unsigned 32-bit word. */
export function wordOf(seed: number): number {
  return ((seed % TWO_32) + TWO_32) % TWO_32;
}

/**
 * FNV-1a-32 (offset basis 2166136261, prime 16777619) folded over the seed's
 * Unicode code points, or over its UTF-16 code units when asked.
 */
export function fnv1a32(seed: string, unit: "code point" | "code unit" = "code point"): number {
  let hash = 2166136261;
  const symbols = unit === "code point" ? Array.from(seed) : seed.split("");
  for (const symbol of symbols) {
    const value = unit === "code point" ? symbol.codePointAt(0)! : symbol.charCodeAt(0);
    hash = mulU32((hash ^ value) >>> 0, 16777619);
  }
  return hash;
}

/**
 * The first `count` draws of mulberry32 (Tommy Ettinger's constants
 * 0x6D2B79F5, 15, 7, 61, 14) from the unsigned 32-bit `state`, each in [0, 1).
 */
export function mulberry32Draws(state: number, count: number): number[] {
  const draws: number[] = [];
  let a = state >>> 0;
  for (let i = 0; i < count; i++) {
    a = (a + 0x6d2b79f5) % TWO_32;
    let t = mulU32((a ^ (a >>> 15)) >>> 0, (a | 1) >>> 0);
    t = (((t + mulU32((t ^ (t >>> 7)) >>> 0, (t | 61) >>> 0)) % TWO_32) ^ t) >>> 0;
    draws.push(((t ^ (t >>> 14)) >>> 0) / TWO_32);
  }
  return draws;
}

export interface TwoSeedHistory<Seed> {
  seedA: Seed;
  seedB: Seed;
  samples: number;
}

/**
 * Interleaves draws from two generators made from seedA and one made from
 * seedB, so a generator that shares state between instances, or reads
 * anything but its own seed, drifts from the reference. Observes `seqA1`,
 * `seqB`, `seqA2`, and `error`.
 */
export function drawInterleaved<Seed>(
  plan: TwoSeedHistory<Seed>,
  make: (seed: Seed) => () => number,
  observe: (checkpoint: string, value: unknown) => void,
) {
  try {
    const genA1 = make(plan.seedA);
    const genB = make(plan.seedB);
    const genA2 = make(plan.seedA);
    const seqA1: number[] = [];
    const seqA2: number[] = [];
    const seqB: number[] = [];
    for (let i = 0; i < plan.samples; i++) {
      seqA1.push(genA1());
      seqB.push(genB());
      seqA2.push(genA2());
    }
    observe("seqA1", seqA1);
    observe("seqB", seqB);
    observe("seqA2", seqA2);
    observe("error", null);
  } catch (err) {
    observe("error", err instanceof Error ? err.message : String(err));
  }
}
