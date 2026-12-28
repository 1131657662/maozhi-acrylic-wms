import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express';
import type { Database } from '../db/mysql.ts';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import { BUCKET_COMMAND_GUARD, payloadTooLargeMessage, ACCOUNT_TEXT, sessionSchema } from '@wms/contracts';
import { AppError } from '../shared/errors.ts';
import { authenticate } from '../features/auth/service.ts';
import type { Actor } from '../shared/audit.ts';
import { logger } from '../shared/logger.ts';
import { validationMessage } from './validation-message.ts';
import { identifyAuditActor } from '../features/audit/context.ts';
import { TransactionOutcomeUnknown } from '../db/transaction-outcome.ts';

export const trace: RequestHandler = (req, res, next) => {
  res.locals.traceId = randomUUID();
  res.set('X-Request-Id', String(res.locals.traceId));
  const start = Date.now();
  const path = req.path;
  res.on('finish', () =>
    logger.info(
      {
        traceId: res.locals.traceId,
        method: req.method,
        path,
        status: res.statusCode,
        ms: Date.now() - start,
      },
      'request',
    ),
  );
  next();
};

export function tokenFrom(req: Request): string {
  const cookie: unknown = req.cookies?.wms_session;
  return req.headers.authorization?.replace(/^Bearer /, '') ?? (typeof cookie === 'string' ? cookie : '');
}

export function requireAuth(db: Database): RequestHandler {
  return async (req, res, next) => {
    res.locals.session = await authenticate(db, tokenFrom(req));
    identifyAuditActor({ ...sessionSchema.parse(res.locals.session), traceId: String(res.locals.traceId) });
    next();
  };
}

// 基础多用户（041）：角色取自当前会话（每次请求按 owner.role 实时计算，改角色立即生效）。
export function requireRole(role: 'admin' | 'operator'): RequestHandler {
  return (_req, res, next) => {
    if (sessionSchema.parse(res.locals.session).role !== role)
      throw new AppError('ROLE_NOT_ALLOWED', ACCOUNT_TEXT.roleDenied, 403);
    next();
  };
}

export function requireChannel(channel: 'web' | 'pda' | 'miniapp', origins: string[]): RequestHandler {
  return (req, res, next) => {
    const session = sessionSchema.parse(res.locals.session);
    if (session.channel !== channel) throw new AppError('CLIENT_NOT_ALLOWED', '此客户端不允许执行该操作', 403);
    if (
      channel === 'web' &&
      ((!['GET', 'HEAD'].includes(req.method) && !origins.includes(req.get('origin') ?? '')) ||
        req.headers.authorization)
    )
      throw new AppError('ORIGIN_NOT_ALLOWED', 'Web 写操作需要同源会话', 403);
    next();
  };
}

/**
 * P13-WX 最小只读渠道扩展：仅用于指定 GET（库存桶、入库单读取）。
 * Web 会话保持 Cookie 同源语义（拒绝 Authorization 头）；miniapp 只接受自身 Bearer 会话；
 * pda 与其他渠道仍 403，绝不用于任何写/确认/调整接口。
 */
export function requireWebOrMiniapp(origins: string[]): RequestHandler {
  return (req, res, next) => {
    const session = sessionSchema.parse(res.locals.session);
    if (session.channel === 'miniapp') {
      next();
      return;
    }
    if (session.channel !== 'web') throw new AppError('CLIENT_NOT_ALLOWED', '此客户端不允许执行该操作', 403);
    if (
      (!['GET', 'HEAD'].includes(req.method) && !origins.includes(req.get('origin') ?? '')) ||
      req.headers.authorization
    )
      throw new AppError('ORIGIN_NOT_ALLOWED', 'Web 写操作需要同源会话', 403);
    next();
  };
}

export function actorFrom(res: Response): Actor {
  return { ...sessionSchema.parse(res.locals.session), traceId: String(res.locals.traceId) };
}

export function ok(res: Response, data: unknown, message = '成功'): void {
  res.json({ code: 'OK', message, data, traceId: res.locals.traceId });
}

