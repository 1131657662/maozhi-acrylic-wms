import {
  masterImportConfirmSchema,
  type MasterImportConfirm,
  type MasterImportKind,
} from '@wms/contracts';
import type { Database, Row } from '../../../db/mysql.ts';
import { isoDate, sqlDate } from '../../../db/dates.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { createBatch } from '../../batches/service.ts';
import { createMasterItem } from '../service.ts';
import { clip, parseJson } from './cells.ts';
import { requireMasterImportReady } from './readiness.ts';
import type { ImportPayload } from './types.ts';

function payloadOf(row: Row): ImportPayload {
  const payload = parseJson<ImportPayload>(row.payload_json);
  if (
    !payload ||
    typeof payload.ownerCode !== 'string' ||
    typeof payload.name !== 'string' ||
    typeof payload.model !== 'string'
  )
    throw new AppError('MASTER_IMPORT_JOB_INVALID', '导入任务数据不完整，请重新上传并预览', 409);
  return payload;
}

function productBySku(db: Database, payload: ImportPayload) {
  return db.get(
    `SELECT id,active FROM master_products
    WHERE owner_code=? AND name=? AND COALESCE(model,'')=COALESCE(?,'') AND source_del_flag=0 LIMIT 1`,
    [payload.ownerCode, payload.name, payload.model],
  );
}

function rowConflict(rowNo: number, error: unknown): never {
  if (error instanceof AppError)
    throw new AppError('MASTER_IMPORT_CONFLICT', `第 ${rowNo} 行：${error.message}；请重新上传并预览`, 409);
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY')
    throw new AppError('MASTER_IMPORT_CONFLICT', `第 ${rowNo} 行：数据已被其他操作写入；请重新上传并预览`, 409);
  throw error;
}

