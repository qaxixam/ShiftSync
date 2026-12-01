"use client";

import { useCallback, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** How long after our own write a different URL from Next counts as a stale, older update. */
const STALE_WINDOW_MS = 1500;

/**
 * One value that lives in the page's URL, like ?week=2026-11-16.
 * Reading comes from the URL, so a refresh, a shared link and the Back button all restore the same view.
 * Setting null removes the parameter and keeps the address clean.
 *
 * Changes use the browser's own history.replaceState / pushState, which Next.js wires into
 * useSearchParams. That updates the screen instantly. router.replace() would work too, but it asks the
 * server for the route again on every change, so a click would wait on the network before anything moved.
 *
 * Two quick changes in a row (close a drawer, open another) can let Next apply the older URL after the newer
 * one. If that happens within STALE_WINDOW_MS of our write, the newer value is put back.
 *
 * `history: "replace"` (default) swaps the current entry; `"push"` adds a Back-button step.
 * Any component that calls this must sit inside a <Suspense> boundary.
 */
export function useSearchParam(name: string) {
  const pathname = usePathname();
  const value = useSearchParams().get(name);
  const lastWrite = useRef<{ value: string | null; at: number } | null>(null);

  const write = useCallback(
    (next: string | null, history: "push" | "replace") => {
      // Read the live URL, not a captured copy, so two quick changes never overwrite each other.
      const params = new URLSearchParams(window.location.search);
      if (next === null) params.delete(name);
      else params.set(name, next);
      const query = params.toString();
      const url = query ? `${pathname}?${query}` : pathname;
      if (history === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [name, pathname],
  );

  const set = useCallback(
    (next: string | null, history: "push" | "replace" = "replace") => {
      lastWrite.current = { value: next, at: Date.now() };
      write(next, history);
    },
    [write],
  );

  useEffect(() => {
    const w = lastWrite.current;
    if (w && value !== w.value && Date.now() - w.at < STALE_WINDOW_MS) write(w.value, "replace");
  }, [value, write]);

  return [value, set] as const;
}
