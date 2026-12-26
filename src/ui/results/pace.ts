// The clock of the reveal: a chain of waits that the player can skip and that dies with the screen.
export class Pace {
  private alive = true;
  private skipping = false;
  private canSkip = false; // whether the wait under way may be cut short
  private wake: (() => void) | null = null;

  get skipped(): boolean {
    return this.skipping;
  }

  // Resolves false once the screen has gone: stop there. Returns at once after skip().
  wait(ms: number): Promise<boolean> {
    return this.skipping ? Promise.resolve(this.alive) : this.rest(ms, true);
  }

  // A wait that skip() does not shorten
  rest(ms: number, canSkip = false): Promise<boolean> {
    if (!this.alive) return Promise.resolve(false);
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.wake = null;
        this.canSkip = false;
        resolve(this.alive);
      };
      const timer = setTimeout(done, ms);
      this.wake = done;
      this.canSkip = canSkip;
    });
  }

  skip(): void {
    this.skipping = true;
    if (this.canSkip) this.wake?.();
  }

  stop(): void {
    this.alive = false;
    this.wake?.();
  }
}
