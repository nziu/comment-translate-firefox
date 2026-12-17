import * as vscode from "vscode";

import { toCommentTranslateCode } from "./engine/records";
import type { FirefoxTranslateProvider } from "./provider";
import { formatBytes } from "./text";

interface LanguageQuickPickItem extends vscode.QuickPickItem {
  code: string;
}

export function registerCommands(
  provider: FirefoxTranslateProvider,
  output: vscode.OutputChannel,
): vscode.Disposable[] {
  const runCommand = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      if (error instanceof vscode.CancellationError) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      output.appendLine(`[${new Date().toISOString()}] Error: ${message}`);
      vscode.window.showErrorMessage(`Comment Translate Local: ${message}`);
    }
  };

  const clearCache = vscode.commands.registerCommand("firefoxTranslate.clearCache", () =>
    runCommand(async () => {
      const answer = await vscode.window.showWarningMessage(
        "Delete all cached translation models? " +
          "If firefoxTranslate.cacheDir points at a shared cache, all models in that directory are removed.",
        { modal: true },
        "Delete",
      );
      if (answer !== "Delete") {
        return;
      }
      const bytes = await provider.clearCache();
      vscode.window.showInformationMessage(
        `Comment Translate Local: cleared ${formatBytes(bytes)} of cached models.`,
      );
    }),
  );

  const prefetchModel = vscode.commands.registerCommand("firefoxTranslate.prefetchModel", () =>
    runCommand(async () => {
      const languages = await provider.supportedLanguages();
      const items: LanguageQuickPickItem[] = languages.targets.map((code) => ({
        label: toCommentTranslateCode(code),
        description: code === toCommentTranslateCode(code) ? undefined : `Firefox: ${code}`,
        code,
      }));

      const picked = await vscode.window.showQuickPick(items, {
        placeHolder: "Select a target language to download (en → X)",
        matchOnDescription: true,
      });
      if (!picked) {
        return;
      }
      if (picked.code === "en") {
        vscode.window.showInformationMessage(
          "English-target models are downloaded on demand. Pick a non-English target to prefetch a model.",
        );
        return;
      }

      await provider.prefetch(picked.code);
    }),
  );

  const showSupportedLanguages = vscode.commands.registerCommand(
    "firefoxTranslate.showSupportedLanguages",
    () =>
      runCommand(async () => {
        const languages = await provider.supportedLanguages();
        const items: LanguageQuickPickItem[] = languages.targets.map((code) => ({
          label: toCommentTranslateCode(code),
          description:
            code === toCommentTranslateCode(code) ? "target language" : `target language · Firefox: ${code}`,
          code,
        }));

        const picked = await vscode.window.showQuickPick(items, {
          placeHolder: `${languages.targets.length} target languages supported by local translation models`,
          matchOnDescription: true,
        });
        if (!picked) {
          return;
        }

        const action = await vscode.window.showInformationMessage(
          `Set commentTranslate.targetLanguage to ${toCommentTranslateCode(picked.code)}?`,
          "Set",
        );
        if (action !== "Set") {
          return;
        }

        try {
          await vscode.workspace
            .getConfiguration("commentTranslate")
            .update(
              "targetLanguage",
              toCommentTranslateCode(picked.code),
              vscode.ConfigurationTarget.Global,
            );
          vscode.window.showInformationMessage(
            `Comment Translate target language set to ${toCommentTranslateCode(picked.code)}.`,
          );
        } catch (error) {
          vscode.window.showErrorMessage(
            `Could not update commentTranslate.targetLanguage: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }),
  );

  const showLog = vscode.commands.registerCommand("firefoxTranslate.showLog", () => {
    output.show(true);
  });

  return [clearCache, prefetchModel, showSupportedLanguages, showLog];
}
