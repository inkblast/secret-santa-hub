"use client";

import { countdown, currentStep, STEP_LABELS } from "@/lib/dates";
import { useApp } from "./context";

export function Header({ signOutSlot }: { signOutSlot: React.ReactNode }) {
  const { state, now } = useApp();
  const { event } = state;
  const cd = countdown(event.exchangeDate, now);
  const step = currentStep(event.stage, event.exchangeDate, now);

  return (
    <header className="pt-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="muted font-semibold uppercase tracking-wide">Secret Santa</p>
          <h1 className="font-display text-2xl font-extrabold sm:text-3xl [overflow-wrap:anywhere]">{event.title}</h1>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <div className="gift-tag" role="img" aria-label={`Countdown: ${cd.big} ${cd.small}`}>
            <div className="big">{cd.big}</div>
            <div className="small">{cd.small}</div>
          </div>
          {signOutSlot}
        </div>
      </div>

      <ol className="mt-4 grid grid-cols-4 gap-1.5" aria-label="Progress">
        {STEP_LABELS.map((label, i) => {
          const n = i + 1;
          const done = n < step;
          const current = n === step;
          return (
            <li
              key={label}
              aria-current={current ? "step" : undefined}
              className={`rounded-lg border px-1 py-2 text-center text-xs font-semibold sm:text-sm ${
                current ? "border-accent bg-accent text-accent-ink" : done ? "border-good bg-good-bg text-good" : "border-line bg-surface text-muted"
              }`}
            >
              <span className="block text-[0.7rem] opacity-80">{done ? "Done" : `Step ${n}`}</span>
              {label}
            </li>
          );
        })}
      </ol>
    </header>
  );
}
