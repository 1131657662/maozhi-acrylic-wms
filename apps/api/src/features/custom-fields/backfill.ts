import { randomUUID } from 'node:crypto';
import { customFieldIndexObjectTables, type CustomFieldObjectType } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import {
  deleteCustomFieldIndexForField,
  indexedValueRow,
  insertIndexValueRows,
  searchableDefinitions,
} from './index-store.ts';

/**
 * 可搜索字段的索引回填（P2-5，`MULTI_OWNER_SPEC` §12.3）：一字段一行任务，排队 → 回填中 → 成功/失败，
 * 失败原因中文、可重试；回填完成前该字段不参与筛选（`filter.ts` 一律 422）。
 * 回填按对象表主键分块，每块一个事务并锁住扫描行，避免与并发写入的索引同步互相覆盖。
 */

/** 每块扫描行数：单用户本地库足够小，块大小只影响进度粒度与锁持有时间。 */
export const CUSTOM_FIELD_BACKFILL_BATCH_SIZE = 500;

interface BackfillJobRow extends Row {
  id: string;
  object_type: CustomFieldObjectType;
  field_key: string;
  status: 'queued' | 'running' | 'succeeded' | 'failed';
}

interface WorkerState {
  active: boolean;
  promise: Promise<void> | null;
}
const workers = new WeakMap<Database, WorkerState>();

function workerState(db: Database): WorkerState {
  let state = workers.get(db);
  if (!state) {
    state = { active: false, promise: null };
    workers.set(db, state);
  }
  return state;
}

/**
 * 排队一次回填（definition 保存事务内调用）。同一字段复用同一行任务：累加 attempts、清掉旧进度与失败原因。
 * 正在回填的字段不允许再次排队（409），避免重建索引与扫描互相踩。
 */
export async function enqueueCustomFieldBackfill(
  db: Database,
  input: { objectType: CustomFieldObjectType; fieldKey: string; requestedBy: string | null },
): Promise<void> {
  const existing = await db.get(
    'SELECT id,status FROM custom_field_index_jobs WHERE object_type=? AND field_key=? FOR UPDATE',
    [input.objectType, input.fieldKey],
  );
  if (existing?.status === 'running')
    throw new AppError(
      'CUSTOM_FIELD_BACKFILL_RUNNING',
      '该自定义字段的搜索记录正在更新，请等更新完成后再修改',
      409,
    );
  if (existing) {
    await db.run(
      `UPDATE custom_field_index_jobs SET status='queued',total=0,processed=0,attempts=attempts+1,error=NULL,
        requested_by=?,started_at=NULL,finished_at=NULL,updated_at=UTC_TIMESTAMP(3) WHERE id=?`,
      [input.requestedBy, String(existing.id)],
    );
    return;
  }
  await db.run(
    `INSERT INTO custom_field_index_jobs
      (id,object_type,field_key,status,total,processed,attempts,error,requested_by,created_at,started_at,finished_at,updated_at)
    VALUES(?,?,?,'queued',0,0,1,NULL,?,UTC_TIMESTAMP(3),NULL,NULL,UTC_TIMESTAMP(3))`,
    [randomUUID(), input.objectType, input.fieldKey, input.requestedBy],
  );
}

/** 字段停用/取消可搜索时清索引与任务行：索引只保留 active + searchable 字段的值。 */
export async function clearCustomFieldBackfill(
  db: Database,
  objectType: CustomFieldObjectType,
  fieldKey: string,
): Promise<void> {
  await deleteCustomFieldIndexForField(db, objectType, fieldKey);
  await db.run('DELETE FROM custom_field_index_jobs WHERE object_type=? AND field_key=?', [objectType, fieldKey]);
}

/**
 * 服务重启后把「回填中」任务放回队列（进程中断会让任务永远停在 running）。
 * 只允许在启动时调用：运行期调用会把本进程正在跑的任务误判为中断。
 */
export async function recoverInterruptedCustomFieldBackfills(db: Database): Promise<number> {
  return (
    await db.run(
      `UPDATE custom_field_index_jobs SET status='queued',error=NULL,processed=0,total=0,updated_at=UTC_TIMESTAMP(3)
      WHERE status='running'`,
    )
  ).changes;
}

/** 触发后台回填（不阻塞调用方）。重复触发由 WeakMap 互斥，一次只跑一个任务队列。 */
export function kickCustomFieldBackfill(db: Database): void {
  const state = workerState(db);
  if (state.active) return;
  state.active = true;
  state.promise = drain(db)
    .catch(() => undefined)
    .finally(() => {
      state.active = false;
      state.promise = null;
    });
}

/** 等待本轮回填收尾（测试与关停用）；没有在跑时立即返回。 */
export async function settleCustomFieldBackfill(db: Database): Promise<void> {
  await workerState(db).promise;
}

async function drain(db: Database): Promise<void> {
  for (;;) {
    const job = (await db.get(
      "SELECT * FROM custom_field_index_jobs WHERE status='queued' ORDER BY created_at,id LIMIT 1",
    )) as BackfillJobRow | undefined;
    if (!job) return;
    await runBackfillJob(db, job);
  }
}

