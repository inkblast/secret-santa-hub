import { describe, expect, it } from "vitest";
import { DrawError, drawRing, secureShuffle } from "@/lib/draw";

const people = (n: number, teams?: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, team: teams ? teams(i) : "" }));

function assertValidRing(ids: string[], pairs: { giver: string; receiver: string }[]) {
  expect(pairs).toHaveLength(ids.length);
  const give = new Map(pairs.map((p) => [p.giver, p.receiver]));
  expect(new Set(pairs.map((p) => p.giver)).size).toBe(ids.length);
  expect(new Set(pairs.map((p) => p.receiver)).size).toBe(ids.length);
  for (const id of ids) {
    const r = give.get(id)!;
    expect(r).not.toBe(id); // nobody draws themselves
    expect(give.get(r)).not.toBe(id); // no mutual pair (n >= 3)
  }
  // single cycle
  let cur = ids[0];
  const seen = new Set<string>();
  while (!seen.has(cur)) { seen.add(cur); cur = give.get(cur)!; }
  expect(seen.size).toBe(ids.length);
}

describe("drawRing", () => {
  for (const n of [3, 4, 7, 25]) {
    it(`makes a single valid ring for n=${n} across 200 runs`, () => {
      const ps = people(n);
      for (let run = 0; run < 200; run++) assertValidRing(ps.map((p) => p.id), drawRing(ps));
    });
  }

  it("refuses fewer than 3 people", () => {
    for (const n of [0, 1, 2]) {
      expect(() => drawRing(people(n))).toThrowError(DrawError);
      expect(() => drawRing(people(n))).toThrow(/At least 3/);
    }
  });

  it("respects excluded pairs in both directions", () => {
    const ps = people(6);
    const excluded: [string, string][] = [["p0", "p1"], ["p2", "p3"]];
    for (let run = 0; run < 200; run++) {
      const pairs = drawRing(ps, { excludedPairs: excluded });
      assertValidRing(ps.map((p) => p.id), pairs);
      for (const { giver, receiver } of pairs) {
        for (const [a, b] of excluded) {
          expect(giver === a && receiver === b).toBe(false);
          expect(giver === b && receiver === a).toBe(false);
        }
      }
    }
  });

  it("avoids the same team when asked", () => {
    const ps = people(8, (i) => (i % 2 === 0 ? "Ops" : "Design"));
    for (let run = 0; run < 100; run++) {
      const pairs = drawRing(ps, { avoidSameTeam: true });
      const team = new Map(ps.map((p) => [p.id, p.team]));
      for (const { giver, receiver } of pairs) expect(team.get(giver)).not.toBe(team.get(receiver));
    }
  });

  it("ignores empty teams when avoiding same team", () => {
    expect(() => drawRing(people(4), { avoidSameTeam: true })).not.toThrow();
  });

  it("fails with a clear message when the rules cannot be met", () => {
    const ps = people(4, () => "Ops");
    try {
      drawRing(ps, { avoidSameTeam: true }, 50);
      throw new Error("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(DrawError);
      expect((e as DrawError).code).toBe("impossible");
      expect((e as Error).message).toMatch(/Remove some excluded pairs/);
      expect((e as Error).message).not.toMatch(/p\d/); // never names anyone
    }
  });
});

describe("secureShuffle", () => {
  it("keeps every element and does not mutate the input", () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = secureShuffle(input);
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("produces every permutation of 3 items over many runs", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 600; i++) seen.add(secureShuffle(["a", "b", "c"]).join(""));
    expect(seen.size).toBe(6);
  });
});
