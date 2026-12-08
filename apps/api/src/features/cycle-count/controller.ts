import type { Request, Response } from 'express';
import { z } from 'zod';
import { cycleCountLineKeyQuerySchema, cycleCountQuerySchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok } from '../../middleware/http.ts';
import { createCycleCount } from './create.ts';
import { cycleCountDue } from './due.ts';
import { postCycleCount } from './post.ts';
import { cycleCountPreview } from './preview.ts';
import { cycleCountLineByKey, cycleCountLines, getCycleCount, listCycleCounts } from './read-model.ts';
import { saveCycleBucketReading, saveCycleReading } from './readings.ts';
import { voidCycleCount } from './void.ts';

const id = (req: Request) => z.uuid().parse(req.params.id);
const key = (req: Request) => z.uuid().parse(req.get('idempotency-key'));
export function cycleCountController(db: Database) {
  return {
    list: async (req: Request, res: Response) =>
      ok(res, await db.readSnapshot((tx) => listCycleCounts(tx, cycleCountQuerySchema.parse(req.query)))),
    due: async (_req: Request, res: Response) => ok(res, await cycleCountDue(db)),
    detail: async (req: Request, res: Response) => ok(res, await db.readSnapshot((tx) => getCycleCount(tx, id(req)))),
    lines: async (req: Request, res: Response) =>
      ok(
        res,
        await db.readSnapshot((tx) => cycleCountLines(tx, id(req), cycleCountQuerySchema.parse(req.query))),
      ),
    lineByKey: async (req: Request, res: Response) =>
      ok(
        res,
        await db.readSnapshot((tx) =>
          cycleCountLineByKey(tx, id(req), cycleCountLineKeyQuerySchema.parse(req.query)),
        ),
      ),
    preview: async (req: Request, res: Response) =>
      ok(res, await db.readSnapshot((tx) => cycleCountPreview(tx, id(req)))),
    create: async (req: Request, res: Response) =>
      ok(res, await createCycleCount(db, req.body, key(req), actorFrom(res))),
    saveReading: async (req: Request, res: Response) =>
      ok(res, await saveCycleReading(db, { id: id(req), input: req.body, key: key(req), actor: actorFrom(res) })),
    saveBucketReading: async (req: Request, res: Response) =>
      ok(res, await saveCycleBucketReading(db, { id: id(req), input: req.body, key: key(req), actor: actorFrom(res) })),
    post: async (req: Request, res: Response) =>
      ok(res, await postCycleCount(db, { id: id(req), input: req.body, key: key(req), actor: actorFrom(res) })),
    void: async (req: Request, res: Response) =>
      ok(res, await voidCycleCount(db, { id: id(req), input: req.body, key: key(req), actor: actorFrom(res) })),
  };
}
