import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, clearedSessionCookie, verifyToken } from "./lib/auth";

/**
 * Runs before every page and API request (this file replaced middleware.ts, which Next 16 renamed).
 * It does three jobs:
 *  1. blocks cross-site writes to the API (a CSRF defence on top of the SameSite cookie),
 *  2. verifies the login token, from the session cookie or an `Authorization: Bearer` header,
 *     and passes who is calling to the routes as trusted headers,
 *  3. sends signed-out visitors to /login and signed-in ones away from it.
 */

/** API routes that work without a login. */
const PUBLIC_API = new Set(["/api/auth/login", "/api/auth/register", "/api/auth/logout", "/api/health"]);
/** Pages for people who are not signed in yet. */
const AUTH_PAGES = new Set(["/login", "/register"]);
const READ_ONLY = new Set(["GET", "HEAD", "OPTIONS"]);

const reject = (status: number, error: string, clearCookie = false) => {
  const res = NextResponse.json({ error }, { status });
  if (clearCookie) res.cookies.set(clearedSessionCookie());
  return res;
};

function tokenFrom(req: NextRequest): string | null {
  const cookie = req.cookies.get(SESSION_COOKIE)?.value;
  if (cookie) return cookie;
  const header = req.headers.get("authorization");
  const [scheme, value] = header?.split(" ") ?? [];
  return scheme?.toLowerCase() === "bearer" && value ? value : null;
}

/** True when a browser says the request came from a different site than the one being called. */
function isCrossSite(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false; // not a browser form or fetch (curl, server to server): nothing to forge
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host !== host;
  } catch {
    return true;
  }
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isApi = pathname.startsWith("/api/");

  if (isApi && !READ_ONLY.has(req.method) && isCrossSite(req)) {
    return reject(403, "Cross-site request blocked");
  }
  if (isApi && PUBLIC_API.has(pathname)) return NextResponse.next();

  const token = tokenFrom(req);
  let who: Awaited<ReturnType<typeof verifyToken>> | null = null;
  if (token) {
    try {
      who = await verifyToken(token);
    } catch {
      who = null;
    }
  }

  if (isApi) {
    if (!token) return reject(401, "No token provided");
    if (!who) return reject(401, "Invalid token", true);
    // Set after verifying, so a client can never smuggle in its own x-user-* headers.
    const headers = new Headers(req.headers);
    headers.set("x-user-id", who.userId);
    headers.set("x-user-role", who.role);
    headers.set("x-company-id", who.companyId);
    return NextResponse.next({ request: { headers } });
  }

  if (AUTH_PAGES.has(pathname)) {
    return who ? NextResponse.redirect(new URL("/today", req.url)) : NextResponse.next();
  }
  if (!who) {
    const res = NextResponse.redirect(new URL("/login", req.url));
    if (token) res.cookies.set(clearedSessionCookie()); // an expired or forged cookie is dropped
    return res;
  }
  return NextResponse.next();
}

export const config = {
  // Everything except Next's own files and static assets.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)"],
};
