import { expect, test, type Browser, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { TEST_DB } from "../../playwright.config";

const prisma = new PrismaClient({ datasources: { db: { url: TEST_DB } } });

const ORGANIZER_CODE = "e2e-organizer-code";
const people = [{ name: "Ada" }, { name: "Ben" }, { name: "Cleo" }, { name: "Olu" }]; // Olu is the organizer, who also takes part

async function signInWithCode(page: Page, code: string) {
  await page.goto("/login");
  await page.getByLabel("Your sign-in code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("tablist", { name: "Sections" })).toBeVisible();
}

async function newPage(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  return context.newPage();
}

test.beforeAll(async () => {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "Assignment","Vote","Participant","Session","User","Option","Event","RateLimit" RESTART IDENTITY CASCADE',
  );
});
test.afterAll(async () => { await prisma.$disconnect(); });

test("sign in, join, vote, draw, unwrap, reset", async ({ browser }, testInfo) => {
  const e2ee = testInfo.project.name === "e2ee"; // encrypted draw: passphrases at join and unwrap
  const passOf = (name: string) => `santa-${name}-passphrase`;
  // A wrong code is rejected with a clear message.
  const stranger = await newPage(browser);
  await stranger.goto("/login");
  await stranger.getByLabel("Your sign-in code").fill("WRONG-CODE1");
  await stranger.getByRole("button", { name: "Sign in" }).click();
  await expect(stranger.getByText("That code did not work")).toBeVisible();
  await stranger.close();

  // The organizer signs in with the code from the environment and creates a personal code per person.
  const org = await newPage(browser);
  await signInWithCode(org, ORGANIZER_CODE);
  await org.getByRole("tab", { name: "Organizer" }).click();
  await org.getByLabel("Names, one per line").fill("Ada\nBen\nCleo");
  await org.getByRole("button", { name: "Create sign-in codes" }).click();
  const codes: Record<string, string> = {};
  for (const name of ["Ada", "Ben", "Cleo"]) {
    codes[name] = (await org.locator(`[data-code-for="${name}"] code`).innerText()).trim();
  }

  const pages: Page[] = [];
  for (const name of ["Ada", "Ben", "Cleo"]) {
    const page = await newPage(browser);
    await signInWithCode(page, codes[name]);
    pages.push(page);
  }
  pages.push(org);

  // A personal code works once: reusing Ada's code in a fresh browser fails.
  const reuse = await newPage(browser);
  await reuse.goto("/login");
  await reuse.getByLabel("Your sign-in code").fill(codes.Ada);
  await reuse.getByRole("button", { name: "Sign in" }).click();
  await expect(reuse.getByText("That code did not work")).toBeVisible();
  await reuse.close();

  // Join.
  for (const [i, p] of people.entries()) {
    const page = pages[i];
    await page.getByRole("tab", { name: "My Santa" }).click();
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

