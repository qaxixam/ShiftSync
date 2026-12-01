"use client";

/**
 * Last resort: replaces the whole document when the root layout itself crashes.
 * It must bring its own <html> and <body>, and the app's CSS is not loaded here, so styles are inline.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#1f2b27",
          color: "#f2ebd3",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <title>ShiftSync · Something went wrong</title>
        <main role="alert" style={{ maxWidth: 480, padding: 24 }}>
          <h1 style={{ fontSize: 28, margin: "0 0 8px" }}>ShiftSync couldn’t start</h1>
          <p style={{ color: "#b7c2ba", margin: "0 0 16px" }}>Reload the page. If it keeps happening, send us the reference below.</p>
          {digest && <p style={{ fontFamily: "monospace", fontSize: 12 }}>Reference: {digest}</p>}
          <button
            type="button"
            onClick={() => retry()}
            style={{ minHeight: 44, padding: "0 16px", borderRadius: 6, border: 0, background: "#f4edd3", color: "#1b1a16", fontWeight: 700, fontSize: 15, cursor: "pointer" }}
          >
            Try Again
          </button>
        </main>
      </body>
    </html>
  );
}
