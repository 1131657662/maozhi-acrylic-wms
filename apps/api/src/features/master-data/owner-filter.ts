import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { ownerFilterCopy } from '@wms/contracts';

/**
 * Resolved owner scope for a read query (P1_2 §3/§4).
 * `null` means the default scope: every enabled owner. Owner codes may include
 * inactive owners so historical links keep working; unknown codes fail loudly.
 */
export type OwnerScope = string[] | null;

export async function resolveOwnerScope(db: Database, owner?: string[]): Promise<OwnerScope> {
  if (!owner?.length) return null;
  const rows = await db.all(`SELECT code FROM master_owners WHERE code IN (${owner.map(() => '?').join(',')})`, owner);
  const known = new Set(rows.map((row) => String(row.code)));
  if (owner.some((code) => !known.has(code))) throw new AppError('OWNER_NOT_FOUND', ownerFilterCopy.unknown, 422);
  return [...owner];
}

/** Adds the owner condition; the default scope excludes inactive owners but explicit codes always query. */
export function ownerScopeFilter(
  parts: { sql: string; values: (string | number)[] },
  column: string,
  scope: OwnerScope,
): void {
  if (scope) {
    parts.sql += ` AND ${column} IN (${scope.map(() => '?').join(',')})`;
    parts.values.push(...scope);
    return;
  }
  parts.sql += ` AND ${column} IN (SELECT code FROM master_owners WHERE active=1)`;
}

/** Owner scope as a CTE body; explicit codes are bound as parameters at the start of the statement. */
export function ownerScopeCte(scope: OwnerScope): { sql: string; values: string[] } {
  if (!scope) return { sql: 'SELECT code FROM master_owners WHERE active=1', values: [] };
  return { sql: scope.map(() => 'SELECT ? AS code').join(' UNION ALL '), values: [...scope] };
}
