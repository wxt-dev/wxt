// Custom TS definitions for non-TS packages

// @types/css-tree only declares the root entry point. The low-level
// tokenizer helpers below are available only through the subpath.
declare module 'css-tree/tokenizer' {
  export { tokenize } from 'css-tree';
  export const Ident: number;
  export const Function: number;
  export const WhiteSpace: number;
  export const Comment: number;
  export const Colon: number;
  export const Semicolon: number;
  export const LeftCurlyBracket: number;
  export const LeftParenthesis: number;
  export const LeftSquareBracket: number;
  export const RightCurlyBracket: number;
  export const RightParenthesis: number;
  export const RightSquareBracket: number;
  export function findWhiteSpaceStart(css: string, offset: number): number;
  export function findWhiteSpaceEnd(css: string, offset: number): number;
  export function consumeName(css: string, offset: number): number;
  export function consumeEscaped(css: string, offset: number): number;
  export function isIdentifierStart(
    first: number,
    second: number,
    third: number,
  ): boolean;
  export function isName(code: number): boolean;
  export function isNewline(code: number): boolean;
}

declare module 'css-tree/parser' {
  const parse: typeof import('css-tree').parse;
  export default parse;
}

declare module 'css-tree/walker' {
  const walk: typeof import('css-tree').walk;
  export default walk;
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
