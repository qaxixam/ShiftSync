import type { z } from "zod";
import type {
  AnalyticsDaySchema,
  AttendanceEventSchema,
  AttendanceRecordSchema,
  AuthResponseSchema,
  EmployeeSchema,
  LeaderboardEntrySchema,
  LocationSchema,
  NewShiftForm,
  PersonRefSchema,
  RoleSchema,
  SessionUserSchema,
  ShiftSchema,
  ShiftStatusSchema,
} from "./schemas";

/** Every type is derived from its schema in schemas.ts, so the check and the type are one thing. */
export type Role = z.infer<typeof RoleSchema>;
export type ShiftStatus = z.infer<typeof ShiftStatusSchema>;
export type SessionUser = z.infer<typeof SessionUserSchema>;
export type AuthResponse = z.infer<typeof AuthResponseSchema>;
export type PersonRef = z.infer<typeof PersonRefSchema>;
export type Employee = z.infer<typeof EmployeeSchema>;
export type Location = z.infer<typeof LocationSchema>;
export type Shift = z.infer<typeof ShiftSchema>;
export type AttendanceEvent = z.infer<typeof AttendanceEventSchema>;
export type AttendanceRecord = z.infer<typeof AttendanceRecordSchema>;
export type AnalyticsDay = z.infer<typeof AnalyticsDaySchema>;
export type LeaderboardEntry = z.infer<typeof LeaderboardEntrySchema>;
export type NewShiftInput = z.output<typeof NewShiftForm>;
