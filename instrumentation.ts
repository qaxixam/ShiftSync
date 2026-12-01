import type { Instrumentation } from "next";

/** Variables the server cannot run without. Names only here, values live in .env.local. */
const REQUIRED = ["MONGODB_URI", "REDIS_URL", "JWT_SECRET"] as const;

/**
 * Runs once when the server starts. If a variable is missing it stops with a message that names it,
 * instead of failing later inside a request with something like "undefined is not a string".
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const missing = REQUIRED.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(
      `Missing environment variable${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. ` +
        `Copy .env.example to .env.local and fill them in.`,
    );
  }
  if ((process.env.JWT_SECRET as string).length < 32) {
    console.warn("JWT_SECRET is shorter than 32 characters. Use a long random value outside local development.");
  }
}

/** Every server error is logged once, with the route and the digest that the error screen shows to the user. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const message = err instanceof Error ? err.message : String(err);
  const digest = typeof err === "object" && err !== null && "digest" in err ? String(err.digest) : undefined;
  console.error(`[request error] ${request.method} ${request.path} (${context.routeType}) digest=${digest ?? "none"}: ${message}`);
};
