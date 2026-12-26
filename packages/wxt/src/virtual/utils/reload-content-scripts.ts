import { browser } from 'wxt/browser';
import { MatchPattern } from 'wxt/utils/match-patterns';

import type { ReloadContentScriptPayload } from '../../utils/internal/dev-server-websocket';
import { logger } from '../../utils/internal/logger';

const pendingReloads = new Set<Promise<unknown>>();

export function reloadContentScript(payload: ReloadContentScriptPayload): void {
  const manifest = browser.runtime.getManifest();
  const promise = (
    manifest.manifest_version == 2
      ? reloadContentScriptMv2(payload)
      : reloadContentScriptMv3(payload)
  ).catch((err) => {
    logger.error('Failed to reload content script:', err);
  });
  pendingReloads.add(promise);
  promise.finally(() => pendingReloads.delete(promise));
}

export async function waitForPendingContentScriptReloads(): Promise<void> {
  await Promise.allSettled(pendingReloads);
}

export async function reloadContentScriptMv3({
  registration,
  contentScript,
}: ReloadContentScriptPayload) {
  if (registration === 'runtime') {
    await reloadRuntimeContentScriptMv3(contentScript);
  } else {
    await reloadManifestContentScriptMv3(contentScript);
  }
}

type ContentScript = ReloadContentScriptPayload['contentScript'];

/**
 * Reloads of one script run one after another. Two reloads that overlap can
 * both read an empty registration list and both register, and the second
 * registration throws "Duplicate script ID".
 */
const manifestReloads = new Map<string, Promise<void>>();

export async function reloadManifestContentScriptMv3(
  contentScript: ContentScript,
) {
  const id = `wxt:${contentScript.js![0]}`;
  const previous = manifestReloads.get(id) ?? Promise.resolve();
  const reload = previous.then(() =>
    reloadManifestContentScriptNow(id, contentScript),
  );
  manifestReloads.set(
    id,
    reload.catch(() => {}),
  );
  return reload;
}

async function reloadManifestContentScriptNow(
  id: string,
  contentScript: ContentScript,
) {
  logger.log('Reloading content script:', contentScript);
  const registered = await browser.scripting.getRegisteredContentScripts();
  logger.debug('Existing scripts:', registered);

  const existing = registered.find((cs) => cs.id === id);

  if (existing) {
    logger.debug('Updating content script', existing);
    await browser.scripting.updateContentScripts([
      {
        ...contentScript,
        id,
        css: contentScript.css ?? [],
      },
    ]);
  } else {
    logger.debug('Registering new content script...');
    await browser.scripting.registerContentScripts([
      {
        ...contentScript,
        id,
        css: contentScript.css ?? [],
      },
    ]);
  }

  await reloadTabsForContentScript(contentScript, existing?.css);
}

export async function reloadRuntimeContentScriptMv3(
  contentScript: ContentScript,
) {
  logger.log('Reloading content script:', contentScript);
  const registered = await browser.scripting.getRegisteredContentScripts();
  logger.debug('Existing scripts:', registered);

  const matches = registered.filter((cs) => {
    const hasJs = contentScript.js?.find((js) => cs.js?.includes(js));
    const hasCss = contentScript.css?.find((css) => cs.css?.includes(css));
    return hasJs || hasCss;
  });

  if (matches.length === 0) {
    logger.log(
      'Content script is not registered yet, nothing to reload',
      contentScript,
    );
    return;
  }

  await browser.scripting.updateContentScripts(matches);
  // Runtime registrations can narrow the URLs, change the world, or group
  // several entrypoints. Only reinject the changed files in each registration.
  await Promise.all(
    matches.map((script) =>
      reloadTabsForContentScript({
        ...script,
        matches: script.matches ?? [],
        js: script.js?.filter((file) => contentScript.js?.includes(file)),
        css: script.css?.filter((file) => contentScript.css?.includes(file)),
      }),
    ),
  );
}

async function reloadTabsForContentScript(
  contentScript: ContentScript,
  previousCss = contentScript.css,
) {
  const allTabs = await browser.tabs.query({});
  const matchPatterns = contentScript.matches.map(
    (match) => new MatchPattern(match),
  );
  const excludeMatchPatterns = (contentScript.excludeMatches ?? []).map(
    (match) => new MatchPattern(match),
  );
  const matchingTabs = allTabs.filter((tab) => {
    const url = tab.url;
    if (!url) return false;
    const isMatch = matchPatterns.some((pattern) => pattern.includes(url));
    if (!isMatch) return false;
    return !excludeMatchPatterns.some((pattern) => pattern.includes(url));
  });
  await Promise.all(
    matchingTabs.map(async (tab) => {
      try {
        if (contentScript.allFrames) {
          // Direct injection with allFrames would bypass per-frame URL checks.
          // Let the browser apply the updated registration in each frame.
          await browser.tabs.reload(tab.id!);
          return;
        }
        const target = { tabId: tab.id! };
        if (previousCss?.length) {
          await browser.scripting
            .removeCSS({ target, files: previousCss })
            .catch(() => {});
        }
        if (contentScript.css?.length) {
          await browser.scripting.insertCSS({
            target,
            files: contentScript.css,
          });
        }
        if (!contentScript.js?.length) return;
        // Awaiting executeScript would block the queue if main() waits for
        // the next reload to invalidate its context.
        void browser.scripting
          .executeScript({
            target,
            files: contentScript.js,
            world: contentScript.world,
          })
          .catch((err) => logger.warn('Failed to reload tab:', err));
      } catch (err) {
        logger.warn('Failed to reload tab:', err);
      }
    }),
  );
}

export async function reloadContentScriptMv2(
  _payload: ReloadContentScriptPayload,
) {
  throw Error('TODO: reloadContentScriptMv2');
}
