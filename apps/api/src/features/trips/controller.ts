import type { Request, Response } from 'express';
import { z } from 'zod';
import { idSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok } from '../../middleware/http.ts';
import { tripDetail, tripList, tripVehicleChanges } from './read.ts';
import { cancelTrip, changeTripVehicle, saveTrip, startTrip } from './service.ts';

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
  };
}
