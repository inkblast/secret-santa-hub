import { beforeEach, describe, expect, it } from "vitest";
import { rateLimit } from "@/lib/rate-limit";
import { prisma } from "@/lib/db";

beforeEach(async () => { await prisma.rateLimit.deleteMany(); });

describe("rateLimit", () => {
  it("allows up to the limit, then blocks with a retry time", async () => {
    for (let i = 0; i < 5; i++) expect((await rateLimit("signin:email:a@example.test", 5, 3600)).ok).toBe(true);
    const sixth = await rateLimit("signin:email:a@example.test", 5, 3600);
    expect(sixth.ok).toBe(false);
    expect(sixth.retryAfterSec).toBeGreaterThan(3500);
  });
  it("keeps keys independent and resets after the window", async () => {
    for (let i = 0; i < 6; i++) await rateLimit("k1", 5, 3600);
    expect((await rateLimit("k2", 5, 3600)).ok).toBe(true);
    await prisma.rateLimit.update({ where: { key: "k1" }, data: { resetAt: new Date(Date.now() - 1000) } });
    expect((await rateLimit("k1", 5, 3600)).ok).toBe(true);
  });
});
