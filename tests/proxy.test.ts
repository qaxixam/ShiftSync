import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { SESSION_COOKIE, signToken } from "@/lib/auth";

const ORIGIN = "http://localhost:3000";
const req = (path: string, init: { method?: string; headers?: Record<string, string>; cookie?: string } = {}) =>
  new NextRequest(ORIGIN + path, {
    method: init.method ?? "GET",
    headers: { host: "localhost:3000", ...(init.headers ?? {}), ...(init.cookie ? { cookie: `${SESSION_COOKIE}=${init.cookie}` } : {}) },
  });
const who = { userId: "u1", role: "employee" as const, companyId: "c1" };
const forwarded = (res: Response, name: string) => res.headers.get(`x-middleware-request-${name}`);
const redirectedTo = (res: Response) => (res.status >= 300 && res.status < 400 ? new URL(res.headers.get("location")!).pathname : null);

describe("API access", () => {
  it("answers 401 with no token", async () => {
    const res = await proxy(req("/api/shifts"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "No token provided" });
  });

  it("lets a valid cookie through and tells the route who is calling", async () => {
    const res = await proxy(req("/api/shifts", { cookie: await signToken(who) }));
    expect(res.status).toBe(200);
    expect(forwarded(res, "x-user-id")).toBe("u1");
    expect(forwarded(res, "x-user-role")).toBe("employee");
    expect(forwarded(res, "x-company-id")).toBe("c1");
  });

  it("accepts a Bearer header too, for scripts and other clients", async () => {
    const res = await proxy(req("/api/shifts", { headers: { authorization: `Bearer ${await signToken(who)}` } }));
    expect(res.status).toBe(200);
    expect(forwarded(res, "x-user-id")).toBe("u1");
  });

  it("overwrites identity headers a client tries to send itself", async () => {
    const res = await proxy(
      req("/api/employees", { cookie: await signToken(who), headers: { "x-user-role": "admin", "x-user-id": "attacker", "x-company-id": "other" } }),
    );
    expect(forwarded(res, "x-user-role")).toBe("employee");
    expect(forwarded(res, "x-user-id")).toBe("u1");
    expect(forwarded(res, "x-company-id")).toBe("c1");
  });

  it("rejects a forged token and clears the cookie", async () => {
    const res = await proxy(req("/api/shifts", { cookie: "forged.token.here" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Invalid token" });
    expect(res.cookies.get(SESSION_COOKIE)?.value).toBe("");
  });

  it("leaves login, register, logout and health open", async () => {
    for (const path of ["/api/auth/login", "/api/auth/register", "/api/auth/logout", "/api/health"]) {
      expect((await proxy(req(path, { method: path === "/api/health" ? "GET" : "POST" }))).status).toBe(200);
    }
  });
});

describe("cross-site request protection", () => {
  it("blocks a write whose Origin is another site", async () => {
    const res = await proxy(req("/api/shifts", { method: "POST", cookie: await signToken(who), headers: { origin: "https://evil.example" } }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "Cross-site request blocked" });
  });

  it("blocks it on the open routes too (login CSRF)", async () => {
    const res = await proxy(req("/api/auth/login", { method: "POST", headers: { origin: "https://evil.example" } }));
    expect(res.status).toBe(403);
  });

  it("allows a write from the same site", async () => {
    const res = await proxy(req("/api/shifts", { method: "POST", cookie: await signToken(who), headers: { origin: ORIGIN } }));
    expect(res.status).toBe(200);
  });

  it("allows a write with no Origin (curl, server to server: nothing to forge)", async () => {
    const res = await proxy(req("/api/shifts", { method: "POST", cookie: await signToken(who) }));
    expect(res.status).toBe(200);
  });

  it("does not restrict reads", async () => {
    const res = await proxy(req("/api/shifts", { cookie: await signToken(who), headers: { origin: "https://evil.example" } }));
    expect(res.status).toBe(200);
  });

  it("honours x-forwarded-host behind a reverse proxy", async () => {
    const res = await proxy(
      req("/api/shifts", { method: "POST", cookie: await signToken(who), headers: { origin: "https://app.example.com", "x-forwarded-host": "app.example.com" } }),
    );
    expect(res.status).toBe(200);
  });
});

describe("pages", () => {
  it("sends a signed-out visitor to /login", async () => {
    expect(redirectedTo(await proxy(req("/today")))).toBe("/login");
    expect(redirectedTo(await proxy(req("/roster")))).toBe("/login");
  });

  it("drops a forged cookie while redirecting", async () => {
    const res = await proxy(req("/today", { cookie: "forged" }));
    expect(redirectedTo(res)).toBe("/login");
    expect(res.cookies.get(SESSION_COOKIE)?.value).toBe("");
  });

  it("lets a signed-in user see the app", async () => {
    expect(redirectedTo(await proxy(req("/today", { cookie: await signToken(who) })))).toBeNull();
  });

  it("keeps signed-in users out of /login and /register", async () => {
    const cookie = await signToken(who);
    expect(redirectedTo(await proxy(req("/login", { cookie })))).toBe("/today");
    expect(redirectedTo(await proxy(req("/register", { cookie })))).toBe("/today");
  });

  it("shows /login and /register to signed-out visitors", async () => {
    expect(redirectedTo(await proxy(req("/login")))).toBeNull();
    expect(redirectedTo(await proxy(req("/register")))).toBeNull();
  });
});
