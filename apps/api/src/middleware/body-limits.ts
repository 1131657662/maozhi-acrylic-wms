import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import {
  ACCOUNT_TEXT,
  BUCKET_COMMAND_GUARD,
  LARGE_BODY_BUSY_MESSAGE,
  isBucketCorrectionCommand,
  isLargeBucketCommandBody,
  jsonBodyLimitBytes,
  sessionSchema,
  shouldDeferJsonParsing,
} from '@wms/contracts';
import { AppError } from '../shared/errors.ts';

export interface LargeBodyGuardPolicy {
  thresholdBytes: number;
  maxConcurrentLarge: number;
  maxQueuedLarge: number;
  queueTimeoutMs: number;
  retryAfterSeconds: number;
}

export interface LargeBodyGateSnapshot {
  active: number;
  queued: number;
  peakActive: number;
  peakQueued: number;
  parsedLarge: number;
  parsedSmall: number;
  rejectedBusy: number;
  timedOut: number;
  cancelled: number;
  released: number;
  totalWaitMs: number;
  maxWaitMs: number;
  peakRssBytes: number;
  peakHeapUsedBytes: number;
}

interface PendingLarge {
  req: Request;
  res: Response;
  next: NextFunction;
  parse: RequestHandler;
  timer: NodeJS.Timeout;
  enqueuedAt: number;
  onClose: () => void;
}

/**
 * R1-ER-02 大体积 bucketCommand 的解析/持有并发闸门。
 * - 仅“声明字节超过阈值/未知长度”的 bucketCommand 进入闸门；小件重命令不排队，正常业务不受影响。
 * - 同一实例最多 maxConcurrentLarge 个在解析或持有已解析 body（槽位保持到响应 finish/close，覆盖业务处理期间内存）。
 * - 最多 maxQueuedLarge 个等待；队列已满或等待超时返回 429 RATE_LIMITED + Retry-After（发生在解析/业务写入前，明确未执行）。
 * - 未认证/渠道不符/非管理员更正请求在进入本闸门之前已由 requireAuth/渠道/角色守卫拒绝，不读取 body。
 */
export class LargeBodyGate {
  readonly policy: LargeBodyGuardPolicy;
  private active = 0;
  private pending: PendingLarge[] = [];
  private peakActive = 0;
  private peakQueued = 0;
  private parsedLarge = 0;
  private parsedSmall = 0;
  private rejectedBusy = 0;
  private timedOut = 0;
  private cancelled = 0;
  private released = 0;
  private totalWaitMs = 0;
  private maxWaitMs = 0;
  private peakRssBytes = 0;
  private peakHeapUsedBytes = 0;

  constructor(policy: Partial<LargeBodyGuardPolicy> = {}) {
    this.policy = {
      thresholdBytes: BUCKET_COMMAND_GUARD.largeBodyThresholdBytes,
      maxConcurrentLarge: BUCKET_COMMAND_GUARD.maxConcurrentLarge,
      maxQueuedLarge: BUCKET_COMMAND_GUARD.maxQueuedLarge,
      queueTimeoutMs: BUCKET_COMMAND_GUARD.queueTimeoutMs,
      retryAfterSeconds: BUCKET_COMMAND_GUARD.retryAfterSeconds,
      ...policy,
    };
    if (
      !Number.isInteger(this.policy.maxConcurrentLarge) ||
      this.policy.maxConcurrentLarge < 1 ||
      !Number.isInteger(this.policy.maxQueuedLarge) ||
      this.policy.maxQueuedLarge < 0
    )
      throw new Error('大请求并发闸门配置无效');
    this.sampleMemory();
  }

  snapshot(): LargeBodyGateSnapshot {
    return {
      active: this.active,
      queued: this.pending.length,
      peakActive: this.peakActive,
      peakQueued: this.peakQueued,
      parsedLarge: this.parsedLarge,
      parsedSmall: this.parsedSmall,
      rejectedBusy: this.rejectedBusy,
      timedOut: this.timedOut,
      cancelled: this.cancelled,
      released: this.released,
      totalWaitMs: this.totalWaitMs,
      maxWaitMs: this.maxWaitMs,
      peakRssBytes: this.peakRssBytes,
      peakHeapUsedBytes: this.peakHeapUsedBytes,
    };
  }

  /** 仅用于定向并发测试隔离；生产通过 createApp 每实例新建。 */
  resetStats(): void {
    this.peakActive = this.active;
    this.peakQueued = this.pending.length;
    this.parsedLarge = 0;
    this.parsedSmall = 0;
    this.rejectedBusy = 0;
    this.timedOut = 0;
    this.cancelled = 0;
    this.released = 0;
    this.totalWaitMs = 0;
    this.maxWaitMs = 0;
    this.sampleMemory();
  }

