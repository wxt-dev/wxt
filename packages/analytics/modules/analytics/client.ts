import { browser } from '@wxt-dev/browser';
import type { Browser } from '@wxt-dev/browser';
import { isBackground } from '@wxt-dev/is-background';
import Bowser from 'bowser';

import type {
  Analytics,
  AnalyticsConfig,
  AnalyticsExceptionEvent,
  AnalyticsEventMetadata,
  AnalyticsPageViewEvent,
  AnalyticsProvider,
  AnalyticsStorageItem,
  AnalyticsTrackEvent,
  BaseAnalyticsEvent,
} from './types';

type AnalyticsMessage = {
  [K in keyof Analytics]: {
    fn: K;
    args: Parameters<Analytics[K]>;
    meta: AnalyticsEventMetadata;
  };
}[keyof Analytics];

type MethodForwarder = <K extends keyof Analytics>(
  fn: K,
) => (...args: Parameters<Analytics[K]>) => Promise<void>;

const ANALYTICS_PORT = '@wxt-dev/analytics';

const INTERACTIVE_TAGS = new Set([
  'A',
  'BUTTON',
  'INPUT',
  'SELECT',
  'TEXTAREA',
]);
const INTERACTIVE_ROLES = new Set([
  'button',
  'link',
  'checkbox',
  'menuitem',
  'tab',
  'radio',
]);

export function createAnalytics(config?: AnalyticsConfig): Analytics {
  if (!browser?.runtime?.id)
    throw Error(
      'Cannot use WXT analytics in contexts without access to the browser.runtime APIs',
    );
  if (config == null) {
    console.warn(
      "[@wxt-dev/analytics] Config not provided to createAnalytics. If you're using WXT, add the 'analytics' property to '<srcDir>/app.config.ts'.",
    );
  }

  if (isBackground()) return createBackgroundAnalytics(config);

  return createFrontendAnalytics();
}

/**
 * Creates an analytics client in the background responsible for uploading
 * events to the server to avoid CORS errors.
 */
