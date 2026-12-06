import { logger } from "./logger";

export type OsrmKind = "table" | "route";

type QueueItem = {
  kind: OsrmKind;
  task: () => Promise<unknown>;
  enqueuedAt: number;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
};

class OsrmRequestQueue {
  private readonly queue: QueueItem[] = [];
  private running = false;
  private lastStartedAt = 0;

  run<T>(kind: OsrmKind, task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        kind,
        task,
        enqueuedAt: Date.now(),
        resolve: (value) => resolve(value as T),
        reject,
      });

      void this.drain();
    });
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      while (this.queue.length > 0) {
        const tableIndex = this.queue.findIndex((item) => item.kind === "table");
        const index = tableIndex >= 0 ? tableIndex : 0;
        const [item] = this.queue.splice(index, 1);
        if (!item) break;

        const elapsed = this.lastStartedAt === 0
          ? 1100
          : Date.now() - this.lastStartedAt;
        if (elapsed < 1100) {
          await new Promise((resolve) => setTimeout(resolve, 1100 - elapsed));
        }

        const queueWaitMs = Date.now() - item.enqueuedAt;
        logger.info("osrm_request", {
          kind: item.kind,
          queueWaitMs,
        });
        this.lastStartedAt = Date.now();

        try {
          item.resolve(await item.task());
        } catch (error) {
          item.reject(error);
        }
      }
    } finally {
      this.running = false;
    }
  }
}

export const osrmRequestQueue = new OsrmRequestQueue();
