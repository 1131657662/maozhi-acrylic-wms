import { randomUUID } from 'node:crypto';
import {
  createMasterOptionSchema,
  masterOptionListQuerySchema,
  masterOptionProductColumns,
  masterOptionSchema,
  masterOptionTypeLabels,
  replaceMasterOptionSchema,
  updateMasterOptionSchema,
  type MasterOption,
  type MasterOptionType,
} from '@wms/contracts';
import type { Database, Row } from '../../../db/mysql.ts';
import { masterConfigReady } from '../../../db/schema-support.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { MASTER_OPTIONS_NOT_READY_MESSAGE } from '@wms/contracts';

/** 旧库（未应用 058）字典接口统一 409，不 500、不做隐式迁移。 */
export async function requireMasterConfigReady(db: Database): Promise<void> {
  if (!(await masterConfigReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', MASTER_OPTIONS_NOT_READY_MESSAGE, 409);
}

export function optionKey(type: string, name: string): string {
  return `${type}\u0000${name}`;
}

/** 库内 DATETIME(3) 是 UTC 文本，转成 ISO 供前端格式化；已是 ISO 时原样返回。 */
export function dbIso(value: unknown): string {
  const text = String(value ?? '');
  return text.includes('T') ? text : `${text.replace(' ', 'T')}Z`;
}

export function optionRow(row: Row, usageCount: number): MasterOption {
  return masterOptionSchema.parse({
    id: row.id,
    type: row.type,
    name: row.name,
    displayOrder: Number(row.display_order),
    active: Number(row.active) === 1,
    memo: row.memo ?? null,
    usageCount,
    updatedAt: dbIso(row.updated_at),
  });
}

/** 使用次数 = 未删除商品对应字段等于该名称的数量（sku-spec 条码目录规格不算商品）。 */
export async function optionUsageCounts(
  db: Database,
  types: readonly MasterOptionType[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const type of types) {
    const column = masterOptionProductColumns[type];
    const rows = await db.all(
      `SELECT ${column} AS value, COUNT(*) AS n FROM master_products
       WHERE source_del_flag=0 AND source_kind<>'sku-spec' AND ${column} IS NOT NULL AND ${column}<>''
       GROUP BY ${column}`,
    );
    for (const row of rows) counts.set(optionKey(type, String(row.value)), Number(row.n));
  }
  return counts;
}

async function readOption(db: Database, id: string): Promise<MasterOption> {
  const row = await db.get('SELECT * FROM master_options WHERE id=?', [id]);
  if (!row) throw new AppError('MASTER_OPTION_NOT_FOUND', '字典项不存在', 404);
  const usage = (await optionUsageCounts(db, [String(row.type) as MasterOptionType])).get(
    optionKey(String(row.type), String(row.name)),
  );
  return optionRow(row, usage ?? 0);
}

export async function listMasterOptions(db: Database, input: unknown): Promise<{ items: MasterOption[]; total: number }> {
  await requireMasterConfigReady(db);
  const query = masterOptionListQuerySchema.parse(input);
  return db.readSnapshot(async (tx) => {
    const clauses = ['1=1'];
    const values: string[] = [];
    if (query.type) {
      clauses.push('type=?');
      values.push(query.type);
    }
    if (query.status !== 'all') clauses.push(`active=${query.status === 'active' ? 1 : 0}`);
    if (query.keyword) {
      clauses.push("name LIKE ? ESCAPE '!'");
      values.push(`%${query.keyword.replace(/[!%_]/g, '!$&')}%`);
    }
    const rows = await tx.all(
      `SELECT * FROM master_options WHERE ${clauses.join(' AND ')} ORDER BY type,display_order,name`,
      values,
    );
    const types = query.type ? [query.type] : (Object.keys(masterOptionProductColumns) as MasterOptionType[]);
    const usage = await optionUsageCounts(tx, types);
    return {
      items: rows.map((row) => optionRow(row, usage.get(optionKey(String(row.type), String(row.name))) ?? 0)),
      total: rows.length,
    };
  });
}

function optionExists(name: string, active: boolean): AppError {
  return new AppError(
    'MASTER_OPTION_EXISTS',
    active ? `同类型下已存在字典项「${name}」` : `同类型下已存在停用字典项「${name}」，请先启用`,
    422,
  );
}

function masterOptionWriteError(error: unknown): never {
  if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY')
    throw new AppError('MASTER_OPTION_EXISTS', '同类型下该名称已存在', 422);
  throw error;
}

async function nextDisplayOrder(db: Database, type: MasterOptionType): Promise<number> {
  const row = await db.get('SELECT COALESCE(MAX(display_order),0) AS n FROM master_options WHERE type=?', [type]);
  return Number(row?.n ?? 0) + 10;
}

export async function createMasterOption(db: Database, input: unknown, actor: Actor): Promise<MasterOption> {
  await requireMasterConfigReady(db);
  const data = createMasterOptionSchema.parse(input);
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx.get('SELECT id,active FROM master_options WHERE type=? AND name=?', [data.type, data.name]);
      if (existing) throw optionExists(data.name, Number(existing.active) === 1);
      const id = randomUUID();
      await tx.run(
        `INSERT INTO master_options(id,type,name,display_order,active,memo,created_at,updated_at)
         VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [
          id,
          data.type,
          data.name,
          data.displayOrder ?? (await nextDisplayOrder(tx, data.type)),
          Number(data.active ?? true),
          data.memo ?? null,
        ],
      );
      const after = await readOption(tx, id);
      await audit(tx, actor, {
        action: 'master.option.create',
        targetId: `${data.type}:${data.name}`,
        before: null,
        after,
      });
      return after;
    });
  } catch (error) {
    return masterOptionWriteError(error);
  }
}

/**
 * 修改字典项（PATCH 部分字段；PUT 需名称）。
 * 被商品引用的字典项不能改名（否则历史快照与字典项静默分叉），只能停用；停用不重写商品值。
 */
export async function updateMasterOption(
  db: Database,
  id: string,
  input: unknown,
  actor: Actor,
  mode: 'patch' | 'put' = 'patch',
): Promise<MasterOption> {
  await requireMasterConfigReady(db);
  const data = (mode === 'put' ? replaceMasterOptionSchema : updateMasterOptionSchema).parse(input);
  try {
    return await db.transaction(async (tx) => {
      const row = await tx.get('SELECT * FROM master_options WHERE id=? FOR UPDATE', [id]);
      if (!row) throw new AppError('MASTER_OPTION_NOT_FOUND', '字典项不存在', 404);
      const type = String(row.type) as MasterOptionType;
      const before = await readOption(tx, id);
      const name = data.name ?? before.name;
      if (name !== before.name) {
        if (before.usageCount > 0)
          throw new AppError(
            'MASTER_OPTION_IN_USE',
            `「${before.name}」已被 ${before.usageCount} 个商品引用，只能停用，不能改名`,
            422,
            { usageCount: before.usageCount },
          );
        const duplicate = await tx.get('SELECT id,active FROM master_options WHERE type=? AND name=? AND id<>?', [
          type,
          name,
          id,
        ]);
        if (duplicate) throw optionExists(name, Number(duplicate.active) === 1);
      }
      await tx.run('UPDATE master_options SET name=?,display_order=?,active=?,memo=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?', [
        name,
        data.displayOrder ?? before.displayOrder,
        Number(data.active ?? before.active),
        data.memo === undefined ? before.memo : data.memo,
        id,
      ]);
      const after = await readOption(tx, id);
      await audit(tx, actor, {
        action: 'master.option.update',
        targetId: `${type}:${before.name}`,
        before,
        after,
      });
      return after;
    });
  } catch (error) {
    return masterOptionWriteError(error);
  }
}

/**
 * 商品保存校验（P11-9）：新值/变更值必须是同类型启用字典项；未变动的历史自由文本豁免。
 * 旧库（未应用 058）不做字典校验（前端降级自由文本并提示），不得伪造成功。
 */
export async function assertProductOptionValues(
  db: Database,
  input: { unit?: unknown; packageType?: unknown; packageColor?: unknown; strapColor?: unknown },
  previous: Row | null = null,
): Promise<void> {
  const checks: Array<[MasterOptionType, unknown, string | null]> = [
    ['unit', input.unit, previous?.unit == null ? null : String(previous.unit)],
    ['package_type', input.packageType, previous?.package_type == null ? null : String(previous.package_type)],
    ['package_color', input.packageColor, previous?.package_color == null ? null : String(previous.package_color)],
    ['strap_color', input.strapColor, previous?.strap_color == null ? null : String(previous.strap_color)],
  ];
  const pending = checks.filter(
    ([, value, before]) => typeof value === 'string' && value !== '' && value !== before,
  );
  if (!pending.length) return;
  if (!(await masterConfigReady(db))) return;
  for (const [type, value] of pending) {
    const row = await db.get('SELECT active FROM master_options WHERE type=? AND name=?', [type, String(value)]);
    if (!row || Number(row.active) !== 1)
      throw new AppError(
        'MASTER_OPTION_INVALID',
        `「${masterOptionTypeLabels[type]}」的「${String(value)}」不在启用字典中，请先在业务配置中维护`,
        422,
        { type, value: String(value) },
      );
  }
}
