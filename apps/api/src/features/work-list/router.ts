import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  idSchema,
  sessionSchema,
  workListAddItemInputSchema,
  workListReadQuerySchema,
  workListRemoveQuerySchema,
  workListReplaceInputSchema,
  workListSessionInputSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok } from '../../middleware/http.ts';
import { AppError } from '../../shared/errors.ts';
import { readWorkList } from './store.ts';
import {
  addWorkItem,
  createWorkSession,
  removeWorkItem,
  replaceWorkItem,
  saveWorkList,
} from './commands.ts';

/**
 * 三端共用写入口：web/pda/miniapp 都能提交作业项。
 * Web 会话沿用同源写校验（防 CSRF）；PDA/小程序用 Bearer 令牌，不要求 Origin。
 */
function endpointChannel(origins: string[]): RequestHandler {
  return (req, res, next) => {
    const session = sessionSchema.parse(res.locals.session);
    if (
      session.channel === 'web' &&
      ((!['GET', 'HEAD'].includes(req.method) && !origins.includes(req.get('origin') ?? '')) ||
        req.headers.authorization)
    )
      throw new AppError('ORIGIN_NOT_ALLOWED', 'Web 写操作需要同源会话', 403);
    next();
  };
}
function idempotencyKey(req: { get(name: string): string | undefined }): string {
  return z.uuid().parse(req.get('idempotency-key'));
}

export function workListRouter(db: Database, origins: string[]) {
  const router = Router();
  const endpoint = endpointChannel(origins);
  router.get('/outbound/:id/work-list', endpoint, async (req, res) => {
    const query = workListReadQuerySchema.parse(req.query);
    const orderId = idSchema.parse(req.params.id);
    ok(
      res,
      await db.readSnapshot((tx) => readWorkList(tx, orderId, query.sessionId)),
    );
  });
  router.get('/outbound/:id/work-sessions/:sessionId', endpoint, async (req, res) => {
    const orderId = idSchema.parse(req.params.id);
    const sessionId = z.uuid().parse(req.params.sessionId);
    ok(res, await db.readSnapshot((tx) => readWorkList(tx, orderId, sessionId)));
  });
  router.post('/outbound/:id/work-sessions', endpoint, async (req, res) => {
    ok(
      res,
      await createWorkSession(
        db,
        idSchema.parse(req.params.id),
        workListSessionInputSchema.parse(req.body ?? {}),
        idempotencyKey(req),
        actorFrom(res),
      ),
    );
  });
  router.post('/outbound/:id/work-sessions/:sessionId/items', endpoint, async (req, res) => {
    const { expectedTripId, expectedTripVehicleNo, ...item } = workListAddItemInputSchema.parse(req.body);
    ok(
      res,
      await addWorkItem(
        db,
        idSchema.parse(req.params.id),
        z.uuid().parse(req.params.sessionId),
        item,
        idempotencyKey(req),
        actorFrom(res),
        { expectedTripId, expectedTripVehicleNo },
      ),
    );
  });
  router.delete('/outbound/:id/work-sessions/:sessionId/items/:itemId', endpoint, async (req, res) => {
    const query = workListRemoveQuerySchema.parse(req.query);
    ok(
      res,
      await removeWorkItem(
        db,
        idSchema.parse(req.params.id),
        z.uuid().parse(req.params.sessionId),
        z.uuid().parse(req.params.itemId),
        query.reason?.trim() ? query.reason.trim() : null,
        idempotencyKey(req),
        actorFrom(res),
        { expectedTripId: query.expectedTripId, expectedTripVehicleNo: query.expectedTripVehicleNo },
      ),
    );
  });
  router.post('/outbound/:id/work-sessions/:sessionId/items/:itemId/replace', endpoint, async (req, res) => {
    const input = workListReplaceInputSchema.parse(req.body);
    ok(
      res,
      await replaceWorkItem(
        db,
        idSchema.parse(req.params.id),
        z.uuid().parse(req.params.sessionId),
        z.uuid().parse(req.params.itemId),
        input.reason,
        input.item,
        idempotencyKey(req),
        actorFrom(res),
        { expectedTripId: input.expectedTripId, expectedTripVehicleNo: input.expectedTripVehicleNo },
      ),
    );
  });
  router.post('/outbound/:id/work-sessions/:sessionId/save', endpoint, async (req, res) => {
    ok(
      res,
      await saveWorkList(
        db,
        idSchema.parse(req.params.id),
        z.uuid().parse(req.params.sessionId),
        req.body,
        idempotencyKey(req),
        actorFrom(res),
      ),
    );
  });
  return router;
}
