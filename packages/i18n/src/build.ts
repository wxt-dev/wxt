/**
 * This module contains utils for generating types and `messages.json` files
 * based on the custom messages file format.
 *
 * @module @wxt-dev/i18n/build
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname } from 'node:path';

import { parseYAML, parseJSON5, parseTOML } from 'confbox';

import {
  applyChromeMessagePlaceholders,
  getNamedSubstitutionNames,
  getSubstitutionCount,
} from './utils';

export { SUPPORTED_LOCALES } from './supported-locales';

//
// TYPES
//

export type SimpleMessage = string;

export type PluralMessage = Record<'n' | number, string>;

export interface ChromeMessage {
  message: string;
  description?: string;
  placeholders?: Record<string, { content: string; example?: string }>;
}

export type Message =
  | SimpleMessage
  | PluralMessage
  | ChromeMessage
  | Message[]
  | { [key: string]: Message };

export type MessagesObject = Record<string, Message>;

export interface ParsedBaseMessage {
  key: string[];
  substitutions: number;
  namedSubstitutions: string[];
}

export interface ParsedChromeMessage extends ParsedBaseMessage, ChromeMessage {
  type: 'chrome';
}
export interface ParsedSimpleMessage extends ParsedBaseMessage {
  type: 'simple';
  message: string;
}
export interface ParsedPluralMessage extends ParsedBaseMessage {
  type: 'plural';
  plurals: { [count: string]: string };
}

export type ParsedMessage =
  | ParsedChromeMessage
  | ParsedSimpleMessage
  | ParsedPluralMessage;

export type MessageFormat = 'JSON5' | 'YAML' | 'TOML';

//
// CONSTANTS
//

/**
 * See
 * https://developer.chrome.com/docs/extensions/reference/api/i18n#overview-predefined
 */
const PREDEFINED_MESSAGES: Record<string, ChromeMessage> = {
  '@@extension_id': {
    message: '<browser.runtime.id>',
    description:
      "The extension or app ID; you might use this string to construct URLs for resources inside the extension. Even non-localized extensions can use this message.\nNote: You can't use this message in a manifest file.",
  },
  '@@ui_locale': {
    message: '<browser.i18n.getUiLocale()>',
    description: '',
  },
  '@@bidi_dir': {
    message: '<ltr|rtl>',
    description:
      'The text direction for the current locale, either "ltr" for left-to-right languages such as English or "rtl" for right-to-left languages such as Japanese.',
  },
  '@@bidi_reversed_dir': {
    message: '<rtl|ltr>',
    description:
      'If the `@@bidi_dir` is "ltr", then this is "rtl"; otherwise, it\'s "ltr".',
  },
  '@@bidi_start_edge': {
    message: '<left|right>',
    description:
      'If the `@@bidi_dir` is "ltr", then this is "left"; otherwise, it\'s "right".',
  },
  '@@bidi_end_edge': {
    message: '<right|left>',
    description:
      'If the `@@bidi_dir` is "ltr", then this is "right"; otherwise, it\'s "left".',
  },
};

const EXT_FORMATS_MAP: Record<string, MessageFormat> = {
  '.json': 'JSON5',
  '.jsonc': 'JSON5',
  '.json5': 'JSON5',
  '.yaml': 'YAML',
  '.yml': 'YAML',
  '.toml': 'TOML',
};

const PARSERS: Record<MessageFormat, (text: string) => MessagesObject> = {
  YAML: parseYAML,
  JSON5: parseJSON5,
  TOML: parseTOML,
};

const ALLOWED_CHROME_MESSAGE_KEYS: Set<string> = new Set<keyof ChromeMessage>([
  'description',
  'message',
  'placeholders',
]);

// Chrome message names: https://developer.chrome.com/docs/extensions/how-to/ui/localization-message-formats#name
const CHROME_MESSAGE_NAME = /^[A-Za-z0-9_@]+$/;
// The runtime picks plural forms by position: "n", "1 | n", or "0 | 1 | n".
const PLURAL_KEY_SETS = [['n'], ['0', '1', 'n'], ['1', 'n']];

//
// PARSING
//

/** Parse a messages file, extract the messages. Supports JSON, JSON5, and YAML. */
export async function parseMessagesFile(
  file: string,
): Promise<ParsedMessage[]> {
  const text = await readFile(file, 'utf8');
  const ext = extname(file).toLowerCase();

  return parseMessagesText(text, EXT_FORMATS_MAP[ext] ?? 'JSON5');
}

/** Parse a string, extracting the messages. Supports JSON, JSON5, and YAML. */
export function parseMessagesText(
  text: string,
  format: 'JSON5' | 'YAML' | 'TOML',
): ParsedMessage[] {
  return parseMessagesObject(PARSERS[format](text));
}

/** Given the JS object form of a raw messages file, extract the messages. */
export function parseMessagesObject(object: MessagesObject): ParsedMessage[] {
  return _parseMessagesObject(
    [],
    {
      ...object,
      ...PREDEFINED_MESSAGES,
    },
    0,
  );
}

