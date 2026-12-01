import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { bestEffort, clientIp, fail, getAuth, readBody, route } from "@/lib/api-helpers";

const json = (body: unknown) => new Request("http://x/api", { method: "POST", body: JSON.stringify(body) });

describe("fail", () => {
  it("sends the one standard error shape", async () => {
    const res = fail(409, "Taken");
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "Taken" });
  });
});

describe("readBody", () => {
  const schema = z.object({ name: z.string().min(1, "Name is required"), age: z.number("age must be a number") });

  it("returns the parsed data", async () => {
    const r = await readBody(json({ name: "A", age: 3 }), schema);
    expect(r).toEqual({ ok: true, data: { name: "A", age: 3 } });
  });

  it("answers 400 for a body that is not JSON", async () => {
    const r = await readBody(new Request("http://x/api", { method: "POST", body: "{oops" }), schema);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.res.status).toBe(400);
      expect(await r.res.json()).toEqual({ error: "The request body must be valid JSON" });
    }
  });

  it("names every field that is wrong", async () => {
    const r = await readBody(json({ name: "", age: "x" }), schema);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      const { error } = await r.res.json();
      expect(error).toContain("name: Name is required");
      expect(error).toContain("age: age must be a number");
    }
  });
});

describe("getAuth", () => {
  const withHeaders = (h: Record<string, string>) => new Request("http://x/api", { headers: h });

  it("reads who the proxy said is calling", () => {
    expect(getAuth(withHeaders({ "x-user-id": "u", "x-user-role": "manager", "x-company-id": "c" }))).toEqual({
      userId: "u",
      role: "manager",
      companyId: "c",
    });
  });

  it("returns null when any part is missing or the role is unknown", () => {
    expect(getAuth(withHeaders({}))).toBeNull();
    expect(getAuth(withHeaders({ "x-user-id": "u", "x-company-id": "c" }))).toBeNull();
    expect(getAuth(withHeaders({ "x-user-id": "u", "x-user-role": "root", "x-company-id": "c" }))).toBeNull();
  });
});

describe("route", () => {
  it("turns an unexpected error into a logged 500 with the standard body", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const handler = route("demo", async () => {
      throw new Error("database exploded");
    });
    const res = await handler();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Something went wrong" }); // the cause is never sent to the client
    expect(log).toHaveBeenCalled();
  });

  it("passes a normal response through", async () => {
    const res = await route("ok", async () => fail(418, "teapot"))();
    expect(res.status).toBe(418);
  });
});

describe("bestEffort", () => {
  it("swallows and logs a failure, so a finished write is never undone by a cache error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(bestEffort("cache", async () => Promise.reject(new Error("redis down")))).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });
});

describe("clientIp", () => {
  it("takes the first address in x-forwarded-for", () => {
    expect(clientIp(new Request("http://x", { headers: { "x-forwarded-for": "1.2.3.4, 10.0.0.1" } }))).toBe("1.2.3.4");
  });

  it("falls back to x-real-ip, then 'unknown'", () => {
    expect(clientIp(new Request("http://x", { headers: { "x-real-ip": "5.6.7.8" } }))).toBe("5.6.7.8");
    expect(clientIp(new Request("http://x"))).toBe("unknown");
  });
});
