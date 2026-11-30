import { fileURLToPath } from 'node:url';
import { runCopyCheck } from './copy/run.ts';

process.exitCode = await runCopyCheck({
  repository: fileURLToPath(new URL('../', import.meta.url)),
  strict: process.argv.includes('--strict'),
});
