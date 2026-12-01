import { expect, test, type Browser, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { TEST_DB } from "../../playwright.config";

const prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });
const MAIL_DIR = path.join(process.cwd(), ".dev-mail");

const people = [
  { name: "Ada", email: "ada@example.test" },
  { name: "Ben", email: "ben@example.test" },
  { name: "Cleo", email: "cleo@example.test" },
  { name: "Olu", email: "organizer@example.test" }, // the organizer also takes part
];

async function signIn(page: Page, email: string) {
  await rm(path.join(MAIL_DIR, `${email}.txt`), { force: true });
  await page.goto("/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Check" })).toBeVisible();
  let link = "";
  await expect(async () => {
    link = (await readFile(path.join(MAIL_DIR, `${email}.txt`), "utf8")).trim();
    expect(link).toContain("/api/auth/callback/resend");
  }).toPass({ timeout: 15_000 });
  await page.goto(link);
  await expect(page.getByRole("tablist", { name: "Sections" })).toBeVisible();
}

async function newUser(browser: Browser, email: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await signIn(page, email);
  return page;
}

test.beforeAll(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "Assignment","Vote","Participant","Session","Account","VerificationToken","User","Option","Event","RateLimit" RESTART IDENTITY CASCADE',
  );
});
test.afterAll(async () => { await prisma.$disconnect(); });

test("sign in, join, vote, draw, unwrap, reset", async ({ browser }, testInfo) => {
  const e2ee = testInfo.project.name === "e2ee"; // encrypted draw: passphrases at join and unwrap
  const passOf = (name: string) => `santa-${name}-passphrase`;
  // Sign-in rejects an address outside the allowed domains with a clear message.
  const stranger = await browser.newPage();
  await stranger.goto("/login");
  await stranger.getByLabel("Work email").fill("someone@elsewhere.test");
  await stranger.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(stranger.getByText("not on this event's allowed list")).toBeVisible();
  await stranger.close();

  const pages: Page[] = [];
  for (const p of people) pages.push(await newUser(browser, p.email));

  // Join.
  for (const [i, p] of people.entries()) {
    const page = pages[i];
    await page.getByLabel("Display name").fill(p.name);
    await page.getByLabel("Wishlist").fill(`${p.name} would like tea`);
    if (e2ee) {
      await page.getByLabel("Choose a passphrase").fill(passOf(p.name));
      await page.getByLabel("Repeat the passphrase").fill(passOf(p.name));
    }
    await page.getByRole("button", { name: "Join the exchange" }).click();
    await expect(page.getByRole("heading", { name: "You are in" })).toBeVisible();
  }

  // Vote.
  for (const page of pages) {
    await page.getByRole("tab", { name: "Party day" }).click();
    await page.getByRole("button", { name: /High tea party/ }).click();
    await expect(page.getByText("Your vote", { exact: true })).toBeVisible();
  }

  // Crew shows everyone.
  await pages[0].getByRole("tab", { name: "The crew" }).click();
  for (const p of people) await expect(pages[0].getByText(p.name, { exact: true })).toBeVisible();

  // Non-organizers do not get the Organizer tab.
  await expect(pages[0].getByRole("tab", { name: "Organizer" })).toHaveCount(0);

  // Organizer draws with a two-step confirm.
  const org = pages[3];
  await org.getByRole("tab", { name: "Organizer" }).click();
  await expect(org.getByText("4 signed up. 4 votes cast.")).toBeVisible();
  await org.getByRole("button", { name: "Run the draw" }).click();
  await org.getByRole("button", { name: "Draw now, closes sign-up" }).click();
  await expect(org.getByText("4 signed up. 0 of 4 gifts ready.")).toBeVisible();

  // Each person unwraps a giftee that is not themselves, and all giftees differ.
  const giftees: string[] = [];
  for (const [i, p] of people.entries()) {
    const page = pages[i];
    await page.reload();
    await page.getByRole("tab", { name: "My Santa" }).click();
    await expect(page.getByRole("heading", { name: "Your giftee is wrapped up" })).toBeVisible();
    if (e2ee) {
      // A wrong passphrase does not unwrap anything.
      await page.getByLabel("Your passphrase").fill("definitely-wrong");
      await page.getByRole("button", { name: "Unwrap my giftee" }).click();
      await expect(page.getByText("did not unlock your giftee")).toBeVisible();
      await expect(page.locator("#giftee-h")).toHaveCount(0);
      await page.getByLabel("Your passphrase").fill(passOf(p.name));
    }
    await page.getByRole("button", { name: "Unwrap my giftee" }).click();
    const heading = page.locator("#giftee-h");
    await expect(heading).toBeVisible();
    const name = (await heading.innerText()).trim();
    expect(name).not.toBe(p.name);
    giftees.push(name);
    // Hide removes the giftee from the screen.
    await page.getByRole("button", { name: "Hide my giftee" }).click();
    await expect(page.locator("#giftee-h")).toHaveCount(0);
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  }
  expect(new Set(giftees).size).toBe(people.length);

  // Gift-ready pill appears in the crew list.
  await pages[0].getByRole("switch", { name: /My gift is wrapped and ready/ }).click();
  await pages[1].getByRole("tab", { name: "The crew" }).click();
  await pages[1].reload();
  await pages[1].getByRole("tab", { name: "The crew" }).click();
  await expect(pages[1].getByText("Gift ready")).toBeVisible();

  // Organizer reset sends everyone back to waiting.
  await org.getByRole("tab", { name: "Organizer" }).click();
  await org.getByRole("button", { name: "Reset the draw" }).click();
  await org.getByRole("button", { name: "Yes, reset the draw" }).click();
  await expect(org.getByText("4 signed up.")).toBeVisible();
  for (const page of pages) {
    await page.reload();
    await page.getByRole("tab", { name: "My Santa" }).click();
    await expect(page.getByRole("heading", { name: "You are in" })).toBeVisible();
  }
  expect(await prisma.assignment.count()).toBe(0);
});

