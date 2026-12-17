import { loadFx } from "./fx";

/**
 * The vendored fxtranslate build is validated against major model version 3.
 * Records from other majors are ignored so a future format bump cannot be
 * silently mis-loaded.
 */
export const SUPPORTED_MAJOR = 3;

export type FileRole = "model" | "srcVocab" | "trgVocab" | "lex";

export interface ModelRecord {
  name: string;
  fileType: string;
  sourceLanguage: string;
  targetLanguage: string;
  version: string;
  architecture?: string | null;
  decompressedHash?: string | null;
  location: string;
  /** Size of the compressed `.zst` attachment, when the registry reports it. */
  compressedSize?: number;
  /** Size of the decompressed model file, when the registry reports it. */
  decompressedSize?: number;
}

export interface RouteLeg {
  from: string;
  to: string;
}

export type Route =
  | { kind: "direct"; src: string; trg: string; legs: RouteLeg[] }
  | { kind: "pivot"; src: string; pivot: string; trg: string; legs: RouteLeg[] };

export interface RouteFile {
  role: FileRole;
  record: ModelRecord;
  /** Language pair directory, e.g. `en-zh-Hant`. */
  pair: string;
}

export interface SupportedLanguages {
  sources: string[];
  targets: string[];
  bidirectional: string[];
}

export class NoRouteError extends Error {
  override name = "NoRouteError";

  constructor(
    readonly src: string,
    readonly trg: string,
    cause?: unknown,
  ) {
    super(`Firefox Translations has no model or pivot route for ${src} → ${trg}.`, { cause });
  }
}

export function routeKey(route: Route): string {
  return route.kind === "pivot"
    ? `${route.src}>${route.pivot}>${route.trg}`
    : `${route.src}>${route.trg}`;
}

export function parseModelRecords(body: string): ModelRecord[] {
  const parsed = JSON.parse(loadFx().parseRecords(body)) as ModelRecord[];

  // `parseRecords` normalizes the fields routing needs but drops sizes. Pull
  // them from the raw Remote Settings response so we can show progress and
  // validate cached files.
  const sizes = new Map<string, { compressedSize?: number; decompressedSize?: number }>();
  try {
    const raw = JSON.parse(body) as {
      data?: Array<{
        name?: string;
        fileType?: string;
        sourceLanguage?: string;
        targetLanguage?: string;
        version?: string;
        decompressedSize?: number;
        attachment?: { size?: number };
      }>;
    };
    for (const record of raw.data ?? []) {
      if (!record.name || !record.fileType || !record.sourceLanguage || !record.targetLanguage) {
        continue;
      }
      sizes.set(recordKey(record.sourceLanguage, record.targetLanguage, record.fileType, record.version ?? "", record.name), {
        compressedSize: record.attachment?.size,
        decompressedSize: record.decompressedSize,
      });
    }
  } catch {
    // Size metadata is optional; translation still works without it.
  }

  return parsed.map((record) => ({
    ...record,
    ...sizes.get(
      recordKey(record.sourceLanguage, record.targetLanguage, record.fileType, record.version, record.name),
    ),
  }));
}

function recordKey(
  sourceLanguage: string,
  targetLanguage: string,
  fileType: string,
  version: string,
  name: string,
): string {
  return `${sourceLanguage}|${targetLanguage}|${fileType}|${version}|${name}`;
}

export function resolveRoute(body: string, src: string, trg: string): Route {
  let raw: { kind: string; src: string; trg: string; pivot?: string };
  try {
    raw = JSON.parse(loadFx().resolveRoute(body, src, trg)) as typeof raw;
  } catch (error) {
    throw new NoRouteError(src, trg, error);
  }

  if (raw.kind === "pivot" && raw.pivot) {
    return {
      kind: "pivot",
      src: raw.src,
      pivot: raw.pivot,
      trg: raw.trg,
      legs: [
        { from: raw.src, to: raw.pivot },
        { from: raw.pivot, to: raw.trg },
      ],
    };
  }

  return {
    kind: "direct",
    src: raw.src,
    trg: raw.trg,
    legs: [{ from: raw.src, to: raw.trg }],
  };
}

