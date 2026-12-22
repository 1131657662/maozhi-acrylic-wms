import { randomUUID } from 'node:crypto';
import {
  statementGenerateInputSchema,
  statementGenerateResponseSchema,
  statementGenerateStoredSchema,
  statementText,
  type StatementChange,
  type StatementDetail,
  type StatementGenerateInput,
  type StatementGenerateOutcome,
  type StatementGenerateResponse,
  type StatementGenerateStored,
  type StatementLine,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { gramsToDecimal } from '../../db/weight.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { batchOwnersWithData } from './coverage.ts';
import { diffLines } from './diff.ts';
import { extractStatement } from './extract.ts';
import { assertOwnerGeneratable, loadStatementOwner, requireP52 } from './policy.ts';
import { readStatementDetail } from './read.ts';

export interface GenerateCommand {
  input: StatementGenerateInput;
  key: string;
  actor: Actor;
}

const SCOPE = 'statement.generate';

/** 批量生成时无数据货主只跳过，不落空月单；单货主仍按 T1 允许生成 0 行月单。 */
class StatementSkipped extends Error {}

function isDuplicate(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY';
}

function outcomeOf(
  result: 'created' | 'unchanged',
  detail: StatementDetail,
  note: string | null = null,
): StatementGenerateOutcome {
  return {
    ownerCode: detail.ownerCode,
    ownerName: detail.ownerName,
    result,
    statementId: detail.statementId,
    statementNo: detail.statementNo,
    version: detail.version,
    reason: note,
  };
}

/** 生成月单（单货主 / 指定货主列表 / 本月有收发数据的启用货主）。逐货主独立事务与幂等结果。 */
export async function generateStatements(db: Database, command: GenerateCommand): Promise<StatementGenerateResponse> {
  const input = statementGenerateInputSchema.parse(command.input);
  await requireP52(db);
  const targets = await resolveTargets(db, input);
  const single = input.ownerCode !== undefined;
  const items: StatementGenerateOutcome[] = [];
  for (const ownerCode of targets) {
    try {
      const stored = await generateForOwner(db, input, ownerCode, command.key, command.actor, !single);
      items.push(stored.outcome);
    } catch (error) {
      if (error instanceof StatementSkipped) {
        items.push({
          ownerCode,
          ownerName: await ownerNameOrCode(db, ownerCode),
          result: 'skipped',
          statementId: null,
          statementNo: null,
          version: null,
          reason: error.message,
        });
        continue;
      }
      if (single || !(error instanceof AppError)) throw error;
      if (error.code === 'OWNER_INACTIVE') {
        items.push({
          ownerCode,
          ownerName: await ownerNameOrCode(db, ownerCode),
          result: 'skipped',
          statementId: null,
          statementNo: null,
          version: null,
          reason: statementText.skippedInactive,
        });
        continue;
      }
      items.push({
        ownerCode,
        ownerName: await ownerNameOrCode(db, ownerCode),
        result: 'failed',
        statementId: null,
        statementNo: null,
        version: null,
        reason: error.message,
      });
    }
  }
  return statementGenerateResponseSchema.parse({ items });
}

async function resolveTargets(db: Database, input: StatementGenerateInput): Promise<string[]> {
  if (input.ownerCode) return [input.ownerCode];
  if (input.ownerCodes) return [...new Set(input.ownerCodes)];
  return batchOwnersWithData(db, input.period);
}

async function ownerNameOrCode(db: Database, ownerCode: string): Promise<string> {
  const row = await db.get('SELECT name FROM master_owners WHERE code=?', [ownerCode]);
  return row?.name == null ? ownerCode : String(row.name);
}

async function generateForOwner(
  db: Database,
  input: StatementGenerateInput,
  ownerCode: string,
  key: string,
  actor: Actor,
  batch: boolean,
): Promise<StatementGenerateStored> {
  return db.transaction(async (tx) => {
    const owner = await loadStatementOwner(tx, ownerCode);
    // P5-2 修复：先拿生成锁再读 document/latest，避免 REPEATABLE READ 旧快照造成并发 500。
    if (!(await tx.acquireNamedLock(`p52:statement:${ownerCode}:${input.period}`, 0)))
      throw new AppError('STATEMENT_BUSY', statementText.busy, 409, {
        period: input.period,
        ownerCode,
      });
    if (input.mode === 'original' && !(await tx.acquireNamedLock(`p52:statement:seq:${input.period}`, 0)))
      throw new AppError('STATEMENT_BUSY', statementText.busy, 409, { period: input.period });
    const document = await tx.get(
      `SELECT id,statement_no,owner_code,period,owner_seq
       FROM monthly_statement_documents WHERE owner_code=? AND period=? FOR UPDATE`,
      [ownerCode, input.period],
    );
    const latest = document
      ? await tx.get(
          `SELECT id,version,status FROM monthly_statements
           WHERE document_id=? ORDER BY version DESC LIMIT 1 FOR UPDATE`,
          [String(document.id)],
        )
      : undefined;
    // R1 F09：原版请求必须显式读取 version=1；latest 只用于并发/更正版判断，不得冒充原版。
    const original = document
      ? await tx.get(
          `SELECT id,version,status FROM monthly_statements
           WHERE document_id=? AND version=1 FOR UPDATE`,
          [String(document.id)],
        )
      : undefined;
    assertOwnerGeneratable(owner, { existing: Boolean(document), mode: input.mode });
    const reason = input.mode === 'correction' ? (input.reason ?? '').trim() : null;
    const payload = {
      period: input.period,
      ownerCode,
      mode: input.mode,
      reason,
      expectedLatestVersion: input.expectedLatestVersion ?? null,
    };
    const replay = await replayCommand(tx, SCOPE, `${key}:${ownerCode}`, payload, actor, statementGenerateStoredSchema);
    if (replay) return replay;
    const currentVersion = latest ? Number(latest.version) : 0;
    if (input.expectedLatestVersion !== undefined && input.expectedLatestVersion !== currentVersion)
      throw new AppError('STATEMENT_VERSION_CONFLICT', statementText.versionConflict, 409, {
        period: input.period,
        ownerCode,
        currentVersion,
      });
    if (input.mode === 'original' && latest) {
      if (!original)
        throw new AppError('STATEMENT_ORIGINAL_MISSING', statementText.originalMissing, 409, {
          period: input.period,
          ownerCode,
          currentVersion,
        });
      const existing = await readStatementDetail(tx, String(original.id));
      const stored = statementGenerateStoredSchema.parse({
        outcome: outcomeOf('unchanged', existing, '已存在月单，未新增版本'),
        statement: existing,
      });
      await saveCommand(tx, SCOPE, `${key}:${ownerCode}`, payload, actor, stored);
      return stored;
    }
    if (input.mode === 'correction' && !latest)
      throw new AppError('STATEMENT_CORRECTION_REQUIRES_ORIGINAL', statementText.correctionRequiresOriginal, 422, {
        period: input.period,
        ownerCode,
      });
    const extracted = await extractStatement(tx, { period: input.period, ownerCode });
    if (batch && input.mode === 'original' && !latest && extracted.lines.length === 0)
      throw new StatementSkipped(statementText.skippedNoData);
    let changes: StatementChange[] = [];
    if (input.mode === 'correction') {
      const previous = await readStatementDetail(tx, String(latest!.id));
      changes = diffLines(previous.lines, extracted.lines);
      if (!changes.length)
        throw new AppError('STATEMENT_NO_CHANGES', statementText.noChanges, 422, {
          period: input.period,
          ownerCode,
        });
    }

    let documentId: string;
    let statementNo: string;
    if (!document) {
      const seq = Number(
        (
          await tx.get('SELECT COALESCE(MAX(owner_seq),0)+1 AS seq FROM monthly_statement_documents WHERE period=?', [
            input.period,
          ])
        )?.seq,
      );
      documentId = randomUUID();
      statementNo = `DZ${input.period.replace('-', '')}-${String(seq).padStart(3, '0')}`;
      try {
        await tx.run(
          `INSERT INTO monthly_statement_documents(id,statement_no,period,owner_seq,owner_code,created_at,created_by)
           VALUES(?,?,?,?,?,UTC_TIMESTAMP(3),?)`,
          [documentId, statementNo, input.period, seq, ownerCode, actor.username],
        );
      } catch (error) {
        if (isDuplicate(error))
          throw new AppError('STATEMENT_BUSY', statementText.busy, 409, {
            period: input.period,
            ownerCode,
          });
        throw error;
      }
    } else {
      documentId = String(document.id);
      statementNo = String(document.statement_no);
    }

    const version = latest ? Number(latest.version) + 1 : 1;
    const status = latest ? 'correction' : 'original';
    const statementId = randomUUID();
    const generatedByName = await displayName(tx, actor.username);
    const generatedAt = String((await tx.get('SELECT UTC_TIMESTAMP(3) AS at'))?.at);
    const totals = extracted.totals;
    const openingWeight = extracted.reference.opening.weightGrams;
    const closingWeight = extracted.reference.closing.weightGrams;
    try {
      await tx.run(
        `INSERT INTO monthly_statements(
        id,document_id,version,status,supersedes_statement_id,supersedes_version,owner_name_snapshot,reason,
        generated_at,generated_by,generated_by_name,line_count,
        total_inbound_packages,total_inbound_weight_tonnes,total_outbound_packages,total_outbound_weight_tonnes,
        opening_packages,opening_weight_tonnes,closing_packages,closing_weight_tonnes,
        unattributed_count,warnings_json)
         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          statementId,
          documentId,
          version,
          status,
          latest ? String(latest.id) : null,
          latest ? Number(latest.version) : null,
          owner.name,
          reason,
          generatedAt,
          actor.username,
          generatedByName,
          extracted.lines.length,
          totals.inbound.packages,
          gramsToDecimal(totals.inbound.weightGrams),
          totals.outbound.packages,
          gramsToDecimal(totals.outbound.weightGrams),
          extracted.reference.opening.packages,
          openingWeight == null ? null : gramsToDecimal(openingWeight),
          extracted.reference.closing.packages,
          closingWeight == null ? null : gramsToDecimal(closingWeight),
          extracted.warnings.unattributed.count,
          JSON.stringify(extracted.warnings),
        ],
      );
    } catch (error) {
      if (isDuplicate(error))
        throw new AppError('STATEMENT_BUSY', statementText.busy, 409, {
          period: input.period,
          ownerCode,
        });
      throw error;
    }
    await insertLines(tx, statementId, extracted.lines);
    if (changes.length) await insertChanges(tx, statementId, changes);
    const detail = await readStatementDetail(tx, statementId);
    const stored = statementGenerateStoredSchema.parse({
      outcome: outcomeOf('created', detail),
      statement: detail,
    });
    await audit(tx, actor, {
      action: 'statement.generate',
      targetId: statementId,
      before: latest ? { documentId, version: currentVersion, status: String(latest.status) } : null,
      after: {
        statementNo,
        period: input.period,
        ownerCode,
        version,
        status,
        mode: input.mode,
        reason,
        lineCount: extracted.lines.length,
        contentHash: extracted.contentHash,
        changes: changes.length,
        totals,
      },
    });
    await saveCommand(tx, SCOPE, `${key}:${ownerCode}`, payload, actor, stored);
    return stored;
  });
}

async function displayName(db: Database, username: string): Promise<string> {
  const row = await db.get('SELECT display_name FROM owner WHERE username=?', [username]);
  return row?.display_name == null || row.display_name === '' ? username : String(row.display_name);
}

async function insertLines(db: Database, statementId: string, lines: StatementLine[]): Promise<void> {
  for (let index = 0; index < lines.length; index += 200) {
    const chunk = lines.slice(index, index + 200);
    await db.run(
      `INSERT INTO monthly_statement_lines(
        id,statement_id,line_no,direction,line_kind,source_kind,source_id,source_no,document_no,
        trip_id,trip_no,business_date,vehicle_no,customer_name,warehouse_code,warehouse_name,
        product_code,product_name,product_model,batch_no,grade,packages,weight_tonnes,reason)
       VALUES ${chunk.map(() => '(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').join(',')}`,
      chunk.flatMap((line) => [
        line.id,
        statementId,
        line.lineNo,
        line.direction,
        line.lineKind,
        line.sourceKind,
        line.sourceId,
        line.sourceNo,
        line.documentNo,
        line.tripId,
        line.tripNo,
        line.businessDate,
        line.vehicleNo,
        line.customerName,
        line.warehouseCode,
        line.warehouseName,
        line.productCode,
        line.productName,
        line.productModel,
        line.batchNo,
        line.grade,
        line.packages,
        gramsToDecimal(line.weightGrams),
        line.reason,
      ]),
    );
  }
}

async function insertChanges(db: Database, statementId: string, changes: StatementChange[]): Promise<void> {
  for (let index = 0; index < changes.length; index += 200) {
    const chunk = changes.slice(index, index + 200);
    await db.run(
      `INSERT INTO monthly_statement_changes(
        id,statement_id,change_no,change_kind,direction,source_kind,source_id,source_no,document_no,
        trip_no,business_date,packages_before,tonnes_before,packages_after,tonnes_after,
        packages_delta,tonnes_delta,reason)
       VALUES ${chunk.map(() => '(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').join(',')}`,
      chunk.flatMap((change) => [
        change.id,
        statementId,
        change.changeNo,
        change.changeKind,
        change.direction,
        change.sourceKind,
        change.sourceId,
        change.sourceNo,
        change.documentNo,
        change.tripNo,
        change.businessDate,
        change.packagesBefore,
        gramsToDecimal(change.weightGramsBefore),
        change.packagesAfter,
        gramsToDecimal(change.weightGramsAfter),
        change.packagesDelta,
        gramsToDecimal(change.weightGramsDelta),
        change.reason,
      ]),
    );
  }
}
