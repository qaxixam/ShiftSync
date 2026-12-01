import { beforeEach, describe, expect, it, vi } from "vitest";

const incr = vi.fn();
const expire = vi.fn();
vi.mock("@/lib/redis", () => ({ default: { incr: (k: string) => incr(k), expire: (k: string, s: number) => expire(k, s) } }));

import { checkRateLimit } from "@/lib/rateLimiter";

beforeEach(() => {
  incr.mockReset();
  expire.mockReset();
});

describe("checkRateLimit", () => {
  it("allows attempts up to the limit and blocks the next one", async () => {
    const counts = [1, 2, 3, 4, 5, 6];
    incr.mockImplementation(async () => counts.shift());
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await checkRateLimit("k", 5, 60));
    expect(results).toEqual([true, true, true, true, true, false]);
  });

  it("starts the countdown window on the first attempt only", async () => {
    incr.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    await checkRateLimit("k", 5, 60);
    await checkRateLimit("k", 5, 60);
    expect(expire).toHaveBeenCalledTimes(1);
    expect(expire).toHaveBeenCalledWith("k", 60);
  });

  it("lets the request through, and logs, when Redis is down, so a Redis outage cannot lock people out of sign-in", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    incr.mockRejectedValue(new Error("ECONNREFUSED"));
    await expect(checkRateLimit("k", 5, 60)).resolves.toBe(true);
    expect(log).toHaveBeenCalled();
  });
});
