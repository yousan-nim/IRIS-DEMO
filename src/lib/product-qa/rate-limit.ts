export type RateLimiter = {
  consume(key: string, now?: number): boolean;
};

type RateLimiterOptions = {
  limit: number;
  windowMs: number;
};

export function createRateLimiter({
  limit,
  windowMs,
}: RateLimiterOptions): RateLimiter {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("Rate limit must be a positive integer.");
  }
  if (!Number.isFinite(windowMs) || windowMs <= 0) {
    throw new Error("Rate-limit window must be positive.");
  }

  const requestsByKey = new Map<string, number[]>();
  let lastSweep = Number.NEGATIVE_INFINITY;

  function removeExpiredRequests(now: number): void {
    if (now - lastSweep < windowMs) {
      return;
    }

    const cutoff = now - windowMs;
    for (const [key, timestamps] of requestsByKey) {
      const active = timestamps.filter((timestamp) => timestamp > cutoff);
      if (active.length === 0) {
        requestsByKey.delete(key);
      } else {
        requestsByKey.set(key, active);
      }
    }
    lastSweep = now;
  }

  return {
    consume(key, now = Date.now()) {
      removeExpiredRequests(now);
      const cutoff = now - windowMs;
      const active = (requestsByKey.get(key) ?? []).filter(
        (timestamp) => timestamp > cutoff,
      );

      if (active.length >= limit) {
        requestsByKey.set(key, active);
        return false;
      }

      active.push(now);
      requestsByKey.set(key, active);
      return true;
    },
  };
}
