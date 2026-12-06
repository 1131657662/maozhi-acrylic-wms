import {
  statementPrintInputSchema,
  type StatementPrintInput,
  type StatementPrintResult,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { requireP52 } from './policy.ts';
import { readStatementDetail } from './read.ts';

/** 重印只读该版本落库快照：不重新取数、不联当前主数据、不改月单/库存/单据。 */
export async function printStatement(
  db: Database,
  id: string,
  raw: StatementPrintInput,
  actor: Actor,
): Promise<StatementPrintResult> {
  const input = statementPrintInputSchema.parse(raw ?? {});
  await requireP52(db);
  return db.transaction(async (tx) => {
    const detail = await readStatementDetail(tx, id);
    const printedAt = String((await tx.get('SELECT UTC_TIMESTAMP(3) AS at'))?.at);
    const printedBy = await displayName(tx, actor.username);
    await audit(tx, actor, {
      action: 'statement.print',
      targetId: id,
      before: null,
      after: {
        statementNo: detail.statementNo,
        period: detail.period,
        version: detail.version,
        reason: input.reason ?? null,
      },
    });
    return { statement: detail, printedAt, printedBy };
  });
}

async function displayName(db: Database, username: string): Promise<string> {
  const row = await db.get('SELECT display_name FROM owner WHERE username=?', [username]);
  return row?.display_name == null || row.display_name === '' ? username : String(row.display_name);
}
