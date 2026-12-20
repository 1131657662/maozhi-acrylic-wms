/**
 * R1-14/15 请求体上限单一事实源（Web 预检与 API JSON 解析共用）。
 * 仅按“方法 + 路径”的显式白名单归类；未知/未列路由一律 normal，绝不全局放大。
 * bucketCommand 192MiB 是覆盖 50 行 × 10,000 个完整实际库存身份桶的契约字段保守上界
 * （143,755,751B）并留余量的端点运输上限，不是业务数量上限。
 */
export const JSON_BODY_BYTES = {
  normal: 10 * 1024,
  plan: 8 * 1024 * 1024,
  inboundCreate: 8 * 1024 * 1024,
  bucketCommand: 192 * 1024 * 1024,
  workList: 1 * 1024 * 1024,
  bulk: 256 * 1024,
  exports: 6 * 1024 * 1024,
  stockPeek: 256 * 1024,
} as const;
export type JsonBodyLimitClass = keyof typeof JSON_BODY_BYTES;

/** 413 统一业务文案（不再提示不存在的“分批提交”）；预检与服务器同句。 */
export const PAYLOAD_TOO_LARGE_MESSAGE =
  '本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。';

function normalizedPath(path: string): string {
  let result = path.split('?')[0] ?? '';
  if (result === '/api/v1') result = '/';
  else if (result.startsWith('/api/v1/')) result = result.slice('/api/v1'.length);
  result = result.replace(/\/+$/, '');
  return result || '/';
}

const ID = '[^/]+';
const WORK_SESSIONS = `^/outbound/${ID}/work-sessions$`;
const WORK_ITEM = `^/outbound/${ID}/work-sessions/${ID}/items$`;
const WORK_REPLACE = `^/outbound/${ID}/work-sessions/${ID}/items/${ID}/replace$`;
const WORK_SAVE = `^/outbound/${ID}/work-sessions/${ID}/save$`;
const OUTBOUND_LINE = `^/outbound/${ID}$`;
const OUTBOUND_PLAN = `^/outbound/${ID}/plan$`;
const OUTBOUND_CONFIRM = `^/outbound/${ID}/confirm$`;
const OUTBOUND_SHIPMENTS = `^/outbound/${ID}/shipments$`;
const OUTBOUND_CORRECTIONS = `^/outbound/${ID}/corrections$`;
const INBOUND_CORRECTIONS = `^/inbound/${ID}/corrections$`;

function matches(pattern: string, path: string): boolean {
  return new RegExp(pattern).test(path);
}

/** 端点 → 上限类：方法不匹配或未列路径一律 normal（未知路由绝不自动放大）。 */
export function jsonBodyLimitClass(method: string, path: string): JsonBodyLimitClass {
  const verb = method.toUpperCase();
  const target = normalizedPath(path);
  if (verb === 'POST') {
    if (target === '/inbound') return 'inboundCreate';
    if (target === '/outbound') return 'plan';
    if (
      matches(OUTBOUND_PLAN, target) ||
      matches(`^/outbound/${ID}/plan-changes$`, target)
    )
      return 'plan';
    if (matches(OUTBOUND_CONFIRM, target) || matches(OUTBOUND_SHIPMENTS, target)) return 'bucketCommand';
    if (matches(INBOUND_CORRECTIONS, target) || matches(OUTBOUND_CORRECTIONS, target)) return 'bucketCommand';
    if (
      matches(WORK_SESSIONS, target) ||
      matches(WORK_ITEM, target) ||
      matches(WORK_REPLACE, target) ||
      matches(WORK_SAVE, target)
    )
      return 'workList';
    if (matches(`^/outbound/${ID}/scan-records/batch$`, target)) return 'bulk';
    if (
      ['/master/options/legacy/preview', '/master/options/legacy/apply'].includes(target) ||
      ['/master-data/options/legacy/preview', '/master-data/options/legacy/apply'].includes(target)
    )
      return 'bulk';
    if (target === '/web/exports') return 'exports';
    if (target === '/stock/peek') return 'stockPeek';
    return 'normal';
  }
  if (verb === 'PATCH') {
    if (matches(OUTBOUND_LINE, target) || matches(OUTBOUND_PLAN, target)) return 'plan';
  }
  return 'normal';
}

export function jsonBodyLimitBytes(method: string, path: string): number {
  return JSON_BODY_BYTES[jsonBodyLimitClass(method, path)];
}

/** 413/preflight 属于“明确未提交”；文案统一，拿不到可靠实际/上限数字时不猜、不显示技术字段。 */
export function payloadTooLargeMessage(
  _limitClass?: JsonBodyLimitClass,
  _actualBytes?: number,
  _limitBytes?: number,
): string {
  return PAYLOAD_TOO_LARGE_MESSAGE;
}
