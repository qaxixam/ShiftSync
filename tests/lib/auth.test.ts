import { describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import { signToken, verifyToken, sessionCookie, clearedSessionCookie, SESSION_COOKIE } from "@/lib/auth";

const me = { userId: "u1", role: "employee" as const, companyId: "c1" };
const secret = (s: string) => new TextEncoder().encode(s);
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

describe("session tokens", () => {
  it("round-trips the three fields the API relies on", async () => {
    expect(await verifyToken(await signToken(me))).toEqual(me);
  });

  it("rejects a token signed with a different secret", async () => {
    const forged = await new SignJWT(me).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(secret("some-other-secret-some-other-secret"));
    await expect(verifyToken(forged)).rejects.toThrow();
  });

  it("rejects an expired token", async () => {
    const past = Math.floor(Date.now() / 1000) - 60;
    const expired = await new SignJWT(me).setProtectedHeader({ alg: "HS256" }).setExpirationTime(past).sign(secret(process.env.JWT_SECRET!));
    await expect(verifyToken(expired)).rejects.toThrow();
  });

  it("rejects an unsigned token that claims alg 'none'", async () => {
    const unsigned = `${b64({ alg: "none", typ: "JWT" })}.${b64({ ...me, exp: Math.floor(Date.now() / 1000) + 3600 })}.`;
    await expect(verifyToken(unsigned)).rejects.toThrow();
  });

  it("rejects a correctly signed token that is missing a field or has an unknown role", async () => {
    const sign = (payload: Record<string, unknown>) =>
      new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(secret(process.env.JWT_SECRET!));
    await expect(verifyToken(await sign({ userId: "u1", companyId: "c1" }))).rejects.toThrow(/missing fields/);
    await expect(verifyToken(await sign({ ...me, role: "owner" }))).rejects.toThrow(/missing fields/);
    await expect(verifyToken(await sign({ ...me, companyId: 7 }))).rejects.toThrow(/missing fields/);
  });

  it("rejects garbage", async () => {
    await expect(verifyToken("not.a.jwt")).rejects.toThrow();
    await expect(verifyToken("")).rejects.toThrow();
  });
});

describe("session cookie", () => {
  it("is HttpOnly, SameSite=Lax and lasts 7 days", () => {
    const c = sessionCookie("tok");
    expect(c).toMatchObject({ name: SESSION_COOKIE, value: "tok", httpOnly: true, sameSite: "lax", path: "/", maxAge: 604800 });
  });

  it("clears by expiring immediately", () => {
    expect(clearedSessionCookie()).toMatchObject({ name: SESSION_COOKIE, value: "", maxAge: 0 });
  });
});
