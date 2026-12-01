"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppState } from "@/lib/state";
import { request } from "./client";
import { AppContext } from "./context";
import { Header } from "./Header";
import { MySanta } from "./MySanta";
import { PartyDay } from "./PartyDay";
import { Crew } from "./Crew";
import { Organizer } from "./Organizer";
import { DeviceCode } from "./DeviceCode";

type TabId = "santa" | "party" | "crew" | "organizer";
type Toast = { id: number; message: string; kind: "good" | "bad" };

export function App({ signOutSlot }: { signOutSlot: React.ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [tab, setTab] = useState<TabId>("santa");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [now, setNow] = useState(() => new Date());
  const nextId = useRef(1);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const refresh = useCallback(async () => {
    const res = await request<AppState>("GET", "/api/state");
    if (res.ok) {
      setState(res.data);
      setLoadError("");
      setNow(new Date());
    } else {
      setLoadError(res.error);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const toast = useCallback((message: string, kind: "good" | "bad" = "good") => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  const isOrganizer = state?.viewer.isOrganizer ?? false;
  const tabs: { id: TabId; label: string }[] = [
    { id: "santa", label: "My Santa" },
    { id: "party", label: "Party day" },
    { id: "crew", label: "The crew" },
    ...(isOrganizer ? [{ id: "organizer" as const, label: "Organizer" }] : []),
  ];

  const onKey = (e: React.KeyboardEvent, index: number) => {
    let next = index;
    if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    else return;
    e.preventDefault();
    setTab(tabs[next].id);
    tabRefs.current[tabs[next].id]?.focus();
  };

  return (
    <main className="mx-auto w-full max-w-page px-4 pb-24">
      {state ? (
        <AppContext.Provider value={{ state, now, refresh, toast }}>
          <Header signOutSlot={signOutSlot} />

          <div role="tablist" aria-label="Sections" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {tabs.map((t, i) => (
              <button
                key={t.id} id={`tab-${t.id}`} role="tab" type="button"
                ref={(el) => { tabRefs.current[t.id] = el; }}
                aria-selected={tab === t.id} aria-controls={`panel-${t.id}`} tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)} onKeyDown={(e) => onKey(e, i)}
                className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-xl border px-4 font-semibold ${tab === t.id ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface"}`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} tabIndex={0} className="mt-4 focus:outline-none">
            {tab === "santa" && (<><MySanta /><DeviceCode /></>)}
            {tab === "party" && <PartyDay />}
            {tab === "crew" && <Crew />}
            {tab === "organizer" && isOrganizer && <Organizer />}
          </div>
        </AppContext.Provider>
      ) : loadError ? (
        <div className="card mt-8">
          <h1 className="card-title">We could not load Secret Santa</h1>
          <p className="notice notice-bad mt-3">{loadError}</p>
          <button type="button" className="btn btn-primary mt-3" onClick={() => void refresh()}>Try again</button>
        </div>
      ) : (
        <p className="muted pt-10" role="status">Loading...</p>
      )}

      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <p key={t.id} className={`notice pointer-events-auto max-w-md shadow-lg ${t.kind === "good" ? "notice-good" : "notice-bad"}`} style={{ border: "1px solid var(--line)" }}>
            {t.message}
          </p>
        ))}
      </div>
    </main>
  );
}
