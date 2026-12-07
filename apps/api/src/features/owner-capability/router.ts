import { Router, type Request } from 'express';
import { z } from 'zod';
import { ownerCapabilityEffectiveQuerySchema, ownerCapabilityQuerySchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireRole } from '../../middleware/http.ts';
import {
  effectiveOwnerCapability,
  ownerCapabilityHistory,
  ownerCapabilityOverview,
  readOwnerCapabilityVersion,
  saveOwnerCapability,
} from './service.ts';

const ownerCode = z.string().trim().min(1).max(80);
const versionId = z.uuid();
function codeFrom(req: Request): string {
  return ownerCode.parse((req.params as Record<string, string | undefined>).code);
}
function versionIdFrom(req: Request): string {
  return versionId.parse((req.params as Record<string, string | undefined>).versionId);
}

/** `/master/owners/:code/capability`：读=登录态，保存并生效=admin（P53-11）。 */
export function ownerCapabilityRouter(db: Database): Router {
  const router = Router({ mergeParams: true });
  const admin = requireRole('admin');
  router.get('/', async (req, res) => ok(res, await ownerCapabilityOverview(db, codeFrom(req))));
  router.get('/versions', async (req, res) => {
    const query = ownerCapabilityQuerySchema.parse(req.query);
    ok(res, await ownerCapabilityHistory(db, codeFrom(req), query.page, query.pageSize));
  });
  router.get('/versions/:versionId', async (req, res) =>
    ok(res, await readOwnerCapabilityVersion(db, codeFrom(req), versionIdFrom(req))),
  );
  router.get('/effective', async (req, res) => {
    const query = ownerCapabilityEffectiveQuerySchema.parse(req.query);
    ok(res, await effectiveOwnerCapability(db, codeFrom(req), { productId: query.productId ?? null }));
  });
  router.post('/versions', admin, async (req, res) =>
    ok(
      res,
      await saveOwnerCapability(db, {
        ownerCode: codeFrom(req),
        input: req.body,
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
  return router;
}
