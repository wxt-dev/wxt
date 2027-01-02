import { EventEmitter } from 'node:events';
import readline from 'node:readline';
import { stripVTControlCharacters } from 'node:util';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';

import { setFakeWxt } from '../../internal-utils/testing/fake-objects';
import type { WxtDevServer } from '../../types';
import { createKeyboardShortcuts } from '../keyboard-shortcuts';

vi.mock('node:readline', () => ({
  default: {
    createInterface: vi.fn(),
  },
}));

const originalIsTTY = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');

function createMockReadline() {
  return Object.assign(new EventEmitter(), {
    close: vi.fn(),
  }) as unknown as readline.Interface &
    EventEmitter & { close: ReturnType<typeof vi.fn> };
}

function flushPromises() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('createKeyboardShortcuts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setFakeWxt();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalIsTTY) {
      Object.defineProperty(process.stdin, 'isTTY', originalIsTTY);
    } else {
      delete (process.stdin as Partial<NodeJS.ReadStream>).isTTY;
    }
  });

  it('should not initialize stdin shortcuts or print help when stdin is non-interactive', () => {
    const wxt = setFakeWxt();
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: undefined,
    });

    const shortcuts = createKeyboardShortcuts(mock<WxtDevServer>());
    shortcuts.start();
    shortcuts.printHelp();

    expect(readline.createInterface).not.toHaveBeenCalled();
    expect(wxt.logger.info).not.toHaveBeenCalled();
  });

  it('should print the h + enter help hint when stdin is interactive', () => {
    const wxt = setFakeWxt();
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });

    const shortcuts = createKeyboardShortcuts(mock<WxtDevServer>());
    shortcuts.printHelp();

    expect(wxt.logger.info).toHaveBeenCalledOnce();
    const message = stripVTControlCharacters(
      vi.mocked(wxt.logger.info).mock.calls[0][0],
    );
    expect(message).toBe('Press h + enter to show help');
  });

  it('should reopen the browser when o is entered and canReopenBrowser is true', async () => {
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const server = mock<WxtDevServer>();

    createKeyboardShortcuts(server).start({ canReopenBrowser: true });
    input.emit('line', 'o');
    await flushPromises();

    expect(readline.createInterface).toHaveBeenCalledWith({
      input: process.stdin,
      terminal: false,
    });
    expect(server.restartBrowser).toHaveBeenCalledOnce();
  });

  it('should not reopen the browser when o is entered and canReopenBrowser is false', async () => {
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const server = mock<WxtDevServer>();

    createKeyboardShortcuts(server).start({ canReopenBrowser: false });
    input.emit('line', 'o');
    await flushPromises();

    expect(server.restartBrowser).not.toHaveBeenCalled();
  });

  it('should restart the server when r is entered', async () => {
    const wxt = setFakeWxt();
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const server = mock<WxtDevServer>();

    createKeyboardShortcuts(server).start();
    input.emit('line', '  R  ');
    await flushPromises();

    expect(wxt.logger.info).toHaveBeenCalledWith('Restarting server...');
    expect(server.restart).toHaveBeenCalledOnce();
  });

  it('should show the server url when u is entered', async () => {
    const wxt = setFakeWxt();
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const server = mock<WxtDevServer>({
      host: 'localhost',
      origin: 'http://localhost:3000',
    });

    createKeyboardShortcuts(server).start();
    input.emit('line', 'u');
    await flushPromises();

    expect(wxt.logger.info).toHaveBeenCalledWith(
      'Dev server @ http://localhost:3000',
    );
  });

  it('should include host info when u is entered on a non-localhost host', async () => {
    const wxt = setFakeWxt();
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const server = mock<WxtDevServer>({
      host: '0.0.0.0',
      origin: 'http://localhost:3000',
    });

    createKeyboardShortcuts(server).start();
    input.emit('line', 'u');
    await flushPromises();

    expect(wxt.logger.info).toHaveBeenCalledWith(
      'Dev server @ http://localhost:3000 (listening on 0.0.0.0)',
    );
  });

  it('should clear the console when c is entered', async () => {
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const clearSpy = vi.spyOn(console, 'clear').mockImplementation(() => {});
    const server = mock<WxtDevServer>();

    createKeyboardShortcuts(server).start();
    input.emit('line', 'c');
    await flushPromises();

    expect(clearSpy).toHaveBeenCalledOnce();
  });

  it('should stop the server and exit with code 0 when q is entered', async () => {
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const exitSpy = vi
      .spyOn(process, 'exit')
      .mockImplementation(() => undefined as never);
    const server = mock<WxtDevServer>();
    server.stop.mockResolvedValue();

    createKeyboardShortcuts(server).start();
    input.emit('line', 'q');
    await flushPromises();

    expect(server.stop).toHaveBeenCalledOnce();
    expect(exitSpy).toHaveBeenCalledWith(0);
  });

  it('should log error and exit with code 1 if stopping fails on q', async () => {
    const wxt = setFakeWxt();
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const exitSpy = vi
      .spyOn(process, 'exit')
      .mockImplementation(() => undefined as never);
    const server = mock<WxtDevServer>();
    const err = new Error('stop failed');
    server.stop.mockRejectedValue(err);

    createKeyboardShortcuts(server).start();
    input.emit('line', 'q');
    await flushPromises();

    expect(wxt.logger.error).toHaveBeenCalledWith(err);
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('should print all shortcuts when h is entered with canReopenBrowser enabled', async () => {
    const wxt = setFakeWxt();
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);

    createKeyboardShortcuts(mock<WxtDevServer>()).start({
      canReopenBrowser: true,
    });
    input.emit('line', 'h');
    await flushPromises();

    const lines = vi
      .mocked(wxt.logger.log)
      .mock.calls.map((args) => stripVTControlCharacters(args[0]));
    expect(lines).toEqual([
      '\n  Shortcuts',
      '  press r + enter to restart the server',
      '  press u + enter to show server url',
      '  press o + enter to reopen the browser',
      '  press c + enter to clear console',
      '  press q + enter to quit',
    ]);
  });

  it('should omit the o shortcut from help when canReopenBrowser is false', async () => {
    const wxt = setFakeWxt();
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);

    createKeyboardShortcuts(mock<WxtDevServer>()).start({
      canReopenBrowser: false,
    });
    input.emit('line', 'h');
    await flushPromises();

    const lines = vi
      .mocked(wxt.logger.log)
      .mock.calls.map((args) => stripVTControlCharacters(args[0]));
    expect(lines).toEqual([
      '\n  Shortcuts',
      '  press r + enter to restart the server',
      '  press u + enter to show server url',
      '  press c + enter to clear console',
      '  press q + enter to quit',
    ]);
  });

  it('should ignore new shortcuts while an async action is already running', async () => {
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const server = mock<WxtDevServer>();
    let resolveRestart!: () => void;
    server.restart.mockImplementation(
      () => new Promise<void>((resolve) => (resolveRestart = resolve)),
    );

    createKeyboardShortcuts(server).start();
    input.emit('line', 'r');
    input.emit('line', 'r');
    expect(server.restart).toHaveBeenCalledOnce();

    resolveRestart();
    await flushPromises();

    input.emit('line', 'r');
    expect(server.restart).toHaveBeenCalledTimes(2);
  });

  it('should log errors from shortcut actions without throwing unhandled rejections', async () => {
    const wxt = setFakeWxt();
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const server = mock<WxtDevServer>();
    const err = new Error('restart failed');
    server.restart.mockRejectedValue(err);

    createKeyboardShortcuts(server).start();
    input.emit('line', 'r');
    await flushPromises();

    expect(wxt.logger.error).toHaveBeenCalledWith(err);
  });

  it('should close the readline interface when stop is called', () => {
    Object.defineProperty(process.stdin, 'isTTY', {
      configurable: true,
      value: true,
    });
    const input = createMockReadline();
    vi.mocked(readline.createInterface).mockReturnValue(input);
    const server = mock<WxtDevServer>();

    const shortcuts = createKeyboardShortcuts(server);
    shortcuts.start();
    shortcuts.stop();

    expect(input.close).toHaveBeenCalledOnce();
    input.emit('line', 'o');
    expect(server.restartBrowser).not.toHaveBeenCalled();
  });
});
