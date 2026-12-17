/**
 * Message protocol between the extension host and the translation worker.
 *
 * Only plain data crosses the boundary: file paths, language codes and text.
 * The worker never touches the network or VS Code APIs.
 */

export interface WorkerLeg {
  from: string;
  to: string;
  files: {
    model: string;
    srcVocab: string;
    trgVocab: string;
    lex?: string;
  };
}

export interface WorkerRoute {
  /** Stable key for the route, e.g. `en>zh-Hant`. */
  key: string;
  kind: "direct" | "pivot";
  legs: WorkerLeg[];
}

export interface LoadRequest {
  id: number;
  cmd: "load";
  route: WorkerRoute;
}

export interface TranslateRequest {
  id: number;
  cmd: "translate";
  text: string;
  target: string;
  /**
   * The route is sent with every request so that concurrent translations for
   * different language pairs cannot accidentally use whichever model happened
   * to be loaded last.
   */
  route: WorkerRoute;
}

export interface UnloadRequest {
  id: number;
  cmd: "unload";
}

export interface PingRequest {
  id: number;
  cmd: "ping";
}

export type WorkerRequest = LoadRequest | TranslateRequest | UnloadRequest | PingRequest;

export interface WorkerError {
  name?: string;
  message: string;
  stack?: string;
}

export interface WorkerResponse {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: WorkerError;
}

export interface WorkerLog {
  type: "log";
  message: string;
}

export type WorkerMessage = WorkerResponse | WorkerLog;
