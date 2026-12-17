import assert from "node:assert/strict";
import test from "node:test";

import {
  detectScriptLanguage,
  isCjkTarget,
  normalizeLanguage,
  resolveSourceLanguage,
} from "../language";

test("normalizeLanguage maps Comment Translate codes to Firefox codes", () => {
  assert.equal(normalizeLanguage("zh-CN"), "zh-Hans");
  assert.equal(normalizeLanguage("zh-TW"), "zh-Hant");
  assert.equal(normalizeLanguage("zh-HK"), "zh-Hant");
  assert.equal(normalizeLanguage("zh"), "zh-Hans");
  assert.equal(normalizeLanguage("no"), "nb");
  assert.equal(normalizeLanguage("nb-NO"), "nb");
  assert.equal(normalizeLanguage("pt-BR"), "pt");
  assert.equal(normalizeLanguage("fil"), "tl");
  assert.equal(normalizeLanguage("iw"), "he");
  assert.equal(normalizeLanguage("en-US"), "en");
  assert.equal(normalizeLanguage("auto", "ja"), "ja");
});

test("detectScriptLanguage recognises CJK scripts", () => {
  assert.equal(detectScriptLanguage("这是一个缓存函数。"), "zh-Hans");
  assert.equal(detectScriptLanguage("這是一個快取函式。"), "zh-Hant");
  assert.equal(detectScriptLanguage("これは関数です。"), "ja");
  assert.equal(detectScriptLanguage("이 함수는 값을 반환합니다."), "ko");
});

test("detectScriptLanguage distinguishes Chinese variants by common characters", () => {
  assert.equal(detectScriptLanguage("这个函数返回缓存数据"), "zh-Hans");
  assert.equal(detectScriptLanguage("這個函式傳回快取資料"), "zh-Hant");
});

test("mixed English/CJK comments are not misclassified as CJK", () => {
  assert.equal(detectScriptLanguage("Use 中文 here"), undefined);
  assert.equal(detectScriptLanguage("返回值或者 null"), "zh-Hans");
  assert.equal(detectScriptLanguage("Call `foo()` と書いてください"), "ja");
});

test("detectScriptLanguage recognises non-Latin scripts", () => {
  assert.equal(detectScriptLanguage("Функція повертає значення."), "uk");
  assert.equal(detectScriptLanguage("Функция возвращает значение."), "ru");
  assert.equal(detectScriptLanguage("الدالة ترجع القيمة."), "ar");
  assert.equal(detectScriptLanguage("הפונקציה מחזירה ערך."), "he");
});

test("ambiguous Latin text falls back to English", () => {
  assert.equal(detectScriptLanguage("TODO: fix bug"), undefined);
  assert.equal(detectScriptLanguage("Hello"), undefined);
  assert.equal(resolveSourceLanguage("auto", "Returns the cached value.", "zh-Hans"), "en");
  // Accents that are shared by several languages are not enough on their own.
  assert.equal(resolveSourceLanguage("auto", "Función que devuelve la caché.", "zh-Hans"), "en");
});

test("distinctive Latin characters pick a source language", () => {
  assert.equal(detectScriptLanguage("La función devuelve el año."), "es");
  assert.equal(detectScriptLanguage("Função que retorna o valor."), "pt");
  assert.equal(detectScriptLanguage("Die Straße ist lang."), "de");
  assert.equal(detectScriptLanguage("Zażółć gęślą jaźń."), "pl");
});

test("explicit source language wins over detection", () => {
  assert.equal(resolveSourceLanguage("de", "This is English.", "zh-Hans"), "de");
});

test("CJK targets join sentences without spaces", () => {
  assert.equal(isCjkTarget("zh-Hans"), true);
  assert.equal(isCjkTarget("zh-Hant"), true);
  assert.equal(isCjkTarget("ja"), true);
  assert.equal(isCjkTarget("ko"), true);
  assert.equal(isCjkTarget("en"), false);
  assert.equal(isCjkTarget("es"), false);
});
