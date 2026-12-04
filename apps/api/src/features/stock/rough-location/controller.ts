import type { Request, Response } from 'express';
import { z } from 'zod';
import { updateRoughLocationSchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { actorFrom, ok } from '../../../middleware/http.ts';
import { roughLocationOptions, updateRoughLocation } from './service.ts';

export function roughLocationController(db: Database) {
  return {
    update: async (req: Request, res: Response) => {
      updateRoughLocationSchema.parse(req.body);
      ok(res, await updateRoughLocation(db, req.body, actorFrom(res)));
    },
    options: async (req: Request, res: Response) =>
      ok(res, await roughLocationOptions(db, z.string().min(1).max(80).parse(req.query.warehouseCode))),
  };
}
