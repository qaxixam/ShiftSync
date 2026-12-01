"use client";

import { useEffect } from "react";
import { ErrorPanel } from "@/components/error-panel";

/** Same safety net for pages outside the signed-in area (sign in, register). */
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  return (
    <ErrorPanel
      title="Something went wrong"
      body="The page couldn’t load. Try again in a moment."
      digest={digest}
      onRetry={retry}
    />
  );
}
