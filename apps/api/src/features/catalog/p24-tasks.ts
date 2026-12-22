import {
  catalogP24UploadResultSchema,
  catalogUploadListSchema,
  type CatalogImportTask,
  type CatalogImportTaskError,
  type CatalogP24UploadResult,
  type CatalogUploadList,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { p24CatalogReady } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';
import { getVersion } from './repository.ts';
import { assertP24CatalogReady } from './rules.ts';

const taskSelect = `SELECT t.*,r.rule_version AS rule_version FROM catalog_import_tasks t
  LEFT JOIN catalog_import_rules r ON r.id=t.rule_id`;

export function taskFromRow(row: Record<string, unknown>): CatalogImportTask {
  const error = row.error_json
    ? (typeof row.error_json === 'string' ? JSON.parse(String(row.error_json)) : row.error_json)
    : null;
  return {
    taskId: String(row.id),
    ownerCode: String(row.owner_code),
    fileName: String(row.file_name),
    fileSha256: String(row.file_sha256),
    format: String(row.format) as CatalogImportTask['format'],
    ruleId: row.rule_id === null || row.rule_id === undefined ? null : String(row.rule_id),
    ruleVersion: row.rule_version === null || row.rule_version === undefined ? null : Number(row.rule_version),
    importScope: String(row.import_scope) as CatalogImportTask['importScope'],
    status: String(row.status) as CatalogImportTask['status'],
    versionId: row.version_id === null || row.version_id === undefined ? null : Number(row.version_id),
    error: error as CatalogImportTaskError | null,
    createdBy: String(row.created_by),
    createdAt: isoDate(row.created_at),
    updatedAt: isoDate(row.updated_at),
  };
}

export async function listUploadTasks(
  db: Database,
  input: { ownerCode: string; status?: string; limit?: number },
): Promise<CatalogUploadList> {
  await assertP24CatalogReady(db);
  const limit = input.limit ?? 50;
  const where = input.status ? 'WHERE t.owner_code=? AND t.status=?' : 'WHERE t.owner_code=?';
  const params: string[] = input.status ? [input.ownerCode, input.status] : [input.ownerCode];
  const rows = await db.all(`${taskSelect} ${where} ORDER BY t.created_at DESC,t.id DESC LIMIT ?`, [...params, limit]);
  const count = await db.get(
    `SELECT COUNT(*) AS n FROM catalog_import_tasks t ${input.status ? 'WHERE t.owner_code=? AND t.status=?' : 'WHERE t.owner_code=?'}`,
    params,
  );
  return catalogUploadListSchema.parse({ items: rows.map(taskFromRow), total: Number(count?.n ?? 0) });
}

export async function resultFromTask(db: Database, row: Record<string, unknown>, duplicate = false, matchedVersionId: number | null = null): Promise<CatalogP24UploadResult> {
  const task = taskFromRow(row);
  if (task.status === 'failed') {
    return catalogP24UploadResultSchema.parse({
      uploadId: String(row.idempotency_key),
      duplicate: false,
      matchedVersionId: null,
      message: task.error?.message ?? '文件解析失败',
      version: null,
      ownerCode: task.ownerCode,
      ownerVersionNo: null,
      capabilityVersionId: null,
      mappedCount: 0,
      unmappedCount: 0,
      task,
    });
  }
  const versionId = task.versionId ?? matchedVersionId;
  const version = versionId ? await getVersion(db, versionId).catch(() => null) : null;
  const mappedCount = version ? version.mappedCount : null;
  const unmappedCount = version ? version.unmappedCount : null;
  return catalogP24UploadResultSchema.parse({
    uploadId: String(row.idempotency_key),
    duplicate,
    matchedVersionId: duplicate ? versionId : null,
    message: duplicate
      ? `与第 ${versionId} 版内容一致，未生成新版本`
      : task.status === 'received' || task.status === 'parsed'
        ? '文件已接收，正在解析'
        : '文件已解析，请核对来源组并完成商品对应',
    version: duplicate ? null : version,
    ownerCode: task.ownerCode,
    ownerVersionNo: version?.ownerVersionNo ?? null,
    capabilityVersionId: null,
    ...(mappedCount === null ? {} : { mappedCount }),
    ...(unmappedCount === null ? {} : { unmappedCount }),
    task,
  });
}

/** GET /catalog/uploads/:id：支持任务 id 或幂等键；失败任务同样返回结构化结果；无任务时兼容旧幂等结果。 */
export async function uploadTaskResult(db: Database, idOrKey: string, username: string): Promise<CatalogP24UploadResult> {
  if (await p24CatalogReady(db)) {
    const row = await db.get(`${taskSelect} WHERE (t.id=? OR t.idempotency_key=?) AND t.created_by=? LIMIT 1`, [
      idOrKey,
      idOrKey,
      username,
    ]);
    if (row) {
      // 旧 whitespace_txt_v1 兼容路径：优先回放旧 `catalog.upload` 成功幂等结果（保持 duplicate/版本原语义），并附任务。
      if (String(row.format) === 'whitespace_txt_v1' && String(row.status) !== 'failed') {
        const legacy = await db.get('SELECT result_json FROM idempotent_commands WHERE command_key=?', [
          `catalog.upload:${username}:${String(row.idempotency_key)}`,
        ]);
        if (legacy) {
          const { persistedCatalogUploadResultSchema } = await import('./read.ts');
          const { projectUploadResult } = await import('./upload-projection.ts');
          const result = persistedCatalogUploadResultSchema.parse(JSON.parse(String(legacy.result_json)));
          return catalogP24UploadResultSchema.parse({
            ...(await projectUploadResult(db, result)),
            task: taskFromRow(row),
          });
        }
      }
      return resultFromTask(db, row);
    }
  }
  const legacy = await db.get('SELECT result_json FROM idempotent_commands WHERE command_key=?', [
    `catalog.upload:${username}:${idOrKey}`,
  ]);
  if (!legacy) throw new AppError('NOT_FOUND', '未找到上传结果，请使用原文件重新上传并重试。', 404);
  // 旧成功幂等结果兼容（时间归一、重新水合当前版本）。
  const { persistedCatalogUploadResultSchema } = await import('./read.ts');
  const { projectUploadResult } = await import('./upload-projection.ts');
  const result = persistedCatalogUploadResultSchema.parse(JSON.parse(String(legacy.result_json)));
  return catalogP24UploadResultSchema.parse({ ...(await projectUploadResult(db, result)), task: null });
}
