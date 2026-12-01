"use client";

import { useRef, useState } from "react";
import { Sheet } from "@/components/sheet";
import { Button, EmptyState, ErrorNote, Field, Skeleton, inputCls } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { useAddLocation, useLocations } from "@/lib/api/hooks";
import { AddLocationForm } from "@/lib/api/schemas";
import { fieldProps, validateForm, type FormErrors } from "@/lib/forms";

export default function LocationsPage() {
  const { me } = useAuth();
  const isAdmin = me?.role === "admin";
  const locations = useLocations();
  const add = useAddLocation();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [geoMsg, setGeoMsg] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});
  const latRef = useRef<HTMLInputElement>(null);
  const lngRef = useRef<HTMLInputElement>(null);

  function fillFromGps() {
    setGeoMsg(null);
    if (!navigator.geolocation) return setGeoMsg("This browser can’t share your location.");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (latRef.current) latRef.current.value = String(p.coords.latitude);
        if (lngRef.current) lngRef.current.value = String(p.coords.longitude);
      },
      () => setGeoMsg("Couldn’t get your location. Allow location access or type the coordinates."),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const checked = validateForm(AddLocationForm, e.currentTarget);
    if (!checked.ok) return setErrors(checked.errors);
    setErrors({});
    const { name, latitude, longitude, radius } = checked.data;
    add.mutate(
      { name, latitude, longitude, radiusMeters: radius },
      {
        onSuccess: () => {
          setOpen(false);
          setNotice(`${name} was added. Shifts can now happen there.`);
        },
      },
    );
  }

  return (
    <>
      <div className="mb-5 mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(28px,4.2vw,44px)] font-extrabold leading-[1.04] tracking-[-0.035em]">Locations</h1>
          <p className="mt-2 max-w-[60ch] text-on-desk-muted">
            Staff can only clock in within a location’s radius. Every shift happens at one location.
          </p>
        </div>
        {isAdmin && (
          <Button
            variant="stamp"
            onClick={() => {
              add.reset();
              setErrors({});
              setNotice(null);
              setGeoMsg(null);
              setOpen(true);
            }}
          >
            Add Location
          </Button>
        )}
      </div>

      <div role="status" aria-live="polite">
        {notice ? <p className="mb-3 max-w-[640px] rounded-card border-2 border-ok bg-paper px-3 py-2 text-[14px] font-semibold text-ok">{notice}</p> : null}
      </div>

      {locations.error ? (
        <div className="mb-4 max-w-[640px] rounded-card bg-paper p-3">
          <ErrorNote error={locations.error} />
          <Button className="mt-2" onClick={() => locations.refetch()}>Try Again</Button>
        </div>
      ) : null}

      {locations.isLoading ? (
        <div className="grid max-w-[720px] gap-2" aria-busy="true" aria-label="Loading locations">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-[64px]" />
          ))}
        </div>
      ) : (locations.data ?? []).length === 0 ? (
        <EmptyState
          title="No locations yet"
          body={isAdmin ? "Add the first location so shifts have somewhere to happen." : "An admin needs to add a location before shifts can be created."}
          action={isAdmin ? <Button variant="desk" onClick={() => setOpen(true)}>Add a Location</Button> : undefined}
        />
      ) : (
        <ul className="grid max-w-[720px] gap-2">
          {locations.data!.map((l) => (
            <li key={l._id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-card bg-paper px-4 py-3 text-ink shadow-[0_1px_0_#00000040]">
              <p className="font-bold">{l.name}</p>
              <p className="num text-[13px] text-ink-muted">
                {l.latitude.toFixed(4)}, {l.longitude.toFixed(4)} · {l.radiusMeters}&nbsp;m
              </p>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Add Location" description="Use the coordinates of the entrance.">
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <Field label="Name" name="name" error={errors.name}>
            <input {...fieldProps(errors, "name")} required autoComplete="off" className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Latitude" name="latitude" error={errors.latitude}>
              <input ref={latRef} {...fieldProps(errors, "latitude")} type="number" inputMode="decimal" step="any" required className={`${inputCls} num`} />
            </Field>
            <Field label="Longitude" name="longitude" error={errors.longitude}>
              <input ref={lngRef} {...fieldProps(errors, "longitude")} type="number" inputMode="decimal" step="any" required className={`${inputCls} num`} />
            </Field>
          </div>
          <div>
            <Button type="button" onClick={fillFromGps}>Use My Current Position</Button>
            {geoMsg && <p className="mt-2 text-[13px] text-stamp-red">{geoMsg}</p>}
          </div>
          <Field label="Clock-In Radius (m)" name="radius" error={errors.radius} hint="Leave empty for the default of 100 m.">
            <input {...fieldProps(errors, "radius")} type="number" inputMode="numeric" className={`${inputCls} num`} />
          </Field>
          {add.error ? <ErrorNote error={add.error} /> : null}
          <Button type="submit" variant="stamp" loading={add.isPending}>
            Add Location
          </Button>
        </form>
      </Sheet>
    </>
  );
}
