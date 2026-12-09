/** Allocation-free, one-second frame windows with sustained pressure and asymmetric recovery. */
export class AdaptiveResolution {
  scale = 1;
  averageMs = 0;
  overloadedAtFloor = false;
  private warmupMs = 2000;
  private windowMs = 0;
  private frames = 0;
  private slowMs = 0;
  private fastMs = 0;
  private cooldownMs = 0;

  reset(): void {
    this.scale = 1;
    this.suspend();
  }

  /** Ignore the interruption and two seconds of settling, preserving the current scale. */
  suspend(): void {
    this.warmupMs = 2000;
    this.windowMs = this.frames = this.slowMs = this.fastMs = 0;
    this.averageMs = 0;
    this.overloadedAtFloor = false;
  }

  update(frameMs: number, budgetMs: number, hidden = false): number {
    if (hidden || !Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 250) {
      this.suspend();
      return this.scale;
    }
    this.cooldownMs = Math.max(0, this.cooldownMs - frameMs);
    if (this.warmupMs > 0) {
      this.warmupMs -= frameMs;
      return this.scale;
    }
    this.windowMs += frameMs;
    this.frames++;
    if (this.windowMs < 1000) return this.scale;
    this.averageMs = this.windowMs / this.frames;
    const budget = Math.max(1000 / 120, budgetMs);
    this.slowMs = this.averageMs > budget * 1.15 ? this.slowMs + this.windowMs : 0;
    this.fastMs = this.averageMs < budget * 0.8 ? this.fastMs + this.windowMs : 0;
    this.windowMs = this.frames = 0;
    this.overloadedAtFloor = this.scale <= 0.6 && this.slowMs >= 2000;
    if (this.cooldownMs > 0) return this.scale;
    if (this.slowMs >= 2000 && this.scale > 0.6) {
      this.scale = Math.max(0.6, Math.round((this.scale - 0.1) * 100) / 100);
    } else if (this.fastMs >= 5000 && this.scale < 1) {
      this.scale = Math.min(1, Math.round((this.scale + 0.05) * 100) / 100);
    } else return this.scale;
    this.slowMs = this.fastMs = 0;
    this.cooldownMs = 2000;
    return this.scale;
  }
}
