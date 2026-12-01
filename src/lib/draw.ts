/** Uniform integer in [0, max) from the Web Crypto RNG (rejection sampling, no modulo bias). Runs in Node and browsers. */
function randomInt(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  do globalThis.crypto.getRandomValues(buf);
  while (buf[0] >= limit);
  return buf[0] % max;
}

export type DrawPerson = { id: string; team?: string | null };

export type DrawConstraints = {
  /** Pairs that must not be matched in either direction (for example couples). */
  excludedPairs?: [string, string][];
  /** Do not match two people who entered the same (non-empty) team. */
  avoidSameTeam?: boolean;
};

export type Pairing = { giver: string; receiver: string };

export class DrawError extends Error {
  constructor(
    public code: "too_few" | "impossible",
    message: string,
  ) {
    super(message);
    this.name = "DrawError";
  }
}

export const MIN_PARTICIPANTS = 3;
export const MAX_ATTEMPTS = 1000;

/** Fisher-Yates shuffle driven by crypto.getRandomValues. Returns a new array. */
export function secureShuffle<T>(items: readonly T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1); // 0..i inclusive
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const teamKey = (t: string | null | undefined) => (t ?? "").trim().toLowerCase();
const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * Draw a single ring: shuffle everyone, each person gives to the next, the last gives to the first.
 *
 * Guarantees for n >= 3: nobody draws themselves, everyone gives once and receives once, and there
 * are no two-person swaps. With constraints we re-shuffle (up to `maxAttempts` times) until every
 * edge of the ring is allowed, so the result is still a single cycle. A single cycle is stricter
 * than a plain derangement, so a few feasible constraint sets may fail even though some derangement
 * exists; the failure message tells the organizer to loosen the rules.
 */
export function drawRing(
  people: readonly DrawPerson[],
  constraints: DrawConstraints = {},
  maxAttempts = MAX_ATTEMPTS,
): Pairing[] {
  if (people.length < MIN_PARTICIPANTS) {
    throw new DrawError("too_few", `At least ${MIN_PARTICIPANTS} people need to join before you can draw.`);
  }

  const ids = new Set(people.map((p) => p.id));
  const teamOf = new Map(people.map((p) => [p.id, teamKey(p.team)]));
  const forbidden = new Set<string>();
  for (const [a, b] of constraints.excludedPairs ?? []) {
    if (ids.has(a) && ids.has(b) && a !== b) forbidden.add(pairKey(a, b));
  }
  const constrained = forbidden.size > 0 || Boolean(constraints.avoidSameTeam);

  const edgeOk = (a: string, b: string) => {
    if (forbidden.has(pairKey(a, b))) return false;
    if (constraints.avoidSameTeam) {
      const ta = teamOf.get(a);
      if (ta && ta === teamOf.get(b)) return false;
    }
    return true;
  };

  const attempts = constrained ? maxAttempts : 1;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const order = secureShuffle(people.map((p) => p.id));
    let ok = true;
    for (let i = 0; i < order.length && ok; i++) {
      if (!edgeOk(order[i], order[(i + 1) % order.length])) ok = false;
    }
    if (ok) return order.map((giver, i) => ({ giver, receiver: order[(i + 1) % order.length] }));
  }

  throw new DrawError(
    "impossible",
    `No valid draw found after ${attempts} tries with the current rules. Remove some excluded pairs or switch off "avoid same team", then try again.`,
  );
}
