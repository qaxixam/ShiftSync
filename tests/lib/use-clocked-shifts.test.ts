// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useClockedShifts } from "@/lib/use-clocked-shifts";

const KEY = "shiftsync.clockedIn";
beforeEach(() => localStorage.clear());

describe("useClockedShifts", () => {
  it("starts from what this device remembers", () => {
    localStorage.setItem(KEY, JSON.stringify(["s1"]));
    const { result } = renderHook(() => useClockedShifts());
    expect(result.current.ids).toEqual(["s1"]);
  });

  it("survives a corrupted value", () => {
    localStorage.setItem(KEY, "{not json");
    const { result } = renderHook(() => useClockedShifts());
    expect(result.current.ids).toEqual([]);
  });

  it("adds and removes, without duplicates", () => {
    const { result } = renderHook(() => useClockedShifts());
    act(() => result.current.add("s1"));
    act(() => result.current.add("s1"));
    act(() => result.current.add("s2"));
    expect(result.current.ids).toEqual(["s1", "s2"]);
    act(() => result.current.remove("s1"));
    expect(result.current.ids).toEqual(["s2"]);
  });

  // The bug this guards against: two cards on one page each held their own copy,
  // so the second one to clock in erased the first one's record.
  it("keeps every copy on the page in step, so two shifts do not overwrite each other", () => {
    const a = renderHook(() => useClockedShifts());
    const b = renderHook(() => useClockedShifts());
    act(() => a.result.current.add("s1"));
    act(() => b.result.current.add("s2"));
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(["s1", "s2"]);
    expect(a.result.current.ids).toEqual(["s1", "s2"]);
    expect(b.result.current.ids).toEqual(["s1", "s2"]);
  });
});
