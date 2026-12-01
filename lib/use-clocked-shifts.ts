"use client";

import { useCallback, useEffect, useState } from "react";

const KEY = "shiftsync.clockedIn";
const EVENT = "shiftsync:clocked";

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function write(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {}
  // Tell every other copy of this hook on the page.
  window.dispatchEvent(new Event(EVENT));
}

/** The API cannot say which shifts you are clocked into, so this device remembers it. */
export function useClockedShifts() {
  const [ids, setIds] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => setIds(read());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const add = useCallback((id: string) => write([...new Set([...read(), id])]), []);
  const remove = useCallback((id: string) => write(read().filter((x) => x !== id)), []);

  return { ids, add, remove };
}
