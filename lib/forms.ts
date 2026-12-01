import type { z } from "zod";

export type FormErrors = Record<string, string>;

export type FormResult<S extends z.ZodType> = { ok: true; data: z.output<S> } | { ok: false; errors: FormErrors };

/**
 * Reads a <form>, checks it against a schema, and returns one message per field.
 * On failure it also moves keyboard focus to the first field with a problem.
 */
export function validateForm<S extends z.ZodType>(schema: S, form: HTMLFormElement): FormResult<S> {
  const raw = Object.fromEntries(new FormData(form));
  const result = schema.safeParse(raw);
  if (result.success) return { ok: true, data: result.data };

  const errors: FormErrors = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !errors[key]) errors[key] = issue.message;
  }

  // Focus the first invalid field in page order, so a keyboard or screen-reader user lands on it.
  for (const el of Array.from(form.elements)) {
    const name = (el as HTMLInputElement).name;
    if (name && errors[name]) {
      (el as HTMLElement).focus();
      break;
    }
  }
  return { ok: false, errors };
}

/** Attributes that tie an input to its error message, for screen readers. */
export const fieldProps = (errors: FormErrors, name: string) => ({
  name,
  "aria-invalid": errors[name] ? (true as const) : undefined,
  "aria-describedby": errors[name] ? `${name}-error` : undefined,
});
