import { Worker } from "node:worker_threads";

import type { WorkerMessage, WorkerRequest, WorkerRoute, WorkerResponse } from "./protocol";

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/**
 * Owns the translation worker. The worker keeps the synchronous WASM engine off
 * the extension-host thread, and is stopped after an idle period so its model
 * memory is actually released.
 */
export class EngineClient {
  private worker: Worker | undefined;
  private pending = new Map<number, PendingCall>();
  private serial = 0;
  private loadedKey: string | undefined;
  private idleTimer: NodeJS.Timeout | undefined;
  private activeRequests = 0;
  private disposed = false;

  constructor(
    private readonly workerPath: string,
    private readonly idleUnloadMs: number,
    private readonly log: (message: string) => void,
  ) {}

  /**
   * Mark a long-running operation (e.g. a first-use model download) as active
   * so the idle timer cannot stop the worker in the middle of it.
   */
  beginActivity(): () => void {
    this.activeRequests += 1;
    this.clearIdleTimer();
    let released = false;
    return () => {
      if (released) {
        return;
      }
      released = true;
      this.activeRequests = Math.max(0, this.activeRequests - 1);
      if (this.activeRequests === 0) {
        this.touch();
      }
    };
  }

  async translate(text: string, target: string, route: WorkerRoute): Promise<string> {
    const result = (await this.call("translate", { text, target, route })) as {
      text: string;
      key?: string;
    };
    const key = result.key ?? route.key;
    if (this.loadedKey !== key) {
      this.loadedKey = key;
      this.log(`Engine ready: ${key} (${route.legs.length} model${route.legs.length === 1 ? "" : "s"}).`);
    }
    this.touch();
    return result.text;
  }

  async unload(): Promise<void> {
    this.clearIdleTimer();
    if (!this.worker) {
      this.loadedKey = undefined;
      return;
    }
    try {
      await this.call("unload", {});
    } catch {
      // If the worker is already gone there is nothing left to free.
    }
    this.loadedKey = undefined;
  }

  /** Stop the worker immediately; the next call will spawn a fresh one. */
  stop(reason = "Engine stopped."): void {
    this.clearIdleTimer();
    const worker = this.worker;
    this.worker = undefined;
    this.loadedKey = undefined;
    this.rejectAll(new Error(reason));
    if (worker) {
      worker.terminate().catch(() => undefined);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stop("Extension deactivated.");
  }

  private touch(): void {
    this.clearIdleTimer();
    if (this.disposed || this.activeRequests > 0 || this.idleUnloadMs <= 0) {
      return;
    }
    this.idleTimer = setTimeout(() => {
      this.idleTimer = undefined;
      if (!this.worker) {
        return;
      }
      this.log(`Idle for ${Math.round(this.idleUnloadMs / 60000)} minute(s); stopping worker to release memory.`);
      this.stop("Engine stopped after being idle.");
    }, this.idleUnloadMs);
    this.idleTimer.unref?.();
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = undefined;
    }
  }

  private ensureWorker(): Worker {
    if (this.disposed) {
      throw new Error("The Firefox Translations engine has been disposed.");
    }
    if (this.worker) {
      return this.worker;
    }

    const worker = new Worker(this.workerPath);
    worker.on("message", (message: WorkerMessage) => this.handleMessage(message));
    worker.on("error", (error) => {
      this.log(`Worker error: ${error.message}`);
      if (this.worker === worker) {
        this.worker = undefined;
        this.loadedKey = undefined;
      }
      this.rejectAll(error);
    });
    worker.on("exit", (code) => {
      if (this.worker !== worker) {
        return;
      }
      this.worker = undefined;
      this.loadedKey = undefined;
      if (code !== 0 && !this.disposed) {
        this.log(`Worker exited with code ${code}.`);
        this.rejectAll(new Error(`Firefox Translations worker exited with code ${code}.`));
      }
    });

    this.worker = worker;
    return worker;
  }

  private handleMessage(message: WorkerMessage): void {
    if ("type" in message && message.type === "log") {
      this.log(message.message);
      return;
    }

    const response = message as WorkerResponse;
    const pending = this.pending.get(response.id);
    if (!pending) {
      return;
    }
    this.pending.delete(response.id);

    if (response.ok) {
      pending.resolve(response.result);
    } else {
      const error = new Error(response.error?.message ?? "Unknown worker error.");
      if (response.error?.name) {
        error.name = response.error.name;
      }
      if (response.error?.stack) {
        error.stack = response.error.stack;
      }
      pending.reject(error);
    }
  }

  private call(cmd: WorkerRequest["cmd"], payload: Record<string, unknown>): Promise<unknown> {
    const worker = this.ensureWorker();
    const id = ++this.serial;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      const request = { id, cmd, ...payload } as WorkerRequest;
      try {
        worker.postMessage(request);
      } catch (error) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) {
      pending.reject(error);
    }
    this.pending.clear();
  }
}
