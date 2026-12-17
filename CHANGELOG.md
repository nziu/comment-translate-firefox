# Changelog

## 0.0.1

- Initial release.
- Registers the `firefox` translation source for Comment Translate.
- Local inference through the vendored `fxtranslate` WASM engine and Firefox
  Translations models.
- On-demand model download from Firefox Remote Settings with SHA-256
  verification and a local cache.
- Language mapping for `zh-CN` → `zh-Hans`, `zh-TW` → `zh-Hant` and other
  Comment Translate codes.
- Pivot routing through English for pairs without a direct model.
- Byte-fallback decoding for backticks, asterisks, emoji and non-ASCII text.
- Model prefetch, cache clearing, supported-language and log commands.
- Idle worker shutdown to release model memory.
