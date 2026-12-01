"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { PunchControls } from "@/components/punch-controls";
import { Button, EmptyState, ErrorNote, Skeleton } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { useAnalytics, useShifts } from "@/lib/api/hooks";
import { useLiveAttendance } from "@/lib/use-live-attendance";
import { assigneeId, assigneeOf, dayLabel, fmtTime, isSameDay } from "@/lib/time";
import { useSearchParam } from "@/lib/use-search-param";

const RANGES = [7, 14, 30];
const DEFAULT_RANGE = 7;

/** useSearchParams needs a Suspense boundary above it, so the page is a thin wrapper around the real view. */
export default function AttendancePage() {
  return (
    <Suspense fallback={<Skeleton className="mt-6 h-[420px]" />}>
      <AttendanceView />
    </Suspense>
  );
}

/** The chart range lives in the URL: /attendance?days=14. Anything that isn't 7, 14 or 30 falls back to 7. */
function AttendanceView() {
  const { me } = useAuth();
  const shifts = useShifts();
  const live = useLiveAttendance(60);
  const [daysParam, setDaysParam] = useSearchParam("days");
  const parsed = Number(daysParam);
  const days = RANGES.includes(parsed) ? parsed : DEFAULT_RANGE;
  const setDays = (n: number) => setDaysParam(n === DEFAULT_RANGE ? null : String(n));
  const analytics = useAnalytics(days);

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const mine = useMemo(
    () =>
      (shifts.data ?? [])
        .filter(
          (s) =>
            assigneeId(s) === me?._id &&
            (s.status === "scheduled" || s.status === "claimed") &&
            isSameDay(s.startTime, now) &&
            new Date(s.endTime).getTime() > now,
        )
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [shifts.data, me, now],
  );

  const names = useMemo(() => {
    const m = new Map<string, string>();
    (shifts.data ?? []).forEach((s) => {
      const p = assigneeOf(s);
      if (p) m.set(p._id, p.name);
    });
    if (me) m.set(me._id, me.name);
    return m;
  }, [shifts.data, me]);

  const rows = analytics.data ?? [];
  const totalIn = rows.reduce((n, r) => n + r.clockins, 0);
  const totalHours = rows.reduce((n, r) => n + r.totalHours, 0);
  const maxIn = Math.max(1, ...rows.map((r) => r.clockins));

  return (
    <>
      <div className="mb-5 mt-6">
        <h1 className="max-w-[22ch] text-[clamp(28px,4.2vw,44px)] font-extrabold leading-[1.04] tracking-[-0.035em]">
          Attendance
        </h1>
        <p className="mt-2 max-w-[62ch] text-on-desk-muted">
          Clock in when you are at the shift location and clock out when you finish. Everyone’s punches appear live on the right.
        </p>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid gap-8">
          <section aria-labelledby="punch-h">
            <h2 id="punch-h" className="mb-2 text-[13px] font-bold text-on-desk-muted">
              Your Shifts Today
            </h2>
            {shifts.error ? (
              <div className="mb-3 rounded-card bg-paper p-3">
                <ErrorNote error={shifts.error} />
                <Button className="mt-2" onClick={() => shifts.refetch()}>Try Again</Button>
              </div>
            ) : null}
            {shifts.isLoading ? (
              <Skeleton className="h-[236px]" />
            ) : mine.length === 0 ? (
              <EmptyState
                title="No shift to clock into"
                body="Shifts assigned to you that start today and haven’t ended show up here. Check Open Shifts if you want extra hours."
              />
            ) : (
              <ul className="grid max-w-[460px] gap-3">
                {mine.map((s) => (
                  <li key={s._id} className="rounded-card bg-paper p-4 text-ink shadow-[0_1px_0_#00000040]">
                    <PunchControls shift={s} />
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 max-w-[62ch] text-[13px] text-on-desk-muted">
              Clock-in allows 5 attempts a minute, and only works inside the radius set for the shift’s location.
            </p>
          </section>

          <section aria-labelledby="hist-h">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              <h2 id="hist-h" className="text-[13px] font-bold text-on-desk-muted">
                Company Clock-Ins
              </h2>
              <div role="group" aria-label="Range" className="flex overflow-hidden rounded-card border border-desk-line">
                {RANGES.map((r) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={days === r}
                    onClick={() => setDays(r)}
                    className={clsx(
                      "num min-h-11 min-w-14 px-3 text-[13px] font-semibold transition-colors duration-150",
                      days === r ? "bg-paper text-ink" : "text-on-desk-muted hover:bg-desk-2 hover:text-on-desk",
                    )}
                  >
                    {r} days
                  </button>
                ))}
              </div>
            </div>

            {analytics.error ? (
              <div className="rounded-card bg-paper p-3">
                <ErrorNote error={analytics.error} />
                <Button className="mt-2" onClick={() => analytics.refetch()}>Try Again</Button>
              </div>
            ) : analytics.isLoading ? (
              <Skeleton className="h-[260px]" />
            ) : totalIn === 0 ? (
              <EmptyState
                title={`No clock-ins in the last ${days} days`}
                body="Counts start as soon as someone clocks in. Dates are shown in UTC, the way the server records them."
              />
            ) : (
              <div className="rounded-card bg-paper p-4 text-ink shadow-[0_1px_0_#00000040]">
                <dl className="mb-4 flex gap-8">
                  <div>
                    <dt className="text-[13px] text-ink-muted">Clock-ins</dt>
                    <dd className="num text-[30px] leading-none tracking-tight">{totalIn}</dd>
                  </div>
                  <div>
                    <dt className="text-[13px] text-ink-muted">Hours worked</dt>
                    <dd className="num text-[30px] leading-none tracking-tight">{Math.round(totalHours * 10) / 10}</dd>
                  </div>
                </dl>
                <ul className="flex h-[150px] items-end gap-1.5 border-b-2 border-dashed border-rule">
                  {rows.map((r) => (
                    <li
                      key={r.date}
                      className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1"
                      title={`${r.date}: ${r.clockins} clock-ins, ${r.totalHours.toFixed(1)} h`}
                    >
                      <span className="num text-center text-[11px] text-ink-muted">{r.clockins || ""}</span>
                      <span
                        className="block w-full rounded-t-[3px] bg-stamp-in"
                        style={{ height: `${(r.clockins / maxIn) * 100}%`, minHeight: r.clockins ? 3 : 0 }}
                      />
                    </li>
                  ))}
                </ul>
                <ul className="mt-1 flex gap-1.5" aria-hidden="true">
                  {rows.map((r) => (
                    <li key={r.date} className="num min-w-0 flex-1 truncate text-center text-[10px] text-ink-muted">
                      {r.date.slice(8)}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[12px] text-ink-muted">Bars are clock-ins per day. Hover a bar for that day’s hours.</p>
              </div>
            )}
          </section>
        </div>

        <section aria-labelledby="live-h">
          <div className="mb-2 flex items-center justify-between">
            <h2 id="live-h" className="text-[13px] font-bold text-on-desk-muted">Live Activity</h2>
            <span className="flex items-center gap-2 text-[13px] text-on-desk-muted">
              <i aria-hidden className={`size-2 rounded-full ${live.connected ? "animate-pulse bg-[#7ee0a6]" : "bg-on-desk-muted"}`} />
              <span className="num">{live.connected ? "Live" : "Reconnecting…"}</span>
            </span>
          </div>
          {live.events.length === 0 ? (
            <EmptyState
              title="Waiting for punches"
              body="Clock-ins and clock-outs across your company appear here the moment they happen."
            />
          ) : (
            <ul aria-live="polite" className="rounded-card bg-paper text-ink shadow-[0_1px_0_#00000040]">
              {live.events.map((e, i) => (
                <li
                  key={`${e.time}-${i}`}
                  className="flex items-center justify-between gap-3 border-b border-[#d6cba4] px-4 py-2.5 last:border-b-0"
                >
                  <span className="min-w-0 truncate">
                    <b className="font-semibold">{names.get(e.employeeId) ?? "A teammate"}</b>{" "}
                    <span className={e.status === "clocked-in" ? "text-stamp-in" : "text-ink-muted"}>
                      {e.status === "clocked-in" ? "clocked in" : "clocked out"}
                    </span>
                  </span>
                  <span className="num shrink-0 text-[13px] text-ink-muted">
                    {isSameDay(e.time, now) ? "" : `${dayLabel(e.time, now)} `}
                    {fmtTime(e.time)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
