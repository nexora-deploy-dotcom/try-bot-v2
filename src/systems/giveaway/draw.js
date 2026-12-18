/**
 * Giveaway draw: a seeded, reproducible pick.
 *
 * The seed is generated with the platform CSPRNG, and the winner order is derived
 * from that seed alone (SHA-256 in counter mode, rejection-sampled so the modulo
 * never biases the result). Storing the seed, the pool hash and the winners means
 * anyone can replay the draw and check it was not rigged.
 */
import { createHash, randomBytes } from 'node:crypto';

export const newSeed = () => randomBytes(16).toString('hex');

export const hashPool = (pool) =>
  createHash('sha256')
    .update([...pool].map(String).sort().join(','))
    .digest('hex');

/** Fisher-Yates over the pool, every index taken from the seeded hash stream. */
export function pickWinners(seed, pool, count) {
  const arr = [...pool];
  let counter = 0;
  const nextInt = (max) => {
    if (max <= 1) return 0;
    const limit = Math.floor(0x100000000 / max) * max;
    for (;;) {
      const digest = createHash('sha256').update(`${seed}:${counter++}`).digest();
      const value = digest.readUInt32BE(0);
      if (value < limit) return value % max;
    }
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = nextInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, Math.max(0, Math.min(count, arr.length)));
}
