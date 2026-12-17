# Third-party notices

This extension is not affiliated with Mozilla.

## fxtranslate 0.5.0

- Source: https://github.com/gregtatum/translations (npm: `fxtranslate`)
- License: Mozilla Public License 2.0 (MPL-2.0)
- Usage: vendored under `third_party/fxtranslate/` and invoked from the extension
  worker. The WASM artifact was rebuilt from the same 0.5.0 source revision
  (`f2f77cd`) with `RUSTFLAGS="-C target-feature=+simd128"` to enable the
  wasm-simd128 int8 GEMM backend; the upstream npm 0.5.0 tarball ships the scalar
  build. The MPL-2.0 license text is included at `third_party/fxtranslate/LICENSE`.

## Firefox Translations models

- Project: https://github.com/mozilla/translations
- Model registry: https://mozilla.github.io/translations/firefox-models/
- License: Mozilla Public License 2.0 (MPL-2.0)
- Usage: model files are **not** bundled in the VSIX. They are downloaded on
  demand from Mozilla's Firefox Remote Settings service and cached locally. The
  models are the same ones shipped to Firefox for on-device translation.

## Development dependencies

`typescript`, `@types/node`, `@types/vscode` and `comment-translate-manager` are
used for building and type-checking only. They are not shipped in the VSIX.
