import type * as fs from "node:fs";
import * as fsp from "node:fs/promises";
import * as path from "node:path";

import { loadFx } from "./fx";
import type { WorkerLeg, WorkerRoute } from "./protocol";
import {
  type ModelRecord,
  type Route,
  type RouteFile,
  type SupportedLanguages,
  parseModelRecords,
  planRouteFiles,
  resolveRoute,
  routeKey,
  supportedLanguages,
} from "./records";

const RECORDS_TTL_MS = 24 * 60 * 60 * 1000;
const RECORDS_TIMEOUT_MS = 60 * 1000;

export interface RepositoryOptions {
  cacheRoot: string;
  recordsUrl: string;
  attachmentsBaseUrl: string;
  downloadTimeoutMs: number;
  log?: (message: string) => void;
}

export interface PlannedFile {
  role: RouteFile["role"];
  record: ModelRecord;
  pair: string;
  fileName: string;
  path: string;
}

export interface RoutePlan {
  route: Route;
  /** Every role needed by the route. Shared vocabs appear twice (src + trg). */
  files: PlannedFile[];
  /** Unique files for download/progress purposes. */
  uniqueFiles: PlannedFile[];
  /** Unique files that are not yet present (or have the wrong size). */
  missing: PlannedFile[];
  totalDownloadBytes: number;
}

export interface RecordsBundle {
  body: string;
  records: ModelRecord[];
  fetchedAt: number;
  stale: boolean;
}

export interface ResolvedRoute {
  route: WorkerRoute;
}

export class RepositoryCancelledError extends Error {
  override name = "RepositoryCancelledError";

  constructor() {
    super("Translation cancelled.");
  }
}

export class ModelRepository {
  private recordsPromise: Promise<RecordsBundle> | undefined;
  private recordsBundle: RecordsBundle | undefined;

  constructor(private readonly options: RepositoryOptions) {}

  get cacheRoot(): string {
    return this.options.cacheRoot;
  }

  async getRecords(forceRefresh = false): Promise<RecordsBundle> {
    if (
      !forceRefresh &&
      this.recordsBundle &&
      Date.now() - this.recordsBundle.fetchedAt < RECORDS_TTL_MS
    ) {
      return this.recordsBundle;
    }
    if (!forceRefresh && this.recordsPromise) {
      return this.recordsPromise;
    }

    this.recordsPromise = this.loadRecords(forceRefresh).finally(() => {
      this.recordsPromise = undefined;
    });

    return this.recordsPromise;
  }

  async getSupportedLanguages(forceRefresh = false): Promise<SupportedLanguages> {
    const bundle = await this.getRecords(forceRefresh);
    return supportedLanguages(bundle.body);
  }

  async plan(src: string, trg: string): Promise<RoutePlan> {
    const bundle = await this.getRecords();
    const route = resolveRoute(bundle.body, src, trg);
    const routeFiles = planRouteFiles(bundle.records, route);

    const files = routeFiles.map((file) => {
      const pair = sanitizePair(file.pair);
      const fileName = sanitizeFileName(file.record.name);
      return {
        role: file.role,
        record: file.record,
        pair,
        fileName,
        path: path.join(this.options.cacheRoot, pair, fileName),
      } satisfies PlannedFile;
    });

    const uniqueFiles = Array.from(new Map(files.map((file) => [file.path, file])).values());
    const missing: PlannedFile[] = [];
    for (const file of uniqueFiles) {
      if (!(await this.isCached(file))) {
        missing.push(file);
      }
    }

    const totalDownloadBytes = missing.reduce((total, file) => {
      if (typeof file.record.compressedSize === "number") {
        return total + file.record.compressedSize;
      }
      if (typeof file.record.decompressedSize === "number") {
        return total + Math.round(file.record.decompressedSize * 0.7);
      }
      return total;
    }, 0);

    return { route, files, uniqueFiles, missing, totalDownloadBytes };
  }

  async ensure(
    plan: RoutePlan,
    onProgress?: (doneBytes: number, totalBytes: number, fileName: string) => void,
    token?: { isCancellationRequested: boolean; onCancellationRequested: (listener: () => void) => { dispose(): void } },
  ): Promise<ResolvedRoute> {
    if (plan.missing.length > 0) {
      this.log(
        `Downloading ${plan.missing.length} file(s) for ${plan.route.src} → ${plan.route.trg}`,
      );
    }

    let doneBytes = 0;
    const totalBytes = plan.totalDownloadBytes;

    for (const file of plan.missing) {
      throwIfCancelled(token);
      await fsp.mkdir(path.dirname(file.path), { recursive: true });

      const result = await this.downloadWithRetry(
        file,
        (loaded) => {
          onProgress?.(doneBytes + loaded, totalBytes, file.fileName);
        },
        token,
      );
      doneBytes += result.compressedSize;
      onProgress?.(doneBytes, totalBytes, file.fileName);
    }

    throwIfCancelled(token);

    // Validate once more after downloads so a corrupted/truncated file cannot
    // silently reach the worker.
    for (const file of plan.uniqueFiles) {
      if (!(await this.isCached(file))) {
        throw new Error(`Model file is missing or has the wrong size after download: ${file.path}`);
      }
    }

    const resolved = this.resolveFiles(plan);
    this.log(
      `Ready: ${plan.route.src} → ${plan.route.trg}` +
        (plan.missing.length > 0 ? ` (downloaded ${plan.missing.length} file(s))` : " (cached)"),
    );
    return resolved;
  }

