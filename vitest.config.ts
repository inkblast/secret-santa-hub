import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    fileParallelism: false,
    globalSetup: ["tests/unit/global-setup.ts"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://ink@localhost:5432/secret_santa_test",
      ALLOWED_EMAIL_DOMAINS: "example.test",
      ORGANIZER_EMAILS: "organizer@example.test",
      NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
      AUTH_SECRET: "test-secret",
    },
  },
});
