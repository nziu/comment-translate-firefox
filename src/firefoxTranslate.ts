import * as vscode from "vscode";
import type { ITranslate, ITranslateOptions } from "comment-translate-manager";

import { normalizeLanguage, resolveSourceLanguage } from "./language";
import type { FirefoxTranslateProvider } from "./provider";

const MAX_TEXT_LENGTH = 1000;

/**
 * The object Comment Translate instantiates for the `firefox` translation source.
 */
export class FirefoxTranslate implements ITranslate {
  constructor(private readonly provider: FirefoxTranslateProvider) {}

  get maxLen(): number {
    return MAX_TEXT_LENGTH;
  }

  async translate(content: string, options: ITranslateOptions = {}): Promise<string> {
    const { from = "auto", to = "auto" } = options;
    if (!content || !content.trim()) {
      return content;
    }

    const target = normalizeLanguage(to === "auto" ? vscode.env.language : to, "en");
    const source = resolveSourceLanguage(from, content, target);

    if (source === target) {
      return content;
    }

    return this.provider.translate(content, source, target);
  }

  link(content: string, options: ITranslateOptions): string {
    if (!content && !options) {
      return "";
    }
    return "[Firefox Translations Models](https://mozilla.github.io/translations/firefox-models/)";
  }

  isSupported(): boolean {
    return true;
  }
}
