import { randomBytes, randomUUID } from 'node:crypto';
import { PRINT_SNAPSHOT_KEY_LENGTH, PRINT_SNAPSHOT_TTL_MS, PRINT_TEXT, printSnapshotKeySchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { AppError } from '../../shared/errors.ts';

export interface SnapshotDataset {
  dataset: string;
  rows: unknown[];
}

/** 持久业务快照副本的到期时间（UTC 墙钟，DATETIME(3) 最大值）；不随 24h 临时 key 清理。 */
export const PRINT_DURABLE_SNAPSHOT_EXPIRY = '9999-12-31 23:59:59.000';

/** 32 位小写十六进制不透明短期凭据（B9-0 F-03/E4）；绑定具体任务/子项/货主/有效期，不可枚举。 */
export function newSnapshotKey(): string {
  return randomBytes(PRINT_SNAPSHOT_KEY_LENGTH / 2).toString('hex');
}

export function snapshotExpiry(now: number): string {
  return sqlDate(new Date(now + PRINT_SNAPSHOT_TTL_MS).toISOString());
}

/**
 * V-01：MySQL DATETIME(3) 存的是 UTC 墙钟（无时区后缀），`Date.parse` 直接解析会按进程本地时区
 * 解释导致 Asia/Shanghai 下 24h 缩水为 16h。这里显式按 UTC 解析；带 Z/偏移的 ISO 字符串按原值解析。
 */
export function utcMillis(value: unknown): number {
  if (value == null) return Number.NaN;
  if (value instanceof Date) return value.getTime();
  const text = String(value).trim();
  if (!text) return Number.NaN;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)) return Date.parse(text.replace(' ', 'T'));
  return Date.parse(`${text.replace(' ', 'T')}Z`);
}

async function insertSnapshotRows(
  db: Database,
  snapshotKey: string,
  jobId: string,
  itemId: string,
  datasets: SnapshotDataset[],
  createdAt: string,
  expiresAt: string,
): Promise<void> {
  for (const dataset of datasets) {
    if (!dataset.rows.length) continue;
    for (let index = 0; index < dataset.rows.length; index += 1) {
      const payload = dataset.rows[index];
      const normalized =
        payload !== null && typeof payload === 'object' && !Array.isArray(payload)
          ? payload
          : { value: payload ?? null };
      await db.run(
        `INSERT INTO print_job_snapshots(id,snapshot_key,job_id,item_id,dataset,row_no,payload_json,created_at,expires_at)
         VALUES(?,?,?,?,?,?,?,?,?)`,
        [
          randomUUID(),
          snapshotKey,
          jobId,
          itemId,
          dataset.dataset,
          index + 1,
          JSON.stringify(normalized),
          createdAt,
          expiresAt,
        ],
      );
    }
  }
}

/** 写入某子项的短期快照；每个数据集一行一条记录。仅服务端/只读数据源查询使用。 */
export async function storeSnapshots(
  db: Database,
  input: {
    snapshotKey: string;
    jobId: string;
    itemId: string;
    datasets: SnapshotDataset[];
    now: number;
  },
): Promise<void> {
  const createdAt = sqlDate(new Date(input.now).toISOString());
  const expiresAt = snapshotExpiry(input.now);
  await insertSnapshotRows(db, input.snapshotKey, input.jobId, input.itemId, input.datasets, createdAt, expiresAt);
}

/**
 * V-03：为子项同时写入两份快照：
 * - 临时 key（snapshotKey，24h 过期，供 Jimu 只读数据源直读）；
 * - 持久业务副本（durableKey，不随 24h 清理，仅供 WMS 内部补打/历史重印复制，永不下发给 Jimu/浏览器）。
 */
export async function storeItemSnapshots(
  db: Database,
  input: {
    snapshotKey: string;
    durableKey: string;
    jobId: string;
    itemId: string;
    datasets: SnapshotDataset[];
    now: number;
  },
): Promise<void> {
  const createdAt = sqlDate(new Date(input.now).toISOString());
  await insertSnapshotRows(
    db,
    input.snapshotKey,
    input.jobId,
    input.itemId,
    input.datasets,
    createdAt,
    snapshotExpiry(input.now),
  );
  await insertSnapshotRows(
    db,
    input.durableKey,
    input.jobId,
    input.itemId,
    input.datasets,
    createdAt,
    PRINT_DURABLE_SNAPSHOT_EXPIRY,
  );
}

export interface SnapshotReadOptions {
  jobId?: string;
  itemId?: string;
  /** 期望货主：校验 key 所属子项的货主范围，防止跨货主使用。 */
  ownerCode?: string;
  dataset?: string;
  allowedDatasets?: readonly string[];
  now?: number;
}

