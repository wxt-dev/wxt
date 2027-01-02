import { describe, expect, it } from 'vitest';

import { ContentSecurityPolicy } from '../csp-utils';

describe('Content Security Policy Builder', () => {
  it('should add values to new directives correctly', () => {
    const csp = new ContentSecurityPolicy();

    csp.add('default-src', "'self'");

    expect(csp.toString()).toEqual("default-src 'self';");
  });

  it('should add to existing values', () => {
    const csp = new ContentSecurityPolicy("default-src 'self';");

    csp.add('default-src', 'http://localhost:*');

    expect(csp.toString()).toEqual("default-src 'self' http://localhost:*;");
  });

  it('should not add duplicates', () => {
    const csp = new ContentSecurityPolicy("default-src 'self';");

    csp.add('default-src', "'self'");

    expect(csp.toString()).toEqual("default-src 'self';");
  });

  it('should sort the directives in the correct order', () => {
    const csp = new ContentSecurityPolicy();

    csp.add('object-src', "'self'");
    csp.add('script-src', "'self'");
    csp.add('default-src', "'self'");

    expect(csp.toString()).toEqual(
      "default-src 'self'; script-src 'self'; object-src 'self';",
    );
  });

  it('should handle multiple spaces, tabs, and newlines between directive tokens', () => {
    const csp = new ContentSecurityPolicy(
      "script-src   'self'\t\n  https://example.com;",
    );

    csp.add('script-src', "'self'", 'http://localhost:*');

    expect(csp.toString()).toEqual(
      "script-src 'self' https://example.com http://localhost:*;",
    );
  });

  it('should match directive names case-insensitively and ignore duplicate directives per CSP3', () => {
    const csp = new ContentSecurityPolicy(
      "Script-Src 'self'; script-src https://ignored.example;",
    );

    csp.add('script-src', 'http://localhost:*');

    expect(csp.toString()).toEqual("script-src 'self' http://localhost:*;");
  });

  it('should return an empty string for an empty CSP', () => {
    expect(new ContentSecurityPolicy().toString()).toEqual('');
    expect(new ContentSecurityPolicy('   ;  ; ').toString()).toEqual('');
  });

  it('should ignore empty values passed to add()', () => {
    const csp = new ContentSecurityPolicy("script-src 'self';");

    csp.add('script-src', '', '   ', 'http://localhost:*');

    expect(csp.toString()).toEqual("script-src 'self' http://localhost:*;");
  });
});
