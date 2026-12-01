"use client";

import { useState } from "react";
import { MapPin } from "lucide-react";
import { Button, ErrorNote } from "@/components/ui";
import { useClockIn, useClockOut } from "@/lib/api/hooks";
import type { Shift } from "@/lib/api/types";
import { useClockedShifts } from "@/lib/use-clocked-shifts";
import { fmtTime } from "@/lib/time";

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser can’t share your location."));
    navigator.geolocation.getCurrentPosition(
      resolve,
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? "Location access is blocked. Allow it in your browser settings to clock in."
              : "Couldn’t get your location. Try again.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  });
}

/**
 * Clock in or out of one shift, on a paper card. The API checks you are inside the shift location's radius
 * and allows 5 clock-in attempts a minute; both errors come back as plain messages and are shown as they are.
 */
export function PunchControls({ shift }: { shift: Shift }) {
  const clocked = useClockedShifts();
  const clockIn = useClockIn();
  const clockOut = useClockOut();
  const [geoError, setGeoError] = useState<string | null>(null);

  const isIn = clocked.ids.includes(shift._id);
  const error = geoError ? new Error(geoError) : (clockIn.error ?? clockOut.error);

  async function onClockIn() {
    setGeoError(null);
    clockIn.reset();
    try {
      const pos = await getPosition();
      clockIn.mutate(
        { shiftId: shift._id, latitude: pos.coords.latitude, longitude: pos.coords.longitude },
        { onSuccess: () => clocked.add(shift._id) },
      );
    } catch (e) {
      setGeoError((e as Error).message);
    }
  }

  return (
    <div className="grid gap-3">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-ok">
        <MapPin className="size-4" strokeWidth={1.6} aria-hidden />
        {isIn ? "You are clocked in" : "Clock in at the shift location"}
      </p>
      <div className="rounded-card border border-dashed border-rule bg-paper-2 px-3.5 py-3">
        <p className="text-[13px] text-ink-muted">Shift</p>
        <p className="num text-[30px] leading-[1.1] tracking-tight">
          {fmtTime(shift.startTime)} – {fmtTime(shift.endTime)}
        </p>
      </div>
      {error ? <ErrorNote error={error} /> : null}
      {isIn ? (
        <Button
          loading={clockOut.isPending}
          className="min-h-14 text-[17px]"
          onClick={() => {
            setGeoError(null);
            clockOut.reset();
            clockOut.mutate({ shiftId: shift._id }, { onSuccess: () => clocked.remove(shift._id) });
          }}
        >
          Clock Out
        </Button>
      ) : (
        <Button variant="stamp" loading={clockIn.isPending} className="min-h-14 text-[17px]" onClick={onClockIn}>
          Clock In
        </Button>
      )}
    </div>
  );
}
