// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fieldProps, validateForm } from "@/lib/forms";

const Schema = z.object({
  name: z.string().min(1, "Enter a name."),
  email: z.email("Enter an email."),
  role: z.enum(["a", "b"], "Choose a role."),
});

function formWith(values: Record<string, string>) {
  const form = document.createElement("form");
  for (const [name, value] of Object.entries(values)) {
    const input = document.createElement("input");
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  return form;
}

describe("validateForm", () => {
  it("returns the typed data when everything is fine", () => {
    const r = validateForm(Schema, formWith({ name: "Amira", email: "a@b.co", role: "a" }));
    expect(r).toEqual({ ok: true, data: { name: "Amira", email: "a@b.co", role: "a" } });
  });

  it("gives one message per field", () => {
    const r = validateForm(Schema, formWith({ name: "", email: "x", role: "z" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors).toEqual({ name: "Enter a name.", email: "Enter an email.", role: "Choose a role." });
  });

  it("moves keyboard focus to the first bad field, in page order", () => {
    const form = formWith({ name: "Amira", email: "x", role: "z" }); // name is fine; email is the first problem
    validateForm(Schema, form);
    expect((document.activeElement as HTMLInputElement).name).toBe("email");
  });

  it("does not move focus when the form is valid", () => {
    const form = formWith({ name: "Amira", email: "a@b.co", role: "a" });
    (form.elements.namedItem("role") as HTMLInputElement).focus();
    validateForm(Schema, form);
    expect((document.activeElement as HTMLInputElement).name).toBe("role");
  });
});

describe("fieldProps", () => {
  it("links an invalid input to its message for screen readers", () => {
    expect(fieldProps({ email: "Enter an email." }, "email")).toEqual({
      name: "email",
      "aria-invalid": true,
      "aria-describedby": "email-error",
    });
  });

  it("adds nothing extra to a fine input", () => {
    expect(fieldProps({}, "email")).toEqual({ name: "email", "aria-invalid": undefined, "aria-describedby": undefined });
  });
});
