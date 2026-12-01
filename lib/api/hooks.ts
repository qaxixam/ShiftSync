"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import {
  AckResponse,
  ActiveEmployeesResponse,
  AnalyticsResponse,
  AttendanceResponse,
  AuthResponseSchema,
  EmployeesResponse,
  LeaderboardResponse,
  LocationsResponse,
  ShiftsResponse,
} from "./schemas";
import type { NewShiftInput, PersonRef, Role, Shift } from "./types";

export const keys = {
  shifts: ["shifts"] as const,
  leaderboard: ["leaderboard"] as const,
  active: ["active-employees"] as const,
};

/* ---------- auth ---------- */
export const login = (b: { email: string; password: string }) =>
  api("/api/auth/login", AuthResponseSchema, { method: "POST", body: b });

export const register = (b: { name: string; email: string; password: string; companyName: string }) =>
  api("/api/auth/register", AuthResponseSchema, { method: "POST", body: b });

/* ---------- reads ---------- */
export const useShifts = () =>
  useQuery({
    queryKey: keys.shifts,
    queryFn: async () => (await api("/api/shifts", ShiftsResponse)).shifts,
    refetchInterval: 60_000, // the server caches this list for 60 s
  });

export const useLocations = () =>
  useQuery({
    queryKey: ["locations"],
    queryFn: async () => (await api("/api/locations", LocationsResponse)).locations,
    staleTime: 5 * 60_000,
  });

/** Admin or manager only. Pass enabled=false for employees so no 403 is requested. */
export const useEmployees = (enabled: boolean) =>
  useQuery({
    queryKey: ["employees"],
    enabled,
    queryFn: async () => (await api("/api/employees", EmployeesResponse)).employees,
  });

/** id → name, so shifts can show where they happen. */
export function useLocationNames() {
  const { data } = useLocations();
  return new Map((data ?? []).map((l) => [l._id, l.name]));
}

export const useLeaderboard = () =>
  useQuery({
    queryKey: keys.leaderboard,
    queryFn: async () => (await api("/api/leaderboard", LeaderboardResponse)).leaderboard,
  });

/** Everyone's clock-ins that started between two moments (ISO strings), for the company. */
export const useAttendance = (from: string, to: string) =>
  useQuery({
    queryKey: ["attendance", from, to],
    queryFn: async () =>
      (await api(`/api/attendance?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`, AttendanceResponse))
        .attendance,
    staleTime: 30_000,
  });

export const useAnalytics = (days: number) =>
  useQuery({
    queryKey: ["analytics", days],
    queryFn: async () => (await api(`/api/analytics?days=${days}`, AnalyticsResponse)).analytics,
  });

/** Unique employees who clocked in today (a HyperLogLog count, so approximate). */
export const useClockedInToday = () =>
  useQuery({
    queryKey: keys.active,
    queryFn: async () => (await api("/api/analytics/active-employees", ActiveEmployeesResponse)).uniqueActiveEmployees,
  });

/* ---------- shift actions ---------- */

/** Claim updates the list first and rolls back if the server says someone else got it. */
export function useClaimShift(me: PersonRef | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/shifts/${id}/claim`, AckResponse, { method: "POST" }),
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: keys.shifts });
      const prev = qc.getQueryData<Shift[]>(keys.shifts);
      if (prev && me) {
        qc.setQueryData<Shift[]>(
          keys.shifts,
          prev.map((s) => (s._id === id ? { ...s, status: "scheduled", assignedTo: me } : s)),
        );
      }
      return { prev };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(keys.shifts, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.shifts }),
  });
}

/**
 * Release your own shift so anyone can claim it (PATCH /api/shifts/:id/open).
 * The API leaves you as the assignee until someone claims it, so the shift stays linked to you.
 */
export function useReleaseShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/shifts/${id}/open`, AckResponse, { method: "PATCH" }),
    onMutate: async (id: string) => {
      await qc.cancelQueries({ queryKey: keys.shifts });
      const prev = qc.getQueryData<Shift[]>(keys.shifts);
      if (prev) qc.setQueryData<Shift[]>(keys.shifts, prev.map((s) => (s._id === id ? { ...s, status: "open" } : s)));
      return { prev };
    },
    onError: (_e, _id, ctx) => {
      if (ctx?.prev) qc.setQueryData(keys.shifts, ctx.prev);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.shifts }),
  });
}

/* ---------- manager and admin actions ---------- */
export function useCreateShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: NewShiftInput) => api("/api/shifts", AckResponse, { method: "POST", body: b }),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.shifts }),
  });
}

export function useAddEmployee() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { name: string; email: string; password: string; newRole: Exclude<Role, "admin"> }) =>
      api("/api/employees", AckResponse, { method: "POST", body: b }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["employees"] }),
  });
}

export function useAddLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { name: string; latitude: number; longitude: number; radiusMeters?: number }) =>
      api("/api/locations", AckResponse, { method: "POST", body: b }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["locations"] }),
  });
}

/* ---------- attendance ---------- */
/** After a punch, the counts, the ranking and the shift list (clocking out completes a shift) are out of date. */
function useRefreshAfterPunch() {
  const qc = useQueryClient();
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: keys.shifts }),
      qc.invalidateQueries({ queryKey: keys.active }),
      qc.invalidateQueries({ queryKey: keys.leaderboard }),
      qc.invalidateQueries({ queryKey: ["analytics"] }),
      qc.invalidateQueries({ queryKey: ["attendance"] }),
    ]);
}

export const useClockIn = () => {
  const refresh = useRefreshAfterPunch();
  return useMutation({
    mutationFn: (b: { shiftId: string; latitude: number; longitude: number }) =>
      api("/api/attendance/clock-in", AckResponse, { method: "POST", body: b }),
    onSuccess: refresh,
  });
};

export const useClockOut = () => {
  const refresh = useRefreshAfterPunch();
  return useMutation({
    mutationFn: (b: { shiftId: string }) => api("/api/attendance/clock-out", AckResponse, { method: "POST", body: b }),
    onSuccess: refresh,
  });
};
