"use client";

import { useState } from "react";
import { Sheet } from "@/components/sheet";
import { Button, EmptyState, ErrorNote, Field, Skeleton, inputCls } from "@/components/ui";
import { useAuth } from "@/lib/auth-context";
import { useAddEmployee, useEmployees } from "@/lib/api/hooks";
import { AddPersonForm } from "@/lib/api/schemas";
import { fieldProps, validateForm, type FormErrors } from "@/lib/forms";

const ROLE_TONE = { admin: "text-stamp-red", manager: "text-stamp-in", employee: "text-ink-muted" } as const;

export default function TeamPage() {
  const { me, canManage } = useAuth();
  const isAdmin = me?.role === "admin";
  const people = useEmployees(canManage);
  const add = useAddEmployee();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>({});

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const checked = validateForm(AddPersonForm, e.currentTarget);
    if (!checked.ok) return setErrors(checked.errors);
    setErrors({});
    const person = checked.data;
    add.mutate(person, {
      onSuccess: () => {
        setOpen(false);
        setNotice(`${person.name} was added. They can sign in with the email and password you set.`);
      },
    });
  }

  if (me && !canManage) {
    return (
      <div className="mt-6 max-w-[640px]">
        <EmptyState title="Team is for managers and admins" body="Ask a manager if you need to see who works at your company." />
      </div>
    );
  }

  return (
    <>
      <div className="mb-5 mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[clamp(28px,4.2vw,44px)] font-extrabold leading-[1.04] tracking-[-0.035em]">Team</h1>
          <p className="mt-2 text-on-desk-muted">Everyone at your company, and what they can do.</p>
        </div>
        {isAdmin && (
          <Button
            variant="stamp"
            onClick={() => {
              add.reset();
              setErrors({});
              setNotice(null);
              setOpen(true);
            }}
          >
            Add Person
          </Button>
        )}
      </div>

      <div role="status" aria-live="polite">
        {notice ? <p className="mb-3 max-w-[640px] rounded-card border-2 border-ok bg-paper px-3 py-2 text-[14px] font-semibold text-ok">{notice}</p> : null}
      </div>

      {people.error ? (
        <div className="mb-4 max-w-[640px] rounded-card bg-paper p-3">
          <ErrorNote error={people.error} />
          <Button className="mt-2" onClick={() => people.refetch()}>Try Again</Button>
        </div>
      ) : null}

      {people.isLoading ? (
        <div className="grid max-w-[720px] gap-2" aria-busy="true" aria-label="Loading team">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-[64px]" />
          ))}
        </div>
      ) : (people.data ?? []).length === 0 ? (
        <EmptyState title="Just you so far" body="Add managers and staff so you can put them on shifts." />
      ) : (
        <ul className="grid max-w-[720px] gap-2">
          {people.data!.map((p) => (
            <li key={p._id} className="flex items-center justify-between gap-3 rounded-card bg-paper px-4 py-3 text-ink shadow-[0_1px_0_#00000040]">
              <div className="min-w-0">
                <p className="truncate font-bold">
                  {p.name}
                  {p._id === me?._id && <span className="font-normal text-ink-muted"> (you)</span>}
                </p>
                <p className="truncate text-[13px] text-ink-muted">{p.email}</p>
              </div>
              <span className={`stamp capitalize ${ROLE_TONE[p.role]}`}>{p.role}</span>
            </li>
          ))}
        </ul>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title="Add Person" description="They sign in with this email and password.">
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <Field label="Name" name="name" error={errors.name}>
            <input {...fieldProps(errors, "name")} required autoComplete="off" className={inputCls} />
          </Field>
          <Field label="Email" name="email" error={errors.email}>
            <input {...fieldProps(errors, "email")} type="email" required autoComplete="off" spellCheck={false} className={inputCls} />
          </Field>
          <Field
            label="Temporary Password"
            name="password"
            error={errors.password}
            hint="At least 8 characters. Share it with them directly. There is no reset flow yet."
          >
            <input {...fieldProps(errors, "password")} type="password" required autoComplete="new-password" className={inputCls} />
          </Field>
          <Field label="Role" name="newRole" error={errors.newRole}>
            <select {...fieldProps(errors, "newRole")} defaultValue="employee" className={inputCls}>
              <option value="employee">Employee</option>
              <option value="manager">Manager</option>
            </select>
          </Field>
          {add.error ? <ErrorNote error={add.error} /> : null}
          <Button type="submit" variant="stamp" loading={add.isPending}>
            Add Person
          </Button>
        </form>
      </Sheet>
    </>
  );
}
