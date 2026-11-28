import { readFileSync } from 'node:fs';
import { openDatabase } from '../apps/api/src/db/mysql.ts';
import { verifyOwnerBase } from './owner-base-checks.ts';

// Read-only P1-1 §7 verification against the local development sample database.
// Never writes business data; apply 032 + backup before running.
const config = JSON.parse(readFileSync(new URL('../.local/mysql/dev.json', import.meta.url), 'utf8'));
const db = openDatabase(config);
try {
  const result = await verifyOwnerBase(db);
  // After 033 the P1-1 G0 assertions (all documents/stock on the default owner) are historical
  // evidence, not invariants: multi-owner data is allowed. Owner-null checks stay mandatory.
  const informational = new Set(['docNonDefault', 'nonDefaultStock']);
  const failures = Object.entries(result.checks).filter(([key, value]) =>
    key === 'newOwnerColumns' ? value !== 5 : informational.has(key) ? false : value !== 0,
  );
  console.log(JSON.stringify({ database: config.database, result, failures }, null, 2));
  if (failures.length) process.exitCode = 1;
} catch (error) {
  console.error('货主底座验收失败：', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await db.close();
}
