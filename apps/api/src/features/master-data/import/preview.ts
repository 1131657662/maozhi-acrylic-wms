import { createHash, randomUUID } from 'node:crypto';
import { masterImportPreviewSchema, type MasterImportKind, type MasterImportPreview } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { isoDate } from '../../../db/dates.ts';
import type { Actor } from '../../../shared/audit.ts';
import { MASTER_IMPORT_TTL_HOURS } from './constants.ts';
import { clip } from './cells.ts';
import { importDefinitions, requiredProductDefinitions } from './definitions.ts';
import { evaluateRows } from './evaluate.ts';
import { parseImportFile } from './parse.ts';
import { requireMasterImportReady } from './readiness.ts';
import type { EvaluatedRow } from './types.ts';

function previewRow(row: EvaluatedRow) {
  return {
    row: row.rowNo,
    status: row.action === 'create' ? ('ready' as const) : ('error' as const),
    message: row.action === 'error' ? row.message : undefined,
    warning: row.warning,
    owner: clip(row.payload.ownerName, 200),
    name: clip(row.payload.name, 200),
    model: clip(row.payload.model, 200),
    batchNo: row.payload.batchNo === undefined ? undefined : clip(row.payload.batchNo, 64),
    productAction: row.productAction,
  };
}

/** 预览（P2-6）：解析 + 逐行校验 + 暂存 job/rows；不创建商品/批次、不写审计、不碰库存。 */
export async function previewMasterImport(
  db: Database,
  kind: MasterImportKind,
  input: { fileName: string; bytes: Buffer; actor: Actor },
): Promise<MasterImportPreview> {
  await requireMasterImportReady(db);
  const objectType = kind === 'products' ? 'product' : 'batch';
  const definitions = await importDefinitions(db, objectType);
  const productRequired = kind === 'batches' ? await requiredProductDefinitions(db) : [];
  const rows = await parseImportFile(kind, input.fileName, input.bytes, definitions.active);
  const evaluation = await evaluateRows(db, kind, rows, definitions.active, productRequired);
  const jobId = randomUUID();
  const fileHash = createHash('sha256').update(input.bytes).digest('hex');
  const valid = evaluation.rows.filter((row) => row.action === 'create').length;
  const stored = await db.transaction(async (tx) => {
    // 过期未确认任务是暂存数据，预览时顺手清理，避免长期占用。
    await tx.run(
      "DELETE FROM master_import_jobs WHERE status='previewed' AND expires_at < UTC_TIMESTAMP(3) AND actor=? AND kind=?",
      [input.actor.username, kind],
    );
    await tx.run(
      `INSERT INTO master_import_jobs
      (id,kind,file_name,file_hash,status,total_rows,valid_rows,error_rows,actor,created_at,expires_at)
      VALUES(?,?,?,?,'previewed',?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3) + INTERVAL ? HOUR)`,
      [
        jobId,
        kind,
        input.fileName,
        fileHash,
        evaluation.rows.length,
        valid,
        evaluation.rows.length - valid,
        input.actor.username,
        MASTER_IMPORT_TTL_HOURS,
      ],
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
          row.action === 'error' ? (row.message ?? null) : null,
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
    errors: evaluation.rows.length - valid,
    productsToCreate: evaluation.productsToCreate,
    productsToReuse: evaluation.productsToReuse,
    batchesToCreate: evaluation.batchesToCreate,
    rows: evaluation.rows.map(previewRow),
  });
}
