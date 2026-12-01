import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function json(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Same-origin check for mutating requests (defence in depth on top of SameSite cookies). */
export function assertSameOrigin(req: Request): void {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const origin = req.headers.get("origin");
  if (origin) {
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new HttpError(403, "Request blocked. Reload the page and try again.");
    }
    const siteHost = (() => {
      try {
        return process.env.NEXT_PUBLIC_SITE_URL ? new URL(process.env.NEXT_PUBLIC_SITE_URL).host : null;
      } catch {
        return null;
      }
    })();
    if (originHost === host || (siteHost && originHost === siteHost)) return;
    throw new HttpError(403, "Request blocked. Reload the page and try again.");
  }
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite === "same-origin" || fetchSite === "none") return;
  throw new HttpError(403, "Request blocked. Reload the page and try again.");
}

export async function readBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "That request was not valid. Reload the page and try again.");
  }
  return schema.parse(raw);
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/**
 * Wraps a route handler: origin check on mutating methods, uniform error JSON.
 * Deliberately logs nothing about the request or the error detail, so draw and giftee
 * traffic never lands in server logs.
 */
export function api<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) assertSameOrigin(req);
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      if (err instanceof ZodError) {
        const first = err.issues[0];
        return json({ error: first?.message ?? "Check the form and try again." }, 400);
      }
      return json({ error: "Something went wrong on our side. Try again in a moment." }, 500);
    }
  };
}