/**
 * F25/F26 后端安全文案边界：错误信封保留稳定 code/data/status，但任何会返回给客户端展示的
 * message 都不得包含迁移编号、幂等/请求头术语、数据库设置名、内部路径、UUID、堆栈/异常原文。
 * Web 端按 code 生成正式业务文案；这里保证 API message 本身也是安全业务中文（原 message 仅内部使用）。
 */
const UNSAFE_MESSAGE_PATTERN =
  /幂等|Idempotency-Key|log_bin_trust|迁移\s*\d+|原请求|\/api\/|\/stocktakes\/|\/outbound\/|SQL|stack|TypeError|undefined|回滚|事务|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

function dataText(data: unknown, key: string): string {
  if (typeof data !== 'object' || data === null || !(key in data)) return '';
  const value = (data as Record<string, unknown>)[key];
  return value == null ? '' : String(value).trim();
}

export function publicErrorMessage(code: string, message: string, data?: unknown): string {
  const number = dataText(data, 'number');
  switch (code) {
    case 'TRANSACTION_OUTCOME_UNKNOWN':
      return '处理结果待核实，请先查看单据状态和操作记录，确认后再处理';
    case 'SCHEMA_NOT_MIGRATED':
      return '该功能暂未就绪，系统还需完成升级后才能使用，请联系管理员处理';
    case 'MASTER_IMPORT_NOT_READY':
      return '该功能暂未就绪，系统还需完成升级后才能使用，请联系管理员处理';
    case 'RESTORE_TRIGGER_PREREQUISITE':
      return '恢复环境尚未准备就绪，请联系系统维护人员检查恢复设置';
    case 'WAREHOUSE_STOCKTAKE_PAUSED':
      return `该仓库正在全仓盘点${number ? `（${number}）` : ''}，暂停确认、调整、撤销与更正。本次操作未执行。`;
    case 'CYCLE_COUNT_CELL_PAUSED':
      return `部分库存正在循环盘点${number ? `（${number}）` : ''}，暂停本次操作。本次操作未执行。`;
    case 'CYCLE_COUNT_ACTIVE_EXISTS':
      return `该仓库已有进行中的循环盘点${number ? `（${number}）` : ''}，本次操作未执行。请先完成或作废该盘点。`;
    case 'CYCLE_COUNT_WAREHOUSE_PAUSED':
      return `该仓库正在全仓盘点${number ? `（${number}）` : ''}，不能新建循环盘点；请先完成或作废。`;
    case 'PERIOD_CLOSED': {
      const period = dataText(data, 'period');
      return `所属月份${period ? ` ${period} ` : ''}已关账，本次操作未执行。确需补记，请联系管理员核实处理。`;
    }
    case 'IDEMPOTENCY_CONFLICT':
      return '同一操作已提交过不同内容，本次操作未执行，请先核对相关记录后再处理';
    case 'BILLING_IDEMPOTENCY_REQUIRED':
      return '本次提交缺少必要的请求信息，请刷新页面后重新提交';
    case 'CYCLE_COUNT_CHANGE_MISMATCH':
    case 'STOCKTAKE_CHANGE_MISMATCH':
      return '差异行数已变化，本次操作未执行，请刷新后核对';
    default:
      break;
  }
  if (!message || UNSAFE_MESSAGE_PATTERN.test(message)) {
    if (code === 'NOT_FOUND') return '未找到对应记录，请核对后重试';
    if (code === 'ROLE_NOT_ALLOWED' || code === 'ACCOUNT_DISABLED' || code === 'PRINT_JOB_FORBIDDEN' ||
      code === 'ORIGIN_NOT_ALLOWED' || code === 'CLIENT_NOT_ALLOWED')
      return '当前账号或访问方式没有此操作权限，本次操作未执行。如需此权限，请联系管理员。';
    if (code === 'UNAUTHORIZED' || code === 'SESSION_NOT_FOUND') return '登录已过期，请重新登录。已填写内容会保留。';
    return '本次操作未执行，请核对相关内容后重试';
  }
  return message;
}

