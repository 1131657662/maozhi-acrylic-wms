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

/**
 * R1-ER-02 大请求保护：仅 bucketCommand 类延迟到认证/渠道/角色校验之后解析（保持 192MiB 上限不变）；
 * 声明字节数超过阈值的 bucketCommand 进入并发闸门：同一进程至多 1 个在解析/持有，最多排队 1 个，
 * 队列已满或等待超时明确 429 RATE_LIMITED（未执行、可稍后重试）。未知长度（chunked/无 Content-Length）
 * 按潜在大请求纳入闸门，不能用分块传输绕过。
 */
export const BUCKET_COMMAND_GUARD = {
  largeBodyThresholdBytes: 64 * 1024,
  maxConcurrentLarge: 1,
  maxQueuedLarge: 1,
  queueTimeoutMs: 10_000,
  retryAfterSeconds: 2,
  /**
   * R43-F1：认证/授权/闸门在解析前拒绝时，对未读请求体做有界流式丢弃后再响应，
   * 期间不缓冲、不解析 JSON。客户端仍在持续发送时最多丢弃 maxDrainMs；停止发送超过 idleMs 即响应。
   */
  rejectionBodyIdleMs: 250,
  rejectionBodyMaxDrainMs: 5_000,
} as const;
export const LARGE_BODY_BUSY_MESSAGE =
  '当前正在处理其他大体积提交，本次提交未执行，请稍后重试。';

/** bucketCommand（确认/发货、入库/出库数量更正）解析必须延迟到业务路由认证与渠道校验之后。 */
export function shouldDeferJsonParsing(method: string, path: string): boolean {
  return jsonBodyLimitClass(method, path) === 'bucketCommand';
}

/** 仅数量更正（入库/出库）在解析前额外要求管理员角色；确认/发货对已登录 Web 仓管员/管理员开放。 */
export function isBucketCorrectionCommand(method: string, path: string): boolean {
  if (method.toUpperCase() !== 'POST' || jsonBodyLimitClass(method, path) !== 'bucketCommand') return false;
  return /^\/(?:inbound|outbound)\/[^/]+\/corrections$/.test(normalizedPath(path));
}

/** 声明长度缺失（chunked）或超过阈值均按大请求处理；长度解析失败也 fail-safe 纳入闸门。 */
export function isLargeBucketCommandBody(
  contentLength: string | undefined,
  transferEncoding?: string | undefined,
  thresholdBytes: number = BUCKET_COMMAND_GUARD.largeBodyThresholdBytes,
): boolean {
  if (transferEncoding) return true;
  if (contentLength == null || contentLength === '') return true;
  const declared = Number(contentLength);
  if (!Number.isFinite(declared) || declared < 0) return true;
  return declared > thresholdBytes;
}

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
