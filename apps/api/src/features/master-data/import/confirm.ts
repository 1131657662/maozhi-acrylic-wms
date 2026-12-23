import {
  masterImportConfirmSchema,
  requiresMasterConfigMigration,
  type MasterImportConfirm,
  type MasterImportKind,
} from '@wms/contracts';
import type { Database, Row } from '../../../db/mysql.ts';
import { isoDate, sqlDate } from '../../../db/dates.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { createBatch } from '../../batches/service.ts';
import { createContact } from '../contacts-write.ts';
import { createMasterItem } from '../service.ts';
import { createVehicle } from '../vehicles.ts';
import { clip, parseJson } from './cells.ts';
import { requireMasterImportReady } from './readiness.ts';
import type { ImportPayload } from './types.ts';

function payloadOf(row: Row): ImportPayload {
  const payload = parseJson<ImportPayload>(row.payload_json);
  if (!payload || typeof payload.name !== 'string' || typeof payload.model !== 'string')
    throw new AppError('MASTER_IMPORT_JOB_INVALID', '导入任务数据不完整，请重新上传并预览', 409);
  return payload;
}

/** P11-1 新增 5 类的行数据：没有 ownerCode（分类/仓库/客户/货主/车辆不按货主导入）。 */
function catalogPayloadOf(row: Row): ImportPayload {
  const payload = parseJson<ImportPayload>(row.payload_json);
  if (!payload || typeof payload.name !== 'string')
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
    throw new AppError(
      'MASTER_IMPORT_CONFLICT',
      `第 ${rowNo} 行的资料已有人录入，请先核对已有档案，再重新上传并预览。`,
      409,
    );
  throw error;
}

function isExpired(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const expiresAt = Date.parse(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
  return Number.isFinite(expiresAt) && expiresAt < Date.now();
}

function confirmRow(row: Row) {
  const payload = payloadOf(row);
  const action = String(row.action);
  const status =
    action === 'skip'
      ? ('skipped' as const)
      : String(row.outcome) === 'created'
        ? ('created' as const)
        : ('error' as const);
  return {
    row: Number(row.row_no),
    status,
    message: status === 'created' ? undefined : String(row.outcome_message ?? row.message ?? '导入失败'),
    warning: row.warning ?? undefined,
    owner: payload.ownerName ? clip(payload.ownerName, 200) : undefined,
    name: payload.name === '' ? undefined : clip(payload.name, 200),
    model: payload.model === '' ? undefined : clip(payload.model, 200),
    code: payload.code ? clip(payload.code, 64) : undefined,
    plate: payload.plate ? clip(payload.plate, 100) : undefined,
    batchNo: payload.batchNo === undefined ? undefined : clip(payload.batchNo, 64),
    productAction: row.product_action === null ? undefined : (String(row.product_action) as 'create' | 'reuse'),
  };
}

/** 新增 5 类基础资料：按 kind 只创建对应目录，不建单据、不写库存/流水。 */
async function createCatalogRow(tx: Database, kind: MasterImportKind, payload: ImportPayload, actor: Actor) {
  const base = { name: payload.name, memo: payload.memo ?? null };
  if (kind === 'categories') {
    if (!payload.code) throw new AppError('MASTER_IMPORT_ROW_INVALID', '分类编码为空，请重新预览', 422);
    // 分类只有编码/名称（没有备注列），不能带 memo 键，否则字段白名单 422。
    await createMasterItem(tx, 'categories', { code: payload.code, name: payload.name }, actor);
    return;
  }
  if (kind === 'warehouses') {
    await createMasterItem(
      tx,
      'warehouses',
      { ...base, contact: payload.contact ?? null, phone: payload.phone ?? null, address: payload.address ?? null },
      actor,
    );
    return;
  }
  if (kind === 'customers' || kind === 'owners') {
    const created = await createMasterItem(tx, kind, base, actor);
    if (payload.contact || payload.phone || payload.address) {
      if (!payload.contact) throw new AppError('MASTER_IMPORT_ROW_INVALID', '填写电话或地址时联系人必填', 422);
      await createContact(
        tx,
        {
          partyType: kind === 'customers' ? 'customer' : 'owner',
          partyCode: created.code,
          name: payload.contact,
          phone: payload.phone ?? null,
          address: payload.address ?? null,
        },
        actor,
      );
    }
    return;
  }
  if (!payload.plate) throw new AppError('MASTER_IMPORT_ROW_INVALID', '车牌为空，请重新预览', 422);
  await createVehicle(
    tx,
    { plate: payload.plate, driver: payload.driver ?? null, phone: payload.phone ?? null, memo: payload.memo ?? null },
    actor,
  );
}

/**
 * 确认（P2-6/P11-1）：单事务重放预览通过行，重复确认返回首次结果。
 * 只调用 createMasterItem/createContact/createVehicle/createBatch（基础资料 + 审计），
 * 重复键行按「跳过」报告、错误行不落库；不写单据与库存。
 */
export async function confirmMasterImport(
  db: Database,
  kind: MasterImportKind,
  jobId: string,
  actor: Actor,
): Promise<MasterImportConfirm> {
  await requireMasterImportReady(db);
  const catalogKind = requiresMasterConfigMigration(kind);
  return db.transaction(async (tx) => {
    const job = await tx.get('SELECT * FROM master_import_jobs WHERE id=? FOR UPDATE', [jobId]);
    if (!job) throw new AppError('MASTER_IMPORT_JOB_NOT_FOUND', '导入任务不存在或已清理，请重新上传并预览', 404);
    if (String(job.kind) !== kind)
      throw new AppError(
        'MASTER_IMPORT_KIND_MISMATCH',
        '这份预览与当前选择的资料类型不一致，请核对导入类型，再上传并预览。',
        409,
      );
    if (String(job.status) === 'confirmed') {
      const raw = parseJson<Record<string, unknown>>(job.result_json);
      // 058 之前的确认结果为历史证据：旧结果没有 skipped 字段，按 0 兼容读取。
      const replay = masterImportConfirmSchema.safeParse({ skipped: 0, ...(raw ?? {}) });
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
      const action = String(row.action);
      // 跳过行不落 outcome（保持暂存时的原因），确认结果按 action='skip' 展示。
      if (action === 'skip') continue;
      if (action !== 'create') continue;
      try {
        if (catalogKind) {
          await createCatalogRow(tx, kind, catalogPayloadOf(row), actor);
        } else if (kind === 'products') {
          const payload = payloadOf(row);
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
          const payload = payloadOf(row);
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
    const skipped = finalRows.filter((row) => String(row.action) === 'skip').length;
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
      skipped,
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
        skipped: result.skipped,
        productsCreated: result.productsCreated,
        productsReused: result.productsReused,
        batchesCreated: result.batchesCreated,
      },
    });
    return result;
  });
}
