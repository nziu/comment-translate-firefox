# Firefox Translations for Comment Translate

A **local, offline** translation source for [Comment Translate](https://github.com/intellism/vscode-comment-translate).

It runs the same on-device models that Firefox ships for [Firefox Translations](https://mozilla.github.io/translations/firefox-models/) through a WebAssembly inference engine. No API key, no account, and **no source text ever leaves your machine**. The only network traffic is downloading the model registry and model files the first time you use a language pair.

## Features

- **Offline translation** after the first model download.
- **50+ languages**, including Simplified and Traditional Chinese, Japanese, Korean, Russian, German, French, Spanish, and more.
- **Pivot through English** automatically for pairs without a direct model (`es → fr` runs `es → en` then `en → fr`).
- **Code-friendly output**: inline backticks, asterisks, emoji and non-ASCII text are decoded correctly instead of appearing as `<0x60>` byte pieces.
- **Sentence-aware**: uses ICU sentence segmentation and rejoins sentences with the target language's spacing rules, so Chinese → English does not produce `data.It will…`.
- **Memory-aware**: inference stays off the extension-host thread, and the worker is stopped after an idle period to release model memory.
- Works with Comment Translate's hover, immersive reading, selection translation, Markdown preview and variable-naming features.

## Requirements

- VS Code **1.92+** on desktop (Windows, macOS or Linux).
- [Comment Translate](https://marketplace.visualstudio.com/items?itemName=intellsmi.comment-translate)
  (`intellsmi.comment-translate`). It is declared as an extension dependency and is installed automatically.
- Network access for the first use of each language pair.

The extension does **not** run on vscode.dev/web, because it uses Node.js worker threads and WASM.

## Install

### From a VSIX

```bash
pnpm run package
code --install-extension release/comment-translate-firefox-0.0.1.vsix
```

### Development

```bash
pnpm install
pnpm run compile
pnpm run lint
# Press F5 in VS Code, or run the "Run Extension" launch configuration.
```

## Setup

1. Install this extension (Comment Translate is installed as a dependency).
2. Open the Command Palette and run **Comment Translate: Change translation source**
   (the exact label depends on your Comment Translate version; look for **Change translation source**).
3. Select **Firefox Translations (local)**.
4. Hover over a comment or string. The first translation for a language pair shows a progress
   notification and downloads the model (typically 20–80 MB compressed).

You can pre-download a model with **Firefox Translations: Prefetch Model** to avoid waiting later.

## Language codes

Comment Translate uses Google-style codes; Firefox models use script-specific codes for Chinese.
The mapping is automatic:

| Comment Translate | Firefox model |
| --- | --- |
| `zh-CN`, `zh` | `zh-Hans` |
| `zh-TW`, `zh-HK` | `zh-Hant` |
| `no` | `nb` |
| `pt-BR`, `pt-PT` | `pt` |
| `fil` | `tl` |
| `iw` | `he` |
| `en-US`, `en-GB` | `en` |

When `commentTranslate.sourceLanguage` is `auto`, the extension uses a lightweight script-based
detector:

- Kana → Japanese, Hangul → Korean, Han → Simplified/Traditional Chinese by common characters.
- Cyrillic, Arabic, Hebrew, Greek, Thai, Devanagari and other scripts are mapped to a likely language.
- Latin text defaults to **English** unless it contains distinctive characters (`ñ`, `ã`, `ß`, `ł`, `ğ`, `ő`, `ř`, `ș`, …).

Short Latin comments in languages such as Spanish, French or German can be ambiguous.
Set `commentTranslate.sourceLanguage` explicitly if a comment is translated from the wrong language.

If the detected source equals the target, the original text is returned unchanged.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `firefoxTranslate.cacheDir` | extension global storage | Model cache directory. The layout is compatible with the `fxtranslate` CLI, so `~/.cache/fxtranslate/models` can be shared. |
| `firefoxTranslate.recordsUrl` | Mozilla Remote Settings | Model registry endpoint. Point this at a mirror if the default is blocked. |
| `firefoxTranslate.attachmentsBaseUrl` | Mozilla attachments CDN | Model file CDN. Point this at a mirror if needed. |
| `firefoxTranslate.idleUnloadMinutes` | `10` | Stop the worker and release model memory after this many idle minutes. `0` disables idle unloading. |
| `firefoxTranslate.downloadTimeoutSeconds` | `300` | Timeout for a single model file download. |

## Commands

- **Firefox Translations: Clear Model Cache** — delete downloaded models. If `cacheDir` is shared
  with the `fxtranslate` CLI, the entire directory is cleared.
- **Firefox Translations: Prefetch Model** — download the `en → X` model for a target language.
- **Firefox Translations: Show Supported Languages** — browse supported targets and optionally set
  `commentTranslate.targetLanguage`.
- **Firefox Translations: Show Log** — show download, route, engine and timing logs.

## Model cache

Default location:

- Linux: `~/.config/Code/User/globalStorage/nziu.comment-translate-firefox/models`
- macOS: `~/Library/Application Support/Code/User/globalStorage/nziu.comment-translate-firefox/models`
- Windows: `%APPDATA%\Code\User\globalStorage\nziu.comment-translate-firefox\models`

Each pair uses a directory such as `en-zh-Hant/` containing:

```text
model.enzh.intgemm.alphas.bin
srcvocab.enzh.spm
trgvocab.enzh.spm
lex.50.50.enzh.s2t.bin
```

The registry is cached as `records.json` for 24 hours. If a refresh fails, the previous copy is
used so cached models keep working offline.

### Sharing with the fxtranslate CLI

The cache layout matches [`fxtranslate`](https://www.npmjs.com/package/fxtranslate):

```bash
fxtranslate models add en zh-Hant --cache-dir /path/to/firefoxTranslate.cacheDir
```

Then set `firefoxTranslate.cacheDir` to the same path.

## How it works

```text
Comment Translate (hover / immersive reading / selection)
        │  ITranslate
        ▼
comment-translate-firefox
├─ extension host
│  ├─ language mapping + script detection
│  ├─ model registry cache, download, zstd + SHA-256 verification
│  └─ progress, cancellation, commands, settings
└─ worker thread
   ├─ fxtranslate WASM engine (vendored, MPL-2.0)
   ├─ model loading and route switching
   ├─ ICU sentence segmentation
   └─ byte-fallback decoding and sentence rejoining
```

- Models come from Firefox's `translations-models-v2` Remote Settings collection.
- Attachments are decompressed and verified locally before use.
- Inference is synchronous WASM, so it runs in a worker thread. The extension host stays responsive.
- An idle worker is terminated, which releases the WASM linear memory (typically ~200–400 MB per loaded route).

## Limitations

- **First use needs network access** to download the model. After that, translation is fully local.
- **Memory**: a loaded single-leg route uses roughly 200–400 MB RSS; a pivot route loads two models.
  The worker is stopped after `idleUnloadMinutes`.
- **Automatic source detection is heuristic**, especially for short Latin-script comments. Set
  `commentTranslate.sourceLanguage` when needed.
- **Hub-and-spoke models**: most non-English pairs pivot through English, which adds latency and
  can reduce quality compared with a direct model.
- **Mozilla's model service** is used by default. The `fxtranslate` project notes that the
  discovery service is not intended as a high-volume production CDN. For wide distribution,
  configure `recordsUrl` / `attachmentsBaseUrl` to a self-hosted mirror (models are MPL-2.0).
- **Desktop VS Code only**. Remote-SSH and dev containers work because the extension runs beside
  the workspace; vscode.dev does not.

## Troubleshooting

**"Firefox Translations does not support X → Y"**
Check the source and target languages. Run **Firefox Translations: Show Supported Languages**.
If the comment is not English but detection assumed English, set `commentTranslate.sourceLanguage`
to the correct code.

**Model download fails**
Check your proxy/firewall. `firefox.settings.services.mozilla.com` and
`firefox-settings-attachments.cdn.mozilla.net` must be reachable, or configure mirror URLs in
`firefoxTranslate.recordsUrl` and `firefoxTranslate.attachmentsBaseUrl`.

**Translation is slow the first time**
The model is being downloaded and decompressed. Subsequent translations reuse the cache. Prefetch
models before reading a large file.

**Translation is slow for every comment**
The first sentence of a session loads the model from disk; later sentences are fast. If you switch
target languages frequently, models are swapped and reloaded. Keep a single target language for
immersive reading.

**No translation appears**
Make sure **Firefox Translations (local)** is selected as the Comment Translate source, and that
hover translation is enabled in Comment Translate (`commentTranslate.hover.enabled`).

## Development

```bash
pnpm install
pnpm run compile
pnpm run lint
pnpm run test

# Real-model end-to-end engine test (downloads models into a temp cache):
pnpm run test:integration

# Full extension-entry smoke test with a cached model:
FX_TEST_CACHE=/path/to/cache pnpm run test:smoke

# Reuse an existing cache for the engine test:
FX_TEST_CACHE=/path/to/cache pnpm run test:integration

# Refresh the vendored engine (pinned 0.5.0; refuses scalar WASM unless --allow-scalar):
pnpm run vendor

# Build a VSIX:
pnpm run package
```

The vendored engine lives in `third_party/fxtranslate/`. Its wasm is rebuilt from
the 0.5.0 source with `RUSTFLAGS="-C target-feature=+simd128"` so the SIMD128 int8
GEMM kernel is active; `pnpm run vendor` fetches the upstream scalar npm artifact
and refuses to overwrite the SIMD build unless `--allow-scalar` is passed. To rebuild
from source, check out the `fxtranslate` 0.5.0 revision (`f2f77cd` of
`gregtatum/translations`), then run:

```bash
RUSTFLAGS="-C target-feature=+simd128" \
  wasm-pack build --target nodejs --no-default-features crates/fxtranslate-wasm
```

Copy the generated files from `pkg/` into `third_party/fxtranslate/wasm/`.
See `THIRD_PARTY_NOTICES.md` for third-party licenses.

## Privacy

- Source code and comments are **never uploaded**.
- The extension only makes HTTP requests to fetch the model registry and model files.
- No telemetry, analytics, accounts or API keys.

## License

The extension code is MIT licensed. `fxtranslate` and the Firefox Translations models are
MPL-2.0. See the `LICENSE` and `THIRD_PARTY_NOTICES.md` files in the package.

Firefox is a trademark of the Mozilla Foundation. This project is not affiliated with or
endorsed by Mozilla.
