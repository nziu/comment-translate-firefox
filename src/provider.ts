import * as path from "node:path";
import * as vscode from "vscode";

import { type FirefoxConfig, readConfig } from "./config";
import { EngineClient } from "./engine/engineClient";
import {
  ModelRepository,
  RepositoryCancelledError,
  type ResolvedRoute,
  type RoutePlan,
} from "./engine/modelRepository";
import { NoRouteError, type SupportedLanguages } from "./engine/records";
import { formatBytes } from "./text";

/**
 * Owns the model repository and worker for the lifetime of the extension.
 * `FirefoxTranslate` is the thin `ITranslate` adapter Comment Translate
 * instantiates.
 */
export class FirefoxTranslateProvider implements vscode.Disposable {
  private config: FirefoxConfig;
  private repository: ModelRepository | undefined;
  private client: EngineClient | undefined;
  private prepared = new Map<string, Promise<ResolvedRoute>>();
  private disposed = false;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly output: vscode.OutputChannel,
  ) {
    this.config = readConfig(context);
  }

  get cacheDir(): string {
    return this.config.cacheDir;
  }

  async translate(content: string, source: string, target: string): Promise<string> {
    const client = this.ensureClient();
    const releaseActivity = client.beginActivity();
    try {
      const resolved = await this.prepare(source, target);

      this.log(`Translating ${source} → ${target} (${content.length} chars)`);
      const result = await client.translate(content, target, resolved.route);
      this.log(`Translated ${source} → ${target}: ${result.length} chars`);
      return result;
    } finally {
      releaseActivity();
    }
  }

  async prefetch(target: string): Promise<void> {
    const repository = this.ensureRepository();
    const plan = await repository.plan("en", target);
    if (plan.missing.length === 0) {
      vscode.window.showInformationMessage(
        `The en → ${target} model is already cached (${formatBytes(await repository.getCacheSize())} total).`,
      );
      return;
    }

    await this.downloadWithProgress(repository, plan);
    vscode.window.showInformationMessage(`Downloaded the en → ${target} model.`);
  }

  async supportedLanguages(): Promise<SupportedLanguages> {
    return this.ensureRepository().getSupportedLanguages();
  }

  /** @returns the number of bytes removed from the cache. */
  async clearCache(): Promise<number> {
    const repository = this.ensureRepository();
    const size = await repository.getCacheSize();

    this.client?.dispose();
    this.client = undefined;
    this.prepared.clear();
    await repository.clearCache();

    this.log(`Cleared ${formatBytes(size)} of cached models.`);
    return size;
  }

  reset(): void {
    this.client?.dispose();
    this.client = undefined;
    this.repository = undefined;
    this.prepared.clear();
    this.config = readConfig(this.context);
    this.log("Configuration changed; engine reset.");
  }

  dispose(): void {
    this.disposed = true;
    this.client?.dispose();
    this.client = undefined;
    this.repository = undefined;
    this.prepared.clear();
  }

  private prepare(source: string, target: string): Promise<ResolvedRoute> {
    const key = `${source}>${target}`;
    let promise = this.prepared.get(key);
    if (!promise) {
      promise = this.prepareRoute(source, target).catch((error: unknown) => {
        this.prepared.delete(key);
        throw error;
      });
      this.prepared.set(key, promise);
    }
    return promise;
  }

  private async prepareRoute(source: string, target: string): Promise<ResolvedRoute> {
    if (this.disposed) {
      throw new Error("The local translation extension has been disposed.");
    }

    const repository = this.ensureRepository();
    let plan: RoutePlan;
    try {
      plan = await repository.plan(source, target);
    } catch (error) {
      if (error instanceof NoRouteError) {
        throw new Error(
          `Local translation does not support ${source} → ${target}. ` +
            `Set commentTranslate.sourceLanguage/targetLanguage explicitly, or run ` +
            `"Comment Translate Local: Show Supported Languages" to see the available targets.`,
          { cause: error },
        );
      }
      throw error;
    }

    this.log(
      `Route ${source} → ${target}: ${plan.route.kind}` +
        (plan.route.kind === "pivot" ? ` via ${plan.route.pivot}` : "") +
        `; ${plan.uniqueFiles.length} file(s), ${plan.missing.length} missing.`,
    );

    if (plan.missing.length === 0) {
      return repository.ensure(plan);
    }
    return this.downloadWithProgress(repository, plan);
  }

  private async downloadWithProgress(
    repository: ModelRepository,
    plan: RoutePlan,
  ): Promise<ResolvedRoute> {
    return vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Comment Translate Local: ${plan.route.src} → ${plan.route.trg}`,
        cancellable: true,
      },
      async (progress, token) => {
        const total = plan.totalDownloadBytes;
        progress.report({
          message:
            `Downloading ${plan.missing.length} model file(s)` +
            (total > 0 ? ` (~${formatBytes(total)})` : "") +
            "…",
        });

        try {
          return await repository.ensure(
            plan,
            (done, totalBytes, fileName) => {
              const percent = totalBytes > 0 ? Math.min(99, Math.floor((done / totalBytes) * 100)) : undefined;
              progress.report({
                message:
                  (percent !== undefined ? `${percent}% · ` : "") +
                  `${formatBytes(done)}` +
                  (totalBytes > 0 ? ` / ${formatBytes(totalBytes)}` : "") +
                  ` · ${fileName}`,
              });
            },
            token,
          );
        } catch (error) {
          if (error instanceof RepositoryCancelledError) {
            throw new vscode.CancellationError();
          }
          throw error;
        }
      },
    );
  }

  private ensureRepository(): ModelRepository {
    if (!this.repository) {
      this.config = readConfig(this.context);
      this.repository = new ModelRepository({
        cacheRoot: this.config.cacheDir,
        recordsUrl: this.config.recordsUrl,
        attachmentsBaseUrl: this.config.attachmentsBaseUrl,
        downloadTimeoutMs: Math.max(10, this.config.downloadTimeoutSeconds) * 1000,
        log: (message) => this.log(message),
      });
      this.log(`Model cache: ${this.config.cacheDir}`);
    }
    return this.repository;
  }

  private ensureClient(): EngineClient {
    if (!this.client) {
      this.config = readConfig(this.context);
      this.client = new EngineClient(
        path.join(this.context.extensionPath, "dist", "worker", "engineWorker.js"),
        Math.max(0, this.config.idleUnloadMinutes) * 60_000,
        (message) => this.log(message),
      );
      this.log(`Idle unload: ${this.config.idleUnloadMinutes} minute(s).`);
    }
    return this.client;
  }

  private log(message: string): void {
    this.output.appendLine(`[${new Date().toISOString()}] ${message}`);
  }
}
