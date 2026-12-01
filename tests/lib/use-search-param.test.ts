// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

// The hook reads Next's idea of the URL. Tests drive that by hand to reproduce Next applying an older URL late.
let nextsView = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/roster",
  useSearchParams: () => new URLSearchParams(nextsView),
}));

import { useSearchParam } from "@/lib/use-search-param";

beforeEach(() => {
  window.history.replaceState(null, "", "/roster");
  nextsView = "";
});
afterEach(() => vi.useRealTimers());

describe("useSearchParam", () => {
  it("reads the value from the URL", () => {
    nextsView = "week=2026-11-09";
    const { result } = renderHook(() => useSearchParam("week"));
    expect(result.current[0]).toBe("2026-11-09");
  });

  it("is null when the parameter is absent", () => {
    const { result } = renderHook(() => useSearchParam("week"));
    expect(result.current[0]).toBeNull();
  });

  it("writes the URL without a page load, keeping other parameters", () => {
    window.history.replaceState(null, "", "/roster?shift=abc");
    const { result } = renderHook(() => useSearchParam("week"));
    act(() => result.current[1]("2026-11-16"));
    expect(window.location.search).toBe("?shift=abc&week=2026-11-16");
  });

  it("removes the parameter and leaves a clean address when set to null", () => {
    window.history.replaceState(null, "", "/roster?week=2026-11-16");
    const { result } = renderHook(() => useSearchParam("week"));
    act(() => result.current[1](null));
    expect(window.location.pathname + window.location.search).toBe("/roster");
  });

  it("can add a Back-button step instead of replacing the entry", () => {
    const { result } = renderHook(() => useSearchParam("shift"));
    const before = window.history.length;
    act(() => result.current[1]("abc", "push"));
    expect(window.history.length).toBe(before + 1);
    expect(window.location.search).toBe("?shift=abc");
  });

  it("two quick changes never overwrite each other (it reads the live URL, not a stale copy)", () => {
    const week = renderHook(() => useSearchParam("week"));
    const shift = renderHook(() => useSearchParam("shift"));
    act(() => week.result.current[1]("2026-11-16"));
    act(() => shift.result.current[1]("abc"));
    expect(window.location.search).toBe("?week=2026-11-16&shift=abc");
  });

  // The race seen in the browser: close one drawer and open another within a moment, and Next applies the
  // older URL after the newer one. The newer value must win.
  it("puts a newer value back when Next applies an older URL just after it", () => {
    const { result, rerender } = renderHook(() => useSearchParam("shift"));
    act(() => result.current[1]("second"));
    expect(window.location.search).toBe("?shift=second");

    nextsView = "shift=second"; // Next catches up with our write
    act(() => rerender());

    window.history.replaceState(null, "", "/roster"); // then an older update lands on the real URL
    nextsView = ""; // and Next's own view follows it
    act(() => rerender());
    expect(window.location.search).toBe("?shift=second");
  });

  it("does not fight a genuine change that happens long after our write", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(() => useSearchParam("shift"));
    act(() => result.current[1]("mine"));
    vi.advanceTimersByTime(5000);

    window.history.replaceState(null, "", "/roster?shift=from-a-link");
    nextsView = "shift=from-a-link";
    act(() => rerender());
    expect(window.location.search).toBe("?shift=from-a-link");
  });
});
