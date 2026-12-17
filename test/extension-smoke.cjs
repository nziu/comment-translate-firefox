/**
 * Smoke-test the packaged extension entry point without launching VS Code.
 *
 * A tiny `vscode` mock is injected through Node's module loader, then the
 * registered translation source is instantiated and driven with real models
 * from FX_TEST_CACHE (or a temporary cache).
 *
 *   FX_TEST_CACHE=/tmp/opencode/fx-fresh node test/extension-smoke.cjs
 */
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");

const cacheRoot = process.env.FX_TEST_CACHE || path.join(os.tmpdir(), "comment-translate-firefox-models");
const extensionPath = process.env.FX_EXTENSION_PATH || path.resolve(__dirname, "..");
const output = [];

const disposable = { dispose() {} };
const vscodeMock = {
  ProgressLocation: { Notification: 15 },
  ConfigurationTarget: { Global: 1 },
  CancellationError: class CancellationError extends Error {},
  env: { language: "zh-CN" },
  window: {
    createOutputChannel(name) {
      return {
        name,
        appendLine(line) {
          output.push(line);
          console.log(`[output] ${line}`);
        },
        show() {},
        dispose() {},
      };
    },
    async withProgress(_options, task) {
      return task(
        { report() {} },
        {
          isCancellationRequested: false,
          onCancellationRequested() {
            return disposable;
          },
        },
      );
    },
    showInformationMessage(message) {
      console.log(`[info] ${message}`);
      return Promise.resolve(undefined);
    },
    showWarningMessage() {
      return Promise.resolve(undefined);
    },
    async showQuickPick() {
      return undefined;
    },
  },
  workspace: {
    getConfiguration(section) {
      return {
        get(key, fallback) {
          if (section === "firefoxTranslate" && key === "cacheDir") {
            return cacheRoot;
          }
          if (section === "firefoxTranslate" && key === "idleUnloadMinutes") {
            return 1;
          }
          return fallback;
        },
        async update() {},
      };
    },
    onDidChangeConfiguration() {
      return disposable;
    },
  },
  commands: {
    registerCommand() {
      return disposable;
    },
  },
};

const originalLoad = Module._load;
Module._load = function load(request, parent, isMain) {
  if (request === "vscode") {
    return vscodeMock;
  }
  return originalLoad.call(this, request, parent, isMain);
};

const extension = require(path.join(extensionPath, "dist", "extension.js"));

async function main() {
  const context = {
    globalStorageUri: { fsPath: path.join(cacheRoot, "global-storage") },
    extensionPath,
    subscriptions: [],
  };

  const api = extension.activate(context);
  assert.equal(typeof api.extendTranslate, "function");

  let Source;
  api.extendTranslate((id, ctor) => {
    if (id === "firefox") {
      Source = ctor;
    }
  });
  assert.equal(typeof Source, "function");

  const source = new Source();

  const english = "Use `foo()` to call the function. Returns *null* if there is no data.";
  const chinese = await source.translate(english, { from: "auto", to: "zh-TW" });
  console.log("EN -> ZH-TW:", chinese);
  assert.match(chinese, /[\u4e00-\u9fff]/);
  assert.ok(chinese.includes("`foo()`"), "byte fallback decoding failed");
  assert.ok(chinese.includes("*null*"), "byte fallback decoding failed");

  const traditional = "這是一個用於快取資料的函式。它會回傳 `null` 如果沒有資料。";
  const translatedEnglish = await source.translate(traditional, { from: "auto", to: "en" });
  console.log("ZH-HANT -> EN:", translatedEnglish);
  assert.match(translatedEnglish, /[A-Za-z]{3,}/);
  assert.ok(translatedEnglish.includes("`null`"));

  const sameLanguage = await source.translate("这是一个缓存函数。", { from: "auto", to: "zh-CN" });
  assert.equal(sameLanguage, "这是一个缓存函数。");

  extension.deactivate();
  console.log("OK");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