function _parseMessagesObject(
  path: string[],
  object: Message,
  depth: number,
): ParsedMessage[] {
  switch (typeof object) {
    case 'string':
    case 'bigint':
    case 'boolean':
    case 'number':
    case 'symbol': {
      const message = String(object);
      const substitutions = getSubstitutionCount(message);
      const namedSubstitutions = getNamedSubstitutionNames(message);
      return [
        {
          type: 'simple',
          key: path,
          substitutions,
          namedSubstitutions,
          message,
        },
      ];
    }
    case 'object':
      if (object == null) {
        throw new Error(
          `Messages file should not contain \`${object}\` (found at "${path.join('.')}")`,
        );
      }

      if (Array.isArray(object))
        return object.flatMap((item, i) =>
          _parseMessagesObject(path.concat(String(i)), item, depth + 1),
        );

      if (isPluralMessage(object)) {
        const message = Object.values(object).join('|');
        const substitutions = getSubstitutionCount(message);
        const namedSubstitutions = getNamedSubstitutionNames(message);
        return [
          {
            type: 'plural',
            key: path,
            substitutions,
            namedSubstitutions,
            plurals: object,
          },
        ];
      }

      if (depth === 1 && isChromeMessage(object)) {
        const message = applyChromeMessagePlaceholders(object);
        const substitutions = getSubstitutionCount(message);
        const namedSubstitutions = getNamedSubstitutionNames(message);
        return [
          {
            type: 'chrome',
            key: path,
            substitutions,
            namedSubstitutions,
            ...object,
          },
        ];
      }

      return Object.entries(object).flatMap(([key, value]) =>
        _parseMessagesObject(path.concat(key), value, depth + 1),
      );
    default:
      throw Error(`"Could not parse object of type "${typeof object}"`);
  }
}

function isPluralMessage(object: Message): object is PluralMessage {
  return Object.keys(object).every(
    (key) => key === 'n' || isFinite(Number(key)),
  );
}

function isChromeMessage(object: Message): object is ChromeMessage {
  return Object.keys(object).every((key) =>
    ALLOWED_CHROME_MESSAGE_KEYS.has(key),
  );
}

function validateMessages(messages: ParsedMessage[]): void {
  const names = new Map<string, string>(); // Chrome message name -> source key
  for (const message of messages) {
    const key = message.key.join('.');

    if (message.type === 'plural') {
      const pluralKeys = Object.keys(message.plurals).sort();
      if (
        !PLURAL_KEY_SETS.some((allowed) => allowed.join() === pluralKeys.join())
      ) {
        throw new Error(
          `Invalid plural keys at "${key}": use "n", "1" and "n", or "0", "1" and "n" (found ${pluralKeys.map((k) => `"${k}"`).join(', ') || 'none'})`,
        );
      }
    }

    const name = message.key.join('_');
    if (!CHROME_MESSAGE_NAME.test(name)) {
      throw new Error(
        `Invalid Chrome message name "${name}" (key "${key}"): names may only contain ASCII letters, digits, "_" and "@"`,
      );
    }
    const previous = names.get(name);
    if (previous != null) {
      throw new Error(
        `Duplicate Chrome message name "${name}": keys "${previous}" and "${key}" both use it`,
      );
    }
    names.set(name, key);
  }
}

//
// OUTPUT
//

export function generateTypeText(messages: ParsedMessage[]): string {
  validateMessages(messages);
  const renderMessageEntry = (message: ParsedMessage): string => {
    // Use '.' for deep keys at runtime and types
    const key = message.key.join('.');

    const features = [
      `substitutions: ${message.substitutions}`,
      `plural: ${message.type === 'plural'}`,
    ];
    if (message.namedSubstitutions.length > 0) {
      features.push(
        `namedSubstitutions: ${JSON.stringify(message.namedSubstitutions)}`,
      );
    }
    return `  "${key}": { ${features.join(', ')} };`;
  };

  return `export type GeneratedI18nStructure = {
${messages.map(renderMessageEntry).join('\n')}
}
`;
}

export async function generateTypeFile(
  outFile: string,
  messages: ParsedMessage[],
): Promise<void> {
  const text = generateTypeText(messages);
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, text, 'utf8');
}

export function generateChromeMessages(
  messages: ParsedMessage[],
): Record<string, ChromeMessage> {
  validateMessages(messages);
  return messages.reduce<Record<string, ChromeMessage>>((acc, message) => {
    // Use _ for deep keys in _locales/.../messages.json
    const key = message.key.join('_');
    // Don't output predefined messages
    if (PREDEFINED_MESSAGES[key]) return acc;

    switch (message.type) {
      case 'chrome':
        acc[key] = {
          message: message.message,
          description: message.description,
          placeholders: message.placeholders,
        };
        break;
      case 'plural':
        acc[key] = {
          message: Object.values(message.plurals).join(' | '),
        };
        break;
      case 'simple':
        acc[key] = {
          message: message.message,
        };
        break;
    }
    return acc;
  }, {});
}

export function generateChromeMessagesText(messages: ParsedMessage[]): string {
  const raw = generateChromeMessages(messages);
  return JSON.stringify(raw, null, 2);
}

export async function generateChromeMessagesFile(
  file: string,
  messages: ParsedMessage[],
): Promise<void> {
  const text = generateChromeMessagesText(messages);
  await writeFile(file, text + '\n', 'utf8');
}
