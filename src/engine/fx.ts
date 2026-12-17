import { createRequire } from "node:module";
import * as path from "node:path";

/**
 * Minimal typing for the parts of the vendored `fxtranslate` library we use.
 *
 * The package ships its own `.d.ts`, but it re-exports a wasm `Translator` class
 * and also declares an unrelated `Translator` interface, which conflicts under
 * `strict` TypeScript. We only need a small, stable surface, so we type it here.
 */
export interface FxTranslator {
  translate(text: string): string;
  translate_long(text: string): string;
  free(): void;
  linearMemoryBytes?(): number;
  backend?(): string;
}

export interface FxModule {
  Translator: new (
    model: Uint8Array,
    srcVocab: Uint8Array,
    trgVocab: Uint8Array,
    shortlist?: Uint8Array | null,
  ) => FxTranslator;
  parseRecords(body: string): string;
  resolveRoute(body: string, src: string, trg: string): string;
  catalog(body: string, hub: string): string;
  modelPairs(body: string): string;
  segmentSentences(text: string): string;
  verifyAndDecompress(compressed: Uint8Array, expectedSha256Hex?: string | null): Uint8Array;
}

let cached: FxModule | undefined;

export function loadFx(): FxModule {
  if (cached) {
    return cached;
  }

  const modulePath = path.resolve(__dirname, "../../third_party/fxtranslate/lib/index.js");
  try {
    const loadModule = createRequire(__filename);
    cached = loadModule(modulePath) as FxModule;
    return cached;
  } catch (error) {
    throw new Error(
      `Failed to load the bundled Firefox Translations engine at ${modulePath}. ` +
        `Reinstall the extension or run "pnpm run vendor" in the project.`,
      { cause: error },
    );
  }
}