  run(req: Request, res: Response, next: NextFunction, parse: RequestHandler, large: boolean): void {
    if (!large) {
      this.parsedSmall += 1;
      parse(req, res, next);
      return;
    }
    if (this.active < this.policy.maxConcurrentLarge) {
      this.start({ req, res, next, parse, waitedMs: 0 });
      return;
    }
    if (this.pending.length >= this.policy.maxQueuedLarge) {
      this.rejectBusy(req, res, next);
      return;
    }
    const entry: PendingLarge = {
      req,
      res,
      next,
      parse,
      enqueuedAt: Date.now(),
      timer: setTimeout(() => undefined, 0),
      onClose: () => undefined,
    };
    entry.timer = setTimeout(() => {
      const index = this.pending.indexOf(entry);
      if (index < 0) return;
      this.pending.splice(index, 1);
      entry.res.off('close', entry.onClose);
      this.timedOut += 1;
      this.rejectBusy(entry.req, entry.res, entry.next);
    }, this.policy.queueTimeoutMs);
    entry.timer.unref?.();
    entry.onClose = () => {
      const index = this.pending.indexOf(entry);
      if (index < 0) return;
      this.pending.splice(index, 1);
      clearTimeout(entry.timer);
      this.cancelled += 1;
    };
    entry.res.once('close', entry.onClose);
    this.pending.push(entry);
    this.peakQueued = Math.max(this.peakQueued, this.pending.length);
    this.sampleMemory();
  }

  private start(entry: {
    req: Request;
    res: Response;
    next: NextFunction;
    parse: RequestHandler;
    waitedMs: number;
  }): void {
    this.active += 1;
    this.peakActive = Math.max(this.peakActive, this.active);
    if (entry.waitedMs > 0) {
      this.totalWaitMs += entry.waitedMs;
      this.maxWaitMs = Math.max(this.maxWaitMs, entry.waitedMs);
    }
    this.sampleMemory();
    const { req, res, next, parse } = entry;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      this.active -= 1;
      this.released += 1;
      this.sampleMemory();
      this.drain();
    };
    res.once('finish', release);
    res.once('close', release);
    let parseSettled = false;
    const afterParse: NextFunction = (error?: unknown) => {
      if (!parseSettled) {
        parseSettled = true;
        this.parsedLarge += 1;
        this.sampleMemory();
      }
      next(error);
    };
    try {
      parse(req, res, afterParse);
    } catch (error) {
      afterParse(error);
    }
  }

  private drain(): void {
    while (this.active < this.policy.maxConcurrentLarge && this.pending.length > 0) {
      const entry = this.pending.shift()!;
      clearTimeout(entry.timer);
      entry.res.off('close', entry.onClose);
      this.start({
        req: entry.req,
        res: entry.res,
        next: entry.next,
        parse: entry.parse,
        waitedMs: Date.now() - entry.enqueuedAt,
      });
    }
  }

  private rejectBusy(req: Request, res: Response, next: NextFunction): void {
    this.rejectedBusy += 1;
    if (res.headersSent || res.writableEnded || res.destroyed) return;
    // 解析前拒绝：后台丢弃未读请求体（不缓冲、不解析），避免客户端仍在上传时连接被 RST/阻塞响应。
    if (!req.complete) req.resume();
    res.set('Retry-After', String(this.policy.retryAfterSeconds));
    next(new AppError('RATE_LIMITED', LARGE_BODY_BUSY_MESSAGE, 429));
  }

  private sampleMemory(): void {
    const usage = process.memoryUsage();
    this.peakRssBytes = Math.max(this.peakRssBytes, usage.rss);
    this.peakHeapUsedBytes = Math.max(this.peakHeapUsedBytes, usage.heapUsed);
  }
}

/**
 * 在 businessRouter 的 requireAuth 之后挂载：
 * 只处理 bucketCommand 路径；先做 Web 同源渠道/管理员（更正）校验，再进入并发闸门与 192MiB JSON 解析。
 * 匿名请求在 requireAuth 已 401 拒绝；非 Web/错源/非管理员 403 均发生在读取/解析 body 之前。
 */
export function createBucketCommandBodyMiddleware(origins: string[], gate: LargeBodyGate): RequestHandler {
  const json = express.json({
    limit: jsonBodyLimitBytes('POST', '/api/v1/outbound/00000000-0000-4000-8000-000000000000/confirm'),
  });
  return (req, res, next) => {
    const method = req.method;
    let path = req.path;
    if (!path || path === '/') path = req.originalUrl.split('?')[0] ?? '/';
    // 只拦截 bucketCommand 类路径（在 app 全局中间件已跳过其 JSON 解析）。
    if (!shouldDeferJsonParsing(method, path)) {
      next();
      return;
    }
    // requireAuth 已在 businessRouter 前置执行并写入 res.locals.session。
    const session = sessionSchema.parse(res.locals.session);
    if (session.channel !== 'web') throw new AppError('CLIENT_NOT_ALLOWED', '此客户端不允许执行该操作', 403);
    if (!origins.includes(req.get('origin') ?? '') || req.headers.authorization)
      throw new AppError('ORIGIN_NOT_ALLOWED', 'Web 写操作需要同源会话', 403);
    if (isBucketCorrectionCommand(method, path) && session.role !== 'admin')
      throw new AppError('ROLE_NOT_ALLOWED', ACCOUNT_TEXT.roleDenied, 403);
    const large = isLargeBucketCommandBody(
      req.get('content-length'),
      req.get('transfer-encoding'),
      gate.policy.thresholdBytes,
    );
    gate.run(req, res, next, json, large);
  };
}
