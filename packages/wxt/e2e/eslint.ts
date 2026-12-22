import type { EslintConfigVersion } from '../src';
import type { TestProject } from './utils';

export async function runEslint(
  project: TestProject,
  enabled: EslintConfigVersion,
) {
  project.addFile(
    'entrypoints/background.js',
    `export default defineBackground(() => {})`,
  );
  await project.prepare({
    imports: { eslintrc: { enabled } },
  });

  // The repo's root eslint.config.mjs would otherwise be picked up by
  // ESLint 8 and force flat config mode.
  return await project.runWithEnv(
    enabled === 8 ? { ESLINT_USE_FLAT_CONFIG: 'false' } : {},
    'eslint',
    'entrypoints/background.js',
  );
}
