const WHITESPACE_REGEX = /\s+/;

/**
 * Directive names that make up CSPs. There are more, this is all I need for the
 * plugin.
 */
export type CspDirective = 'default-src' | 'script-src' | 'object-src';

export class ContentSecurityPolicy {
  private static DIRECTIVE_ORDER: Record<string, number | undefined> = {
    'default-src': 0,
    'script-src': 1,
    'object-src': 2,
  };

  data: Record<string, string[]>;

  constructor(csp?: string) {
    if (csp) {
      const sections = csp.split(';').map((section) => section.trim());
      this.data = sections.reduce<Record<string, string[]>>((data, section) => {
        const [rawKey, ...rawValues] = section
          .split(WHITESPACE_REGEX)
          .filter(Boolean);
        const key = rawKey?.toLowerCase();
        // Per W3C CSP3 §2.2.1, directive names are ASCII case-insensitive and
        // subsequent duplicate directives are ignored.
        if (key && !Object.hasOwn(data, key)) {
          data[key] = rawValues;
        }
        return data;
      }, {});
    } else {
      this.data = {};
    }
  }

  /** Ensure a set of values are listed under a directive. */
  add(directive: CspDirective, ...newValues: string[]): ContentSecurityPolicy {
    const key = directive.toLowerCase();
    const values = Object.hasOwn(this.data, key) ? this.data[key] : [];
    newValues.forEach((newValue) => {
      const trimmed = newValue.trim();
      if (trimmed && !values.includes(trimmed)) values.push(trimmed);
    });
    this.data[key] = values;
    return this;
  }

  toString(): string {
    const directives = Object.entries(this.data).sort(([l], [r]) => {
      const lo = ContentSecurityPolicy.DIRECTIVE_ORDER[l] ?? 2;
      const ro = ContentSecurityPolicy.DIRECTIVE_ORDER[r] ?? 2;
      return lo - ro;
    });
    if (directives.length === 0) return '';
    return directives.map((entry) => entry.flat().join(' ')).join('; ') + ';';
  }
}
