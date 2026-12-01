"use client";

import { useState } from "react";
import Link from "next/link";
import { Sheet } from "@/components/sheet";
import { Button, ErrorNote } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { useClaimShift, useLocationNames, useReleaseShift } from "@/lib/api/hooks";
import type { Shift } from "@/lib/api/types";
import { assigneeId, assigneeOf, dayLabel, fmtHours, fmtTime, hoursBetween, isLongShift } from "@/lib/time";

const STATUS: Record<Shift["status"], { label: string; tone: string }> = {
  scheduled: { label: "Confirmed", tone: "text-stamp-in" },
  claimed: { label: "Confirmed", tone: "text-stamp-in" },
  open: { label: "Open Shift", tone: "text-stamp-red" },
  completed: { label: "Completed", tone: "text-ok" },
  cancelled: { label: "Cancelled", tone: "text-ink-muted" },
};

/** Inspect one shift and act on it. Only actions the API supports are offered: claim, release. */
export function ShiftDrawer({ shift, now, onClose }: { shift: Shift | null; now: number; onClose: () => void }) {
  const { me } = useAuth();
  const claim = useClaimShift(me ? { _id: me._id, name: me.name, email: me.email } : null);
  const release = useReleaseShift();
  const places = useLocationNames();
  const [asking, setAsking] = useState(false);

  function close() {
    claim.reset();
    release.reset();
    setAsking(false);
    onClose();
  }

  const person = shift ? assigneeOf(shift) : null;
  const mine = shift ? assigneeId(shift) === me?._id : false;
  const status = shift ? STATUS[shift.status] : null;
  const error = claim.error ?? release.error;
  const upcoming = shift ? new Date(shift.endTime).getTime() > now : false;

  return (
    <Sheet
      open={!!shift}
      onClose={close}
      title="Shift Details"
      description={shift ? `No. ${shift._id.slice(-4).toUpperCase()}` : undefined}
    >
      {shift && status && (
        <div className="grid gap-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`stamp ${status.tone}`}>{status.label}</span>
            {isLongShift(shift) && <span className="stamp text-stamp-red">Over 8&nbsp;h</span>}
          </div>

          <dl className="grid grid-cols-[110px_1fr] gap-x-2 gap-y-3 text-[15px]">
            <dt className="text-ink-muted">Day</dt>
            <dd>{dayLabel(shift.startTime, now)}</dd>
            <dt className="text-ink-muted">Time</dt>
            <dd className="num">
              {fmtTime(shift.startTime)} – {fmtTime(shift.endTime)}
            </dd>
            <dt className="text-ink-muted">Length</dt>
            <dd className="num">{fmtHours(hoursBetween(shift.startTime, shift.endTime))}</dd>
            <dt className="text-ink-muted">Location</dt>
            <dd>{places.get(shift.locationId) ?? "Unknown location"}</dd>
            <dt className="text-ink-muted">Assigned to</dt>
            <dd>
              {person ? (
                <>
                  {person.name}
                  {mine && " (you)"}
                  <span className="block text-[13px] text-ink-muted">{person.email}</span>
                </>
              ) : mine ? (
                `${me?.name} (you)`
              ) : (
                "Nobody yet"
              )}
            </dd>
          </dl>

          {shift.status === "open" && person && (
            <p className="text-[13px] text-ink-muted">
              {mine ? "You released this shift. It stays yours until someone claims it." : `${person.name} released this shift.`}
            </p>
          )}

          {error ? <ErrorNote error={error} /> : null}

          <div className="grid gap-2 border-t-2 border-dashed border-rule pt-4">
            {shift.status === "open" && upcoming && (
              <Button
                variant="stamp"
                loading={claim.isPending}
                onClick={() => {
                  release.reset();
                  claim.mutate(shift._id, { onSuccess: close });
                }}
              >
                {mine ? "Take Back This Shift" : "Claim This Shift"}
              </Button>
            )}

            {mine && shift.status === "scheduled" && upcoming && !asking && (
              <Button onClick={() => setAsking(true)}>Release to Open Shifts</Button>
            )}
            {asking && (
              <div className="rounded-card border border-dashed border-rule bg-paper-2 p-3">
                <p className="mb-2 text-[13px] text-ink-muted">
                  Anyone can claim it once it is released. It stays yours until someone does.
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="stamp"
                    loading={release.isPending}
                    onClick={() => {
                      claim.reset();
                      release.mutate(shift._id, { onSuccess: close });
                    }}
                  >
                    Release Shift
                  </Button>
                  <Button onClick={() => setAsking(false)}>Keep It</Button>
                </div>
              </div>
            )}

            {mine && (shift.status === "scheduled" || shift.status === "claimed") && upcoming && (
              <Link
                href="/attendance"
                className="inline-flex min-h-11 items-center justify-center rounded-card border-2 border-ink px-4 text-[15px] font-bold text-ink transition-colors duration-150 hover:bg-ink hover:text-paper"
              >
                Go to Attendance
              </Link>
            )}

            {!upcoming && <p className="text-[13px] text-ink-muted">This shift has ended, so there is nothing to change.</p>}
          </div>
        </div>
      )}
    </Sheet>
  );
}
