import { prisma } from "./db";
import { getEvent, toDateString } from "./event";
import { parsePlanDetails, parseSettings } from "./validation";
import type { AuthedUser } from "./guard";
import { isE2E } from "./env";

/**
 * Everything the client needs. Never reads the Assignment table.
 * Participant list carries public fields only; food needs are added for organizers only.
 */
export async function buildState(user: AuthedUser) {
  const event = await getEvent();
  const [options, participants, me, tallies, myVoteRow] = await Promise.all([
    prisma.option.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
    prisma.participant.findMany({
      orderBy: { joinedAt: "asc" },
      select: { id: true, displayName: true, team: true, rsvp: true, giftReady: true, dietary: user.isOrganizer, publicKey: user.isOrganizer },
    }),
    prisma.participant.findUnique({
      where: { userId: user.id },
      select: {
        id: true, displayName: true, team: true, wishlist: true, loves: true,
        avoid: true, dietary: true, rsvp: true, giftReady: true, encryptedKey: true,
      },
    }),
    prisma.vote.groupBy({ by: ["optionId"], _count: { _all: true } }),
    prisma.participant
      .findUnique({ where: { userId: user.id }, select: { vote: { select: { optionId: true } } } })
      .then((p) => p?.vote ?? null),
  ]);

  const counts = new Map(tallies.map((t) => [t.optionId, t._count._all]));
  const settings = parseSettings(event.settings);

  return {
    event: {
      title: event.title,
      exchangeDate: toDateString(event.exchangeDate),
      exchangeTime: event.exchangeTime,
      budget: event.budget,
      note: event.note,
      stage: event.stage as "open" | "drawn",
      finalOptionId: event.finalOptionId,
      finalDetails: parsePlanDetails(event.finalDetails),
    },
    options: options.map((o) => ({
      id: o.id, label: o.label, description: o.description, votes: counts.get(o.id) ?? 0,
    })),
    participants: participants.map((p) => ({
      id: p.id,
      displayName: p.displayName,
      team: p.team,
      rsvp: p.rsvp,
      giftReady: event.stage === "drawn" ? p.giftReady : false,
    })),
    e2e: isE2E(),
    me: me ? (({ encryptedKey, ...rest }) => ({ ...rest, hasKey: Boolean(encryptedKey) }))(me) : null,
    myVote: myVoteRow?.optionId ?? null,
    viewer: { isOrganizer: user.isOrganizer },
    admin: user.isOrganizer
      ? {
          settings,
          people: participants.map((p) => ({
            id: p.id, displayName: p.displayName, team: p.team, rsvp: p.rsvp,
            dietary: p.dietary ?? "", publicKey: (p.publicKey ?? null) as JsonWebKey | null, giftReady: event.stage === "drawn" ? p.giftReady : false,
          })),
        }
      : null,
  };
}

export type AppState = Awaited<ReturnType<typeof buildState>>;
