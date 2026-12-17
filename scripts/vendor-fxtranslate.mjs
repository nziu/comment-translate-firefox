/**
 * Refresh the vendored `fxtranslate` runtime from npm.
 *
 *   pnpm run vendor            # pinned version
 *   pnpm run vendor -- 0.5.1   # explicit version
 *
 * Only the library, wasm artifact and license are copied into third_party/.
 * The CLI (`bin/`) is intentionally omitted: the extension talks to the wasm
 * core directly.
 */
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const args = process.argv.slice(2);
const allowScalar = args.includes("--allow-scalar");
const requestedVersion = args.find((arg) => !arg.startsWith("--"));
const VERSION = requestedVersion || "0.5.0";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TARGET = path.join(ROOT, "third_party", "fxtranslate");
const TARBALL = `https://registry.npmjs.org/fxtranslate/-/fxtranslate-${VERSION}.tgz`;
const KEEP = [/^package\/lib\//, /^package\/wasm\//, /^package\/LICENSE$/, /^package\/README\.md$/, /^package\/package\.json$/];

function readString(buffer, offset, length) {
  const slice = buffer.subarray(offset, offset + length);
  const zero = slice.indexOf(0);
  return slice.subarray(0, zero === -1 ? slice.length : zero).toString("utf8").trim();
}

function extract(tgz) {
  const tar = gunzipSync(tgz);
  const files = new Map();
  const blockSize = 512;

  for (let offset = 0; offset + blockSize <= tar.length; ) {
    const header = tar.subarray(offset, offset + blockSize);
    offset += blockSize;

    const name = readString(header, 0, 100);
    if (!name) {
      break;
    }

    const size = Number.parseInt(readString(header, 124, 12) || "0", 8);
    const type = String.fromCharCode(header[156] || 0x30);
    const prefix = readString(header, 345, 155);
    const fullName = prefix ? `${prefix}/${name}` : name;
    const content = tar.subarray(offset, offset + size);
    offset += Math.ceil(size / blockSize) * blockSize;

    if (type === "5" || type === "x" || type === "g") {
      continue;
    }
    if (type !== "0" && type !== "\0" && type !== "") {
      continue;
    }

    const relative = fullName.replace(/^package\//, "");
    if (!KEEP.some((pattern) => pattern.test(fullName))) {
      continue;
    }
    if (relative.includes("..") || path.isAbsolute(relative)) {
      throw new Error(`Refusing suspicious tar entry: ${fullName}`);
    }
    files.set(relative, content);
  }

  return files;
}

async function main() {
  console.log(`Fetching fxtranslate@${VERSION}…`);
  const response = await fetch(TARBALL);
  if (!response.ok) {
    throw new Error(`GET ${TARBALL} failed: HTTP ${response.status}`);
  }
  const files = extract(Buffer.from(await response.arrayBuffer()));

  const wasm = files.get("wasm/fxtranslate_wasm_bg.wasm");
  if (!files.has("lib/index.js") || !wasm) {
    throw new Error("The downloaded tarball does not look like fxtranslate.");
  }

  const hasSimdBackend = wasm.includes(Buffer.from("wasm-simd128"));
  if (!hasSimdBackend && !allowScalar) {
    throw new Error(
      `fxtranslate@${VERSION} ships the scalar WASM build (no wasm-simd128 backend). ` +
        "Refusing to replace the vendored SIMD build. Rebuild from source with " +
        'RUSTFLAGS="-C target-feature=+simd128" (see README) or rerun with --allow-scalar.',
    );
  }
  console.log(
    hasSimdBackend
      ? "The downloaded WASM includes the wasm-simd128 backend."
      : "Warning: keeping the scalar WASM build because --allow-scalar was passed.",
  );

  fs.rmSync(TARGET, { recursive: true, force: true });
  for (const [relative, content] of files) {
    const destination = path.join(TARGET, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, content);
  }

  console.log(`Vendored ${files.size} file(s) into ${TARGET}.`);
  try {
    const commit = execFileSync("git", ["-C", ROOT, "rev-parse", "--short", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    console.log(`Repository revision: ${commit}`);
  } catch {
    // Not a git checkout; nothing to report.
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
