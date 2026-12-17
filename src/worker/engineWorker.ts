import * as fs from "node:fs";
import { parentPort } from "node:worker_threads";

import type { FxTranslator } from "../engine/fx";
import { loadFx } from "../engine/fx";
import type { WorkerMessage, WorkerRequest, WorkerRoute } from "../engine/protocol";
import { decodeByteFallback, joinSentences } from "../text";

if (!parentPort) {
  throw new Error("This entry point must be run as a worker thread.");
}

const port = parentPort;
const fx = loadFx();

let engines: FxTranslator[] = [];
let loadedKey: string | undefined;
const cache = new Map<string, string>();
const MAX_CACHE_ENTRIES = 1000;

function toBytes(filePath: string): Uint8Array {
  const buffer = fs.readFileSync(filePath);
  return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
}

function unload(): void {
  for (const engine of engines) {
    try {
      engine.free();
    } catch {
      // The wasm object may already be finalized.
    }
  }
  engines = [];
  loadedKey = undefined;
  cache.clear();
}

function load(route: WorkerRoute): { key: string; legs: number; backend?: string } {
  unload();

  const loaded: FxTranslator[] = [];
  try {
    for (const leg of route.legs) {
      const model = toBytes(leg.files.model);
      const srcVocab = toBytes(leg.files.srcVocab);
      const trgVocab =
        leg.files.trgVocab === leg.files.srcVocab ? srcVocab : toBytes(leg.files.trgVocab);
      const lex = leg.files.lex ? toBytes(leg.files.lex) : null;
      loaded.push(new fx.Translator(model, srcVocab, trgVocab, lex));
    }
  } catch (error) {
    for (const engine of loaded) {
      try {
        engine.free();
      } catch {
        // Ignore cleanup failures.
      }
    }
    throw error;
  }

  engines = loaded;
  loadedKey = route.key;
  return {
    key: route.key,
    legs: route.legs.length,
    backend: engines[0]?.backend?.(),
  };
}

/**
 * Translate one leg. Lines are preserved, each line is segmented with ICU,
 * then sentences are rejoined using the target language's spacing rules.
 */
function translateLeg(engine: FxTranslator, text: string, target: string): string {
  const lines = text.split("\n");
  const translatedLines = lines.map((line) => {
    if (!line.trim()) {
      return line;
    }

    let sentences: string[];
    try {
      sentences = JSON.parse(fx.segmentSentences(line)) as string[];
    } catch {
      sentences = [line];
    }
    if (sentences.length === 0) {
      return line;
    }

    const translated = sentences.map((sentence) => engine.translate(sentence));
    return decodeByteFallback(joinSentences(translated, target));
  });

  return translatedLines.join("\n");
}

function translate(text: string, target: string): string {
  if (engines.length === 0 || !loadedKey) {
    throw new Error("No translation model is loaded in the worker.");
  }
  if (!text.trim()) {
    return text;
  }

  const key = `${loadedKey}\u0000${target}\u0000${text}`;
  const cached = cache.get(key);
  if (cached !== undefined) {
    return cached;
  }

  let current = text;
  for (const [index, engine] of engines.entries()) {
    const isLast = index === engines.length - 1;
    const legTarget = isLast ? target : "en";
    current = translateLeg(engine, current, legTarget);
  }

  cache.set(key, current);
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) {
      cache.delete(oldest);
    }
  }

  return current;
}

function reply(message: WorkerMessage): void {
  port.postMessage(message);
}

port.on("message", (request: WorkerRequest) => {
  try {
    let result: unknown;

    switch (request.cmd) {
      case "load":
        result = load(request.route);
        break;
      case "translate":
        if (request.route.key !== loadedKey) {
          load(request.route);
        }
        result = { text: translate(request.text, request.target), key: loadedKey };
        break;
      case "unload":
        unload();
        result = { ok: true };
        break;
      case "ping":
        result = { ok: true, loaded: loadedKey };
        break;
      default:
        throw new Error(`Unknown worker command: ${(request as { cmd?: string }).cmd}`);
    }

    reply({ id: request.id, ok: true, result });
  } catch (error) {
    reply({
      id: request.id,
      ok: false,
      error: {
        name: error instanceof Error ? error.name : undefined,
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      },
    });
  }
});
