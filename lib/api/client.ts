import type { z } from "zod";

const BASE = process.env.NEXT_PUBLIC_API_URL ?? "";

/** Same-origin calls send the cookie by default; an API on another origin needs it asked for. */
const CREDENTIALS: RequestCredentials = BASE ? "include" : "same-origin";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const FRIENDLY: Record<number, string> = {
  401: "Your session has expired. Sign in again.",
  403: "You don’t have permission to do that.",
  429: "Too many attempts. Wait a minute and try again.",
};

async function readError(res: Response): Promise<ApiError> {
  let detail = "";
  try {
    const body = await res.json();
    detail = typeof body?.error === "string" ? body.error : "";
  } catch {}
  return new ApiError(res.status, detail || FRIENDLY[res.status] || "Something went wrong. Try again.");
}

/**
 * Calls the API and checks the reply against `schema`. If the server answers in a shape the app
 * doesn't expect, this throws a plain error instead of letting bad data reach the screen.
 * The login session is an HttpOnly cookie, so there is no token handling here at all.
 */
export async function api<S extends z.ZodType>(
  path: string,
  schema: S,
  init: Omit<RequestInit, "body"> & { body?: unknown } = {},
): Promise<z.output<S>> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      credentials: CREDENTIALS,
      ...init,
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, "Can’t reach the server. Check your connection.");
  }

  if (!res.ok) {
    const err = await readError(res);
    // A session that ended on any page sends you back to sign in. The /api/auth/ calls handle their own 401s.
    if (res.status === 401 && !path.startsWith("/api/auth/") && typeof window !== "undefined") {
      // Hard navigation on purpose: it also drops all cached data from the old session.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    }
    throw err;
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ApiError(res.status, "The server sent an unreadable response.");
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    // The details are for developers; the person only needs to know what to do next.
    console.error(`Unexpected response shape from ${path}`, parsed.error.issues);
    throw new ApiError(res.status, "The server sent data this app doesn’t understand. Reload the page, and tell us if it keeps happening.");
  }
  return parsed.data;
}

/**
 * Reads GET /api/attendance/live with fetch, which lets us handle reconnects ourselves and read the
 * stream as it arrives. Resolves when the stream ends.
 */
export async function streamAttendance(onEvent: (data: unknown) => void, signal: AbortSignal): Promise<void> {
  const res = await fetch(`${BASE}/api/attendance/live`, { credentials: CREDENTIALS, signal });
  if (!res.ok || !res.body) throw await readError(res);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";
    for (const frame of frames) {
      // Lines starting with ":" are keep-alive comments; only "data:" lines carry an event.
      const line = frame.split("\n").find((l) => l.startsWith("data:"));
      if (!line) continue;
      try {
        onEvent(JSON.parse(line.slice(5).trim()));
      } catch {}
    }
  }
}
