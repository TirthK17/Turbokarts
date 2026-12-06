import { GAME_CONFIG } from '@tka/shared';

interface RateBucket {
  windowStartMs: number;
  count: number;
  violations: number;
}

export class ClientRateLimiter {
  private buckets = new Map<string, RateBucket>();

  allow(sessionId: string, maxPerSec = GAME_CONFIG.maxInputRatePerSec): { ok: boolean; shouldKick: boolean } {
    const now = Date.now();
    let bucket = this.buckets.get(sessionId);
    if (!bucket || now - bucket.windowStartMs >= 1000) {
      bucket = { windowStartMs: now, count: 0, violations: bucket?.violations ?? 0 };
      this.buckets.set(sessionId, bucket);
    }
    bucket.count += 1;
    if (bucket.count > maxPerSec) {
      bucket.violations += 1;
      return { ok: false, shouldKick: bucket.violations >= 8 };
    }
    return { ok: true, shouldKick: false };
  }

  clear(sessionId: string): void {
    this.buckets.delete(sessionId);
  }
}
