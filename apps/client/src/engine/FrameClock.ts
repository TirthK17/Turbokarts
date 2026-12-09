/** Keeps rendering cadence independent of display refresh, without catch-up bursts. */
export class FrameClock {
  private lastFrameMs: number;
  private cadenceMs: number;

  constructor(nowMs: number) {
    this.lastFrameMs = this.cadenceMs = nowMs;
  }

  reset(nowMs: number): void {
    this.lastFrameMs = this.cadenceMs = nowMs;
  }

  next(nowMs: number, fpsLimit: number): number | null {
    const interval = fpsLimit > 0 ? 1000 / fpsLimit : 0;
    const elapsed = nowMs - this.cadenceMs;
    if (interval && elapsed + 0.01 < interval) return null;
    const frameSec = Math.max(0.001, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;
    // Retain the remainder so 60 FPS on a 144 Hz screen does not collapse to 48.
    this.cadenceMs = interval
      ? this.cadenceMs + Math.floor((elapsed + 0.01) / interval) * interval
      : nowMs;
    return frameSec;
  }
}
