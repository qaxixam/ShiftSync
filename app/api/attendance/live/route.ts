import redis from "@/lib/redis";
import { fail, getAuth } from "@/lib/api-helpers";

const HEARTBEAT_MS = 25_000;

/**
 * Server-sent events: one `data:` line per clock-in or clock-out in the caller's company.
 * Frames are written as bytes (a stream of plain strings is not valid), and a comment line goes out every
 * 25 seconds so proxies and load balancers do not cut an idle connection.
 */
export async function GET(req: Request) {
  const auth = getAuth(req);
  if (!auth) return fail(401, "No token provided");

  const channel = `attendance:${auth.companyId}`;
  const subscriber = redis.duplicate(); // a subscribed Redis connection can do nothing else
  const encoder = new TextEncoder();
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let closed = false;

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    subscriber.unsubscribe(channel).catch(() => {});
    subscriber.quit().catch(() => subscriber.disconnect());
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup(); // the client is gone
        }
      };
      subscriber.on("message", (_channel, message) => send(`data: ${message}\n\n`));
      try {
        await subscriber.subscribe(channel);
      } catch (err) {
        console.error("[api] live stream could not subscribe:", err);
        cleanup();
        controller.error(err);
        return;
      }
      send(": connected\n\n");
      heartbeat = setInterval(() => send(": ping\n\n"), HEARTBEAT_MS);
      req.signal.addEventListener("abort", cleanup);
    },
    cancel: cleanup,
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // tell nginx not to hold the stream back
    },
  });
}