/**
 * 受控读取快照：正常/无效/过期/跨任务/跨子项/跨数据集均不越权。
 * 无效或过期统一返回中文「打印数据已过期」；跨快照/非允许数据集返回 403。
 */
export async function readSnapshot(
  db: Database,
  snapshotKey: string,
  options: SnapshotReadOptions = {},
): Promise<Record<string, unknown[]>> {
  const now = options.now ?? Date.now();
  if (!printSnapshotKeySchema.safeParse(snapshotKey).success)
    throw new AppError('PRINT_SNAPSHOT_INVALID', PRINT_TEXT.snapshotInvalid, 404);
  const rows = await db.all(
    `SELECT job_id,item_id,dataset,payload_json,expires_at FROM print_job_snapshots
     WHERE snapshot_key=? ORDER BY dataset,row_no`,
    [snapshotKey],
  );
  if (!rows.length) throw new AppError('PRINT_SNAPSHOT_INVALID', PRINT_TEXT.snapshotInvalid, 404);
  const first = rows[0]!;
  if (utcMillis(first.expires_at) <= now)
    throw new AppError('PRINT_SNAPSHOT_INVALID', PRINT_TEXT.snapshotInvalid, 404);
  if (options.jobId && String(first.job_id) !== options.jobId)
    throw new AppError('PRINT_SNAPSHOT_FORBIDDEN', PRINT_TEXT.snapshotForbidden, 403);
  if (options.itemId && String(first.item_id) !== options.itemId)
    throw new AppError('PRINT_SNAPSHOT_FORBIDDEN', PRINT_TEXT.snapshotForbidden, 403);
  if (options.ownerCode) {
    const scopeRow = await db.get('SELECT owner_scope_json FROM print_job_items WHERE id=?', [String(first.item_id)]);
    const rawScope = scopeRow?.owner_scope_json;
    let scope: { owners?: Array<{ code?: unknown }> } | null = null;
    try {
      scope = (typeof rawScope === 'string' ? JSON.parse(rawScope) : rawScope) as { owners?: Array<{ code?: unknown }> } | null;
    } catch {
      scope = null;
    }
    const owners = Array.isArray(scope?.owners) ? scope!.owners.map((owner) => String(owner.code ?? '')) : [];
    if (!owners.includes(options.ownerCode))
      throw new AppError('PRINT_SNAPSHOT_FORBIDDEN', PRINT_TEXT.snapshotForbidden, 403);
  }
  const datasets = new Set(rows.map((row) => String(row.dataset)));
  if (options.allowedDatasets) {
    const allowed = new Set(options.allowedDatasets);
    for (const dataset of datasets) {
      if (!allowed.has(dataset))
        throw new AppError('PRINT_SNAPSHOT_FORBIDDEN', PRINT_TEXT.snapshotForbidden, 403);
    }
  }
  if (options.dataset && !datasets.has(options.dataset))
    throw new AppError('PRINT_SNAPSHOT_FORBIDDEN', PRINT_TEXT.snapshotForbidden, 403);
  const result: Record<string, unknown[]> = {};
  for (const row of rows) {
    const dataset = String(row.dataset);
    if (options.dataset && dataset !== options.dataset) continue;
    if (options.allowedDatasets && !options.allowedDatasets.includes(dataset)) continue;
    if (String(row.job_id) !== String(first.job_id) || String(row.item_id) !== String(first.item_id))
      throw new AppError('PRINT_SNAPSHOT_FORBIDDEN', PRINT_TEXT.snapshotForbidden, 403);
    const parsed = typeof row.payload_json === 'string' ? JSON.parse(row.payload_json) : row.payload_json;
    (result[dataset] ??= []).push(parsed);
  }
  return result;
}

/** 24 小时后清理过期临时快照 key；持久业务副本（到期 9999）与任务/子项/尝试历史保留。 */
export async function cleanupExpiredSnapshots(db: Database, now = Date.now()): Promise<number> {
  const result = await db.run('DELETE FROM print_job_snapshots WHERE expires_at<=?', [
    sqlDate(new Date(now).toISOString()),
  ]);
  return result.changes;
}

/** 补打复制原快照：只读原快照并写入新任务的新 key（不改写原任务）。 */
export async function copySnapshots(
  db: Database,
  from: { snapshotKey: string; jobId: string; itemId: string },
  to: { snapshotKey: string; jobId: string; itemId: string },
  now: number,
): Promise<void> {
  const data = await readSnapshot(db, from.snapshotKey, {
    jobId: from.jobId,
    itemId: from.itemId,
    now,
  });
  const datasets = Object.entries(data).map(([dataset, rows]) => ({ dataset, rows }));
  await storeSnapshots(db, { ...to, datasets, now });
}
