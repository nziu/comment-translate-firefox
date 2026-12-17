/**
 * Real VS Code extension-host smoke test.
 *
 * Run with the VS Code Electron binary:
 *   code --user-data-dir <tmp> --extensions-dir <tmp-ext> \
 *        --extensionTestsPath <this file>
 *
 * The extension and Comment Translate must already be installed in that
 * extensions directory. Models are read from FX_TEST_CACHE.
 */
const assert = require("node:assert/strict");
const vscode = require("vscode");

exports.run = async function run() {
  const ours = vscode.extensions.getExtension("nziu.comment-translate-firefox");
  const commentTranslate = vscode.extensions.getExtension("intellsmi.comment-translate");
  assert.ok(ours, "comment-translate-firefox is not installed");
  assert.ok(commentTranslate, "comment-translate is not installed");

  await ours.activate();
  assert.equal(typeof ours.exports?.extendTranslate, "function");

  const cacheDir = process.env.FX_TEST_CACHE;
  if (!cacheDir) {
    throw new Error("Set FX_TEST_CACHE to an existing model cache directory.");
  }
  await vscode.workspace
    .getConfiguration("firefoxTranslate")
    .update("cacheDir", cacheDir, vscode.ConfigurationTarget.Global);

  let Source;
  ours.exports.extendTranslate((id, ctor) => {
    if (id === "firefox") {
      Source = ctor;
    }
  });
  assert.equal(typeof Source, "function", "the firefox source was not registered");

  const source = new Source();
  const input = "Use `foo()` to call the function. Returns *null* if there is no data.";
  const output = await source.translate(input, { from: "auto", to: "zh-TW" });
  console.log("[vscode-test] EN -> ZH-TW:", output);
  assert.match(output, /[\u4e00-\u9fff]/);
  assert.ok(output.includes("`foo()`"), "byte fallback decoding failed");
  assert.ok(output.includes("*null*"), "byte fallback decoding failed");

  const traditional = "這是一個用於快取資料的函式。它會回傳 `null` 如果沒有資料。";
  const reverse = await source.translate(traditional, { from: "auto", to: "en" });
  console.log("[vscode-test] ZH-HANT -> EN:", reverse);
  assert.match(reverse, /[A-Za-z]{3,}/);

  console.log("[vscode-test] OK");
};