function versionKey(version: string): number[] {
  return version.split(".").map((part) => {
    const value = Number.parseInt(part, 10);
    return Number.isNaN(value) ? 0 : value;
  });
}

function compareVersion(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) {
      return left < right ? -1 : 1;
    }
  }
  return a.length - b.length;
}

function versionSupported(version: string): boolean {
  return versionKey(version)[0] === SUPPORTED_MAJOR;
}

function architectureRank(architecture: string | null | undefined): number {
  switch (architecture) {
    case "base-memory":
      return 0;
    case "base":
      return 1;
    case "tiny":
      return 2;
    default:
      return 3;
  }
}

/** Pick the newest supported record of a given file type for a pair. */
export function pickRecord(
  records: readonly ModelRecord[],
  fileType: string,
  src: string,
  trg: string,
): ModelRecord | undefined {
  const candidates = records.filter(
    (record) =>
      record.fileType === fileType &&
      record.sourceLanguage === src &&
      record.targetLanguage === trg &&
      versionSupported(record.version),
  );

  candidates.sort((a, b) => {
    const byVersion = compareVersion(versionKey(b.version), versionKey(a.version));
    if (byVersion !== 0) {
      return byVersion;
    }
    const byArchitecture = architectureRank(a.architecture) - architectureRank(b.architecture);
    if (byArchitecture !== 0) {
      return byArchitecture;
    }
    return a.name.localeCompare(b.name);
  });

  return candidates[0];
}

/**
 * Resolve the model/vocab/lex files needed for every leg of a route. Shared
 * vocab pairs produce two entries with the same record (src and trg vocab point
 * at the same file); callers dedupe by path before downloading.
 */
export function planRouteFiles(records: readonly ModelRecord[], route: Route): RouteFile[] {
  const result: RouteFile[] = [];

  for (const leg of route.legs) {
    const pair = `${leg.from}-${leg.to}`;
    const model = pickRecord(records, "model", leg.from, leg.to);
    if (!model) {
      throw new NoRouteError(leg.from, leg.to);
    }
    result.push({ role: "model", record: model, pair });

    const sharedVocab = pickRecord(records, "vocab", leg.from, leg.to);
    if (sharedVocab) {
      result.push({ role: "srcVocab", record: sharedVocab, pair });
      result.push({ role: "trgVocab", record: sharedVocab, pair });
    } else {
      const srcVocab = pickRecord(records, "srcvocab", leg.from, leg.to);
      const trgVocab = pickRecord(records, "trgvocab", leg.from, leg.to);
      if (!srcVocab || !trgVocab) {
        throw new Error(`Firefox Translations is missing vocabulary files for ${leg.from} → ${leg.to}.`);
      }
      result.push({ role: "srcVocab", record: srcVocab, pair });
      result.push({ role: "trgVocab", record: trgVocab, pair });
    }

    const lex = pickRecord(records, "lex", leg.from, leg.to);
    if (lex) {
      result.push({ role: "lex", record: lex, pair });
    }
  }

  return result;
}

export function supportedLanguages(body: string): SupportedLanguages {
  const empty: SupportedLanguages = { sources: [], targets: [], bidirectional: [] };
  let catalog: { bidirectional?: string[]; sourceOnly?: string[]; targetOnly?: string[] };
  try {
    catalog = JSON.parse(loadFx().catalog(body, "en")) as typeof catalog;
  } catch {
    return empty;
  }

  const bidirectional = uniqueSorted(catalog.bidirectional ?? []);
  const sources = uniqueSorted([...bidirectional, ...(catalog.sourceOnly ?? []), "en"]);
  const targets = uniqueSorted([...bidirectional, ...(catalog.targetOnly ?? []), "en"]);
  return { sources, targets, bidirectional };
}

function uniqueSorted(values: readonly string[]): string[] {
  return Array.from(new Set(values)).sort((a, b) => a.localeCompare(b));
}

/** Convert a Firefox model code to the code Comment Translate uses in settings. */
export function toCommentTranslateCode(code: string): string {
  switch (code) {
    case "zh-Hans":
      return "zh-CN";
    case "zh-Hant":
      return "zh-TW";
    case "nb":
      return "no";
    default:
      return code;
  }
}
