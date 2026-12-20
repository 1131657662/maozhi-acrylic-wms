import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../../middleware/http.ts';
import { billingReadyFor, idempotencyKey, ownerRow, uuidOrThrow, warehouseRow } from '../guards.ts';
import { idempotentTx } from '../command.ts';
import {
  billingBaselineConfirmSchema, billingBaselineCreateSchema,
  billingBaselineReplaceSchema, billingBaselineUpdateSchema,
} from '@wms/contracts';
import {
  confirmOpeningBaseline, createOpeningBaseline, replaceOpeningBaseline, updateOpeningBaseline,
} from './commands.ts';
import { draftBaselineReference, getOpeningBaseline, listOpeningBaselines } from './read.ts';

export function baselineRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const web = requireChannel('web', origins);
  const admin = requireRole('admin');
  router.get('/opening-baselines', web, async (req, res) => {
    await billingReadyFor(db);
    const query = z.strictObject({ ownerCode: z.string().trim().max(80).optional(), warehouseCode: z.string().trim().max(80).optional() }).parse(req.query);
    ok(res, await db.readSnapshot((tx) => listOpeningBaselines(tx, query)));
  });
  router.get('/opening-baselines/reference', web, async (req, res) => {
    await billingReadyFor(db);
    const query = z.strictObject({
      ownerCode: z.string().trim().min(1).max(80), warehouseCode: z.string().trim().min(1).max(80),
      effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }).parse(req.query);
    await ownerRow(db, query.ownerCode, false);
    await warehouseRow(db, query.warehouseCode, false);
    ok(res, await db.readSnapshot((tx) => draftBaselineReference(tx, query.ownerCode, query.warehouseCode, query.effectiveFrom ?? null)));
  });
  router.get('/opening-baselines/:id', web, async (req, res) => {
    await billingReadyFor(db);
    ok(res, await db.readSnapshot((tx) => getOpeningBaseline(tx, uuidOrThrow(req.params.id))));
  });
  router.post('/opening-baselines', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const input = billingBaselineCreateSchema.parse(req.body);
    const actor = actorFrom(res);
    ok(res, await idempotentTx(db, 'billing.opening_baseline.create', idempotencyKey(req), input, actor,
      (tx) => createOpeningBaseline(tx, input, actor), [input.ownerCode]));
  });
  router.put('/opening-baselines/:id', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const id = uuidOrThrow(req.params.id), input = billingBaselineUpdateSchema.parse(req.body), actor = actorFrom(res);
    const key = req.get('idempotency-key');
    const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_opening_baselines WHERE id=?', [id]);
    ok(res, key
      ? await idempotentTx(db, 'billing.opening_baseline.update', idempotencyKey(req), { id, ...input }, actor,
        (tx) => updateOpeningBaseline(tx, id, input, actor), [ownerHint ? String(ownerHint.ownerCode) : undefined])
      : await updateOpeningBaseline(db, id, input, actor));
  });
  router.post('/opening-baselines/:id/confirm', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const id = uuidOrThrow(req.params.id), input = billingBaselineConfirmSchema.parse(req.body), actor = actorFrom(res);
    const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_opening_baselines WHERE id=?', [id]);
    ok(res, await idempotentTx(db, 'billing.opening_baseline.confirm', idempotencyKey(req), { id, ...input }, actor,
      (tx) => confirmOpeningBaseline(tx, id, input, actor), [ownerHint ? String(ownerHint.ownerCode) : undefined]));
  });
  router.post('/opening-baselines/:id/replace', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const id = uuidOrThrow(req.params.id), input = billingBaselineReplaceSchema.parse(req.body), actor = actorFrom(res);
    const ownerHint = await db.get('SELECT owner_code AS ownerCode FROM billing_opening_baselines WHERE id=?', [id]);
    ok(res, await idempotentTx(db, 'billing.opening_baseline.replace', idempotencyKey(req), { id, ...input }, actor,
      (tx) => replaceOpeningBaseline(tx, id, input, actor), [ownerHint ? String(ownerHint.ownerCode) : undefined]));
  });
  return router;
}
