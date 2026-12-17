/**
 * Language-code normalization and lightweight source-language detection.
 *
 * Comment Translate speaks Google-style codes (`zh-CN`, `zh-TW`, `no`, ...),
 * while Firefox Translations models use BCP-47-ish codes (`zh-Hans`,
 * `zh-Hant`, `nb`, ...). Most other ISO codes line up, but Chinese needs care
 * because the models are script-specific.
 */

const ALIASES: Record<string, string> = {
  iw: "he",
  in: "id",
  ji: "yi",
  no: "nb",
  nn: "nb",
  fil: "tl",
  hbs: "sr",
};

export function normalizeLanguage(input: string | undefined, fallback = "en"): string {
  if (!input) {
    return fallback;
  }

  const tag = input.trim().replace(/_/g, "-").toLowerCase();
  if (!tag || tag === "auto") {
    return fallback;
  }

  if (tag === "zh" || tag === "zh-cn" || tag === "zh-sg" || tag === "zh-hans" || tag.startsWith("zh-hans-")) {
    return "zh-Hans";
  }
  if (
    tag === "zh-tw" ||
    tag === "zh-hk" ||
    tag === "zh-mo" ||
    tag === "zh-hant" ||
    tag.startsWith("zh-hant-")
  ) {
    return "zh-Hant";
  }

  const base = tag.split("-")[0] ?? tag;
  return ALIASES[base] ?? base;
}

export function isCjkTarget(target: string): boolean {
  return target === "zh-Hans" || target === "zh-Hant" || target === "ja" || target === "ko";
}

const REGEX = {
  kana: /[\u3040-\u30ff\u31f0-\u31ff\uff66-\uff9f]/g,
  hangul: /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/g,
  han: /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g,
  cyrillic: /[\u0400-\u04ff]/g,
  arabic: /[\u0600-\u06ff\u0750-\u077f]/g,
  hebrew: /[\u0590-\u05ff]/g,
  greek: /[\u0370-\u03ff]/g,
  thai: /[\u0e00-\u0e7f]/g,
  devanagari: /[\u0900-\u097f]/g,
  bengali: /[\u0980-\u09ff]/g,
  tamil: /[\u0b80-\u0bff]/g,
  telugu: /[\u0c00-\u0c7f]/g,
  kannada: /[\u0c80-\u0cff]/g,
  malayalam: /[\u0d00-\u0d7f]/g,
  gujarati: /[\u0a80-\u0aff]/g,
  sinhala: /[\u0d80-\u0dff]/g,
  myanmar: /[\u1000-\u109f]/g,
  khmer: /[\u1780-\u17ff]/g,
  georgian: /[\u10a0-\u10ff]/g,
  armenian: /[\u0530-\u058f]/g,
  ethiopic: /[\u1200-\u137f]/g,
  latin: /[A-Za-z\u00c0-\u024f]/g,
};

function count(text: string, regex: RegExp): number {
  const matches = text.match(regex);
  return matches ? matches.length : 0;
}

// Common characters that only occur in one of the two Chinese scripts. This is
// a heuristic, not a converter; it is enough to pick the right source model for
// code comments.
const TRADITIONAL_CHARS =
  "這個們為說時會對開關發後裡麼車門問題數據緩存應該讓從來導體實現編譯轉換語言註釋讀取寫入檢查錯誤訊息環境變數資料結構記憶體網路連線設定檔案選擇確認顯示隱藏開啟關閉頁面視窗按鈕鍵盤螢幕圖片聲音影片時間現在這裡那裡哪裡";
const SIMPLIFIED_CHARS =
  "这个们为说时会对开关发后里么车门问题数据缓存应该让从来导体现编译转换语言注释读取写入检查错误讯息环境变数资料结构记忆体网路连线设定档案选择确认显示隐藏开启关闭页面视窗按钮键盘萤幕图片声音影片时间现在这里那里哪里";

const TRADITIONAL_SET = new Set(TRADITIONAL_CHARS);
const SIMPLIFIED_SET = new Set(SIMPLIFIED_CHARS);

function chineseVariant(text: string, target?: string): string {
  let traditional = 0;
  let simplified = 0;
  for (const char of text) {
    if (TRADITIONAL_SET.has(char)) {
      traditional += 1;
    }
    if (SIMPLIFIED_SET.has(char)) {
      simplified += 1;
    }
  }

  if (traditional > simplified) {
    return "zh-Hant";
  }
  if (simplified > traditional) {
    return "zh-Hans";
  }
  return target === "zh-Hant" ? "zh-Hant" : "zh-Hans";
}