function isExpired(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const expiresAt = Date.parse(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isFinite(expiresAt) && expiresAt < Date.now();
}

function confirmRow(row: Row) {
  const payload = payloadOf(row);
  const status = String(row.outcome) === 'created' ? ('created' as const) : ('error' as const);
  return {
    row: Number(row.row_no),
    status,
    message: status === 'error' ? String(row.outcome_message ?? row.message ?? '导入失败') : undefined,
    warning: row.warning ?? undefined,
    owner: clip(payload.ownerName, 200),
    name: clip(payload.name, 200),
    model: clip(payload.model, 200),
    batchNo: payload.batchNo === undefined ? undefined : clip(payload.batchNo, 64),
    productAction: row.product_action === null ? undefined : (String(row.product_action) as 'create' | 'reuse'),
  };
}

/**
 * 确认（P2-6）：单事务重放预览通过行，重复确认返回首次结果。
 * 只调用 createMasterItem/createBatch（商品/批次主数据 + 审计 + 字段索引），不写单据与库存。
 */
export async function confirmMasterImport(
  db: Database,
  kind: MasterImportKind,
  jobId: string,
  actor: Actor,
): Promise<MasterImportConfirm> {
  await requireMasterImportReady(db);
  return db.transaction(async (tx) => {
    const job = await tx.get('SELECT * FROM master_import_jobs WHERE id=? FOR UPDATE', [jobId]);
    if (!job) throw new AppError('MASTER_IMPORT_JOB_NOT_FOUND', '导入任务不存在或已清理，请重新上传并预览', 404);
    if (String(job.kind) !== kind) throw new AppError('MASTER_IMPORT_KIND_MISMATCH', '导入任务类型不匹配', 409);
    if (String(job.status) === 'confirmed') {
      const replay = masterImportConfirmSchema.safeParse(parseJson(job.result_json));
      if (!replay.success) throw new AppError('MASTER_IMPORT_JOB_INVALID', '导入结果不完整，请重新预览', 409);
      return replay.data;
    }
    if (isExpired(job.expires_at))
      throw new AppError('MASTER_IMPORT_PREVIEW_EXPIRED', '预览已过期，请重新上传并预览', 409);

    const rows = await tx.all('SELECT * FROM master_import_rows WHERE job_id=? ORDER BY row_no', [jobId]);
    let productsCreated = 0;
    let productsReused = 0;
    let batchesCreated = 0;
    let created = 0;
    const createdProductKeys = new Set<string>();
    for (const row of rows) {
      if (String(row.action) !== 'create') continue;
      const payload = payloadOf(row);
      try {
        if (kind === 'products') {
          await createMasterItem(
            tx,
            'products',
            {
              ownerCode: payload.ownerCode,
              name: payload.name,
              model: payload.model,
              externalCode: payload.externalCode ?? null,
              categoryCode: payload.categoryCode ?? null,
              packageType: payload.packageType ?? null,
              packageColor: payload.packageColor ?? null,
              strapColor: payload.strapColor ?? null,
              unit: payload.unit ?? null,
              memo: payload.memo ?? null,
              customFields: payload.customFields,
            },
            actor,
          );
          productsCreated += 1;
        } else {
          const productKey = `${payload.ownerCode}\u0000${payload.name}\u0000${payload.model}`;
          let product = await productBySku(tx, payload);
          if (!product) {
            await createMasterItem(tx, 'products', {
              ownerCode: payload.ownerCode,
              name: payload.name,
              model: payload.model,
            }, actor);
            productsCreated += 1;
            createdProductKeys.add(productKey);
            product = await productBySku(tx, payload);
            if (!product) throw new AppError('MASTER_IMPORT_ROW_INVALID', '自动创建商品后仍找不到商品，请重新预览', 422);
          } else if (!createdProductKeys.has(productKey)) productsReused += 1;
          await createBatch(
            tx,
            {
              ownerCode: payload.ownerCode,
              productId: String(product.id),
              batchNo: payload.batchNo,
              productionDate: payload.productionDate ?? null,
              originPlace: payload.originPlace ?? null,
              memo: payload.memo ?? null,
              customFields: payload.customFields,
            },
            actor,
          );
          batchesCreated += 1;
        }
        created += 1;
        await tx.run("UPDATE master_import_rows SET outcome='created',outcome_message=NULL WHERE job_id=? AND row_no=?", [
          jobId,
          Number(row.row_no),
        ]);
      } catch (error) {
        throw rowConflict(Number(row.row_no), error);
      }
    }
    await tx.run(
      "UPDATE master_import_rows SET outcome='error',outcome_message=message WHERE job_id=? AND action='error'",
      [jobId],
    );
    const finalRows = await tx.all('SELECT * FROM master_import_rows WHERE job_id=? ORDER BY row_no', [jobId]);
    const stamp = await tx.get('SELECT UTC_TIMESTAMP(3) AS at');
    const confirmedAt = isoDate(stamp?.at);
    const result = masterImportConfirmSchema.parse({
      jobId,
      kind,
      status: 'confirmed',
      fileName: String(job.file_name),
      fileHash: String(job.file_hash),
      confirmedAt,
      total: Number(job.total_rows),
      created,
      reused: productsReused,
      failed: Number(job.error_rows),
      productsCreated,
      productsReused,
      batchesCreated,
      rows: finalRows.map(confirmRow),
    });
    await tx.run("UPDATE master_import_jobs SET status='confirmed',confirmed_at=?,result_json=? WHERE id=?", [
      sqlDate(confirmedAt),
      JSON.stringify(result),
      jobId,
    ]);
    await audit(tx, actor, {
      action: 'master.import',
      targetId: `${kind}:${jobId}`,
      before: null,
      after: {
        fileName: result.fileName,
        fileHash: result.fileHash,
        total: result.total,
        created: result.created,
        reused: result.reused,
        failed: result.failed,
        productsCreated: result.productsCreated,
        productsReused: result.productsReused,
        batchesCreated: result.batchesCreated,
      },
    });
    return result;
  });
}
