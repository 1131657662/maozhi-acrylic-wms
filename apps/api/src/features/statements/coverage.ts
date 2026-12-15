import {
  STATEMENT_BATCH_LIMIT,
  periodFirstDay,
  periodLastDay,
  statementText,
  statementCoverageSchema,
  type StatementCoverage,
  type StatementCoverageOwner,
  type StatementCoverageQuery,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import { requireP52 } from './policy.ts';

export interface OwnerWithData {
  code: string;
  name: string;
}

/**
 * 「本业务月有已确认收发数据的启用货主」唯一口径（只读）：
 * - 出库：已确认趟的更正后业务日（无更正用原业务日）落在期间，单据未取消/作废且未软删；
 * - 入库：已确认入库单的有效业务日（日期更正后）落在期间，未软删；
 * - 仅启用（active=1）且未删除货主。
 * 生成月单时传 limit 做批量上限判断；覆盖接口不传 limit，不受 STATEMENT_BATCH_LIMIT 限制。
 */
export async function ownersWithData(db: Database, period: string, limit?: number): Promise<OwnerWithData[]> {
  const from = periodFirstDay(period);
  const to = periodLastDay(period);
  const outboundDate = `COALESCE((SELECT c.after_date FROM outbound_trip_date_corrections c
    WHERE c.trip_id=t.id ORDER BY c.seq DESC LIMIT 1),t.business_date)`;
  const inboundDate = effectiveBusinessDateSql('inbound', 'r');
  const rows = await db.all(
    `SELECT DISTINCT x.ownerCode AS code,m.name AS name FROM (
      SELECT o.owner_code AS ownerCode
      FROM outbound_trips t JOIN outbound_orders o ON o.id=t.order_id
      WHERE t.status='confirmed' AND o.status NOT IN ('cancelled','voided')
        AND o.source_del_flag=0 AND ${outboundDate} BETWEEN ? AND ?
      UNION
      SELECT r.owner_code AS ownerCode
      FROM inbound_receipts r
      WHERE r.posting_state='confirmed' AND r.status='confirmed' AND r.source_del_flag=0
        AND ${inboundDate} BETWEEN ? AND ?
    ) x JOIN master_owners m ON m.code=x.ownerCode AND m.active=1 AND m.source_del_flag=0
    ORDER BY x.ownerCode ${limit === undefined ? '' : 'LIMIT ?'}`,
    limit === undefined ? [from, to, from, to] : [from, to, from, to, limit],
  );
  return rows.map((row) => ({ code: String(row.code), name: String(row.name) }));
}

/** 生成入口的批量货主解析：超过 STATEMENT_BATCH_LIMIT 仍按原错误 fail closed。 */
export async function batchOwnersWithData(db: Database, period: string): Promise<string[]> {
  const rows = await ownersWithData(db, period, STATEMENT_BATCH_LIMIT + 1);
  if (rows.length > STATEMENT_BATCH_LIMIT)
    throw new AppError('STATEMENT_BATCH_TOO_LARGE', statementText.batchLimit, 422, { limit: STATEMENT_BATCH_LIMIT });
  return rows.map((row) => row.code);
}

function uniqueSortedOwners(rows: Row[], nameOf: (row: Row) => string): StatementCoverageOwner[] {
  const owners = new Map<string, StatementCoverageOwner>();
  for (const row of rows) {
    const code = String(row.code);
    if (!owners.has(code)) owners.set(code, { code, name: nameOf(row) });
  }
  return [...owners.values()].sort((left, right) => left.code.localeCompare(right.code));
}

/** P18 对账单覆盖读接口：只读月单文档/版本与货主动态，不生成、不写审计/幂等。 */
export async function readStatementCoverage(
  db: Database,
  query: StatementCoverageQuery,
): Promise<StatementCoverage> {
  await requireP52(db);
  const period = query.period;
  const ownerNames = new Map(
    (await db.all('SELECT code,name FROM master_owners')).map((row) => [String(row.code), String(row.name)]),
  );
  const totalOwners = Number(
    (
      await db.get(
        'SELECT COUNT(*) AS total FROM master_owners WHERE active=1 AND source_del_flag=0',
      )
    )?.total ?? 0,
  );
  const withData = await ownersWithData(db, period);
  const generatedRows = await db.all(
    `SELECT d.owner_code AS code,
      (SELECT s.owner_name_snapshot FROM monthly_statements s
       WHERE s.document_id=d.id ORDER BY s.version DESC LIMIT 1) AS snapshotName
     FROM monthly_statement_documents d WHERE d.period=? ORDER BY d.owner_code`,
    [period],
  );
  const zeroRows = await db.all(
    `SELECT d.owner_code AS code,s.owner_name_snapshot AS snapshotName
     FROM monthly_statement_documents d
     JOIN monthly_statements s ON s.document_id=d.id
       AND s.version=(SELECT MAX(v.version) FROM monthly_statements v WHERE v.document_id=d.id)
     WHERE d.period=? AND s.line_count=0 ORDER BY d.owner_code`,
    [period],
  );
  const nameOf = (row: Row) =>
    ownerNames.get(String(row.code)) ??
    (row.snapshotName == null ? String(row.code) : String(row.snapshotName));
  const generated = uniqueSortedOwners(generatedRows, nameOf);
  const zeroLine = uniqueSortedOwners(zeroRows, nameOf);
  const generatedCodes = new Set(generated.map((owner) => owner.code));
  const withDataGroup = {
    count: withData.length,
    owners: withData,
  };
  const pendingOwners = withData.filter((owner) => !generatedCodes.has(owner.code));
  return statementCoverageSchema.parse({
    period,
    totalOwners,
    ownersWithData: withDataGroup,
    generated: { count: generated.length, owners: generated },
    pending: { count: pendingOwners.length, owners: pendingOwners },
    zeroLine: { count: zeroLine.length, owners: zeroLine },
  });
}
