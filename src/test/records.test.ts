import assert from "node:assert/strict";
import test from "node:test";

import {
  NoRouteError,
  parseModelRecords,
  pickRecord,
  planRouteFiles,
  resolveRoute,
  routeKey,
} from "../engine/records";

interface RawRecord {
  id: string;
  name: string;
  fileType: string;
  sourceLanguage: string;
  targetLanguage: string;
  version: string;
  architecture: string;
  decompressedHash: string;
  decompressedSize: number;
  filter_expression: string;
  attachment: {
    hash: string;
    size: number;
    filename: string;
    location: string;
    mimetype: string;
  };
}

function record(
  sourceLanguage: string,
  targetLanguage: string,
  fileType: string,
  name: string,
  version = "3.0",
  architecture = "base-memory",
): RawRecord {
  const location = `main-workspace/translations-models-v2/${sourceLanguage}-${targetLanguage}-${name}.zst`;
  return {
    id: `${sourceLanguage}-${targetLanguage}-${fileType}-${version}-${name}`,
    name,
    fileType,
    sourceLanguage,
    targetLanguage,
    version,
    architecture,
    decompressedHash: "00".repeat(32),
    decompressedSize: 1000,
    filter_expression: "",
    attachment: {
      hash: "11".repeat(32),
      size: 500,
      filename: `${name}.zst`,
      location,
      mimetype: "application/zstd",
    },
  };
}

function pair(sourceLanguage: string, targetLanguage: string, version = "3.0"): RawRecord[] {
  return [
    record(sourceLanguage, targetLanguage, "model", `model.${sourceLanguage}${targetLanguage}.bin`, version),
    record(sourceLanguage, targetLanguage, "vocab", `vocab.${sourceLanguage}${targetLanguage}.spm`, version),
    record(sourceLanguage, targetLanguage, "lex", `lex.${sourceLanguage}${targetLanguage}.bin`, version),
  ];
}

const body = JSON.stringify({
  data: [
    ...pair("en", "es"),
    ...pair("en", "fr"),
    ...pair("es", "en"),
    record("en", "de", "model", "model.ende.bin", "3.0"),
    record("en", "de", "model", "model.ende.bin", "3.1"),
    record("en", "de", "model", "model.ende.bin", "4.0"),
    record("en", "de", "vocab", "vocab.ende.spm", "3.1"),
  ],
});

test("parseModelRecords enriches compressed and decompressed sizes", () => {
  const records = parseModelRecords(body);
  const model = records.find((item) => item.sourceLanguage === "en" && item.targetLanguage === "es" && item.fileType === "model");
  assert.equal(model?.compressedSize, 500);
  assert.equal(model?.decompressedSize, 1000);
});

test("pickRecord chooses the newest supported model version", () => {
  const records = parseModelRecords(body);
  const model = pickRecord(records, "model", "en", "de");
  assert.equal(model?.version, "3.1");
});

test("resolveRoute returns a direct route", () => {
  const route = resolveRoute(body, "en", "es");
  assert.equal(route.kind, "direct");
  assert.deepEqual(route.legs, [{ from: "en", to: "es" }]);
  assert.equal(routeKey(route), "en>es");
});

test("resolveRoute pivots through English when no direct model exists", () => {
  const route = resolveRoute(body, "es", "fr");
  assert.equal(route.kind, "pivot");
  assert.equal(route.kind === "pivot" ? route.pivot : undefined, "en");
  assert.deepEqual(route.legs, [
    { from: "es", to: "en" },
    { from: "en", to: "fr" },
  ]);
  assert.equal(routeKey(route), "es>en>fr");
});

test("resolveRoute throws NoRouteError for unsupported pairs", () => {
  assert.throws(() => resolveRoute(body, "ja", "ko"), NoRouteError);
});

test("planRouteFiles includes shared vocab, split vocab and optional lex", () => {
  const records = parseModelRecords(body);
  const route = resolveRoute(body, "en", "es");
  const files = planRouteFiles(records, route);
  const roles = files.map((file) => file.role);
  assert.deepEqual(roles, ["model", "srcVocab", "trgVocab", "lex"]);
  assert.equal(files[1]?.record.name, files[2]?.record.name);
});

test("planRouteFiles covers both legs of a pivot", () => {
  const records = parseModelRecords(body);
  const route = resolveRoute(body, "es", "fr");
  const files = planRouteFiles(records, route);
  assert.deepEqual(
    files.map((file) => file.pair),
    ["es-en", "es-en", "es-en", "es-en", "en-fr", "en-fr", "en-fr", "en-fr"],
  );
});
