import { describe, expect, it } from "vitest";
import {
  addDays,
  assigneeId,
  assigneeOf,
  dayLabel,
  fmtDuration,
  fmtHours,
  hoursBetween,
  isLongShift,
  isSameDay,
  parseDayKey,
  startOfWeek,
  toDayKey,
  toLocalInput,
} from "@/lib/time";
import type { Shift } from "@/lib/api/types";

const day = (s: string) => parseDayKey(s)!;

describe("week and day helpers", () => {
  it("snaps any weekday to that week's Monday", () => {
    expect(toDayKey(startOfWeek(day("2026-11-19")))).toBe("2026-11-16"); // Thursday
    expect(toDayKey(startOfWeek(day("2026-11-16")))).toBe("2026-11-16"); // already Monday
  });

  it("puts Sunday in the week that started the Monday before", () => {
    expect(toDayKey(startOfWeek(day("2026-11-22")))).toBe("2026-11-16");
  });

  it("adds days across a month boundary", () => {
    expect(toDayKey(addDays(day("2026-11-30"), 1))).toBe("2026-12-01");
    expect(toDayKey(addDays(day("2026-11-16"), -7))).toBe("2026-11-09");
  });

  it("round-trips a day key", () => {
    expect(toDayKey(day("2026-02-28"))).toBe("2026-02-28");
  });
});

describe("parseDayKey", () => {
  it("rejects dates that do not exist", () => {
    expect(parseDayKey("2026-02-31")).toBeNull();
    expect(parseDayKey("2026-13-01")).toBeNull();
  });

  it("rejects anything that is not YYYY-MM-DD", () => {
    for (const bad of ["abc", "", null, "16-11-2026", "2026-1-5", "2026-11-16T10:00"]) {
      expect(parseDayKey(bad)).toBeNull();
    }
  });
});

describe("toLocalInput", () => {
  it("formats a local date-time for a datetime-local input", () => {
    expect(toLocalInput(new Date(2026, 10, 5, 9, 7))).toBe("2026-11-05T09:07");
  });
});

describe("durations", () => {
  it("measures hours between two moments", () => {
    expect(hoursBetween("2026-11-16T07:00:00Z", "2026-11-16T15:30:00Z")).toBe(8.5);
  });

  it("keeps a number and its unit together with a non-breaking space", () => {
    expect(fmtHours(8)).toBe("8 h");
    expect(fmtHours(6.44)).toBe("6.4 h");
  });

  it("writes minutes and hours plainly", () => {
    expect(fmtDuration(14 * 60_000)).toBe("14 min");
    expect(fmtDuration(100 * 60_000)).toBe("1 h 40 min");
    expect(fmtDuration(-5000)).toBe("0 min"); // never negative
  });

  it("calls a shift long only above 8 hours", () => {
    const at = (end: string) => ({ startTime: "2026-11-16T09:00:00Z", endTime: end });
    expect(isLongShift(at("2026-11-16T17:00:00Z"))).toBe(false); // exactly 8 h
    expect(isLongShift(at("2026-11-16T17:01:00Z"))).toBe(true);
  });
});

describe("dayLabel and isSameDay", () => {
  const noon = new Date(2026, 10, 18, 12).getTime();

  it("says Today and Tomorrow, then a date", () => {
    expect(dayLabel(new Date(2026, 10, 18, 20), noon)).toBe("Today");
    expect(dayLabel(new Date(2026, 10, 19, 8), noon)).toBe("Tomorrow");
    expect(dayLabel(new Date(2026, 10, 21, 8), noon)).toMatch(/21/);
  });

  it("compares calendar days, not 24-hour spans", () => {
    expect(isSameDay(new Date(2026, 10, 18, 0, 1), new Date(2026, 10, 18, 23, 59))).toBe(true);
    expect(isSameDay(new Date(2026, 10, 18, 23, 59), new Date(2026, 10, 19, 0, 1))).toBe(false);
  });
});

describe("assignee helpers", () => {
  const base = { _id: "s", companyId: "c", locationId: "l", startTime: "", endTime: "", status: "scheduled", createdBy: "u" } as const;
  const person = { _id: "p1", name: "Amira", email: "a@x.co" };

  it("reads a populated assignee", () => {
    const s: Shift = { ...base, assignedTo: person };
    expect(assigneeId(s)).toBe("p1");
    expect(assigneeOf(s)).toEqual(person);
  });

  it("reads a bare id (write endpoints return one)", () => {
    const s: Shift = { ...base, assignedTo: "p2" };
    expect(assigneeId(s)).toBe("p2");
    expect(assigneeOf(s)).toBeNull();
  });

  it("handles no assignee", () => {
    const s: Shift = { ...base, assignedTo: null };
    expect(assigneeId(s)).toBeNull();
    expect(assigneeOf(s)).toBeNull();
  });
});
