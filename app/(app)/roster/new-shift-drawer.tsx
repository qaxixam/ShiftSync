"use client";

import { useState } from "react";
import Link from "next/link";
import { Sheet } from "@/components/sheet";
import { Button, ErrorNote, Field, inputCls } from "@/components/ui";
import { useCreateShift, useEmployees, useLocations } from "@/lib/api/hooks";
import { NewShiftForm } from "@/lib/api/schemas";
import { fieldProps, validateForm, type FormErrors } from "@/lib/forms";
import { toLocalInput } from "@/lib/time";

/**
 * Create a shift (admin or manager). A person is required: the API gives a shift with no person the
 * "scheduled" status, and nobody can claim or release a shift in that state.
 */
export function NewShiftDrawer({ open, onClose, day }: { open: boolean; onClose: () => void; day: Date }) {
  const locations = useLocations();
  const people = useEmployees(true);
  const create = useCreateShift();
  const [errors, setErrors] = useState<FormErrors>({});

  const start = new Date(day);
  start.setHours(9, 0, 0, 0);
  const end = new Date(day);
  end.setHours(17, 0, 0, 0);

  function close() {
    create.reset();
    setErrors({});
    onClose();
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const checked = validateForm(NewShiftForm, e.currentTarget);
    if (!checked.ok) return setErrors(checked.errors);
    setErrors({});
    create.mutate(checked.data, { onSuccess: close });
  }

  const noLocations = !locations.isLoading && (locations.data ?? []).length === 0;
  const noPeople = !people.isLoading && (people.data ?? []).length === 0;

  return (
    <Sheet open={open} onClose={close} title="New Shift" description="It appears on the roster right away.">
      <form onSubmit={onSubmit} noValidate className="grid gap-4">
        {noLocations && (
          <p className="rounded-card border-2 border-stamp-red px-3 py-2 text-[14px] text-stamp-red">
            Every shift happens at a location. <Link href="/locations" className="font-bold underline">Add a location</Link> first.
          </p>
        )}
        {noPeople && (
          <p className="rounded-card border-2 border-stamp-red px-3 py-2 text-[14px] text-stamp-red">
            <Link href="/team" className="font-bold underline">Add a person</Link> first, so the shift has someone to go to.
          </p>
        )}
        <Field label="Location" name="locationId" error={errors.locationId}>
          <select {...fieldProps(errors, "locationId")} required defaultValue="" className={inputCls}>
            <option value="" disabled>Choose a location</option>
            {locations.data?.map((l) => (
              <option key={l._id} value={l._id}>{l.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Person" name="assignedTo" error={errors.assignedTo} hint="Once it is on their card they can release it to Open Shifts.">
          <select {...fieldProps(errors, "assignedTo")} required defaultValue="" className={inputCls}>
            <option value="" disabled>Choose a person</option>
            {people.data?.map((p) => (
              <option key={p._id} value={p._id}>{p.name}</option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Starts" name="start" error={errors.start}>
            <input {...fieldProps(errors, "start")} type="datetime-local" required defaultValue={toLocalInput(start)} className={`${inputCls} num`} />
          </Field>
          <Field label="Ends" name="end" error={errors.end}>
            <input {...fieldProps(errors, "end")} type="datetime-local" required defaultValue={toLocalInput(end)} className={`${inputCls} num`} />
          </Field>
        </div>
        {create.error ? <ErrorNote error={create.error} /> : null}
        <Button type="submit" variant="stamp" loading={create.isPending} disabled={noLocations || noPeople}>
          Create Shift
        </Button>
      </form>
    </Sheet>
  );
}