  resolveFiles(plan: RoutePlan): ResolvedRoute {
    const legs: WorkerLeg[] = plan.route.legs.map((leg) => {
      const pair = sanitizePair(`${leg.from}-${leg.to}`);
      const files = plan.files.filter((file) => file.pair === pair);
      const role = (name: PlannedFile["role"]): string => {
        const file = files.find((candidate) => candidate.role === name);
        if (!file) {
          throw new Error(`Missing ${name} file for ${leg.from} → ${leg.to}.`);
        }
        return file.path;
      };

      const lex = files.find((file) => file.role === "lex");
      return {
        from: leg.from,
        to: leg.to,
        files: {
          model: role("model"),
          srcVocab: role("srcVocab"),
          trgVocab: role("trgVocab"),
          ...(lex ? { lex: lex.path } : {}),
        },
      };
    });

    return {
      route: {
        key: routeKey(plan.route),
        kind: plan.route.kind,
        legs,
      },
    };
  }

  async clearCache(): Promise<void> {
    const root = this.options.cacheRoot;
    this.log(`Clearing model cache at ${root}`);
    await fsp.rm(root, { recursive: true, force: true });
    this.recordsBundle = undefined;
    this.recordsPromise = undefined;
  }

  async getCacheSize(): Promise<number> {
    return directorySize(this.options.cacheRoot);
  }

  private async loadRecords(forceRefresh: boolean): Promise<RecordsBundle> {
    const cached = await this.readRecordsCache();
    const now = Date.now();

    if (!forceRefresh && cached && now - cached.fetchedAt < RECORDS_TTL_MS) {
      const bundle = {
        body: cached.body,
        records: parseModelRecords(cached.body),
        fetchedAt: cached.fetchedAt,
        stale: false,
      };
      this.recordsBundle = bundle;
      return bundle;
    }

    try {
      this.log("Fetching Firefox Translations model registry…");
      const body = await this.fetchRecords();
      const fetchedAt = Date.now();
      await this.writeRecordsCache({ fetchedAt, body });
      const bundle = {
        body,
        records: parseModelRecords(body),
        fetchedAt,
        stale: false,
      };
      this.recordsBundle = bundle;
      this.log(`Model registry: ${bundle.records.length} file records.`);
      return bundle;
    } catch (error) {
      if (cached) {
        this.log(
          `Could not refresh the model registry (${errorMessage(error)}); using the cached copy from ${new Date(cached.fetchedAt).toISOString()}.`,
        );
        const bundle = {
          body: cached.body,
          records: parseModelRecords(cached.body),
          fetchedAt: cached.fetchedAt,
          stale: true,
        };
        this.recordsBundle = bundle;
        return bundle;
      }
      throw new Error(
        `Could not download the Firefox Translations model registry from ${this.options.recordsUrl}. ` +
          `Check your network/proxy, or configure firefoxTranslate.recordsUrl to a mirror. ` +
          `(${errorMessage(error)})`,
        { cause: error },
      );
    }
  }