/**
 * R43-F1：解析前拒绝（401/403/429/413 等）时，如果请求体尚未读完，直接结束响应可能让仍在发送完整
 * 大 body 的客户端收到 ECONNRESET。这里在“不缓冲、不解析”的前提下流式丢弃未读字节，读完后响应；
 * 客户端停止发送超过 idleMs 或总丢弃超过 maxDrainMs 时也响应（避免慢连接/只发前缀者长期占用）。
 */
function respondAfterUnreadBodyDrained(req: Request, res: Response, respond: () => void): void {
  if (res.headersSent || res.writableEnded || res.destroyed) return;
  const declared = req.headers['content-length'];
  const hasBody =
    req.headers['transfer-encoding'] != null || (declared != null && Number(declared) > 0);
  if (!hasBody || req.readableEnded || req.destroyed) {
    respond();
    return;
  }
  let settled = false;
  let idleTimer: NodeJS.Timeout | undefined;
  const finish = () => {
    if (settled) return;
    settled = true;
    if (idleTimer) clearTimeout(idleTimer);
    clearTimeout(maxTimer);
    req.off('data', onData);
    req.off('end', finish);
    req.off('error', finish);
    req.off('aborted', finish);
    respond();
  };
  const armIdle = () => {
    if (settled) return;
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(finish, BUCKET_COMMAND_GUARD.rejectionBodyIdleMs);
    idleTimer.unref?.();
  };
  const onData = () => {
    // 关键：不累积、不拼接、不解析，仅丢弃并延迟响应到请求体结束/空闲/上限。
    armIdle();
  };
  const maxTimer = setTimeout(finish, BUCKET_COMMAND_GUARD.rejectionBodyMaxDrainMs);
  maxTimer.unref?.();
  req.on('data', onData);
  req.once('end', finish);
  req.once('error', finish);
  req.once('aborted', finish);
  armIdle();
  req.resume();
}

export const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  const known = error instanceof AppError;
  const invalid = error instanceof ZodError || (error instanceof SyntaxError && 'body' in error);
  const tooLarge = typeof error === 'object' && error !== null && 'type' in error && error.type === 'entity.too.large';
  const catalogUpload = _req.path.endsWith('/catalog/uploads');
  const status = known ? error.status : tooLarge ? 413 : invalid ? 422 : 500;
  if (known && error.code === 'ACCOUNT_LOCKED') res.set('Retry-After', String(error.data?.retryAfterSeconds));
  if (status === 500) logger.error({ event: 'request_failed', traceId: res.locals.traceId,
    code: error instanceof TransactionOutcomeUnknown ? error.code : 'INTERNAL_ERROR' }, '请求未完成');
  const code = error instanceof TransactionOutcomeUnknown ? error.code : known
    ? error.code
    : tooLarge
      ? catalogUpload
        ? 'CATALOG_FILE_TOO_LARGE'
        : 'PAYLOAD_TOO_LARGE'
      : invalid
        ? 'VALIDATION_ERROR'
        : 'INTERNAL_ERROR';
  const message = error instanceof TransactionOutcomeUnknown
    ? publicErrorMessage(code, error.message)
    : known
      ? publicErrorMessage(code, error.message, error.data)
      : tooLarge
        ? catalogUpload
          ? '文件不能超过 5 MiB'
          : payloadTooLargeMessage()
        : invalid
      ? '提交内容或格式不正确'
          : '处理结果待确认，请先查看相关单据和操作记录，核实前请勿重复提交';
  const body = {
    code,
    message,
    data: known
      ? error.data
      : error instanceof ZodError
        ? {
          fields: error.issues.map((issue) => ({ path: issue.path, message: validationMessage(issue) })),
          }
        : null,
    traceId: res.locals.traceId,
  };
  respondAfterUnreadBodyDrained(_req, res, () => {
    if (res.headersSent || res.writableEnded || res.destroyed) return;
    res.status(status).json(body);
  });
};
