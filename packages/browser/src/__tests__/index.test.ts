/// <reference types="chrome" />
import { describe, expectTypeOf, it } from 'vite-plus/test';

import { browser } from '../index';
import type { Browser } from '../index';

describe('browser', () => {
  describe('types', () => {
    it('should provide types via the Browser import', () => {
      expectTypeOf<Browser.runtime.MessageSender>().toEqualTypeOf<chrome.runtime.MessageSender>();
      expectTypeOf<Browser.storage.AreaName>().toEqualTypeOf<chrome.storage.AreaName>();
      expectTypeOf<Browser.i18n.LanguageDetectionResult>().toEqualTypeOf<chrome.i18n.LanguageDetectionResult>();
    });

    it('should provide values via the browser import', () => {
      expectTypeOf(browser.runtime.id).toEqualTypeOf<string>();
      expectTypeOf(
        browser.storage.local,
      ).toEqualTypeOf<Browser.storage.LocalStorageArea>();
      expectTypeOf(
        browser.i18n.detectLanguage,
      ).returns.resolves.toEqualTypeOf<chrome.i18n.LanguageDetectionResult>();
    });
  });
});