  private async fetchRecords(): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("Registry request timed out")), RECORDS_TIMEOUT_MS);
    try {
      const response = await fetch(this.options.recordsUrl, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      return await response.text();
    } finally {
      clearTimeout(timer);
    }
  }

  private recordsCachePath(): string {
    return path.join(this.options.cacheRoot, "records.json");
  }

  private async readRecordsCache(): Promise<{ fetchedAt: number; body: string } | undefined> {
    try {
      const text = await fsp.readFile(this.recordsCachePath(), "utf8");
      const parsed = JSON.parse(text) as { fetchedAt?: unknown; body?: unknown; url?: unknown };
      if (parsed.url !== this.options.recordsUrl) {
        return undefined;
      }
      if (typeof parsed.fetchedAt === "number" && typeof parsed.body === "string") {
        return { fetchedAt: parsed.fetchedAt, body: parsed.body };
      }
    } catch {
      // No usable cache.
    }
    return undefined;
  }

  private async writeRecordsCache(value: { fetchedAt: number; body: string }): Promise<void> {
    try {
      await fsp.mkdir(this.options.cacheRoot, { recursive: true });
      const target = this.recordsCachePath();
      const partial = `${target}.partial-${process.pid}`;
      await fsp.writeFile(
        partial,
        JSON.stringify({ ...value, url: this.options.recordsUrl }),
      );
      await fsp.rename(partial, target);
    } catch (error) {
      this.log(`Could not cache the model registry: ${errorMessage(error)}`);
    }
  }

  private async isCached(file: PlannedFile): Promise<boolean> {
    try {
      const stat = await fsp.stat(file.path);
      if (!stat.isFile() || stat.size === 0) {
        return false;
      }
      if (typeof file.record.decompressedSize === "number" && stat.size !== file.record.decompressedSize) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  private async downloadWithRetry(
    file: PlannedFile,
    onFileProgress: (loadedBytes: number) => void,
    token?: { isCancellationRequested: boolean; onCancellationRequested: (listener: () => void) => { dispose(): void } },
  ): Promise<{ compressedSize: number }> {
    const attempts = 3;
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.downloadFile(file, onFileProgress, token);
      } catch (error) {
        if (error instanceof RepositoryCancelledError || token?.isCancellationRequested) {
          throw error;
        }
        if (attempt >= attempts) {
          throw error;
        }
        this.log(
          `Download of ${file.fileName} failed (attempt ${attempt}/${attempts}): ${errorMessage(error)}. Retrying…`,
        );
        await delay(1000 * attempt);
        throwIfCancelled(token);
        onFileProgress(0);
      }
    }
  }

  private async downloadFile(
    file: PlannedFile,
    onFileProgress: (loadedBytes: number) => void,
    token?: { isCancellationRequested: boolean; onCancellationRequested: (listener: () => void) => { dispose(): void } },
  ): Promise<{ compressedSize: number }> {
    throwIfCancelled(token);

    const url = joinUrl(this.options.attachmentsBaseUrl, file.record.location);
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(new Error(`Download timed out after ${this.options.downloadTimeoutMs} ms`)),
      this.options.downloadTimeoutMs,
    );
    const subscription = token?.onCancellationRequested(() => controller.abort(new RepositoryCancelledError()));

    let partialPath: string | undefined;
    try {
      this.log(`Downloading ${file.fileName} (${file.pair})…`);
      const response = await fetch(url, { signal: controller.signal });
      const body = response.body;
      if (!response.ok || !body) {
        throw new Error(`HTTP ${response.status} ${response.statusText} for ${url}`);
      }

      const contentLength = Number(response.headers.get("content-length")) || file.record.compressedSize || 0;
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      onFileProgress(0);

      for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
        throwIfCancelled(token);
        chunks.push(chunk);
        loaded += chunk.length;
        onFileProgress(loaded);
      }

      // `content-length` describes the wire body; if the response is
      // content-encoded, the stream yields decoded bytes and the lengths differ.
      const encoded = response.headers.get("content-encoding");
      if (!encoded && contentLength > 0 && loaded !== contentLength) {
        throw new Error(`Incomplete download for ${file.fileName}: got ${loaded} of ${contentLength} bytes.`);
      }

      const compressed = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
      throwIfCancelled(token);

      const decompressed = loadFx().verifyAndDecompress(
        new Uint8Array(compressed),
        file.record.decompressedHash ?? null,
      );
      throwIfCancelled(token);

      if (
        typeof file.record.decompressedSize === "number" &&
        decompressed.byteLength !== file.record.decompressedSize
      ) {
        throw new Error(
          `Decompressed size mismatch for ${file.fileName}: expected ${file.record.decompressedSize}, got ${decompressed.byteLength}.`,
        );
      }

      partialPath = `${file.path}.partial-${process.pid}-${Date.now()}`;
      await fsp.writeFile(partialPath, decompressed);
      await fsp.rename(partialPath, file.path);
      partialPath = undefined;

      this.log(`Downloaded ${file.fileName} (${formatSize(compressed.length)} compressed).`);
      return { compressedSize: compressed.length };
    } catch (error) {
      if (token?.isCancellationRequested) {
        throw new RepositoryCancelledError();
      }
      const reason: unknown = controller.signal.reason;
      if (reason instanceof RepositoryCancelledError) {
        throw reason;
      }
      if (reason instanceof Error && reason.message.includes("timed out")) {
        throw reason;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      subscription?.dispose();
      if (partialPath) {
        await fsp.rm(partialPath, { force: true }).catch(() => undefined);
      }
    }
  }

  private log(message: string): void {
    this.options.log?.(message);
  }
}

function throwIfCancelled(token?: { isCancellationRequested: boolean }): void {
  if (token?.isCancellationRequested) {
    throw new RepositoryCancelledError();
  }
}

function sanitizePair(pair: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(pair) || pair.includes("..")) {
    throw new Error(`Unsafe language-pair directory name: ${pair}`);
  }
  return pair;
}

function sanitizeFileName(name: string): string {
  if (!name || path.basename(name) !== name || name === "." || name === ".." || name.includes("/") || name.includes("\\")) {
    throw new Error(`Unsafe model file name from the registry: ${name}`);
  }
  return name;
}

function joinUrl(base: string, location: string): string {
  return `${base.replace(/\/+$/, "")}/${location.replace(/^\/+/, "")}`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function directorySize(root: string): Promise<number> {
  let total = 0;
  let entries: fs.Dirent[];
  try {
    entries = await fsp.readdir(root, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      total += await directorySize(full);
    } else if (entry.isFile()) {
      try {
        total += (await fsp.stat(full)).size;
      } catch {
        // Ignore races with cleanup.
      }
    }
  }
  return total;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