async function runBackfillJob(db: Database, job: BackfillJobRow): Promise<void> {
  const id = String(job.id);
  const objectType = job.object_type;
  const fieldKey = String(job.field_key);
  const claimed = await db.run(
    `UPDATE custom_field_index_jobs SET status='running',started_at=UTC_TIMESTAMP(3),finished_at=NULL,error=NULL,
      updated_at=UTC_TIMESTAMP(3) WHERE id=? AND status='queued'`,
    [id],
  );
  if (!claimed.changes) return;
  try {
    const definition = (await searchableDefinitions(db, objectType)).find(
      (candidate) => candidate.fieldKey === fieldKey,
    );
    if (!definition)
      throw new AppError('CUSTOM_FIELD_BACKFILL_UNAVAILABLE', '该自定义字段已停用或不再可搜索，搜索记录未更新', 422);
    const { table, idColumn } = customFieldIndexObjectTables[objectType];
    // field_key 受 038 CHECK 约束（^[a-z][a-z0-9_]{1,39}$），作为 JSON 路径字面量安全。
    const path = `$."${fieldKey}"`;
    const total = Number(
      (
        await db.get(`SELECT COUNT(*) AS n FROM ${table} WHERE JSON_CONTAINS_PATH(custom_fields,'one',?)`, [path])
      )?.n ?? 0,
    );
    await db.run('UPDATE custom_field_index_jobs SET total=?,processed=0,updated_at=UTC_TIMESTAMP(3) WHERE id=?', [
      total,
      id,
    ]);
    // 重建该字段索引：先清旧行，再按主键分块扫描对象表。
    await deleteCustomFieldIndexForField(db, objectType, fieldKey);
    let after = '';
    let processed = 0;
    for (;;) {
      const scanned = await db.transaction(async (tx) => {
        const rows = await tx.all(
          `SELECT ${idColumn} AS id,JSON_UNQUOTE(JSON_EXTRACT(custom_fields,?)) AS value
          FROM ${table} WHERE JSON_CONTAINS_PATH(custom_fields,'one',?) AND ${idColumn}>?
          ORDER BY ${idColumn} LIMIT ? FOR UPDATE`,
          [path, path, after, CUSTOM_FIELD_BACKFILL_BATCH_SIZE],
        );
        if (!rows.length) return 0;
        for (const row of rows) {
          const indexed = indexedValueRow(definition, row.value);
          if (indexed) await insertIndexValueRows(tx, objectType, String(row.id), [indexed]);
        }
        await tx.run(
          'UPDATE custom_field_index_jobs SET processed=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?',
          [processed + rows.length, id],
        );
        after = String(rows[rows.length - 1]!.id);
        return rows.length;
      });
      if (!scanned) break;
      processed += scanned;
    }
    await db.run(
      `UPDATE custom_field_index_jobs SET status='succeeded',total=?,processed=?,finished_at=UTC_TIMESTAMP(3),
        error=NULL,updated_at=UTC_TIMESTAMP(3) WHERE id=?`,
      [processed, processed, id],
    );
  } catch (error) {
    const message = (error instanceof AppError ? error.message : '索引回填失败，请重试').slice(0, 500);
    await db.run(
      `UPDATE custom_field_index_jobs SET status='failed',error=?,finished_at=UTC_TIMESTAMP(3),updated_at=UTC_TIMESTAMP(3)
      WHERE id=?`,
      [message, id],
    );
  }
}

/** 手动重试：字段必须存在且仍可搜索；正在回填时 409。 */
export async function retryCustomFieldBackfill(db: Database, fieldId: string, actor: Actor) {
  return db.transaction(async (tx) => {
    const field = await tx.get(
      'SELECT id,object_type,field_key,label,searchable,active FROM custom_field_defs WHERE id=? FOR UPDATE',
      [fieldId],
    );
    if (!field) throw new AppError('CUSTOM_FIELD_NOT_FOUND', '自定义字段不存在', 404);
    if (!Number(field.searchable) || !Number(field.active))
    throw new AppError('CUSTOM_FIELD_NOT_SEARCHABLE', '该自定义字段未启用可搜索，不能更新搜索记录', 422);
    await enqueueCustomFieldBackfill(tx, {
      objectType: field.object_type as CustomFieldObjectType,
      fieldKey: String(field.field_key),
      requestedBy: actor.username,
    });
    await audit(tx, actor, {
      action: 'custom-field.backfill.retry',
      targetId: fieldId,
      before: null,
      after: { objectType: field.object_type, searchable: true },
    });
    return readBackfillJob(tx, field.object_type as CustomFieldObjectType, String(field.field_key));
  });
}

export async function readBackfillJob(db: Database, objectType: CustomFieldObjectType, fieldKey: string) {
  const row = await db.get(
    `SELECT j.*,d.label AS label FROM custom_field_index_jobs j
    LEFT JOIN custom_field_defs d ON d.object_type=j.object_type AND d.field_key=j.field_key
    WHERE j.object_type=? AND j.field_key=?`,
    [objectType, fieldKey],
  );
  return row ? projectBackfillJob(row) : null;
}

export function projectBackfillJob(row: Row) {
  return {
    id: String(row.id),
    objectType: row.object_type as CustomFieldObjectType,
    fieldKey: String(row.field_key),
    label: row.label === null || row.label === undefined ? String(row.field_key) : String(row.label),
    status: row.status as 'queued' | 'running' | 'succeeded' | 'failed',
    total: Number(row.total),
    processed: Number(row.processed),
    attempts: Number(row.attempts),
    error: row.error === null || row.error === undefined ? null : String(row.error),
    requestedBy: row.requested_by === null || row.requested_by === undefined ? null : String(row.requested_by),
    createdAt: isoDate(row.created_at),
    startedAt: row.started_at ? isoDate(row.started_at) : null,
    finishedAt: row.finished_at ? isoDate(row.finished_at) : null,
    updatedAt: isoDate(row.updated_at),
  };
}
