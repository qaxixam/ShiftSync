import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "shiftsync_token";
export const SESSION_SECONDS = 7 * 24 * 60 * 60;

interface TokenPayload {
  userId: string;
  role: "admin" | "manager" | "employee";
  companyId: string;
}

function secret() {
  const s = process.env.JWT_SECRET;
  // Without this check an unset secret would silently sign tokens with the text "undefined".
  if (!s) throw new Error("JWT_SECRET is not set");
  return new TextEncoder().encode(s);
}

export async function signToken(payload: TokenPayload): Promise<string> {
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_SECONDS}s`)
    .sign(secret());
}

/** Verifies signature and expiry, and that the payload really has the three fields the API relies on. */
export async function verifyToken(token: string): Promise<TokenPayload> {
  const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
  const { userId, role, companyId } = payload as Partial<TokenPayload>;
  if (
    typeof userId !== "string" ||
    typeof companyId !== "string" ||
    (role !== "admin" && role !== "manager" && role !== "employee")
  ) {
    throw new Error("Token payload is missing fields");
  }
  return { userId, role, companyId };
}

/** Cookie attributes for the session. HttpOnly keeps the token out of reach of page scripts. */
export const sessionCookie = (token: string) => ({
  name: SESSION_COOKIE,
  value: token,
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: SESSION_SECONDS,
});

export const clearedSessionCookie = () => ({ ...sessionCookie(""), maxAge: 0 });
