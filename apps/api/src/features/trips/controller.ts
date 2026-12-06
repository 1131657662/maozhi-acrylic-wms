import type { Request, Response } from 'express';
import { z } from 'zod';
import { idSchema, TRIP_SUMMARY_MAX_IDS, tripSummaryQuerySchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok } from '../../middleware/http.ts';
import { AppError } from '../../shared/errors.ts';
import { tripDetail, tripList, tripSummaries, tripVehicleChanges } from './read.ts';
import { cancelTrip, changeTripVehicle, saveTrip, startTrip } from './service.ts';
import { createTripDateCorrection, readTripDateCorrections } from './date-corrections.ts';

function tripCommand(req: Request, res: Response) {
  return {
    orderId: idSchema.parse(req.params.id),
    tripId: z.uuid().parse(req.params.tripId),
    input: req.body,
    key: z.uuid().parse(req.get('idempotency-key')),
    actor: actorFrom(res),
  };
}

export function tripController(db: Database) {
  return {
    list: async (req: Request, res: Response) => {
      z.strictObject({}).parse(req.query);
      ok(res, await tripList(db, idSchema.parse(req.params.id)));
    },
    detail: async (req: Request, res: Response) => {
      z.strictObject({}).parse(req.query);
      ok(
        res,
        await tripDetail(
          db,
          idSchema.parse(req.params.id),
          z.uuid().parse(req.params.tripId),
        ),
      );
    },
    start: async (req: Request, res: Response) =>
      ok(
        res,
        await startTrip(
          db,
          idSchema.parse(req.params.id),
          req.body,
          z.uuid().parse(req.get('idempotency-key')),
          actorFrom(res),
        ),
      ),
    save: async (req: Request, res: Response) => {
      const command = tripCommand(req, res);
      ok(res, await saveTrip(db, command.orderId, command.tripId, command.input, command.key, command.actor));
    },
    cancel: async (req: Request, res: Response) => {
      const command = tripCommand(req, res);
      ok(res, await cancelTrip(db, command.orderId, command.tripId, command.input, command.key, command.actor));
    },
    vehicle: async (req: Request, res: Response) => {
      const command = tripCommand(req, res);
      ok(
        res,
        await changeTripVehicle(db, command.orderId, command.tripId, command.input, command.key, command.actor),
      );
    },
    vehicleChanges: async (req: Request, res: Response) => {
      z.strictObject({}).parse(req.query);
      ok(res, await tripVehicleChanges(db, idSchema.parse(req.params.id)));
    },
    summary: async (req: Request, res: Response) => {
      const parsed = tripSummaryQuerySchema.safeParse(req.query);
      if (!parsed.success) throw new AppError('TRIP_SUMMARY_IDS_REQUIRED', 'ids 不能为空', 422);
      const ids = [...new Set(parsed.data.ids.split(',').map((id) => id.trim()).filter(Boolean))];
      if (!ids.length) throw new AppError('TRIP_SUMMARY_IDS_REQUIRED', 'ids 不能为空', 422);
      if (ids.length > TRIP_SUMMARY_MAX_IDS)
        throw new AppError('TRIP_SUMMARY_IDS_TOO_MANY', `一次最多查询 ${TRIP_SUMMARY_MAX_IDS} 个单据`, 422);
      ok(res, await tripSummaries(db, ids.map((id) => idSchema.parse(id))));
    },
    dateCorrections: async (req: Request, res: Response) => {
      z.strictObject({}).parse(req.query);
      ok(
        res,
        await readTripDateCorrections(
          db,
          idSchema.parse(req.params.id),
          z.uuid().parse(req.params.tripId),
        ),
      );
    },
    dateCorrection: async (req: Request, res: Response) => {
      const command = tripCommand(req, res);
      ok(
        res,
        await createTripDateCorrection(db, {
          orderId: command.orderId,
          tripId: command.tripId,
          input: command.input,
          key: command.key,
          actor: command.actor,
        }),
      );
    },
  };
}
