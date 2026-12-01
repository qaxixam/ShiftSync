import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import type { z } from "zod";

/** One shape for every error the API sends: { error: "plain sentence" }. */
export const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export type Parsed<S extends z.ZodType> = { ok: true; data: z.output<S> } | { ok: false; res: NextResponse };

/** Reads the JSON body and checks it. On failure `res` is a ready 400 that names what is wrong. */
export async function readBody<S extends z.ZodType>(req: Request, schema: S): Promise<Parsed<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, res: fail(400, "The request body must be valid JSON") };
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const message = result.error.issues
      .map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message))
      .join("; ");
    return { ok: false, res: fail(400, message) };
  }
  return { ok: true, data: result.data };
}

export interface AuthInfo {
  userId: string;
  role: "admin" | "manager" | "employee";
  companyId: string;
}

/**
 * Who is calling. proxy.ts verifies the token and writes these headers, overwriting anything the client sent,
 * so by the time a route runs they can be trusted. Returns null if a route is somehow reached without them.
 */
export function getAuth(req: Request): AuthInfo | null {
  const userId = req.headers.get("x-user-id");
  const role = req.headers.get("x-user-role");
  const companyId = req.headers.get("x-company-id");
  if (!userId || !companyId || (role !== "admin" && role !== "manager" && role !== "employee")) return null;
  return { userId, role, companyId };
}

/** Wraps a route so an unexpected error becomes a logged 500 with the standard body, never a blank response. */
export function route<A extends unknown[]>(
  name: string,
  fn: (...args: A) => Promise<NextResponse | Response>,
): (...args: A) => Promise<NextResponse | Response> {
  return async (...args: A) => {
    try {
      return await fn(...args);
    } catch (err) {
      // Next.js signals some things by throwing (for example "this route reads the request, so it cannot be
      // built ahead of time"). Those must reach Next untouched, not be turned into a 500 and logged as a failure.
      unstable_rethrow(err);
      console.error(`[api] ${name} failed:`, err);
      return fail(500, "Something went wrong");
    }
  };
}

/**
 * For work that should not undo a finished write if it fails (clearing a cache, queueing a notification,
 * broadcasting a live event). The failure is logged and the request still succeeds.
 */
export async function bestEffort(what: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    console.error(`[api] ${what} failed (ignored):`, err);
  }
}

/** Redis key for a company's cached shift list. Every route that changes shifts clears it. */
export const shiftsCacheKey = (companyId: string) => `shifts:${companyId}`;

/** Best-effort client address for rate limiting. Behind a proxy the first x-forwarded-for entry is the visitor. */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}
