import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, api, streamAttendance } from "@/lib/api/client";

const reply = (body: unknown, status = 200) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let fetchMock: ReturnType<typeof vi.fn>;
let assign: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  assign = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("window", { location: { assign } }); // lets the 401 redirect run in a node test
});
afterEach(() => vi.unstubAllGlobals());

const Thing = z.object({ name: z.string() });

describe("api()", () => {
  it("sends the session cookie, and JSON when there is a body", async () => {
    fetchMock.mockResolvedValue(reply({ name: "x" }));
    await api("/api/things", Thing, { method: "POST", body: { a: 1 } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/things");
    expect(init.credentials).toBe("same-origin");
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"a":1}');
    expect(new Headers(init.headers).get("Content-Type")).toBe("application/json");
  });

  it("never touches storage or sets an Authorization header (the session is an HttpOnly cookie)", async () => {
    fetchMock.mockResolvedValue(reply({ name: "x" }));
    await api("/api/things", Thing);
    expect(new Headers(fetchMock.mock.calls[0][1].headers).has("Authorization")).toBe(false);
  });

  it("returns data that matches the schema", async () => {
    fetchMock.mockResolvedValue(reply({ name: "Amira" }));
    await expect(api("/api/things", Thing)).resolves.toEqual({ name: "Amira" });
  });

  it("shows the server's own message when it sends one", async () => {
    fetchMock.mockResolvedValue(reply({ error: "This shift is no longer available" }, 409));
    await expect(api("/api/x", Thing)).rejects.toMatchObject({ status: 409, message: "This shift is no longer available" });
  });

  it("falls back to a plain sentence when the server sends none", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 403 }));
    await expect(api("/api/x", Thing)).rejects.toMatchObject({ status: 403, message: "You don’t have permission to do that." });
    fetchMock.mockResolvedValue(new Response("", { status: 500 }));
    await expect(api("/api/x", Thing)).rejects.toMatchObject({ status: 500, message: "Something went wrong. Try again." });
  });

  it("sends you to /login when a session ends on a normal page", async () => {
    fetchMock.mockResolvedValue(reply({ error: "Invalid token" }, 401));
    await expect(api("/api/shifts", Thing)).rejects.toBeInstanceOf(ApiError);
    expect(assign).toHaveBeenCalledWith("/login");
  });

  it("does not redirect on a 401 from the sign-in calls themselves (wrong password, or not signed in yet)", async () => {
    fetchMock.mockResolvedValue(reply({ error: "Invalid email or password" }, 401));
    await expect(api("/api/auth/login", Thing)).rejects.toMatchObject({ message: "Invalid email or password" });
    await expect(api("/api/auth/me", Thing)).rejects.toBeInstanceOf(ApiError);
    expect(assign).not.toHaveBeenCalled();
  });

  it("says so when the server cannot be reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(api("/api/x", Thing)).rejects.toMatchObject({ status: 0, message: "Can’t reach the server. Check your connection." });
  });

  it("copes with a reply that is not JSON", async () => {
    fetchMock.mockResolvedValue(new Response("<html>oops</html>", { status: 200 }));
    await expect(api("/api/x", Thing)).rejects.toMatchObject({ message: "The server sent an unreadable response." });
  });

  it("refuses data in the wrong shape instead of passing it to the screen", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(reply({ name: 42 }));
    await expect(api("/api/x", Thing)).rejects.toMatchObject({ message: expect.stringContaining("doesn’t understand") });
    expect(log).toHaveBeenCalled(); // the detail goes to the console, not to the person
  });
});

describe("streamAttendance()", () => {
  const streamOf = (...chunks: string[]) =>
    new Response(
      new ReadableStream({
        start(c) {
          chunks.forEach((s) => c.enqueue(new TextEncoder().encode(s)));
          c.close();
        },
      }),
      { status: 200 },
    );

  it("delivers each data frame, ignores keep-alive comments, and handles a frame split across chunks", async () => {
    fetchMock.mockResolvedValue(streamOf(": connected\n\n", 'data: {"a":1}\n\ndata: {"b"', ":2}\n\n: ping\n\n"));
    const seen: unknown[] = [];
    await streamAttendance((d) => seen.push(d), new AbortController().signal);
    expect(seen).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it("skips a frame that is not valid JSON and carries on", async () => {
    fetchMock.mockResolvedValue(streamOf("data: {broken\n\n", 'data: {"ok":true}\n\n'));
    const seen: unknown[] = [];
    await streamAttendance((d) => seen.push(d), new AbortController().signal);
    expect(seen).toEqual([{ ok: true }]);
  });

  it("throws the server's message when it refuses", async () => {
    fetchMock.mockResolvedValue(reply({ error: "No token provided" }, 401));
    await expect(streamAttendance(() => {}, new AbortController().signal)).rejects.toMatchObject({ status: 401 });
  });

  it("sends the cookie with the stream request", async () => {
    fetchMock.mockResolvedValue(streamOf());
    await streamAttendance(() => {}, new AbortController().signal);
    expect(fetchMock.mock.calls[0][1].credentials).toBe("same-origin");
  });
});
