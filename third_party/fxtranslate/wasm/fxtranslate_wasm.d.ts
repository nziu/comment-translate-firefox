/* tslint:disable */
/* eslint-disable */

/**
 * A translation engine callable from JavaScript.
 *
 * Owns its [`Engine`] (and, transitively, owned copies of the model bytes — the
 * engine borrows nothing from the `Uint8Array`s passed to the constructor), so
 * it stays valid across `translate` calls without the host holding the buffers.
 */
export class Translator {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * The active int8 GEMM backend, so a silent scalar build can't be mistaken
     * for a SIMD one. Reports `"wasm-simd128"` when the crate was built for
     * `wasm32` with `-C target-feature=+simd128` (the pure-Rust SIMD128 kernel is
     * then live), and `"scalar"` for a plain scalar wasm build.
     */
    backend(): string;
    /**
     * Current wasm linear-memory size in bytes (pages x 64 KiB). Polled by the
     * perf harness after each block to report the linear-memory high-water mark —
     * mostly the ~150 MB owned model buffer plus activations. This is a *different*
     * metric from native settled/peak RSS (no shared file-backed pages, no mmap),
     * so the writeup compares them with that caveat, not as identical.
     */
    linearMemoryBytes(): number;
    /**
     * Build a translator from model + vocabulary bytes, with an optional lexical
     * shortlist.
     *
     * Pass byte-identical `src_vocab` and `trg_vocab` for shared-vocab pairs
     * (most pairs, including en→fr) and distinct buffers for split-vocab (CJK).
     * `shortlist` may be `null`/`undefined`; when present it restricts the output
     * vocabulary per sentence (required for exact reference parity).
     */
    constructor(model: Uint8Array, src_vocab: Uint8Array, trg_vocab: Uint8Array, shortlist?: Uint8Array | null);
    /**
     * Translate a single sentence-unit `text` and return the target text.
     */
    translate(text: string): string;
    /**
     * Translate one block (its sentences, one per line in `block`) and report
     * per-phase boundaries to the host so it can time each phase itself.
     *
     * wasm has no usable `std::time::Instant` (it panics on
     * `wasm32-unknown-unknown`), so the native `--timing` spans don't work here.
     * Instead the host passes `on_phase`, a JS function the engine calls at the
     * encode/decode/first-token boundaries; the host records `performance.now()`
     * on each call and derives TTFT + decode tok/s the same way `perf.py` does
     * from the native `Instant` spans. `on_phase` receives the phase name as a
     * string: `"encode_start"`, `"decode_start"`, `"first_token"`, `"decode_end"`.
     *
     * Returns the block translation (sentences rejoined with `\n`) followed by a
     * trailing line of the shape `sentences\tsrc_tokens\ttokens` so the host has
     * the counts (words are host-counted from the source) without a second call.
     */
    translateBlockPhased(block: string, on_phase: Function): string;
    /**
     * Translate `text` of arbitrary length: split into sentences with ICU4X
     * (UAX #29, the same engine the native CLI uses) and translate each within
     * the model's context window, rejoined with the original whitespace.
     */
    translate_long(text: string): string;
}

/**
 * Classify every language reachable through `hub` (e.g. `"en"`) by the
 * directions it supports, from a Remote Settings `records` body — the data the
 * `list` command renders.
 *
 * Takes the raw collection JSON. Returns
 * `{"bidirectional":[..],"sourceOnly":[..],"targetOnly":[..]}`, each a sorted
 * language-tag array. Throws only on a JSON parse error.
 */
export function catalog(records_json: string, hub: string): string;

/**
 * The unique, version-gated `src → trg` model pairs from a Remote Settings
 * `records` body — the raw one-way models the `list --all` view enumerates.
 *
 * Takes the raw collection JSON. Returns a JSON array of `[src, trg]` pairs,
 * already sorted and deduplicated and filtered to the supported model major —
 * so the JS shell renders exactly what `translate` could load without
 * reimplementing the version gate. The shell does its own prefix filtering on
 * this list (a shallow, safe-to-duplicate concern). Throws on a JSON parse error.
 */
export function modelPairs(records_json: string): string;

/**
 * Parse a Remote Settings `records` response body into the model-file records
 * fxtranslate understands, returned as a JSON array.
 *
 * The host fetches the collection JSON itself (async `fetch`) and passes the
 * body in; this normalizes it to the fields routing needs (name, fileType,
 * languages, version, architecture, decompressedHash, location), skipping
 * records that lack the required fields — same rule as the native parser.
 * Returns the JSON array on success, or throws with the parse error.
 */
export function parseRecords(body: string): string;

/**
 * Resolve `src`→`trg` against a Remote Settings `records` body to the route
 * that realizes it: a direct model, or a two-leg pivot through a hub.
 *
 * Takes the raw collection JSON (the same body [`parseRecords`] accepts) so the
 * host doesn't have to round-trip a records representation back across the
 * boundary. Returns one of
 * `{"kind":"direct","src":..,"trg":..}` or
 * `{"kind":"pivot","src":..,"pivot":..,"trg":..}`,
 * or throws when neither a direct model nor a pivot exists.
 */
export function resolveRoute(records_json: string, src: string, trg: string): string;

/**
 * Split `text` into sentence units with ICU4X (UAX #29) and return their
 * trimmed content as a JSON string array.
 *
 * This is the same [`IcuSegmenter`] the wasm `Translator.translate_long`
 * drives, exposed so the JS shell can segment before batching and get the
 * exact boundaries the translate path will use. Whitespace between sentences
 * is not preserved here (the CLI reassembles from the source with
 * `reassemble`); this yields the sentence contents in order.
 */
export function segmentSentences(text: string): string;

/**
 * Decompress a zstd model attachment and verify the decompressed bytes against
 * an expected hex SHA-256 (a record's `decompressedHash`), returning the
 * decompressed bytes.
 *
 * The JS shell downloads the `.zst` attachment itself and calls this to decode
 * + verify before writing it to its cache — so it never reimplements zstd or
 * SHA-256. Pass `expected_sha256_hex` = `null`/`undefined` to decompress
 * without verifying (records that carry no hash). Throws on a decode failure or
 * a hash mismatch.
 */
export function verifyAndDecompress(compressed: Uint8Array, expected_sha256_hex?: string | null): Uint8Array;
