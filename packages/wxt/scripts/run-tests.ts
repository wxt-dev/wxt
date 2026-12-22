import { rm } from 'node:fs/promises';

// Run once before starting workers. A per-file preload could delete another
// worker's project while it is still building.
await rm(new URL('../e2e/dist/', import.meta.url), {
  recursive: true,
  force: true,
});

const seed = process.env.TEST_SEED?.trim();
if (!seed || !Number.isFinite(Number(seed))) {
  process.env.TEST_SEED = String(
    Math.floor(Math.random() * Number.MAX_SAFE_INTEGER),
  );
}
console.log('Test seed:', process.env.TEST_SEED);

const tests = Bun.spawn(
  [
    process.execPath,
    'test',
    '--parallel=4',
    '--timeout=120000',
    ...Bun.argv.slice(2),
  ],
  { stdio: ['inherit', 'inherit', 'inherit'] },
);
process.exitCode = await tests.exited;
