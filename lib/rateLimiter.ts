import redis from "@/lib/redis";

/**
 * Counts one more attempt for `key` and says whether it is still within `limit` per `windowSeconds`.
 *
 * If Redis cannot be reached this lets the request through and logs it ("fail open"): a Redis outage should
 * not also lock everyone out of signing in. The cost is that limits are not enforced until Redis is back.
 */
export async function checkRateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    const count = await redis.incr(key);

    if (count === 1) {
      await redis.expire(key, windowSeconds);
    }

    return count <= limit;
  } catch (err) {
    console.error(`[rate limit] Redis unavailable, allowing "${key}":`, err);
    return true;
  }
}
