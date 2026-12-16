import type { ChromeMessage } from './build';
import type { NamedSubstitutions } from './types';

// Matches a `{name}` placeholder, or an escaped `\{` that is emitted as a
// literal `{`. Escaping lets mustache-style tokens be written as `{\{name}}` so
// they are left untouched instead of substituted.
const NAMED_SUBSTITUTION_RE = /\\(\{)|\{([A-Za-z0-9_]+)\}/g;

export function applyChromeMessagePlaceholders(message: ChromeMessage): string {
  if (message.placeholders == null) return message.message;

  return Object.entries(message.placeholders ?? {}).reduce(
    (text, [name, value]) => {
      return text.replaceAll(new RegExp(`\\$${name}\\$`, 'gi'), value.content);
    },
    message.message,
  );
}

export function applyNamedSubstitutions(
  message: string,
  substitutions: NamedSubstitutions,
): string {
  return message.replace(
    NAMED_SUBSTITUTION_RE,
    (match, escaped: string | undefined, key: string) => {
      if (escaped != null) return escaped;
      return Object.prototype.hasOwnProperty.call(substitutions, key)
        ? String(substitutions[key])
        : match;
    },
  );
}

export function getNamedSubstitutionNames(message: string): string[] {
  return Array.from(
    message.matchAll(NAMED_SUBSTITUTION_RE),
    ([, , name]) => name,
  ).filter(
    (name, i, names): name is string =>
      name != null && names.indexOf(name) === i,
  );
}

export function getSubstitutionCount(message: string): number {
  return (
    1 +
    Array.from({ length: MAX_SUBSTITUTIONS }).findLastIndex((_, i) =>
      message.match(new RegExp(`(?<!\\$)\\$${i + 1}`)),
    )
  );
}

const MAX_SUBSTITUTIONS = 9;

const LOCALE_WITH_REGION_RE = /^([a-z]{2})[-_]([a-z]{2,3})$/i;

/** Given a string, standardize it to the format `xx_YY`. */
export function standardizeLocale(locale: string): string {
  if (locale.length === 2) return locale.toLowerCase();

  const [is_match, prefix, suffix] = locale.match(LOCALE_WITH_REGION_RE) ?? [];
  if (is_match) {
    return `${prefix.toLowerCase()}_${suffix.toUpperCase()}`;
  }

  return locale;
}
