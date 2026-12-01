"use client";

import { useEffect } from "react";
import { ErrorPanel } from "@/components/error-panel";

/**
 * Catches a crash inside any page after sign-in. The header and menu stay, only the page area is replaced,
 * so one broken component never blanks the whole app. In this Next version the recovery prop is `retry`.
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    // Hook for an error-reporting service (Phase 7). For now it lands in the browser console.
    console.error(error);
  }, [error]);

  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  return (
    <ErrorPanel
      title="This page hit a problem"
      body="Nothing you did caused this, and your data is safe. Try again, and if it keeps happening send us the reference below."
      digest={digest}
      onRetry={retry}
    />
  );
}
