import { writeFile, readFile } from 'node:fs/promises';

import {
  stringifyTOML,
  stringifyYAML,
  stringifyJSON5,
  stringifyJSON,
  stringifyJSONC,
} from 'confbox';
import { describe, it, expect, vi } from 'vitest';

import {
  parseMessagesFile,
  parseMessagesText,
  generateChromeMessages,
  generateChromeMessagesFile,
  generateTypeFile,
  generateTypeText,
} from '../build';

vi.mock('node:fs/promises');
const mockWriteFile = vi.mocked(writeFile);
const mockReadFile = vi.mocked(readFile);

describe('Built Tools', () => {
  it('should correctly convert all types of message formats', async () => {
    const fileText = stringifyYAML({
      simple: 'example',
      sub: 'Hello $1',
      named: 'Hello {name} from {tool}',
      nested: {
        example: 'This is nested',
        array: ['One', 'Two'],
        notChrome: {
          message: 'test 1',
        },
      },
      chrome: {
        message: 'test 2',
        description: 'test',
      },
      chromeNamed: {
        message: 'test {value}',
        description: 'test',
      },
      plural0: {
        0: 'Zero items',
        1: 'One item',
        n: '$1 items',
      },
      pluralNamed: {
        1: 'One {item}',
        n: '$1 {item}',
      },
      plural1: {
        1: 'One item',
        n: '$1 items',
      },
      pluralN: {
        n: '$1 items',
      },
      pluralSub: {
        1: 'Hello $2, I have one problem',
        n: 'Hello $2, I have $1 problems',
      },
    });

    mockReadFile.mockResolvedValue(fileText);

    const messages = await parseMessagesFile(`file.yml`);
    await generateChromeMessagesFile('output.json', messages);
    await generateTypeFile('output.d.ts', messages);
    const actualChromeMessagesFile = mockWriteFile.mock.calls[0][1];
    const actualDtsFile = mockWriteFile.mock.calls[1][1];

    expect(mockWriteFile).toHaveBeenCalledTimes(2);
    expect(actualChromeMessagesFile).toMatchInlineSnapshot(`
      "{
        "simple": {
          "message": "example"
        },
        "sub": {
          "message": "Hello $1"
        },
        "named": {
          "message": "Hello {name} from {tool}"
        },
        "nested_example": {
          "message": "This is nested"
        },
        "nested_array_0": {
          "message": "One"
        },
        "nested_array_1": {
          "message": "Two"
        },
        "nested_notChrome_message": {
          "message": "test 1"
        },
        "chrome": {
          "message": "test 2",
          "description": "test"
        },
        "chromeNamed": {
          "message": "test {value}",
          "description": "test"
        },
        "plural0": {
          "message": "Zero items | One item | $1 items"
        },
        "pluralNamed": {
          "message": "One {item} | $1 {item}"
        },
        "plural1": {
          "message": "One item | $1 items"
        },
        "pluralN": {
          "message": "$1 items"
        },
        "pluralSub": {
          "message": "Hello $2, I have one problem | Hello $2, I have $1 problems"
        }
      }
      "
    `);
    expect(actualDtsFile).toMatchInlineSnapshot(`
      "export type GeneratedI18nStructure = {
        "simple": { substitutions: 0, plural: false };
        "sub": { substitutions: 1, plural: false };
        "named": { substitutions: 0, plural: false, namedSubstitutions: ["name","tool"] };
        "nested.example": { substitutions: 0, plural: false };
        "nested.array.0": { substitutions: 0, plural: false };
        "nested.array.1": { substitutions: 0, plural: false };
        "nested.notChrome.message": { substitutions: 0, plural: false };
        "chrome": { substitutions: 0, plural: false };
        "chromeNamed": { substitutions: 0, plural: false, namedSubstitutions: ["value"] };
        "plural0": { substitutions: 1, plural: true };
        "pluralNamed": { substitutions: 1, plural: true, namedSubstitutions: ["item"] };
        "plural1": { substitutions: 1, plural: true };
        "pluralN": { substitutions: 1, plural: true };
        "pluralSub": { substitutions: 2, plural: true };
        "@@extension_id": { substitutions: 0, plural: false };
        "@@ui_locale": { substitutions: 0, plural: false };
        "@@bidi_dir": { substitutions: 0, plural: false };
        "@@bidi_reversed_dir": { substitutions: 0, plural: false };
        "@@bidi_start_edge": { substitutions: 0, plural: false };
        "@@bidi_end_edge": { substitutions: 0, plural: false };
      }
      "
    `);
  });

  it.each([
    ['yaml', stringifyYAML],
    ['yml', stringifyYAML],
    ['toml', stringifyTOML],
    ['json', stringifyJSON],
    ['jsonc', stringifyJSONC],
    ['json5', stringifyJSON5],
  ])('Parse and generate: %s', async (extension, stringify) => {
    const fileText = stringify({
      simple: 'example',
    });
    const expectedDts = `export type GeneratedI18nStructure = {
  "simple": { substitutions: 0, plural: false };
  "@@extension_id": { substitutions: 0, plural: false };
  "@@ui_locale": { substitutions: 0, plural: false };
  "@@bidi_dir": { substitutions: 0, plural: false };
  "@@bidi_reversed_dir": { substitutions: 0, plural: false };
  "@@bidi_start_edge": { substitutions: 0, plural: false };
  "@@bidi_end_edge": { substitutions: 0, plural: false };
}
`;
    const expectedChromeMessages =
      JSON.stringify({ simple: { message: 'example' } }, null, 2) + '\n';

    mockReadFile.mockResolvedValue(fileText);

    const messages = await parseMessagesFile(`file.${extension}`);
    await generateChromeMessagesFile('output.json', messages);
    await generateTypeFile('output.d.ts', messages);

    expect(mockWriteFile).toHaveBeenCalledTimes(2);
    expect(mockWriteFile).toHaveBeenCalledWith(
      'output.json',
      expectedChromeMessages,
      'utf8',
    );
    expect(mockWriteFile).toHaveBeenCalledWith(
      'output.d.ts',
      expectedDts,
      'utf8',
    );
  });

  it('should throw an error if messages file contains null or undefined', async () => {
    const invalidFileContent = stringifyYAML({
      simple: 'example',
      invalidField: null,
    });

    mockReadFile.mockResolvedValue(invalidFileContent);

    await expect(parseMessagesFile('invalid.yml')).rejects.toThrow(
      'Messages file should not contain `null` (found at "invalidField")',
    );
  });

  describe('validating message keys', () => {
    const parse = (text: string) => parseMessagesText(text, 'YAML');

    it.each([
      ['n', 'items:\n  n: $1 items', '$1 items'],
      [
        '1 and n',
        'items:\n  1: One item\n  n: $1 items',
        'One item | $1 items',
      ],
      [
        '0, 1 and n',
        'items:\n  0: No items\n  1: One item\n  n: $1 items',
        'No items | One item | $1 items',
      ],
    ])('should accept plural keys %s', (_name, text, expectedMessage) => {
      const messages = parse(text);

      expect(generateChromeMessages(messages).items.message).toBe(
        expectedMessage,
      );
    });

    it.each([
      ['0 and n', 'items:\n  0: No items\n  n: $1 items'],
      ['1, 2 and n', 'items:\n  1: One item\n  2: Two items\n  n: $1 items'],
      ['only 0', 'items:\n  0: No items'],
      ['only 1', 'items:\n  1: One item'],
      ['empty object', 'items: {}'],
    ])('should reject invalid plural keys: %s', (_name, text) => {
      const messages = parse(text);

      expect(() => generateChromeMessages(messages)).toThrow(
        /Invalid plural keys at "items"/,
      );
      expect(() => generateTypeText(messages)).toThrow(
        /Invalid plural keys at "items"/,
      );
    });

    it('should reject a nested key and a flat key that resolve to the same Chrome message name', () => {
      const messages = parse('a:\n  b: nested\na_b: flat');

      expect(() => generateChromeMessages(messages)).toThrow(
        'Duplicate Chrome message name "a_b": keys "a.b" and "a_b" both use it',
      );
      expect(() => generateTypeText(messages)).toThrow(
        'Duplicate Chrome message name "a_b": keys "a.b" and "a_b" both use it',
      );
    });

    it.each([
      ['a hyphen', 'sign-in: Sign in'],
      ['a dot in a flat key', '"a.b": Flat'],
      ['a space', 'sign in: Sign in'],
      ['a hyphen in a nested key', 'sign-in:\n  text: Sign in'],
    ])('should reject a Chrome message name with %s', (_name, text) => {
      const messages = parse(text);

      expect(() => generateChromeMessages(messages)).toThrow(
        /Invalid Chrome message name/,
      );
      expect(() => generateTypeText(messages)).toThrow(
        /Invalid Chrome message name/,
      );
    });

    it('should accept names with letters, digits, underscores and @', () => {
      const messages = parse(
        'sign_in:\n  text2: Sign in\nsupport@example: Support',
      );

      expect(generateChromeMessages(messages)).toEqual({
        sign_in_text2: { message: 'Sign in' },
        'support@example': { message: 'Support' },
      });
    });
  });
});