function createBackgroundAnalytics(
  config: AnalyticsConfig | undefined,
): Analytics {
  // User properties storage
  const userIdStorage =
    config?.userId ?? defineStorageItem<string>('wxt-analytics:user-id');
  const userPropertiesStorage =
    config?.userProperties ??
    defineStorageItem<Record<string, string>>(
      'wxt-analytics:user-properties',
      {},
    );
  const enabled =
    config?.enabled ??
    defineStorageItem<boolean>('local:wxt-analytics:enabled', false);

  // Cached values
  const platformInfo = browser.runtime.getPlatformInfo();
  // Client hints identify Chromium-based browsers that share Chrome's user agent, like Brave
  const browserParser = Bowser.getParser(
    navigator.userAgent,
    (navigator as Navigator & { userAgentData?: Bowser.ClientHints })
      .userAgentData,
  );
  let userId = Promise.resolve(userIdStorage.getValue()).then(async (id) => {
    if (id != null) return id;
    // Persist the generated ID so it's stable across service worker restarts.
    const generatedId = globalThis.crypto.randomUUID();
    await userIdStorage.setValue?.(generatedId);
    return generatedId;
  });
  let userProperties = userPropertiesStorage.getValue();
  const manifest = browser.runtime.getManifest();

  const getBackgroundMeta = () => ({
    timestamp: Date.now(),
    // Don't track sessions for the background, it can be running indefinitely
    // and will inflate session duration stats.
    sessionId: undefined,
    language: navigator.language,
    referrer: undefined,
    screen: undefined,
    url: location.href,
    title: undefined,
  });

  const getBaseEvent = async (
    meta: AnalyticsEventMetadata,
  ): Promise<BaseAnalyticsEvent> => {
    const { arch, os } = await platformInfo;
    return {
      meta,
      user: {
        id: await userId,
        properties: {
          version: config?.version ?? manifest.version_name ?? manifest.version,
          wxtMode: import.meta.env.MODE,
          wxtBrowser: import.meta.env.BROWSER,
          arch,
          os,
          browser: BROWSER_IDS[browserParser.getBrowserName()],
          browserVersion: browserParser.getBrowserVersion(),
          ...(await userProperties),
        },
      },
    };
  };

  const analytics = {
    identify: async (
      newUserId: string,
      newUserProperties: Record<string, string> = {},
      meta: AnalyticsEventMetadata = getBackgroundMeta(),
    ) => {
      // Update in-memory cache for all providers
      userId = Promise.resolve(newUserId);
      userProperties = Promise.resolve(newUserProperties);
      // Persist user info to storage
      await Promise.all([
        userIdStorage.setValue?.(newUserId),
        userPropertiesStorage.setValue?.(newUserProperties),
      ]);
      // Notify providers
      const event = await getBaseEvent(meta);
      if (config?.debug) console.debug('[@wxt-dev/analytics] identify', event);
      if (await enabled.getValue()) {
        await Promise.allSettled(
          providers.map((provider) => provider.identify(event)),
        );
      } else if (config?.debug) {
        console.debug(
          '[@wxt-dev/analytics] Analytics disabled, identify() not uploaded',
        );
      }
    },
    page: async (
      location: string,
      meta: AnalyticsEventMetadata = getBackgroundMeta(),
    ) => {
      const baseEvent = await getBaseEvent(meta);
      const event: AnalyticsPageViewEvent = {
        ...baseEvent,
        page: {
          url: meta?.url ?? globalThis.location?.href,
          location,
          title: meta?.title ?? globalThis.document?.title,
        },
      };
      if (config?.debug) console.debug('[@wxt-dev/analytics] page', event);
      if (await enabled.getValue()) {
        await Promise.allSettled(
          providers.map((provider) => provider.page(event)),
        );
      } else if (config?.debug) {
        console.debug(
          '[@wxt-dev/analytics] Analytics disabled, page() not uploaded',
        );
      }
    },
    track: async (
      eventName: string,
      eventProperties?: Record<string, string | undefined>,
      meta: AnalyticsEventMetadata = getBackgroundMeta(),
    ) => {
      const baseEvent = await getBaseEvent(meta);
      const event: AnalyticsTrackEvent = {
        ...baseEvent,
        event: { name: eventName, properties: eventProperties },
      };
      if (config?.debug) console.debug('[@wxt-dev/analytics] track', event);
      if (await enabled.getValue()) {
        await Promise.allSettled(
          providers.map((provider) => provider.track(event)),
        );
      } else if (config?.debug) {
        console.debug(
          '[@wxt-dev/analytics] Analytics disabled, track() not uploaded',
        );
      }
    },
    captureException: async (
      error: unknown,
      eventProperties?: Record<string, string | undefined>,
      meta: AnalyticsEventMetadata = getBackgroundMeta(),
      handled = true,
    ) => {
      const baseEvent = await getBaseEvent(meta);
      const event: AnalyticsExceptionEvent = {
        ...baseEvent,
        exception: {
          ...serializeError(error),
          handled,
          properties: eventProperties,
        },
      };
      if (config?.debug) console.debug('[@wxt-dev/analytics] exception', event);
      if (await enabled.getValue()) {
        await Promise.allSettled(
          providers.map((provider) =>
            Promise.resolve(provider.exception?.(event)),
          ),
        );
      } else if (config?.debug) {
        console.debug(
          '[@wxt-dev/analytics] Analytics disabled, captureException() not uploaded',
        );
      }
    },
    setEnabled: async (newEnabled) => {
      await enabled.setValue?.(newEnabled);
    },
    autoTrack: () => {
      // Noop, background doesn't have a UI
      return () => {};
    },
  } satisfies Analytics;

  const providers =
    config?.providers?.map((provider) => provider(analytics, config)) ?? [];

  // Log locally instead of calling captureException again, otherwise a failing
  // capture would trigger another unhandledrejection and loop forever
  const logCaptureFailure = (error: unknown) => {
    console.error('[@wxt-dev/analytics] Failed to capture exception', error);
  };

  // Automatically report unhandled background errors
  if (providers.some((provider) => provider.exception)) {
    globalThis.addEventListener('error', (e: ErrorEvent) => {
      analytics
        .captureException(
          e.error ?? e.message,
          undefined,
          getBackgroundMeta(),
          false,
        )
        .catch(logCaptureFailure);
    });
    globalThis.addEventListener(
      'unhandledrejection',
      (e: PromiseRejectionEvent) => {
        analytics
          .captureException(e.reason, undefined, getBackgroundMeta(), false)
          .catch(logCaptureFailure);
      },
    );
  }

  // Listen for messages from the rest of the extension
  browser.runtime.onConnect.addListener((port) => {
    if (port.name === ANALYTICS_PORT) {
      port.onMessage.addListener((message: AnalyticsMessage) => {
        const { meta, fn } = message;
        // Pass every argument explicitly, so meta doesn't shift into an omitted optional one
        switch (fn) {
          case 'identify':
            return analytics.identify(message.args[0], message.args[1], meta);
          case 'page':
            return analytics.page(message.args[0], meta);
          case 'track':
            return analytics.track(message.args[0], message.args[1], meta);
          case 'captureException':
            return analytics.captureException(
              message.args[0],
              message.args[1],
              meta,
            );
          case 'setEnabled':
            return analytics.setEnabled(message.args[0]);
        }
      });
    }
  });

  return analytics;
}