function cyrillicVariant(text: string): string {
  if (/[іїєґ]/i.test(text)) {
    return "uk";
  }
  if (/[ђћљњџ]/i.test(text)) {
    return "sr";
  }
  if (/[ѓќѕ]/i.test(text)) {
    return "mk";
  }
  return "ru";
}

function arabicVariant(text: string): string {
  if (/[پچژگ]/i.test(text)) {
    return "fa";
  }
  if (/[ٹڈڑںے]/.test(text)) {
    return "ur";
  }
  return "ar";
}

function latinVariant(text: string): string | undefined {
  // Distinctive characters are more reliable than n-gram guessing on short
  // code comments. Ambiguous characters (ä, é, ü, ...) are deliberately not
  // used, so short English comments stay English.
  if (/ß/.test(text)) {
    return "de";
  }
  if (/ñ/.test(text)) {
    return "es";
  }
  if (/[ãõ]/.test(text)) {
    return "pt";
  }
  if (/[çœ]/.test(text)) {
    return "fr";
  }
  if (/[łśźż]/.test(text)) {
    return "pl";
  }
  if (/[ğış]/.test(text)) {
    return "tr";
  }
  if (/[őű]/.test(text)) {
    return "hu";
  }
  if (/[řěů]/.test(text)) {
    return "cs";
  }
  if (/[șț]/.test(text)) {
    return "ro";
  }
  if (/[ø]/.test(text)) {
    return "nb";
  }
  if (/[đơư]/i.test(text)) {
    return "vi";
  }
  return undefined;
}

/**
 * Detect a script and, where possible, a language. Returns undefined for
 * ambiguous Latin text so the caller can fall back to English.
 */
export function detectScriptLanguage(text: string, target?: string): string | undefined {
  const latinCount = count(text, REGEX.latin);
  const kana = count(text, REGEX.kana);
  const hangul = count(text, REGEX.hangul);
  const han = count(text, REGEX.han);

  // Comments often mix English identifiers with a few CJK characters. Only
  // treat the text as CJK when CJK characters are at least as common as Latin
  // ones; otherwise the Latin default is a better guess.
  if (kana + hangul + han > 0 && kana + hangul + han >= latinCount) {
    if (kana > 0) {
      return "ja";
    }
    if (hangul > 0) {
      return "ko";
    }
    return chineseVariant(text, target);
  }

  if (count(text, REGEX.cyrillic) > 0) {
    return cyrillicVariant(text);
  }
  if (count(text, REGEX.arabic) > 0) {
    return arabicVariant(text);
  }
  if (count(text, REGEX.hebrew) > 0) {
    return "he";
  }
  if (count(text, REGEX.greek) > 0) {
    return "el";
  }
  if (count(text, REGEX.thai) > 0) {
    return "th";
  }
  if (count(text, REGEX.devanagari) > 0) {
    return "hi";
  }
  if (count(text, REGEX.bengali) > 0) {
    return "bn";
  }
  if (count(text, REGEX.tamil) > 0) {
    return "ta";
  }
  if (count(text, REGEX.telugu) > 0) {
    return "te";
  }
  if (count(text, REGEX.kannada) > 0) {
    return "kn";
  }
  if (count(text, REGEX.malayalam) > 0) {
    return "ml";
  }
  if (count(text, REGEX.gujarati) > 0) {
    return "gu";
  }
  if (count(text, REGEX.sinhala) > 0) {
    return "si";
  }
  if (count(text, REGEX.myanmar) > 0) {
    return "my";
  }
  if (count(text, REGEX.khmer) > 0) {
    return "km";
  }
  if (count(text, REGEX.georgian) > 0) {
    return "ka";
  }
  if (count(text, REGEX.armenian) > 0) {
    return "hy";
  }
  if (count(text, REGEX.ethiopic) > 0) {
    return "am";
  }

  return latinVariant(text);
}

export function resolveSourceLanguage(
  from: string | undefined,
  text: string,
  target: string,
): string {
  if (from && from !== "auto") {
    return normalizeLanguage(from, "en");
  }
  return detectScriptLanguage(text, target) ?? "en";
}
