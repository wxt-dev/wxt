// Custom TS definitions for non-TS packages

// @types/css-tree only declares the root entry point. The low-level
// tokenizer helpers below are available only through the subpath.
declare module 'css-tree/tokenizer' {
  import type { TokenizeHandler, tokenTypes } from 'css-tree';

  export const tokenize: TokenizeHandler;
  export const Ident: typeof tokenTypes.Ident;

  export function findWhiteSpaceStart(css: string, offset: number): number;
  export function findWhiteSpaceEnd(css: string, offset: number): number;
  export function consumeName(css: string, offset: number): number;
  export function consumeEscaped(css: string, offset: number): number;
  export function isName(code: number): boolean;
  export function isNewline(code: number): boolean;
  export function cmpStr(
    css: string,
    start: number,
    end: number,
    value: string,
  ): boolean;
}

declare module 'css-tree/utils' {
  export { ident } from 'css-tree';
}

declare module 'web-ext' {
  export interface WebExtRunInstance {
    reloadAllExtensions(): Promise<void>;
    exit(): Promise<void>;
  }

  const webExt: {
    cmd: {
      run(config: any, executeOptions: any): Promise<WebExtRunInstance>;
    };
  };
  export default webExt;
}

declare module 'web-ext/util/logger' {
  // https://github.com/mozilla/web-ext/blob/e37e60a2738478f512f1255c537133321f301771/src/util/logger.js#L43
  export interface IConsoleStream {
    stopCapturing(): void;
    startCapturing(): void;
    write(jsonString: string, options?: unknown): void;
    flushCapturedLogs(options: unknown): void;
  }
  export interface Packet {
    name: string;
    msg: string;
    level: number;
  }
  export class ConsoleStream implements IConsoleStream {
    constructor(options?: { verbose: false });
  }
  export const consoleStream: IConsoleStream;
  export function createLogger(moduleURL?: string): {
    info(msg: string): void;
    warn(msg: string): void;
    error(msg: string): void;
  };
}
