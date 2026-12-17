import assert from "node:assert/strict";
import test from "node:test";

import { decodeByteFallback, formatBytes, joinSentences } from "../text";

test("decodeByteFallback restores backticks and asterisks", () => {
  assert.equal(
    decodeByteFallback("Use <0x60>foo()<0x60> and <0x2A>true<0x2A>."),
    "Use `foo()` and *true*.",
  );
});

test("decodeByteFallback restores UTF-8 and emoji", () => {
  assert.equal(
    decodeByteFallback("<0xE5><0x87><0xBD><0xE6><0x95><0xB0>"),
    "函数",
  );
  assert.equal(decodeByteFallback("<0xF0><0x9F><0x9A><0x80>"), "🚀");
});

test("decodeByteFallback leaves ordinary text alone", () => {
  assert.equal(decodeByteFallback("Plain text 0x2A"), "Plain text 0x2A");
});

test("joinSentences uses spaces for spaced languages and none for CJK", () => {
  assert.equal(joinSentences(["First.", "Second!"], "en"), "First. Second!");
  assert.equal(joinSentences(["第一句。", "第二句。"], "zh-Hans"), "第一句。第二句。");
  assert.equal(joinSentences(["", "Only."], "en"), "Only.");
});

test("formatBytes is stable", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(22 * 1024 * 1024), "22.0 MB");
});
