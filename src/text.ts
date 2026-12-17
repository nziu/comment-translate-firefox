import { isCjkTarget } from "./language";

/**
 * SentencePiece byte-fallback pieces (`<0x60>` for a backtick, `<0xE5>` ... for
 * UTF-8 bytes) are not decoded by the vendored engine. Code comments contain
 * backticks, asterisks, emoji and identifiers surprisingly often, so decode
 * runs of byte pieces back into text.
 */
export function decodeByteFallback(text: string): string {
  if (!text.includes("<0x")) {
    return text;
  }

  return text.replace(/(?:<0x[0-9A-Fa-f]{2}>)+/g, (run) => {
    const bytes = Array.from(run.matchAll(/<0x([0-9A-Fa-f]{2})>/g), (match) =>
      Number.parseInt(match[1] ?? "0", 16),
    );
    return Buffer.from(bytes).toString("utf8");
  });
}

/** Join translated sentences using the target language's sentence spacing. */
export function joinSentences(sentences: readonly string[], target: string): string {
  const nonEmpty = sentences.filter((sentence) => sentence.length > 0);
  return nonEmpty.join(isCjkTarget(target) ? "" : " ");
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return "0 B";
  }
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}
