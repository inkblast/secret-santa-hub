import { defineConfig } from "@playwright/test";

const PORT = 3100;
export const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://ink@localhost:5432/secret_santa_test";

const baseEnv = {
  DATABASE_URL: TEST_DB,
  AUTH_SECRET: "e2e-secret",
  AUTH_TRUST_HOST: "true",
  RESEND_API_KEY: "",
  EMAIL_FROM: "Secret Santa <santa@example.test>",
  ALLOWED_EMAIL_DOMAINS: "example.test",
  ORGANIZER_EMAILS: "organizer@example.test",
};
const server = (port: number, extra: Record<string, string>) => ({
  command: `npx next dev -p ${port}`,
  url: `http://localhost:${port}/login`,
  reuseExistingServer: false,
  timeout: 120_000,
  env: { ...baseEnv, NEXT_PUBLIC_SITE_URL: `http://localhost:${port}`, ...extra },
});

// Same flow twice: the default server-side draw, and the end-to-end encrypted draw (phase 5).
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 180_000,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { viewport: { width: 390, height: 844 }, trace: "retain-on-failure" },
  projects: [
    { name: "server-draw", use: { baseURL: "http://localhost:3100" } },
    { name: "e2ee", use: { baseURL: "http://localhost:3101" } },
  ],
  webServer: [
    server(3100, { NEXT_DIST_DIR: ".next-e2e-a" }),
    server(3101, { NEXT_DIST_DIR: ".next-e2e-b", NEXT_PUBLIC_E2E_DRAW: "true" }),
  ],
});
