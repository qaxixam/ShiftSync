import { z } from "zod";
import mongoose from "mongoose";

/**
 * Request-body checks for the API routes. The browser also checks its forms (lib/api/schemas.ts),
 * but a server must never trust that: anyone can call the API directly with anything.
 */

const objectId = (what: string) =>
  z.string().refine((v) => mongoose.isValidObjectId(v), `${what} is not a valid id`);
const text = (what: string, max = 100) =>
  z.string(`${what} is required`).trim().min(1, `${what} is required`).max(max, `${what} is too long`);
// Trimmed and lower-cased first, then checked: a phone's autofill often adds a trailing space, and it must not count as a bad email.
const email = z
  .string("Email is required")
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address").max(254));
const lat = z.number("latitude must be a number").min(-90).max(90);
const lng = z.number("longitude must be a number").min(-180).max(180);

export const MAX_SHIFT_HOURS = 24;

export const LoginBody = z.object({
  email,
  password: z.string("Password is required").min(1, "Password is required").max(128),
});

export const RegisterBody = z.object({
  name: text("Name"),
  companyName: text("Company name"),
  email,
  password: z.string("Password is required").min(8, "Password must be at least 8 characters").max(128),
});

export const AddEmployeeBody = z.object({
  name: text("Name"),
  email,
  password: z.string("Password is required").min(8, "Password must be at least 8 characters").max(128),
  newRole: z.enum(["manager", "employee"], "Invalid role"),
});

export const AddLocationBody = z.object({
  name: text("Name"),
  latitude: lat,
  longitude: lng,
  radiusMeters: z.number().int().min(10, "Radius must be at least 10 m").max(5000, "Radius can be at most 5000 m").optional(),
});

/** A shift with no assignedTo is created as an open shift that anyone can claim. */
export const CreateShiftBody = z
  .object({
    locationId: objectId("locationId"),
    assignedTo: objectId("assignedTo").nullish(),
    startTime: z.coerce.date("startTime must be a valid date"),
    endTime: z.coerce.date("endTime must be a valid date"),
  })
  .refine((v) => v.endTime > v.startTime, { path: ["endTime"], message: "endTime must be after startTime" })
  .refine((v) => v.endTime.getTime() - v.startTime.getTime() <= MAX_SHIFT_HOURS * 36e5, {
    path: ["endTime"],
    message: `A shift can be at most ${MAX_SHIFT_HOURS} hours long`,
  });

export const ClockInBody = z.object({
  shiftId: objectId("shiftId"),
  latitude: lat,
  longitude: lng,
});

export const ClockOutBody = z.object({ shiftId: objectId("shiftId") });

export const DayParam = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must look like 2026-11-17");

export const DaysParam = z.coerce.number().int().min(1).max(90);

export const isObjectId = (v: string) => mongoose.isValidObjectId(v);
