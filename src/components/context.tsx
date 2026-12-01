"use client";

import { createContext, useContext } from "react";
import type { AppState } from "@/lib/state";

export type Ctx = {
  state: AppState;
  now: Date;
  refresh: () => Promise<void>;
  toast: (message: string, kind?: "good" | "bad") => void;
};

export const AppContext = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp outside provider");
  return ctx;
}
