import { z } from "zod";

/**
 * One place that says what the API sends and what forms may send. Shapes come from API_CONTRACT.md.
 * Types in types.ts are derived from these, so a type and its check can never drift apart.
 * Unknown extra fields from the server (like Mongo's __v) are ignored on purpose.
 */

/* ---------- what the server sends ---------- */
export const RoleSchema = z.enum(["admin", "manager", "employee"]);
export const ShiftStatusSchema = z.enum(["scheduled", "open", "claimed", "completed", "cancelled"]);

export const SessionUserSchema = z.object({ _id: z.string(), name: z.string(), email: z.string(), role: RoleSchema });
/**
 * The login reply also carries a `token` for scripts, but the browser never reads it:
 * the session lives in an HttpOnly cookie that page scripts cannot see.
 */
export const AuthResponseSchema = z.object({ message: z.string(), user: SessionUserSchema });
export const MeResponse = z.object({ user: SessionUserSchema });

export const PersonRefSchema = z.object({ _id: z.string(), name: z.string(), email: z.string() });
export const EmployeeSchema = PersonRefSchema.extend({ role: RoleSchema, createdAt: z.string() });

export const LocationSchema = z.object({
  _id: z.string(),
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  radiusMeters: z.number(),
});

/** GET /api/shifts populates assignedTo; write endpoints return a bare id. locationId is never populated. */
export const ShiftSchema = z.object({
  _id: z.string(),
  companyId: z.string(),
  locationId: z.string(),
  assignedTo: z.union([PersonRefSchema, z.string(), z.null()]),
  startTime: z.string(),
  endTime: z.string(),
  status: ShiftStatusSchema,
  createdBy: z.string(),
});

export const AttendanceEventSchema = z.object({
  employeeId: z.string(),
  shiftId: z.string(),
  status: z.enum(["clocked-in", "clocked-out"]),
  time: z.string(),
});

/** A stored clock-in, with its clock-out once there is one. */
export const AttendanceRecordSchema = z.object({
  _id: z.string(),
  employeeId: z.string(),
  shiftId: z.string(),
  status: z.enum(["clocked-in", "clocked-out"]),
  clockInTime: z.string().optional(),
  clockOutTime: z.string().optional(),
});

export const AnalyticsDaySchema = z.object({ date: z.string(), clockins: z.number(), totalHours: z.number() });
export const LeaderboardEntrySchema = z.object({ user: PersonRefSchema.nullable(), score: z.number() });

/** Whole responses, one per endpoint. */
export const ShiftsResponse = z.object({ shifts: z.array(ShiftSchema) });
export const LocationsResponse = z.object({ locations: z.array(LocationSchema) });
export const EmployeesResponse = z.object({ employees: z.array(EmployeeSchema) });
export const LeaderboardResponse = z.object({ leaderboard: z.array(LeaderboardEntrySchema) });
export const AttendanceResponse = z.object({ attendance: z.array(AttendanceRecordSchema) });
export const AnalyticsResponse = z.object({ analytics: z.array(AnalyticsDaySchema) });
export const ActiveEmployeesResponse = z.object({ date: z.string(), uniqueActiveEmployees: z.number() });
/** Write endpoints reply with a message and the changed record; the app only needs to know it worked. */
export const AckResponse = z.object({ message: z.string() });

/* ---------- what forms may send ---------- */
const required = (msg: string) => z.string().trim().min(1, msg);
// Trimmed before it is checked, because autofill on a phone often leaves a trailing space.
const email = z.string().trim().pipe(z.email("Enter an email like name@company.com."));
const newPassword = z.string().min(8, "Use at least 8 characters.");
const emptyToUndefined = (v: unknown) => (v === "" ? undefined : v);
const num = (msg: string) => z.preprocess(emptyToUndefined, z.coerce.number({ error: msg }));

export const LoginForm = z.object({
  email,
  password: z.string().min(1, "Enter your password."),
});

export const RegisterForm = z.object({
  name: required("Enter your name."),
  companyName: required("Enter your company name."),
  email,
  password: newPassword,
});

export const AddPersonForm = z.object({
  name: required("Enter their name."),
  email,
  password: newPassword,
  newRole: z.enum(["manager", "employee"], "Choose a role."),
});

export const AddLocationForm = z.object({
  name: required("Enter a name for the location."),
  latitude: num("Enter a latitude, like 51.5007.").pipe(z.number().min(-90, "Latitude is between -90 and 90.").max(90, "Latitude is between -90 and 90.")),
  longitude: num("Enter a longitude, like -0.1246.").pipe(z.number().min(-180, "Longitude is between -180 and 180.").max(180, "Longitude is between -180 and 180.")),
  radius: z.preprocess(
    emptyToUndefined,
    z.coerce.number({ error: "Enter the radius in metres." }).int("Use a whole number of metres.").min(10, "The radius must be at least 10 m.").optional(),
  ),
});

/** The shift form reads local date-times and turns them into the ISO times the API stores. */
export const NewShiftForm = z
  .object({
    locationId: z.string().min(1, "Choose a location."),
    assignedTo: z.string().min(1, "Choose a person."),
    start: z.string().min(1, "Enter a start time.").refine((v) => !Number.isNaN(new Date(v).getTime()), "Enter a valid start time."),
    end: z.string().min(1, "Enter an end time.").refine((v) => !Number.isNaN(new Date(v).getTime()), "Enter a valid end time."),
  })
  .refine((v) => new Date(v.end) > new Date(v.start), { path: ["end"], message: "The end must be after the start." })
  .transform((v) => ({
    locationId: v.locationId,
    assignedTo: v.assignedTo,
    startTime: new Date(v.start).toISOString(),
    endTime: new Date(v.end).toISOString(),
  }));
