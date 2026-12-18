import type { Request, Response } from 'express';
import { z } from 'zod';
import { idSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok } from '../../middleware/http.ts';
import { changeOutboundPlan } from './plan-changes.ts';
import { endPendingLine } from './line-closures.ts';
import {
  addPendingItem,
  assignPendingItem,
  listPendingItems,
  resolveActiveTripForPending,
  revokePendingItem,
} from './pending-items.ts';

const key = (req: Request) => z.uuid().parse(req.get('idempotency-key'));
async function pendingTripId(db: Database, req: Request, res: Response): Promise<{ orderId: string; tripId: string }> {
  const orderId = idSchema.parse(req.params.id);
  const raw = z.string().min(1).max(80).parse(req.params.tripId);
  const tripId =
    raw === 'active'
      ? await resolveActiveTripForPending(db, orderId, raw, actorFrom(res))
      : z.uuid().parse(raw);
  return { orderId, tripId };
}

export function outboundChangeController(db: Database) {
  return {
    planChange: async (req: Request, res: Response) =>
      ok(
        res,
        await changeOutboundPlan(db, idSchema.parse(req.params.id), req.body, key(req), actorFrom(res)),
      ),
    endPending: async (req: Request, res: Response) =>
      ok(
        res,
        await endPendingLine(
          db,
          idSchema.parse(req.params.id),
          z.string().min(1).max(80).parse(req.params.lineId),
          req.body,
          key(req),
          actorFrom(res),
        ),
      ),
    pendingList: async (req: Request, res: Response) => {
      z.strictObject({}).parse(req.query);
      const orderId = idSchema.parse(req.params.id);
      const raw = z.string().min(1).max(80).parse(req.params.tripId);
      const tripId =
        raw === 'active'
          ? await resolveActiveTripForPending(db, orderId, raw, actorFrom(res), { create: false })
          : z.uuid().parse(raw);
      if (!tripId) return ok(res, { items: [], totals: [] });
      ok(res, await listPendingItems(db, orderId, tripId));
    },
    pendingAdd: async (req: Request, res: Response) => {
      const { orderId, tripId } = await pendingTripId(db, req, res);
      ok(res, await addPendingItem(db, orderId, tripId, req.body, key(req), actorFrom(res)));
    },
    pendingAssign: async (req: Request, res: Response) =>
      ok(
        res,
        await assignPendingItem(
          db,
          idSchema.parse(req.params.id),
          z.uuid().parse(req.params.tripId),
          z.uuid().parse(req.params.itemId),
          req.body,
          key(req),
          actorFrom(res),
        ),
      ),
    pendingRevoke: async (req: Request, res: Response) =>
      ok(
        res,
        await revokePendingItem(
          db,
          idSchema.parse(req.params.id),
          z.uuid().parse(req.params.tripId),
          z.uuid().parse(req.params.itemId),
          req.body ?? {},
          key(req),
          actorFrom(res),
        ),
      ),
  };
}
