import type { Config } from "tailwindcss";

const v = (name: string) => `var(--${name})`;

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: v("bg"),
        surface: v("surface"),
        field: v("field"),
        ink: v("ink"),
        muted: v("muted"),
        line: v("line"),
        accent: v("accent"),
        "accent-ink": v("accent-ink"),
        gold: v("gold"),
        good: v("good"),
        "good-bg": v("good-bg"),
        warn: v("warn"),
        "warn-bg": v("warn-bg"),
        bad: v("bad"),
        "bad-bg": v("bad-bg"),
      },
      fontFamily: {
        display: ["Bricolage Grotesque", "ui-rounded", "system-ui", "sans-serif"],
        body: ["Figtree", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
      },
      borderRadius: { card: "14px" },
      maxWidth: { page: "880px" },
    },
  },
  plugins: [],
};
export default config;
