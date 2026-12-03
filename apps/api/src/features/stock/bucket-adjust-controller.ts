import { z } from 'zod';
import type { Request, Response } from 'express';
import { bucketAdjustmentSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok } from '../../middleware/http.ts';
import { adjustBucket } from './bucket-adjust.ts';

export function bucketAdjustmentController(db: Database) {
  return async (req: Request, res: Response): Promise<void> => {
    ok(
      res,
      await adjustBucket(
        db,
        bucketAdjustmentSchema.parse(req.body),
        z.uuid().parse(req.get('idempotency-key')),
        actorFrom(res),
      ),
    );
  };
}
