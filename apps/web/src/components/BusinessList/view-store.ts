import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';
import { z } from 'zod';
import { columnStateSchema, type ColumnStates } from './column-settings';

/**
 * P10：保存视图与「显式默认视图」两套本地存储。
 * - 保存视图 key/结构/上限保持不变（不改 schemaVersion，不把 isDefault 塞进每个视图）；
 * - 默认视图用独立 key 只存 `{ name }`，每用户/每页最多一个；
 * - 本地存储不可用（隐私模式/配额）时不崩溃，只保留会话内内存态。
 */

export const LIST_VIEW_LIMIT = 20;

const viewSchema = z
  .strictObject({
    schemaVersion: z.literal(WEB_LIST_VIEW_SCHEMA_VERSION),
    name: z.string().trim().min(1).max(40),
    params: z.record(z.string(), z.string()),
    columns: columnStateSchema,
    unit: z.string().max(32).optional(),
  })
  .refine((view) => !('traceId' in view.params));
const viewsSchema = z.array(viewSchema).max(LIST_VIEW_LIMIT);
const defaultViewSchema = z.strictObject({ name: z.string().trim().min(1).max(40) });

export type ListView = z.infer<typeof viewSchema>;

/** 存储不可写时的会话内默认（key → 默认视图名）；不跨刷新、不进持久化。 */
const sessionDefaults = new Map<string, string>();

export function viewsStorageKey(kind: string, identity: string): string {
  return `b6b-list-views:${encodeURIComponent(identity)}:${kind}:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
}

/** P10 默认视图 key：与保存视图 key 分离，值只有视图名。 */
export function defaultViewStorageKey(kind: string, identity: string): string {
  return `b6b-list-default-view:${encodeURIComponent(identity)}:${kind}:v${WEB_LIST_VIEW_SCHEMA_VERSION}`;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
function remove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* Storage can be disabled independently of the authenticated API. */
  }
}

/** 失效视图结构自愈：非法 JSON/schema 删除该 key 并按无视图处理。 */
export function readViews(kind: string, identity: string): ListView[] {
  const key = viewsStorageKey(kind, identity);
  const raw = read(key);
  if (raw === null) return [];
  try {
    return viewsSchema.parse(JSON.parse(raw));
  } catch {
    remove(key);
    return [];
  }
}

export function writeViews(kind: string, identity: string, views: ListView[]): boolean {
  return write(viewsStorageKey(kind, identity), JSON.stringify(views.slice(-LIST_VIEW_LIMIT)));
}

/**
 * 读默认视图名；非法 JSON/schema 报告 corrupt（由入口判定后统一自愈，避免渲染期重复清理）。
 */
export function readDefaultViewName(kind: string, identity: string): { name: string | null; corrupt: boolean } {
  const key = defaultViewStorageKey(kind, identity);
  const raw = read(key);
  if (raw === null) {
    // 存储不可写（配额/隐私模式）时保留「会话内默认」：同一 SPA 会话再次进入仍生效，刷新后不再有默认。
    return { name: sessionDefaults.get(key) ?? null, corrupt: false };
  }
  try {
    return { name: defaultViewSchema.parse(JSON.parse(raw)).name, corrupt: false };
  } catch {
    return { name: null, corrupt: true };
  }
}

export function writeDefaultViewName(kind: string, identity: string, name: string): boolean {
  const key = defaultViewStorageKey(kind, identity);
  const persisted = write(key, JSON.stringify({ name }));
  // 写失败不半写：视图列表不动，默认只落会话内存（A18：内存态可继续设默认/取消 + 中文失败提示）。
  if (persisted) sessionDefaults.delete(key);
  else sessionDefaults.set(key, name);
  return persisted;
}

export function clearDefaultViewName(kind: string, identity: string): void {
  const key = defaultViewStorageKey(kind, identity);
  sessionDefaults.delete(key);
  remove(key);
}

export type { ColumnStates };
