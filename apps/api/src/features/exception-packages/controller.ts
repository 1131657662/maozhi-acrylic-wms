import type { Request, Response } from 'express';
import { z } from 'zod';
import { exceptionPackageQuerySchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok } from '../../middleware/http.ts';
import { createExceptionPackage, listExceptionPackages, voidExceptionPackage } from './service.ts';

const id = (req: Request) => z.uuid().parse(req.params.id);
const key = (req: Request) => z.uuid().parse(req.get('idempotency-key'));
export function exceptionPackageController(db: Database) {
  return {
    list: async (req: Request, res: Response) =>
      ok(res, await listExceptionPackages(db, exceptionPackageQuerySchema.parse(req.query))),
    create: async (req: Request, res: Response) =>
      ok(res, await createExceptionPackage(db, req.body, key(req), actorFrom(res))),
    void: async (req: Request, res: Response) =>
      ok(res, await voidExceptionPackage(db, id(req), req.body, key(req), actorFrom(res))),
  };
}
