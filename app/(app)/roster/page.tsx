"use client";

import { Suspense, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import clsx from "clsx";
import { Button, EmptyState, ErrorNote, Skeleton } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { useShifts } from "@/lib/api/hooks";
import type { Shift } from "@/lib/api/types";
import {
  addDays,
  assigneeId,
  assigneeOf,
  fmtDay,
  fmtHours,
  fmtTime,
  hoursBetween,
  isLongShift,
  isSameDay,
  parseDayKey,
  startOfWeek,
  toDayKey,
} from "@/lib/time";
import { useSearchParam } from "@/lib/use-search-param";
import { NewShiftDrawer } from "./new-shift-drawer";
import { ShiftDrawer } from "./shift-drawer";

const LABEL = "w-[168px]";

/** useSearchParams needs a Suspense boundary above it, so the page is a thin wrapper around the real view. */
export default function RosterPage() {
  return (
    <Suspense fallback={<Skeleton className="mt-6 h-[420px]" />}>
      <RosterView />
    </Suspense>
  );
}

/**
 * The view lives in the URL: /roster?week=2026-11-09&shift=<id>.
 * A refresh, a shared link and the Back button all show the same week, and the same open shift.
 */
function RosterView() {
  const { me, canManage } = useAuth();
  const shifts = useShifts();
  const [creating, setCreating] = useState(false);
  const [weekParam, setWeekParam] = useSearchParam("week");
  const [selectedId, setSelectedId] = useSearchParam("shift");
  const [now] = useState(() => Date.now());

  // Any day in ?week= works; it snaps to that week's Monday. A missing or invalid value means this week.
  const weekStart = useMemo(() => startOfWeek(parseDayKey(weekParam) ?? new Date()), [weekParam]);
  // Showing "this week" keeps the address clean, with no ?week= at all.
  const goToWeek = (d: Date) => setWeekParam(toDayKey(d) === toDayKey(startOfWeek(new Date())) ? null : toDayKey(d));

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const weekEnd = addDays(weekStart, 7);

  const inWeek = useMemo(
    () =>
      (shifts.data ?? []).filter((s) => {
        const t = new Date(s.startTime);
        return s.status !== "cancelled" && t >= weekStart && t < weekEnd;
      }),
    [shifts.data, weekStart, weekEnd],
  );

  // One row per person who has a shift this week, you first, then A to Z. Open shifts get their own row.
  const people = useMemo(() => {
    const m = new Map<string, string>();
    inWeek.forEach((s) => {
      const p = assigneeOf(s);
      const id = assigneeId(s);
      if (id && s.status !== "open") m.set(id, p?.name ?? m.get(id) ?? "Unknown");
    });
    return [...m.entries()].sort((a, b) => (a[0] === me?._id ? -1 : b[0] === me?._id ? 1 : a[1].localeCompare(b[1])));
  }, [inWeek, me]);

  const cell = (personId: string | null, day: Date) =>
    inWeek
      .filter((s) =>
        isSameDay(s.startTime, day) &&
        (personId === null ? s.status === "open" : s.status !== "open" && assigneeId(s) === personId),
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime));

  const hoursOf = (personId: string) =>
    inWeek
      .filter((s) => s.status !== "open" && assigneeId(s) === personId)
      .reduce((h, s) => h + hoursBetween(s.startTime, s.endTime), 0);

  const selected = shifts.data?.find((s) => s._id === selectedId) ?? null;
  const openCount = inWeek.filter((s) => s.status === "open").length;
  const rangeLabel = `${fmtDay(days[0])} – ${fmtDay(days[6])}`;
  const isThisWeek = isSameDay(weekStart, startOfWeek(new Date()));

  return (
    <>
      <div className="mb-5 mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="max-w-[22ch] text-[clamp(28px,4.2vw,44px)] font-extrabold leading-[1.04] tracking-[-0.035em]">
            Roster
          </h1>
          <p className="num mt-2 text-[14px] text-on-desk-muted">
            {rangeLabel}
            {!shifts.isLoading && ` · ${inWeek.length} ${inWeek.length === 1 ? "shift" : "shifts"}`}
            {openCount > 0 && ` · ${openCount} open`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="desk" aria-label="Previous week" onClick={() => goToWeek(addDays(weekStart, -7))}>
            <ChevronLeft className="size-5" aria-hidden />
          </Button>
          <Button variant="desk" disabled={isThisWeek} onClick={() => setWeekParam(null)}>
            This Week
          </Button>
          <Button variant="desk" aria-label="Next week" onClick={() => goToWeek(addDays(weekStart, 7))}>
            <ChevronRight className="size-5" aria-hidden />
          </Button>
          {canManage && (
            <Button variant="stamp" onClick={() => setCreating(true)}>
              New Shift
            </Button>
          )}
        </div>
      </div>

      {shifts.error ? (
        <div className="mb-4 max-w-[640px] rounded-card bg-paper p-3">
          <ErrorNote error={shifts.error} />
          <Button className="mt-2" onClick={() => shifts.refetch()}>Try Again</Button>
        </div>
      ) : null}

      {shifts.isLoading ? (
        <div className="overflow-hidden rounded-card bg-paper" aria-busy="true" aria-label="Loading roster">
          <div className="h-11 border-b-2 border-dashed border-rule" />
          {Array.from({ length: 5 }).map((_, r) => (
            <div key={r} className="flex h-[76px] items-center gap-3 border-b border-[#d6cba4] px-3 last:border-b-0">
              <Skeleton className={`h-4 ${LABEL} bg-paper-2`} />
              <Skeleton className="h-12 flex-1 bg-paper-2" />
            </div>
          ))}
        </div>
      ) : inWeek.length === 0 ? (
        <EmptyState
          title="No shifts this week"
          body="Nothing is scheduled for these days. Use the arrows to look at another week."
        />
      ) : (
        <div className="overflow-x-auto rounded-card bg-paper text-ink shadow-[0_1px_0_#00000040]">
          <table className="w-full min-w-[920px] table-fixed border-collapse">
            <caption className="sr-only">Shifts for {rangeLabel}, one row per person</caption>
            <colgroup>
              <col className={LABEL} />
              {days.map((d) => (
                <col key={d.toISOString()} />
              ))}
            </colgroup>
            <thead>
              <tr className="border-b-2 border-dashed border-rule">
                <th scope="col" className="px-3 py-3 text-left text-[13px] font-semibold text-ink-muted">Person</th>
                {days.map((d) => {
                  const today = isSameDay(d, now);
                  return (
                    <th
                      key={d.toISOString()}
                      scope="col"
                      aria-current={today ? "date" : undefined}
                      className={clsx("num px-2 py-3 text-left text-[13px] font-semibold", today ? "bg-paper-2 text-ink" : "text-ink-muted")}
                    >
                      {fmtDay(d)}
                      {today && <span className="stamp ml-2 text-stamp-in">Today</span>}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {people.map(([id, name]) => (
                <tr key={id} className="border-b border-[#d6cba4]">
                  <th scope="row" className="px-3 py-2.5 text-left align-top font-normal">
                    <span className="block truncate font-bold">
                      {name}
                      {id === me?._id && <span className="font-normal text-ink-muted"> (you)</span>}
                    </span>
                    <span className="num text-[12px] text-ink-muted">{fmtHours(hoursOf(id))} this week</span>
                  </th>
                  {days.map((d) => (
                    <Cell key={d.toISOString()} shifts={cell(id, d)} today={isSameDay(d, now)} onPick={setSelectedId} />
                  ))}
                </tr>
              ))}
              {openCount > 0 && (
                <tr>
                  <th scope="row" className="px-3 py-2.5 text-left align-top font-normal">
                    <span className="block font-bold text-stamp-red">Open Shifts</span>
                    <span className="num text-[12px] text-ink-muted">{openCount} unfilled</span>
                  </th>
                  {days.map((d) => (
                    <Cell key={d.toISOString()} shifts={cell(null, d)} today={isSameDay(d, now)} onPick={setSelectedId} />
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <ShiftDrawer shift={selected} now={now} onClose={() => setSelectedId(null)} />
      {canManage && <NewShiftDrawer open={creating} onClose={() => setCreating(false)} day={isThisWeek ? new Date(now) : weekStart} />}
    </>
  );
}

function Cell({ shifts, today, onPick }: { shifts: Shift[]; today: boolean; onPick: (id: string) => void }) {
  return (
    <td className={clsx("min-w-0 space-y-1.5 p-1.5 align-top", today && "bg-paper-2")}>
      {shifts.map((s) => {
        const open = s.status === "open";
        const long = isLongShift(s);
        const label = open ? "Open" : s.status === "completed" ? "Completed" : "Confirmed";
        return (
          <button
            key={s._id}
            type="button"
            onClick={() => onPick(s._id)}
            aria-label={`${label}${long ? ", over 8 hours" : ""}, ${fmtTime(s.startTime)} to ${fmtTime(s.endTime)}`}
            className={clsx(
              "block min-h-11 w-full rounded-card px-2 py-1.5 text-left transition-transform duration-150 ease-out hover:-translate-y-0.5 active:scale-[0.97]",
              open
                ? "border-2 border-dashed border-ink-muted bg-transparent"
                : s.status === "completed"
                  ? "border-l-4 border-ok bg-white/60"
                  : long
                    ? "border-l-4 border-stamp-red bg-white/70"
                    : "border-l-4 border-stamp-in bg-white/70",
            )}
          >
            <span className="num block whitespace-nowrap text-[12px] font-medium leading-tight">
              {fmtTime(s.startTime)}–{fmtTime(s.endTime)}
            </span>
            <span className={clsx("block text-[11px] font-semibold leading-tight", long ? "text-stamp-red" : "text-ink-muted")}>
              {long ? "Over 8 h" : label}
            </span>
          </button>
        );
      })}
    </td>
  );
}
