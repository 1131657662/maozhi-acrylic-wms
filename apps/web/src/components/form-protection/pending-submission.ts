/**
 * R01 未决提交持久化（新建入库单 / 新建出库计划）。
 *
 * 提交身份（幂等键）与请求正文保存在本机当前登录账号下，刷新或重新挂载后继续沿用：
 * - 正文未变：沿用原幂等键与原正文（原字节），服务端重放原结果，只生成一张待确认单；
 * - 正文已变：仍沿用原幂等键、发送新正文，由服务端按幂等冲突拒绝，避免悄悄生成第二张；
 * - 建单成功或用户明确放弃草稿后清除。
 *
 * 记录只保存在本机当前账号下，不上传服务端；与草稿同等敏感度。
 */
import { isOversizedJsonBody } from '../../api/request-precheck';

export const PENDING_VERSION = 1 as const;
export type PendingKind = 'inbound' | 'outbound-create';

export interface PendingSubmission {
  version: typeof PENDING_VERSION;
  key: string;
  body: string;
  updatedAt: number;
}

export interface PendingAttempt {
  key: string;
  body: string;
  /** 是否已写入本机存储；false 表示只保存在当前页面内存中，刷新后无法恢复。 */
  persisted: boolean;
  /** 是否沿用了已有的未决提交身份。 */
  reused: boolean;
  /** 沿用原身份时正文是否与记录不同（不同正文仍用原键，由服务端拒绝冲突）。 */
  changed: boolean;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** 本机存储在本次会话不可写时的页面内兜底（只保证当前页面内重试沿用原身份）。 */
const memory = new Map<string, PendingSubmission>();

export function pendingStorageKey(identity: string, kind: PendingKind): string {
  return `wms-form-pending:${encodeURIComponent(identity)}:v1:${kind}`;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function parsePending(raw: string | null): PendingSubmission | null {
  if (!raw) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    const record = data as Partial<PendingSubmission>;
    if (record.version !== PENDING_VERSION) return null;
    if (typeof record.key !== 'string' || !UUID_RE.test(record.key)) return null;
    if (typeof record.body !== 'string') return null;
    if (typeof record.updatedAt !== 'number' || !Number.isFinite(record.updatedAt)) return null;
    // 正文必须仍是可解析的 JSON，否则按损坏记录处理（丢弃后重新生成身份）。
    JSON.parse(record.body);
    return { version: PENDING_VERSION, key: record.key, body: record.body, updatedAt: record.updatedAt };
  } catch {
    return null;
  }
}

/** 递归按键排序的稳定序列化，仅用于判断两次正文是否语义相同；不用于发送。 */
export function stableStringifyValue(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return '[' + value.map(stableStringifyValue).join(',') + ']';
  const object = value as Record<string, unknown>;
  return (
    '{' +
    Object.keys(object)
      .sort()
      .filter((key) => object[key] !== undefined)
      .map((key) => JSON.stringify(key) + ':' + stableStringifyValue(object[key]))
      .join(',') +
    '}'
  );
}

function sameBody(left: string, right: string): boolean {
  try {
    return stableStringifyValue(JSON.parse(left)) === stableStringifyValue(JSON.parse(right));
  } catch {
    return left === right;
  }
}

export function readPending(kind: PendingKind, identity: string): PendingSubmission | null {
  const storageKey = pendingStorageKey(identity, kind);
  const storage = safeStorage();
  if (storage) {
    try {
      const raw = storage.getItem(storageKey);
      if (raw !== null) {
        const record = parsePending(raw);
        if (record) return record;
      }
    } catch {
      /* 本机存储不可读：回退到页面内内存记录 */
    }
  }
  return memory.get(storageKey) ?? null;
}

export function beginPending(kind: PendingKind, identity: string, body: string): PendingAttempt {
  const storageKey = pendingStorageKey(identity, kind);
  const storage = safeStorage();
  let persisted = Boolean(storage);
  let existing: PendingSubmission | null = null;
  if (storage) {
    try {
      const raw = storage.getItem(storageKey);
      if (raw !== null) {
        existing = parsePending(raw);
        // 损坏记录直接丢弃（不沿用其 key/正文）。
        if (!existing) storage.removeItem(storageKey);
      }
    } catch {
      persisted = false;
    }
  }
  if (!existing) existing = memory.get(storageKey) ?? null;
  if (existing) {
    memory.set(storageKey, existing);
    const same = sameBody(existing.body, body);
    // 同正文：返回原 key + 原记录正文（原字节，不重新序列化）；异正文：原 key + 当前正文，原记录保留。
    return { key: existing.key, body: same ? existing.body : body, persisted, reused: true, changed: !same };
  }
  const record: PendingSubmission = {
    version: PENDING_VERSION,
    key: crypto.randomUUID(),
    body,
    updatedAt: Date.now(),
  };
  memory.set(storageKey, record);
  if (persisted && storage) {
    try {
      storage.setItem(storageKey, JSON.stringify(record));
    } catch {
      persisted = false;
    }
  }
  return { key: record.key, body: record.body, persisted, reused: false, changed: false };
}

/**
 * R1-14/F16：新建入库/出库提交前先做请求层同一字节预检。
 * 超限时不生成、不持久化新幂等身份（不消耗 key），由 request() 抛出统一 413 预检错误；输入/草稿原样保留。
 */
export type PreparedCreateSubmission = { exceeded: true } | { exceeded: false; pending: PendingAttempt };

export function prepareCreateSubmission(
  kind: PendingKind,
  path: string,
  identity: string,
  body: string,
): PreparedCreateSubmission {
  if (isOversizedJsonBody('POST', path, body)) return { exceeded: true };
  return { exceeded: false, pending: beginPending(kind, identity, body) };
}

export function clearPending(kind: PendingKind, identity: string): void {
  const storageKey = pendingStorageKey(identity, kind);
  memory.delete(storageKey);
  const storage = safeStorage();
  if (!storage) return;
  try {
    storage.removeItem(storageKey);
  } catch {
    /* 忽略：本机存储不可写时内存记录已清除 */
  }
}
