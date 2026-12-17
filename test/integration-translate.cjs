/**
 * Manual end-to-end check: registry → download/verify → worker → translation.
 *
 * Run after `pnpm run compile`:
 *   node test/integration-translate.cjs
 *
 * Set FX_TEST_CACHE to reuse an existing model cache. The default is a
 * temporary directory; the first run downloads ~30 MB.
 */
const os = require("node:os");
const path = require("node:path");

const { ModelRepository } = require("../dist/engine/modelRepository.js");
const { EngineClient } = require("../dist/engine/engineClient.js");

const cacheRoot = process.env.FX_TEST_CACHE || path.join(os.tmpdir(), "comment-translate-firefox-models");
const recordsUrl =
  "https://firefox.settings.services.mozilla.com/v1/buckets/main/collections/translations-models-v2/records";
const attachmentsBaseUrl = "https://firefox-settings-attachments.cdn.mozilla.net";

async function main() {
  const repo = new ModelRepository({
    cacheRoot,
    recordsUrl,
    attachmentsBaseUrl,
    downloadTimeoutMs: 300_000,
    log: (message) => console.log(`[repo] ${message}`),
  });

  console.log(`Cache: ${cacheRoot}`);
  const plan = await repo.plan("en", "zh-Hant");
  console.log(
    `Route: ${plan.route.kind} ${plan.route.legs.map((leg) => `${leg.from}->${leg.to}`).join(", ")}; ` +
      `${plan.missing.length} missing file(s).`,
  );

  let lastReported = 0;
  const resolved = await repo.ensure(plan, (done, total) => {
    if (done - lastReported >= 5 * 1024 * 1024 || done === total) {
      console.log(`[download] ${done}/${total} bytes`);
      lastReported = done;
    }
  });

  const client = new EngineClient(
    path.join(__dirname, "..", "dist", "worker", "engineWorker.js"),
    0,
    (message) => console.log(`[engine] ${message}`),
  );

  try {
    const input =
      "Use `foo()` to call the function. Returns *null* if there is no data.\n第二行不需要翻译。";
    const output = await client.translate(input, "zh-Hant", resolved.route);
    console.log("INPUT :", JSON.stringify(input));
    console.log("OUTPUT:", JSON.stringify(output));

    if (!/[\u4e00-\u9fff]/.test(output)) {
      throw new Error("Expected Chinese output.");
    }
    if (!output.includes("`foo()`") || !output.includes("*null*")) {
      throw new Error("Byte-fallback decoding did not restore code punctuation.");
    }

    const reversePlan = await repo.plan("zh-Hant", "en");
    const reverseResolved = await repo.ensure(reversePlan);
    const reverseInput = "這是一個用於快取資料的函式。它會回傳 `null` 如果沒有資料。";
    const reverseOutput = await client.translate(reverseInput, "en", reverseResolved.route);
    console.log("REVERSE INPUT :", JSON.stringify(reverseInput));
    console.log("REVERSE OUTPUT:", JSON.stringify(reverseOutput));
    if (!/[A-Za-z]{3,}/.test(reverseOutput)) {
      throw new Error("Expected English output for the reverse direction.");
    }
    if (!reverseOutput.includes("`null`")) {
      throw new Error("Byte-fallback decoding failed in the reverse direction.");
    }

    // Different routes may be requested concurrently (e.g. immersive reading of
    // comments in mixed languages). Each request carries its own route, so the
    // worker must switch models without mixing up results.
    const [concurrentZh, concurrentEn] = await Promise.all([
      client.translate("Clear the cache before retrying.", "zh-Hant", resolved.route),
      client.translate("請先清除快取再重試。", "en", reverseResolved.route),
    ]);
    console.log("CONCURRENT ZH:", JSON.stringify(concurrentZh));
    console.log("CONCURRENT EN:", JSON.stringify(concurrentEn));
    if (!/[\u4e00-\u9fff]/.test(concurrentZh) || !/[A-Za-z]{3,}/.test(concurrentEn)) {
      throw new Error("Concurrent routes produced mixed-up output.");
    }

    console.log("OK");
  } finally {
    client.dispose();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
