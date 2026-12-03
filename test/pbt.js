// A tiny seeded property-based testing harness (zero dependencies).
// Usage: forAll(gen.record({ x: gen.float(0, 1) }), ({ x }) => { assert(...) })
// On failure it shrinks the input and throws with the seed so the run can be replayed:
//   PBT_SEED=1234 node --test

/** @typedef {() => number} Rng */
/**
 * @template T
 * @typedef {{ sample: (rng: Rng) => T, shrink: (value: T) => T[] }} Gen
 */

/** @param {number} seed @returns {Rng} */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const gen = {
  /** @param {number} lo @param {number} hi @returns {Gen<number>} */
  int(lo, hi) {
    return {
      sample: (rng) => lo + Math.floor(rng() * (hi - lo + 1)),
      shrink: (v) => (v === lo ? [] : [lo, Math.floor((v + lo) / 2), v - 1].filter((x, i, a) => x >= lo && x < v && a.indexOf(x) === i)),
    };
  },
  /** @param {number} lo @param {number} hi @returns {Gen<number>} */
  float(lo, hi) {
    return {
      sample: (rng) => lo + rng() * (hi - lo),
      shrink: (v) => {
        const out = [];
        const r = Math.round(v);
        if (r !== v && r >= lo && r <= hi) out.push(r);
        const mid = (v + lo) / 2;
        if (Math.abs(mid - v) > 1e-6) out.push(mid);
        return out;
      },
    };
  },
  /**
   * @template {Record<string, any>} T
   * @param {{ [K in keyof T]: Gen<T[K]> }} shape
   * @returns {Gen<T>}
   */
  record(shape) {
    const keys = /** @type {(keyof T)[]} */ (Object.keys(shape));
    return {
      sample: (rng) => /** @type {T} */ (Object.fromEntries(keys.map((k) => [k, shape[k].sample(rng)]))),
      shrink: (v) => keys.flatMap((k) => shape[k].shrink(v[k]).map((s) => ({ ...v, [k]: s }))),
    };
  },
};

/**
 * Run a property. Throws with the seed and the smallest failing input.
 * @template T
 * @param {Gen<T>} g
 * @param {(value: T) => void | boolean} prop
 * @param {{ runs?: number, seed?: number }} [opts]
 */
export function forAll(g, prop, opts = {}) {
  const seed = opts.seed ?? (Number(process.env.PBT_SEED) || Date.now() % 1e9);
  const runs = opts.runs ?? 200;
  const rng = mulberry32(seed);
  const fails = (/** @type {T} */ v) => {
    try {
      return prop(v) === false;
    } catch {
      return true;
    }
  };
  for (let i = 0; i < runs; i++) {
    let value = g.sample(rng);
    if (!fails(value)) continue;
    // Greedy shrink.
    for (let steps = 0; steps < 200; steps++) {
      const smaller = g.shrink(value).find(fails);
      if (smaller === undefined) break;
      value = smaller;
    }
    let reason = '';
    try {
      prop(value);
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    }
    throw new Error(`Property failed (seed ${seed}, run ${i}).\nSmallest input: ${JSON.stringify(value)}\n${reason}`);
  }
}
