# Comment Translate Local (Firefox Models)

[中文](README.zh-CN.md)

A **local, offline** translation source for [Comment Translate](https://github.com/intellism/vscode-comment-translate), powered by open-source Firefox Translations WebAssembly models.

- **Local & private**: no API key, no account, and **no source text ever leaves your machine**.
- **Offline after first download**: models (typically 20–80 MB compressed) are downloaded on demand per language pair and cached locally.
- **50+ languages**: automatic mapping for Simplified/Traditional Chinese (`zh-Hans` / `zh-Hant`) and automatic English pivot for indirect pairs.
- **Code-friendly**: preserves inline backticks, asterisks, and emoji, and splits/rejoins sentences with ICU segmentation.
- **Memory-aware**: runs inference in a background worker thread and stops the worker after an idle period to release model memory (~200–400 MB per loaded route).

## Setup

Requires desktop VS Code **1.92+** (Windows, macOS, or Linux; `vscode.dev` is not supported because of Node.js worker threads and WASM). [Comment Translate](https://marketplace.visualstudio.com/items?itemName=intellsmi.comment-translate) is installed automatically as a dependency.

1. Open the Command Palette and run **Change translation source**.
2. Select **Local (Firefox Models)**.
3. Hover over a comment or string; the first use of a language pair downloads the required model.

You can also pre-download models with **Comment Translate Local: Prefetch Model**.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `firefoxTranslate.cacheDir` | Extension global storage | Model cache directory (layout compatible with the [`fxtranslate`](https://www.npmjs.com/package/fxtranslate) CLI). |
| `firefoxTranslate.recordsUrl` | Mozilla Remote Settings | Model registry endpoint; point to a mirror if blocked. |
| `firefoxTranslate.attachmentsBaseUrl` | Mozilla attachments CDN | Model file CDN base URL; point to a mirror if needed. |
| `firefoxTranslate.idleUnloadMinutes` | `10` | Minutes before stopping the idle worker to free memory (`0` disables). |
| `firefoxTranslate.downloadTimeoutSeconds` | `300` | Timeout in seconds for downloading a single model file. |

## Commands

- **Comment Translate Local: Prefetch Model** — download an `en → X` model in advance.
- **Comment Translate Local: Show Supported Languages** — browse supported target languages and optionally update `commentTranslate.targetLanguage`.
- **Comment Translate Local: Clear Model Cache** — delete cached models (clears the entire configured `cacheDir`).
- **Comment Translate Local: Show Log** — open the **Comment Translate Local** output channel (logs downloads, routes, timings, and errors without source text).

## Notes

- **Language detection**: `zh-CN` / `zh` maps to `zh-Hans`, `zh-TW` / `zh-HK` maps to `zh-Hant`, and `no` maps to `nb`. When `commentTranslate.sourceLanguage` is `auto`, script-based detection is used; for short non-English Latin comments, set `commentTranslate.sourceLanguage` explicitly if needed.
- **Model registry & cache**: the registry index (`records.json`) is cached for 24 hours and falls back to the previous copy offline. Default cache paths are under VS Code `globalStorage/nziu.comment-translate-firefox/models`.
- **Mozilla service**: models are fetched from Mozilla's Remote Settings by default, which is not intended as a high-volume CDN; configure `recordsUrl` / `attachmentsBaseUrl` if mirroring is needed.

## License

Extension code is MIT licensed; vendored `fxtranslate` and Firefox Translations models are MPL-2.0. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Firefox is a trademark of the Mozilla Foundation; this project is not affiliated with or endorsed by Mozilla.
