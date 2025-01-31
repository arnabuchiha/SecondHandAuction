// services/CronJobEmulator.ts

export class CronJobEmulator {
  private timer?: NodeJS.Timeout;
  private readonly cronPattern: string;
  private readonly callback: () => Promise<void>;
  private running: boolean = false;

  constructor(cronPattern: string, callback: () => Promise<void>) {
    this.cronPattern = cronPattern;
    this.callback = callback;
  }

  public start() {
    this.running = true;
    this.scheduleNext();
  }

  public stop() {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
    }
  }

  private scheduleNext() {
    if (!this.running) return;

    const nextRun = this.calculateNextRun();
    const now = Date.now();
    const delay = Math.max(nextRun - now, 0);

    this.timer = setTimeout(async () => {
      try {
        await this.callback();
      } catch (error) {
        console.error("Cron job error:", error);
      }
      this.scheduleNext();
    }, delay);
  }

  private calculateNextRun(): number {
    const [minute, hour, day, month, weekday] = this.cronPattern.split(" ");
    const date = new Date();

    // Simple implementation for "* * * * *" pattern (every minute)
    if (this.cronPattern === "* * * * *") {
      date.setMinutes(date.getMinutes() + 1);
      date.setSeconds(0);
      date.setMilliseconds(0);
      return date.getTime();
    }

    // Add more complex pattern handling here if needed
    throw new Error("Unsupported cron pattern");
  }
}
