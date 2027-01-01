export function cssPropertyNamespace(id: string): string {
  if (!id) throw Error('Cannot scope CSS properties without an extension ID.');

  let encoded = '';
  for (let i = 0; i < id.length; i++) {
    const code = id.charCodeAt(i);

    if (
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      code === 45
    ) {
      encoded += id[i];
    } else {
      encoded += `_${code.toString(16)}_`;
    }
  }

  return `wxt-${encoded.length}-${encoded}`;
}

export function scopedCssProperty(name: string, id: string): string {
  if (!name.startsWith('--') || name.length === 2) {
    throw Error('A CSS custom property name must start with "--".');
  }
  return `--${cssPropertyNamespace(id)}-${name.slice(2)}`;
}

export const CSS_SCOPE_HEADER = '/*wxt-css-scope:';
