import { describe, expect, it } from 'vitest';

import {
  camelCase,
  kebabCaseAlphanumeric,
  removeImportStatements,
  safeVarName,
} from '../string-utils';

describe('String utils', () => {
  describe('camelCase', () => {
    it.each([
      ['', ''],
      ['hello', 'hello'],
      ['hello-world', 'helloWorld'],
      ['hello_world', 'helloWorld'],
      ['hello.world/foo bar', 'helloWorldFooBar'],
      ['open_in_tab', 'openInTab'],
      ['openInTab', 'openInTab'],
      ['OpenInTab', 'openInTab'],
      ['FOO_BAR', 'fooBar'],
      ['FOO', 'foo'],
      ['XMLHttpRequest', 'xmlHttpRequest'],
      ['getHTMLElement', 'getHtmlElement'],
      ['--hello__world--', 'helloWorld'],
      ['abc-123-xyz', 'abc123Xyz'],
      ['version2', 'version2'],
      ['123', '123'],
      ['_', ''],
      ['café-au-lait', 'caféAuLait'],
    ])('should convert "%s" to "%s"', (input, expected) => {
      expect(camelCase(input)).toBe(expected);
    });
  });

  describe('kebabCaseAlphanumeric', () => {
    it.each([
      ['HELLO', 'hello'],
      ['Hello, World!', 'hello-world'],
      ['hello123', 'hello123'],
      ['Hello World This Is A Test', 'hello-world-this-is-a-test'],
      ['Hello     World', 'hello-world'],
      ['hello-world', 'hello-world'], // Ensure hyphens are preserved
    ])('should convert "%s" to "%s"', (input, expected) => {
      expect(kebabCaseAlphanumeric(input)).toBe(expected);
    });
  });

  describe('safeVarName', () => {
    it.each([
      ['Hello world!', 'helloWorld'],
      ['123', '_123'],
      ['abc-123', 'abc123'],
      ['abc-123-xyz', 'abc123Xyz'],
      ['', '_'],
      [' ', '_'],
      ['_', '_'],
    ])(
      "should convert '%s' to '%s', which can be used for a variable name",
      (input, expected) => {
        const actual = safeVarName(input);
        expect(actual).toBe(expected);
      },
    );
  });

  describe('removeImportStatements', () => {
    it('should remove all import formats', () => {
      const imports = `
import { registerGithubService, createGithubApi } from "@/utils/github";
import {
  registerGithubService,
  createGithubApi
} from "@/utils/github";
import{ registerGithubService, createGithubApi }from "@/utils/github";
import GitHub from "@/utils/github";
import "@/utils/github";
import '@/utils/github';
import * as abc from "@/utils/github"
import"@/utils/github"
 import'@/utils/github';
import * as abc from "@/utils/github"
    `;
      expect(removeImportStatements(imports).trim()).toEqual('');
    });

    it('should not remove import.meta or inline import statements', () => {
      const imports = `
import.meta.env.DEV
const a = await import("example");
import("example");
    `;
      expect(removeImportStatements(imports)).toEqual(imports);
    });
  });
});
