export function createRateLimiter(max, seconds, clock = Date.now) {
  const keys = new Map();
  const window = seconds * 1000;
  let nextCleanup = 0;
  return {
    allow(key) {
      const now = clock();
      if (now >= nextCleanup) {
        for (const [id, entry] of keys) {
          if (entry.last <= now - window) keys.delete(id);
        }
        nextCleanup = now + window;
      }
      let entry = keys.get(key);
      if (!entry) {
        entry = { times: [], cursor: 0, last: now };
        keys.set(key, entry);
      }
      const oldest = entry.times[entry.cursor];
      if (entry.times.length === max && oldest > now - window) {
        return { allowed: false, retry_after: Math.ceil((oldest + window - now) / 1000) };
      }
      entry.times[entry.cursor] = now;
      entry.cursor = (entry.cursor + 1) % max;
      entry.last = now;
      return { allowed: true, retry_after: 0 };
    },
  };
}
