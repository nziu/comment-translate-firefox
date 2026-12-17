import * as vscode from "vscode";
import type { ITranslateRegistry } from "comment-translate-manager";

import { registerCommands } from "./commands";
import { FirefoxTranslate } from "./firefoxTranslate";
import { FirefoxTranslateProvider } from "./provider";

let activeProvider: FirefoxTranslateProvider | undefined;

export function activate(context: vscode.ExtensionContext) {
  const output = vscode.window.createOutputChannel("Comment Translate Local");
  const provider = new FirefoxTranslateProvider(context, output);
  activeProvider = provider;

  const configurationListener = vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("firefoxTranslate")) {
      provider.reset();
    }
  });

  context.subscriptions.push(
    output,
    provider,
    configurationListener,
    ...registerCommands(provider, output),
  );

  output.appendLine(
    `Comment Translate Local activated. Model cache: ${provider.cacheDir}. ` +
      `Select "Local (Firefox Models)" via Comment Translate's "Change translation source" command.`,
  );

  // Expose the plugin to Comment Translate.
  class FirefoxTranslateSource extends FirefoxTranslate {
    constructor() {
      super(provider);
    }
  }

  return {
    extendTranslate(registry: ITranslateRegistry) {
      registry("firefox", FirefoxTranslateSource);
    },
  };
}

export function deactivate(): void {
  activeProvider?.dispose();
  activeProvider = undefined;
}
