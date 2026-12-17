import { AUDIT_CATEGORIES } from '@wms/contracts';

/** P22 操作记录：快速条件提交时保留的高级条件、分类与对象参数，保证 AND 组合不丢。 */
export const AUDIT_PRESERVED_KEYS = ['channel', 'result', 'dangerous', 'actor', 'category', 'target'] as const;

export interface AuditQuickValues {
  from: string;
  to: string;
  action?: string;
  keyword?: string;
}

export function isAuditCategory(value: string | undefined): boolean {
  return value !== undefined && (AUDIT_CATEGORIES as readonly string[]).includes(value);
}

/** 契约上限：操作人 trim 后最多 200 字符；空或超限按非法值丢弃。 */
export function sanitizeAuditActor(value: string | undefined): string {
  if (value === undefined) return '';
  const trimmed = value.trim();
  return trimmed && trimmed.length <= 200 ? trimmed : '';
}

/**
 * P22：URL/旧视图回填后的审计条件校验。非法 category、空或超限 actor 不发送给服务端；
 * 其余条件保持原样（由既有契约校验处理）。
 */
export function sanitizeAuditParams<T extends Record<string, string>>(params: T): T {
  const next: Record<string, string> = { ...params };
  if ('category' in next && !isAuditCategory(next.category)) delete next.category;
  if ('actor' in next) {
    const actor = sanitizeAuditActor(next.actor);
    if (actor) next.actor = actor;
    else delete next.actor;
  }
  return next as T;
}

export function mergeAuditQuickParams(params: Record<string, string>, quick: AuditQuickValues): Record<string, string> {
  const source = sanitizeAuditParams(params);
  const result: Record<string, string> = {};
  for (const key of AUDIT_PRESERVED_KEYS) if (source[key]) result[key] = source[key]!;
  result.from = quick.from;
  result.to = quick.to;
  if (quick.action) result.action = quick.action;
  if (quick.keyword?.trim()) result.keyword = quick.keyword.trim();
  return result;
}
