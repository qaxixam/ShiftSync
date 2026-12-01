import { describe, expect, it } from "vitest";
import {
  AddLocationForm,
  AddPersonForm,
  AttendanceEventSchema,
  AuthResponseSchema,
  LoginForm,
  NewShiftForm,
  RegisterForm,
  ShiftSchema,
} from "@/lib/api/schemas";

const messageFor = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, field: string) =>
  result.error?.issues.find((i) => i.path[0] === field)?.message;

const shift = {
  _id: "s1",
  companyId: "c1",
  locationId: "l1",
  assignedTo: { _id: "p1", name: "Amira", email: "a@x.co" },
  startTime: "2026-11-16T07:00:00.000Z",
  endTime: "2026-11-16T15:00:00.000Z",
  status: "scheduled",
  createdBy: "u1",
};

describe("what the server sends", () => {
  it("accepts a normal shift, ignoring fields it does not know (like Mongo's __v)", () => {
    const r = ShiftSchema.safeParse({ ...shift, __v: 0 });
    expect(r.success).toBe(true);
    expect(r.success && "__v" in r.data).toBe(false);
  });

  it("accepts an unassigned shift and a bare-id assignee", () => {
    expect(ShiftSchema.safeParse({ ...shift, assignedTo: null }).success).toBe(true);
    expect(ShiftSchema.safeParse({ ...shift, assignedTo: "p9" }).success).toBe(true);
  });

  it("rejects a status the app does not know", () => {
    expect(ShiftSchema.safeParse({ ...shift, status: "bogus" }).success).toBe(false);
  });

  it("rejects a shift with a missing time", () => {
    expect(ShiftSchema.safeParse({ ...shift, startTime: undefined }).success).toBe(false);
  });

  it("requires the signed-in user to carry an id and a known role", () => {
    const user = { _id: "u1", name: "Maya", email: "m@x.co", role: "admin" };
    expect(AuthResponseSchema.safeParse({ message: "ok", user }).success).toBe(true);
    expect(AuthResponseSchema.safeParse({ message: "ok", user: { ...user, role: "owner" } }).success).toBe(false);
    expect(AuthResponseSchema.safeParse({ message: "ok", user: { ...user, _id: undefined } }).success).toBe(false);
  });

  it("rejects a live event with an unknown status", () => {
    const ok = { employeeId: "e", shiftId: "s", status: "clocked-in", time: "2026-11-16T07:00:00Z" };
    expect(AttendanceEventSchema.safeParse(ok).success).toBe(true);
    expect(AttendanceEventSchema.safeParse({ ...ok, status: "paused" }).success).toBe(false);
  });
});

describe("login and register forms", () => {
  it("asks for a real email and a password", () => {
    const r = LoginForm.safeParse({ email: "nope", password: "" });
    expect(messageFor(r, "email")).toBe("Enter an email like name@company.com.");
    expect(messageFor(r, "password")).toBe("Enter your password.");
  });

  it("ignores spaces around an email (phone autofill often adds one)", () => {
    const r = LoginForm.safeParse({ email: "  maya@x.co ", password: "x" });
    expect(r.success && r.data.email).toBe("maya@x.co");
  });

  it("asks for at least 8 characters when creating a password", () => {
    const r = RegisterForm.safeParse({ name: "A", companyName: "C", email: "a@b.co", password: "short" });
    expect(messageFor(r, "password")).toBe("Use at least 8 characters.");
  });

  it("treats a name made only of spaces as empty", () => {
    const r = RegisterForm.safeParse({ name: "   ", companyName: "C", email: "a@b.co", password: "longenough" });
    expect(messageFor(r, "name")).toBe("Enter your name.");
  });

  it("offers manager and employee, never admin", () => {
    const base = { name: "A", email: "a@b.co", password: "longenough" };
    expect(AddPersonForm.safeParse({ ...base, newRole: "manager" }).success).toBe(true);
    expect(messageFor(AddPersonForm.safeParse({ ...base, newRole: "admin" }), "newRole")).toBe("Choose a role.");
  });
});

describe("location form", () => {
  const base = { name: "Dock", latitude: "24.86", longitude: "67.0", radius: "" };

  it("turns text into numbers, trims the name, and leaves an empty radius undefined", () => {
    const r = AddLocationForm.safeParse({ ...base, name: " Dock " });
    expect(r.success && r.data).toMatchObject({ name: "Dock", latitude: 24.86, longitude: 67, radius: undefined });
  });

  it("does not let an empty latitude quietly become 0", () => {
    expect(messageFor(AddLocationForm.safeParse({ ...base, latitude: "" }), "latitude")).toBe("Enter a latitude, like 51.5007.");
  });

  it("keeps latitude and longitude in range", () => {
    expect(messageFor(AddLocationForm.safeParse({ ...base, latitude: "95" }), "latitude")).toBe("Latitude is between -90 and 90.");
    expect(messageFor(AddLocationForm.safeParse({ ...base, longitude: "-181" }), "longitude")).toBe("Longitude is between -180 and 180.");
  });

  it("enforces the 10 m minimum radius", () => {
    expect(messageFor(AddLocationForm.safeParse({ ...base, radius: "5" }), "radius")).toBe("The radius must be at least 10 m.");
    expect(AddLocationForm.safeParse({ ...base, radius: "150" }).success).toBe(true);
  });
});

describe("new shift form", () => {
  const base = { locationId: "l", assignedTo: "p", start: "2026-11-19T09:00", end: "2026-11-19T17:00" };

  it("converts local times to ISO times the API stores", () => {
    const r = NewShiftForm.safeParse(base);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.startTime).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/);
      expect(r.data.endTime > r.data.startTime).toBe(true);
    }
  });

  it("puts the end-before-start error on the end field", () => {
    const r = NewShiftForm.safeParse({ ...base, start: "2026-11-19T17:00", end: "2026-11-19T09:00" });
    expect(messageFor(r, "end")).toBe("The end must be after the start.");
  });

  it("requires a person and a location", () => {
    expect(messageFor(NewShiftForm.safeParse({ ...base, assignedTo: "" }), "assignedTo")).toBe("Choose a person.");
    expect(messageFor(NewShiftForm.safeParse({ ...base, locationId: "" }), "locationId")).toBe("Choose a location.");
  });
});
