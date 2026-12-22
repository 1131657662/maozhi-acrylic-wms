import { createHash, randomUUID } from 'node:crypto';
import {
  masterImportPreviewSchema,
  requiresMasterConfigMigration,
  type MasterImportKind,
  type MasterImportPreview,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { isoDate } from '../../../db/dates.ts';
import { masterConfigReady } from '../../../db/schema-support.ts';
import type { Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { MASTER_IMPORT_TTL_HOURS } from './constants.ts';
import { clip } from './cells.ts';
import { evaluateCatalogRows } from './evaluate-catalog.ts';
import { importDefinitions, requiredProductDefinitions } from './definitions.ts';
import { evaluateRows } from './evaluate.ts';
import { parseImportFile } from './parse.ts';
import { requireMasterImportReady } from './readiness.ts';
import type { EvaluatedRow } from './types.ts';

function previewRow(row: EvaluatedRow) {
  return {
    row: row.rowNo,
    status: row.action === 'create' ? ('ready' as const) : row.action === 'skip' ? ('skip' as const) : ('error' as const),
    message: row.action === 'create' ? undefined : row.message,
    warning: row.warning,
    owner: row.payload.ownerName === '' ? undefined : clip(row.payload.ownerName, 200),
    name: row.payload.name === '' ? undefined : clip(row.payload.name, 200),
    model: row.payload.model === '' ? undefined : clip(row.payload.model, 200),
    code: row.payload.code === null || row.payload.code === undefined ? undefined : clip(row.payload.code, 64),
    plate: row.payload.plate === null || row.payload.plate === undefined ? undefined : clip(row.payload.plate, 100),
    batchNo: row.payload.batchNo === undefined ? undefined : clip(row.payload.batchNo, 64),
    productAction: row.productAction,
  };
}

/** 预览（P2-6/P11-1）：解析 + 逐行校验 + 暂存 job/rows；不创建档案、不写审计、不碰库存。 */
export async function previewMasterImport(
  db: Database,
  kind: MasterImportKind,
  input: { fileName: string; bytes: Buffer; actor: Actor },
): Promise<MasterImportPreview> {
  await requireMasterImportReady(db);
  const catalogKind = requiresMasterConfigMigration(kind);
  const configReady = await masterConfigReady(db);
  if (catalogKind && !configReady)
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统还需完成升级后才能使用基础资料导入功能，请联系管理员处理。', 409);
  const objectType = kind === 'products' ? 'product' : 'batch';
  const definitions = catalogKind ? { all: [], active: [] } : await importDefinitions(db, objectType);
  const productRequired = kind === 'batches' ? await requiredProductDefinitions(db) : [];
  const parsed = await parseImportFile(kind, input.fileName, input.bytes, definitions.active);
  const evaluation = catalogKind
    ? { ...(await evaluateCatalogRows(db, kind, parsed)), productsToCreate: 0, productsToReuse: 0, batchesToCreate: 0 }
    : await evaluateRows(db, kind, parsed, definitions.active, productRequired);
  const jobId = randomUUID();
  const fileHash = createHash('sha256').update(input.bytes).digest('hex');
  const valid = evaluation.rows.filter((row) => row.action === 'create').length;
  const errors = evaluation.rows.filter((row) => row.action === 'error').length;
  const skipped = evaluation.rows.filter((row) => row.action === 'skip').length;
  const stored = await db.transaction(async (tx) => {
    // 过期未确认任务是暂存数据，预览时顺手清理，避免长期占用。
    await tx.run(
      "DELETE FROM master_import_jobs WHERE status='previewed' AND expires_at < UTC_TIMESTAMP(3) AND actor=? AND kind=?",
      [input.actor.username, kind],
    );
    // 旧库（未应用 058）还没有 skipped_rows 列：商品/批次导入照旧可用（不产生跳过行）。
    if (configReady)
      await tx.run(
        `INSERT INTO master_import_jobs
        (id,kind,file_name,file_hash,status,total_rows,valid_rows,error_rows,skipped_rows,actor,created_at,expires_at)
        VALUES(?,?,?,?,'previewed',?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3) + INTERVAL ? HOUR)`,
        [
          jobId,
          kind,
          input.fileName,
          fileHash,
          evaluation.rows.length,
          valid,
          errors,
          skipped,
          input.actor.username,
          MASTER_IMPORT_TTL_HOURS,
        ],
      );
    else
      await tx.run(
        `INSERT INTO master_import_jobs
        (id,kind,file_name,file_hash,status,total_rows,valid_rows,error_rows,actor,created_at,expires_at)
        VALUES(?,?,?,?,'previewed',?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3) + INTERVAL ? HOUR)`,
        [jobId, kind, input.fileName, fileHash, evaluation.rows.length, valid, errors, input.actor.username, MASTER_IMPORT_TTL_HOURS],
      );
    for (const row of evaluation.rows)
      await tx.run(
        `INSERT INTO master_import_rows(job_id,row_no,action,product_action,message,warning,payload_json)
        VALUES(?,?,?,?,?,?,?)`,
        [
          jobId,
          row.rowNo,
          row.action,
          row.productAction ?? null,
          row.action === 'create' ? null : (row.message ?? null),
          row.warning ?? null,
          JSON.stringify(row.payload),
        ],
      );
    return tx.get('SELECT expires_at FROM master_import_jobs WHERE id=?', [jobId]);
  });
  return masterImportPreviewSchema.parse({
    jobId,
    kind,
    fileName: input.fileName,
    fileHash,
    expiresAt: isoDate(stored?.expires_at),
    total: evaluation.rows.length,
    valid,
    errors,
    skipped,
    productsToCreate: evaluation.productsToCreate,
    productsToReuse: evaluation.productsToReuse,
    batchesToCreate: evaluation.batchesToCreate,
    rows: evaluation.rows.map(previewRow),
  });
}
