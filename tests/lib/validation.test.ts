import { describe, expect, it } from "vitest";
import {
  AddEmployeeBody,
  AddLocationBody,
  ClockInBody,
  CreateShiftBody,
  DayParam,
  DaysParam,
  LoginBody,
  RegisterBody,
  isObjectId,
} from "@/lib/validation";

const id = "0123456789abcdef01234567";
const issues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  r.error?.issues.map((i) => `${i.path.join(".")}: ${i.message}`) ?? [];

describe("server-side request checks (the API never trusts the browser's form checks)", () => {
  it("lower-cases and trims emails so 'MAYA@x.co ' and 'maya@x.co' are the same account", () => {
    const r = LoginBody.safeParse({ email: "  MAYA@Example.COM ", password: "x" });
    expect(r.success && r.data.email).toBe("maya@example.com");
  });

  it("requires 8+ characters for a new password but not for an existing login", () => {
    expect(RegisterBody.safeParse({ name: "A", companyName: "C", email: "a@b.co", password: "short" }).success).toBe(false);
    expect(LoginBody.safeParse({ email: "a@b.co", password: "x" }).success).toBe(true);
  });

  it("caps password length so a huge string cannot be used to slow bcrypt", () => {
    expect(RegisterBody.safeParse({ name: "A", companyName: "C", email: "a@b.co", password: "x".repeat(129) }).success).toBe(false);
  });

  it("only lets an admin add managers or employees, never another admin", () => {
    const base = { name: "A", email: "a@b.co", password: "longenough" };
    expect(AddEmployeeBody.safeParse({ ...base, newRole: "employee" }).success).toBe(true);
    expect(AddEmployeeBody.safeParse({ ...base, newRole: "admin" }).success).toBe(false);
  });

  it("keeps coordinates and radius in a sane range, and leaves the default radius to the route", () => {
    const base = { name: "X", latitude: 10, longitude: 10 };
    expect(AddLocationBody.safeParse({ ...base, latitude: 91 }).success).toBe(false);
    expect(AddLocationBody.safeParse({ ...base, radiusMeters: 5 }).success).toBe(false);
    expect(AddLocationBody.safeParse({ ...base, radiusMeters: 5001 }).success).toBe(false);
    const ok = AddLocationBody.safeParse(base);
    expect(ok.success && ok.data.radiusMeters).toBeUndefined();
  });

  it("rejects text where a number is required (no silent conversion)", () => {
    expect(ClockInBody.safeParse({ shiftId: id, latitude: "51", longitude: 0 }).success).toBe(false);
  });
});

describe("create shift", () => {
  const start = "2026-11-19T09:00:00.000Z";
  const base = { locationId: id, assignedTo: id, startTime: start, endTime: "2026-11-19T17:00:00.000Z" };

  it("accepts a normal shift and turns the times into dates", () => {
    const r = CreateShiftBody.safeParse(base);
    expect(r.success && r.data.startTime).toBeInstanceOf(Date);
  });

  it("allows no assignee, which the route turns into an open shift", () => {
    expect(CreateShiftBody.safeParse({ ...base, assignedTo: undefined }).success).toBe(true);
    expect(CreateShiftBody.safeParse({ ...base, assignedTo: null }).success).toBe(true);
  });

  it("rejects an end that is not after the start", () => {
    expect(issues(CreateShiftBody.safeParse({ ...base, endTime: start }))).toContain("endTime: endTime must be after startTime");
  });

  it("rejects a shift longer than 24 hours, and accepts exactly 24", () => {
    expect(CreateShiftBody.safeParse({ ...base, endTime: "2026-11-20T09:00:01.000Z" }).success).toBe(false);
    expect(CreateShiftBody.safeParse({ ...base, endTime: "2026-11-20T09:00:00.000Z" }).success).toBe(true);
  });

  it("rejects ids that are not Mongo ObjectIds before they reach a query", () => {
    expect(CreateShiftBody.safeParse({ ...base, locationId: "nope" }).success).toBe(false);
    expect(CreateShiftBody.safeParse({ ...base, assignedTo: "{ $ne: null }" }).success).toBe(false);
  });
});

describe("query parameters", () => {
  it("accepts days from 1 to 90 only", () => {
    expect(DaysParam.safeParse("30").success).toBe(true);
    for (const bad of ["0", "91", "banana", "2.5", "-1"]) expect(DaysParam.safeParse(bad).success).toBe(false);
  });

  it("accepts a day as YYYY-MM-DD only", () => {
    expect(DayParam.safeParse("2026-11-17").success).toBe(true);
    expect(DayParam.safeParse("yesterday").success).toBe(false);
  });

  it("recognises a valid ObjectId", () => {
    expect(isObjectId(id)).toBe(true);
    expect(isObjectId("123")).toBe(false);
  });
});
