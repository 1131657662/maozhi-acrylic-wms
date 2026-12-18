import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  idSchema,
  scanRecordInputSchema,
  scanBatchInputSchema,
  scanCandidateQuerySchema,
  scanCandidateCheckInputSchema,
  sessionSchema,
  orderReviewMarksQuerySchema,
  ownerReviewMarksQuerySchema,
  reviewMarkDecisionInputSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireChannel } from '../../middleware/http.ts';
import { AppError } from '../../shared/errors.ts';
import { addScanRecord } from './record.ts';
import { addScanBatch } from './batch.ts';
import { revokeScanRecord } from './revoke.ts';
import { scanCandidates, scanSummary } from './queries.ts';
import { scanCandidateCheck } from './check.ts';
import {
  closeReviewMark,
  listOrderReviewMarks,
  listOwnerReviewMarks,
} from '../scan/review-actions.ts';

// 批量候选校验是只读接口：与逐条 GET 一致，只要求登录 Web 渠道，不要求同源写校验。
const webRead: RequestHandler = (req, res, next) => {
  const session = sessionSchema.parse(res.locals.session);
  if (session.channel !== 'web') throw new AppError('CLIENT_NOT_ALLOWED', '此客户端不允许执行该操作', 403);
  if (req.headers.authorization) throw new AppError('ORIGIN_NOT_ALLOWED', 'Web 写操作需要同源会话', 403);
  next();
};

export function scanWorkbenchRouter(db: Database, origins: string[]) {
  const router = Router();
  const web = requireChannel('web', origins);
  router.get('/outbound/:id/scan-candidates', web, async (req, res) => {
    ok(res, await scanCandidates(db, idSchema.parse(req.params.id), scanCandidateQuerySchema.parse(req.query)));
  });
  router.post('/outbound/:id/scan-candidates/check', webRead, async (req, res) => {
    ok(
      res,
      await scanCandidateCheck(
        db,
        idSchema.parse(req.params.id),
        scanCandidateCheckInputSchema.parse(req.body),
      ),
    );
  });
  router.get('/outbound/:id/scan-summary', web, async (req, res) => {
    z.strictObject({}).parse(req.query);
    ok(res, await scanSummary(db, idSchema.parse(req.params.id)));
  });
  router.post('/outbound/:id/scan-records', web, async (req, res) => {
    ok(
      res,
      await addScanRecord(
        db,
        idSchema.parse(req.params.id),
        scanRecordInputSchema.parse(req.body),
        z.uuid().parse(req.get('idempotency-key')),
        actorFrom(res),
      ),
    );
  });
  router.post('/outbound/:id/scan-records/batch', web, async (req, res) => {
    ok(
      res,
      await addScanBatch(
        db,
        idSchema.parse(req.params.id),
        scanBatchInputSchema.parse(req.body),
        z.uuid().parse(req.get('idempotency-key')),
        actorFrom(res),
      ),
    );
  });
  router.delete('/outbound/:id/scan-records/:recordId', web, async (req, res) => {
    ok(
      res,
      await revokeScanRecord(
        db,
        idSchema.parse(req.params.id),
        z.uuid().parse(req.params.recordId),
        z.uuid().parse(req.get('idempotency-key')),
        actorFrom(res),
      ),
    );
  });
  // P24 待核对闭环：按单据/货主查看待核对标记，Web 登录态（operator/admin）手动 resolved/dismissed。
  router.get('/outbound/:id/review-marks', web, async (req, res) => {
    ok(
      res,
      await listOrderReviewMarks(
        db,
        idSchema.parse(req.params.id),
        orderReviewMarksQuerySchema.parse(req.query),
      ),
    );
  });
  router.post('/outbound/:id/review-marks/:markId/close', web, async (req, res) => {
    ok(
      res,
      await closeReviewMark(db, {
        orderId: idSchema.parse(req.params.id),
        markId: z.string().regex(/^\d+$/).max(20).parse(req.params.markId),
        decision: reviewMarkDecisionInputSchema.parse(req.body),
        actor: actorFrom(res),
      }),
    );
  });
  router.get('/catalog/review-marks', web, async (req, res) => {
    ok(res, await listOwnerReviewMarks(db, ownerReviewMarksQuerySchema.parse(req.query)));
  });
  return router;
}
