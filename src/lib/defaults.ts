export const EVENT_ID = "event";

export const DEFAULT_EVENT = {
  id: EVENT_ID,
  title: "Secret Santa",
  exchangeDate: new Date(Date.UTC(2026, 11, 18)), // Fri 18 Dec 2026
  exchangeTime: "15:00",
  budget: "LKR 3,000",
  note: "",
  stage: "open",
} as const;

export const DEFAULT_OPTIONS = [
  { label: "High tea party", description: "A relaxed afternoon tea together.", sortOrder: 0 },
  { label: "Day out", description: "A day out somewhere fun.", sortOrder: 1 },
] as const;
