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
  parseMessagesObject,
  generateChromeMessages,
  generateChromeMessagesFile,
  generateTypeFile,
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
  it('should throw when two keys become the same messages.json name', () => {
    const messages = parseMessagesObject({
      a: { b: 'nested' },
      a_b: 'flat',
    });

    expect(() => generateChromeMessages(messages)).toThrowError(
      '"a.b" and "a_b" both become the message name "a_b".',
    );
  });

  it('should throw when two keys differ only by case', () => {
    const messages = parseMessagesObject({
      title: 'one',
      Title: 'two',
    });

    expect(() => generateChromeMessages(messages)).toThrowError(
      '"title" and "Title" both become the message name "Title".',
    );
  });

  it('should allow keys that match Object.prototype names', () => {
    const messages = parseMessagesObject({ constructor: 'a', toString: 'b' });

    expect(generateChromeMessages(messages)).toMatchObject({
      constructor: { message: 'a' },
      toString: { message: 'b' },
    });
  });

  it('should throw when a custom key starts with @@', () => {
    const messages = parseMessagesObject({ '@@custom': 'text' });

    expect(() => generateChromeMessages(messages)).toThrowError(
      '"@@custom" is not a valid message name. Names starting with "@@" are reserved',
    );
  });

  it.each(['sign-in', 'a.b', 'with space', 'café'])(
    'should throw when a key has characters Chrome does not allow (%s)',
    (key) => {
      const messages = parseMessagesObject({ [key]: 'text' });

      expect(() => generateChromeMessages(messages)).toThrowError(
        `"${key}" is not a valid message name.`,
      );
    },
  );

  it('should name the full path of an invalid nested key', () => {
    const messages = parseMessagesObject({ auth: { 'sign-in': 'Sign in' } });

    expect(() => generateChromeMessages(messages)).toThrowError(
      '"auth.sign-in" is not a valid message name.',
    );
  });
});