/** Creates an analytics client for non-background contexts. */
function createFrontendAnalytics(): Analytics {
  // The port disconnects when the background service worker stops, so reconnect when needed
  let port: Browser.runtime.Port | undefined;
  const getPort = () => {
    if (!port) {
      port = browser.runtime.connect({ name: ANALYTICS_PORT });
      port.onDisconnect.addListener(() => (port = undefined));
    }
    return port;
  };
  const sessionId = Date.now();
  const getFrontendMetadata = (): AnalyticsEventMetadata => ({
    sessionId,
    timestamp: Date.now(),
    language: navigator.language,
    referrer: document.referrer || undefined,
    screen: `${window.screen.width}x${window.screen.height}`,
    url: location.href,
    title: document.title || undefined,
  });

  const methodForwarder: MethodForwarder =
    (fn) =>
    (...args) => {
      getPort().postMessage({ fn, args, meta: getFrontendMetadata() });
      return Promise.resolve();
    };

  const analytics: Analytics = {
    identify: methodForwarder('identify'),
    page: methodForwarder('page'),
    track: methodForwarder('track'),
    setEnabled: methodForwarder('setEnabled'),
    // Errors can't be sent over the port, so send a plain object instead
    captureException: (error, properties) => {
      const { type, message, stack } = serializeError(error);
      return methodForwarder('captureException')(
        { name: type, message, stack },
        properties,
      );
    },
    autoTrack: (root) => {
      const onClick = (event: Event) => {
        const element = event.target as HTMLElement | null;
        if (
          !element ||
          (!INTERACTIVE_TAGS.has(element.tagName) &&
            !INTERACTIVE_ROLES.has(element.getAttribute('role') ?? ''))
        )
          return;

        void analytics.track('click', {
          tagName: element.tagName?.toLowerCase(),
          id: element.id || undefined,
          className: element.className || undefined,
          textContent: element.textContent?.substring(0, 50) || undefined, // Limit text content length
          href: (element as HTMLAnchorElement).href,
        });
      };
      root.addEventListener('click', onClick, { capture: true, passive: true });
      return () => {
        root.removeEventListener('click', onClick, { capture: true });
      };
    },
  };
  return analytics;
}

/** Convert anything thrown into a JSON-safe object. */
function serializeError(error: unknown): {
  type: string;
  message: string;
  stack: string | undefined;
} {
  if (error != null && typeof error === 'object') {
    const { name, message, stack } = error as Record<string, unknown>;
    return {
      type: typeof name === 'string' ? name : 'Error',
      // oxlint-disable-next-line typescript/no-base-to-string
      message: typeof message === 'string' ? message : String(error),
      stack: typeof stack === 'string' ? stack : undefined,
    };
  }
  return { type: 'Error', message: String(error), stack: undefined };
}

// Bowser's names mapped back to its browser IDs, e.g. "Microsoft Edge" -> "edge"
const BROWSER_IDS = Object.fromEntries(
  Object.entries(Bowser.BROWSER_MAP).map(([id, name]) => [name, id]),
);

function defineStorageItem<T>(key: string): AnalyticsStorageItem<T | undefined>;
function defineStorageItem<T>(
  key: string,
  defaultValue: T,
): AnalyticsStorageItem<T>;
function defineStorageItem(
  key: string,
  defaultValue?: unknown,
): AnalyticsStorageItem<unknown> {
  return {
    getValue: async () =>
      (await browser.storage.local.get<Record<string, unknown>>(key))[key] ??
      defaultValue,
    setValue: (newValue) => browser.storage.local.set({ [key]: newValue }),
  };
}

export function defineAnalyticsProvider<T = never>(
  definition: (
    /** The analytics object. */
    analytics: Analytics,
    /** Config passed into the analytics module from `app.config.ts`. */
    config: AnalyticsConfig,
    /** Provider options */
    options: T,
  ) => ReturnType<AnalyticsProvider>,
): (options: T) => AnalyticsProvider {
  return (options) => (analytics, config) =>
    definition(analytics, config, options);
}
