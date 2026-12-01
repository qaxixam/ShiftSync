"use client";

import { Loader2 } from "lucide-react";
import clsx from "clsx";

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "stamp" | "outline" | "desk";
  loading?: boolean;
};

/** One button pair: navy "stamp" for the main action, outlined for the rest. 44px minimum height. */
export function Button({ variant = "outline", loading, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-card px-4 text-[15px] font-bold transition-[background-color,color,scale] duration-150 ease-out active:scale-[0.96] disabled:cursor-not-allowed disabled:opacity-60",
        variant === "stamp" && "bg-stamp-in text-white hover:bg-[#27458a]",
        variant === "outline" && "border-2 border-ink text-ink hover:bg-ink hover:text-paper",
        // for buttons that sit on the dark desk instead of on paper
        variant === "desk" && "border-2 border-on-desk-muted text-on-desk hover:bg-on-desk hover:text-ink",
        className,
      )}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/**
 * A labelled input. Pass `name` and `error` to show the problem right under the input;
 * the input itself gets the matching aria attributes from fieldProps() in lib/forms.ts.
 */
export function Field({
  label,
  hint,
  name,
  error,
  children,
}: {
  label: string;
  hint?: string;
  name?: string;
  error?: string;
  children: React.ReactNode;
}) {
  // The hint and the error sit outside the <label>, so they are not read out as part of the input's name.
  // An error is tied to the input with aria-describedby (see fieldProps), so it is read when the input has focus.
  return (
    <div>
      <label className="block">
        <span className="mb-1 block text-[13px] font-semibold text-ink">{label}</span>
        {children}
      </label>
      {error ? (
        <span id={name ? `${name}-error` : undefined} className="mt-1 block text-[13px] font-semibold text-stamp-red">
          {error}
        </span>
      ) : (
        hint && <span className="mt-1 block text-[12px] text-ink-muted">{hint}</span>
      )}
    </div>
  );
}

/** Input that sits on a paper card. */
export const inputCls =
  "min-h-11 w-full rounded-card border border-rule bg-[#fbf7e6] px-3 text-[15px] text-ink [color-scheme:light] transition-[border-color] duration-150 placeholder:text-ink-muted hover:border-ink-muted aria-[invalid=true]:border-2 aria-[invalid=true]:border-stamp-red";

/** Placeholder block. Give it the exact size of the thing it stands in for. */
export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={clsx("animate-pulse rounded-card bg-desk-2", className)} />
);

/** Empty state on the dark desk: says what is missing and what to do. */
export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-card border-2 border-dashed border-on-desk-muted/60 px-5 py-6">
      <div>
        <p className="font-bold">{title}</p>
        <p className="mt-1 max-w-[52ch] text-on-desk-muted">{body}</p>
      </div>
      {action}
    </div>
  );
}

/** Error that sits on a paper card: stamped in red, says what to do next. */
export function ErrorNote({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : "Something went wrong. Try again.";
  return (
    // Focus moves to the error so keyboard and screen-reader users land on what went wrong.
    <p
      ref={(el) => el?.focus()}
      tabIndex={-1}
      role="alert"
      className="rounded-card border-2 border-stamp-red px-3 py-2 text-[14px] font-semibold text-stamp-red outline-none"
    >
      {message}
    </p>
  );
}
