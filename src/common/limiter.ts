/**
 * A small concurrency limiter. At most `maxConcurrent` tasks run at once; up to `maxQueue`
 * more wait their turn; anything beyond that is refused straight away with LimiterFullError,
 * so a flood is turned away cheaply instead of queueing without bound (SC1).
 */
export class LimiterFullError extends Error {
  constructor() {
    super('limiter full');
  }
}

export class Limiter {
  private running = 0;
  private readonly waiting: Array<() => void> = [];

  constructor(
    private readonly maxConcurrent: number,
    private readonly maxQueue: number,
  ) {}

  get stats() {
    return { running: this.running, waiting: this.waiting.length };
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.running >= this.maxConcurrent) {
      if (this.waiting.length >= this.maxQueue) throw new LimiterFullError();
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    } else {
      this.running += 1;
    }
    try {
      return await task();
    } finally {
      const next = this.waiting.shift();
      // Hand the slot straight to the next waiter, or free it.
      if (next) next();
      else this.running -= 1;
    }
  }
}
