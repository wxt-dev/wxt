/**
 * IIFE builds need a fallback for `import.meta.url` that works without
 * `document` in service workers (#392). Leave it intact in ES modules so Vite
 * can detect `new Worker(new URL(..., import.meta.url))` (#2032).
 */
export function defineImportMeta() {
  return {
    name: 'wxt:define',
    config() {
      return {
        define: {
          'import.meta.url': 'self.location.href',
        },
      };
    },
  };
}
