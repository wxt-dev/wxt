import { describe, it, expect, vi, beforeEach } from 'bun:test';

import type { WxtHooks } from '../../src';
import { TestProject } from '../utils';

const hooks: WxtHooks = {
  ready: vi.fn(),
  'config:resolved': vi.fn(),
  'prepare:types': vi.fn(),
  'prepare:tsconfig': vi.fn(),
  'prepare:publicPaths': vi.fn(),
  'build:before': vi.fn(),
  'build:done': vi.fn(),
  'build:manifestGenerated': vi.fn(),
  'build:publicAssets': vi.fn(),
  'entrypoints:found': vi.fn(),
  'entrypoints:resolved': vi.fn(),
  'entrypoints:grouped': vi.fn(),
  'vite:build:extendConfig': vi.fn(),
  'vite:devServer:extendConfig': vi.fn(),
  'zip:start': vi.fn(),
  'zip:extension:start': vi.fn(),
  'zip:extension:done': vi.fn(),
  'zip:sources:start': vi.fn(),
  'zip:sources:done': vi.fn(),
  'zip:done': vi.fn(),
  'server:created': vi.fn(),
  'server:started': vi.fn(),
  'server:closed': vi.fn(),
};

function expectHooksToHaveBeenCalled(
  called: Record<keyof WxtHooks, boolean | number>,
) {
  Object.keys(hooks).forEach((key) => {
    const hookName = key as keyof WxtHooks;
    const value = called[hookName];
    const times = typeof value === 'number' ? value : value ? 1 : 0;
    expect(
      hooks[hookName],
      `Expected "${hookName}" to be called ${times} time(s)`,
    ).toHaveBeenCalledTimes(times);
  });
}

describe('Hooks', () => {
  beforeEach(() => {
    Object.values(hooks).forEach((fn) => fn.mockReset());
  });

  it('prepare should call hooks', async () => {
    const project = new TestProject();
    project.addFile('entrypoints/popup.html', '<html></html>');

    await project.prepare({ hooks });

    expectHooksToHaveBeenCalled({
      ready: true,
      'config:resolved': true,
      'prepare:types': true,
      'prepare:tsconfig': true,
      'prepare:publicPaths': true,
      'build:before': false,
      'build:done': false,
      'build:publicAssets': false,
      'build:manifestGenerated': false,
      'entrypoints:found': true,
      'entrypoints:grouped': false,
      'entrypoints:resolved': true,
      'vite:build:extendConfig': false,
      'vite:devServer:extendConfig': false,
      'zip:start': false,
      'zip:extension:start': false,
      'zip:extension:done': false,
      'zip:sources:start': false,
      'zip:sources:done': false,
      'zip:done': false,
      'server:created': false,
      'server:started': false,
      'server:closed': false,
    });
  });

  it('build should call hooks', async () => {
    const project = new TestProject();
    project.addFile('entrypoints/popup.html', '<html></html>');

    await project.build({ hooks });

    expectHooksToHaveBeenCalled({
      ready: true,
      'config:resolved': true,
      'prepare:types': true,
      'prepare:tsconfig': true,
      'prepare:publicPaths': true,
      'build:before': true,
      'build:done': true,
      'build:publicAssets': true,
      'build:manifestGenerated': true,
      'entrypoints:found': true,
      'entrypoints:grouped': true,
      'entrypoints:resolved': true,
      'vite:build:extendConfig': 1,
      'vite:devServer:extendConfig': false,
      'zip:start': false,
      'zip:extension:start': false,
      'zip:extension:done': false,
      'zip:sources:start': false,
      'zip:sources:done': false,
      'zip:done': false,
      'server:created': false,
      'server:started': false,
      'server:closed': false,
    });
  });

  it('zip should call hooks', async () => {
    const project = new TestProject();
    project.addFile('entrypoints/popup.html', '<html></html>');

    await project.zip({ hooks });

    expectHooksToHaveBeenCalled({
      ready: true,
      'config:resolved': true,
      'prepare:types': true,
      'prepare:tsconfig': true,
      'prepare:publicPaths': true,
      'build:before': true,
      'build:done': true,
      'build:publicAssets': true,
      'build:manifestGenerated': true,
      'entrypoints:found': true,
      'entrypoints:grouped': true,
      'entrypoints:resolved': true,
      'vite:build:extendConfig': 1,
      'vite:devServer:extendConfig': false,
      'zip:start': true,
      'zip:extension:start': true,
      'zip:extension:done': true,
      'zip:sources:start': false,
      'zip:sources:done': false,
      'zip:done': true,
      'server:created': false,
      'server:started': false,
      'server:closed': false,
    });
  });

  it('zip -b firefox should call hooks', async () => {
    const project = new TestProject();
    project.addFile('entrypoints/popup.html', '<html></html>');

    await project.zip({ hooks, browser: 'firefox' });

    expectHooksToHaveBeenCalled({
      ready: true,
      'config:resolved': true,
      'prepare:types': true,
      'prepare:tsconfig': true,
      'prepare:publicPaths': true,
      'build:before': true,
      'build:done': true,
      'build:publicAssets': true,
      'build:manifestGenerated': true,
      'entrypoints:found': true,
      'entrypoints:grouped': true,
      'entrypoints:resolved': true,
      'vite:build:extendConfig': 1,
      'vite:devServer:extendConfig': false,
      'zip:start': true,
      'zip:extension:start': true,
      'zip:extension:done': true,
      'zip:sources:start': true,
      'zip:sources:done': true,
      'zip:done': true,
      'server:created': false,
      'server:started': false,
      'server:closed': false,
    });
  });

  it('server.start should call hooks', async () => {
    const project = new TestProject();
    project.addFile('entrypoints/popup.html', '<html></html>');

    const server = await project.startServer({
      // Avoid racing the dev server tests for the default port.
      dev: { server: { port: 0 } },
      hooks,
      webExt: {
        disabled: true,
      },
    });
    expect(hooks['server:closed']).not.toHaveBeenCalled();
    await server.stop();

    expectHooksToHaveBeenCalled({
      ready: true,
      'config:resolved': true,
      'prepare:types': true,
      'prepare:tsconfig': true,
      'prepare:publicPaths': true,
      'build:before': true,
      'build:done': true,
      'build:publicAssets': true,
      'build:manifestGenerated': true,
      'entrypoints:found': true,
      'entrypoints:grouped': true,
      'entrypoints:resolved': true,
      'vite:build:extendConfig': 2,
      'vite:devServer:extendConfig': 1,
      'zip:start': false,
      'zip:extension:start': false,
      'zip:extension:done': false,
      'zip:sources:start': false,
      'zip:sources:done': false,
      'zip:done': false,
      'server:created': 1,
      'server:started': 1,
      'server:closed': 1,
    });
  });
});
