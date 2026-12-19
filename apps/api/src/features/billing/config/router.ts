import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../../middleware/http.ts';
import { billingReadyFor, idempotencyKey, uuidOrThrow } from '../guards.ts';
import { idempotentTx } from '../command.ts';
import { getChangeLog, getSettingsAggregate } from './settings-read.ts';
import { putOwnerSettings, putWarehouseMonthRule } from './settings-commands.ts';
import {
  createAgreement, createPriceVersion, createSurchargeItem,
  updateAgreement, updatePriceVersion, updateSurchargeItem,
} from './catalog-commands.ts';
import { listAgreements, listPriceVersions, listSurchargeItems } from './read.ts';
import {
  billingFeeTypeSchema, billingOwnerSettingsPutSchema, billingPackageAgreementCreateSchema,
  billingPriceVersionCreateSchema, billingSurchargeItemCreateSchema,
} from '@wms/contracts';

const optionalCode = z.string().trim().max(80).optional();
export function configRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const web = requireChannel('web', origins);
  const admin = requireRole('admin');
  router.use('/settings', web);
  router.get('/settings', async (req, res) => {
    await billingReadyFor(db);
    const query = z.strictObject({ ownerCode: optionalCode, fromMonth: optionalCode, toMonth: optionalCode }).parse(req.query);
    ok(res, await db.readSnapshot((tx) => getSettingsAggregate(tx, query.ownerCode, query)));
  });
  router.put('/settings/owners/:ownerCode', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const ownerCode = String(req.params.ownerCode);
    const input = billingOwnerSettingsPutSchema.parse(req.body);
    const key = req.get('idempotency-key');
    const actor = actorFrom(res);
    const result = key
      ? await idempotentTx(db, 'billing.settings.update', idempotencyKey(req), { ownerCode, ...input }, actor,
        (tx) => putOwnerSettings(tx, ownerCode, input, actor), [ownerCode])
      : await putOwnerSettings(db, ownerCode, input, actor);
    ok(res, result);
  });
  router.put('/settings/owners/:ownerCode/warehouses/:warehouseCode/months/:month', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const params = { ownerCode: String(req.params.ownerCode), warehouseCode: String(req.params.warehouseCode), month: String(req.params.month) };
    const input = z.object({ revision: z.number().int().nonnegative() }).passthrough().parse(req.body);
    const key = req.get('idempotency-key');
    const actor = actorFrom(res);
    const result = key
      ? await idempotentTx(db, 'billing.warehouse_month_rule.set', idempotencyKey(req), { ...params, ...input }, actor,
        (tx) => putWarehouseMonthRule(tx, params, input, actor), [params.ownerCode])
      : await putWarehouseMonthRule(db, params, input, actor);
    ok(res, result);
  });

  router.get('/price-versions', web, async (req, res) => {
    await billingReadyFor(db);
    const query = z.strictObject({ ownerCode: optionalCode, warehouseCode: optionalCode, feeType: billingFeeTypeSchema.optional() }).parse(req.query);
    ok(res, await db.readSnapshot((tx) => listPriceVersions(tx, query)));
  });
  router.post('/price-versions', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const input = billingPriceVersionCreateSchema.parse(req.body);
    const actor = actorFrom(res);
    const result = await idempotentTx(db, 'billing.price_version.create', idempotencyKey(req), input, actor,
      (tx) => createPriceVersion(tx, input, actor), [input.ownerCode]);
    ok(res, result);
  });
  router.put('/price-versions/:id', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const id = uuidOrThrow(req.params.id);
    const result = await updatePriceVersion(db, id, req.body, actorFrom(res));
    ok(res, result);
  });

  router.get('/package-agreements', web, async (req, res) => {
    await billingReadyFor(db);
    const query = z.strictObject({ ownerCode: optionalCode, warehouseCode: optionalCode }).parse(req.query);
    ok(res, await db.readSnapshot((tx) => listAgreements(tx, query)));
  });
  router.post('/package-agreements', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const input = billingPackageAgreementCreateSchema.parse(req.body);
    const actor = actorFrom(res);
    const result = await idempotentTx(db, 'billing.package_agreement.create', idempotencyKey(req), input, actor,
      (tx) => createAgreement(tx, input, actor), [input.ownerCode]);
    ok(res, result);
  });
  router.put('/package-agreements/:id', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const id = uuidOrThrow(req.params.id);
    const result = await updateAgreement(db, id, req.body, actorFrom(res));
    ok(res, result);
  });

  router.get('/surcharge-items', web, async (req, res) => {
    await billingReadyFor(db);
    const query = z.strictObject({ ownerCode: optionalCode }).parse(req.query);
    ok(res, await db.readSnapshot((tx) => listSurchargeItems(tx, query)));
  });
  router.post('/surcharge-items', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const input = billingSurchargeItemCreateSchema.parse(req.body);
    const actor = actorFrom(res);
    const result = await idempotentTx(db, 'billing.surcharge_item.create', idempotencyKey(req), input, actor,
      (tx) => createSurchargeItem(tx, input, actor), [input.ownerCode]);
    ok(res, result);
  });
  router.put('/surcharge-items/:id', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const id = uuidOrThrow(req.params.id);
    const result = await updateSurchargeItem(db, id, req.body, actorFrom(res));
    ok(res, result);
  });
  router.get('/change-log', web, async (req, res) => {
    await billingReadyFor(db);
    const query = z.strictObject({
      ownerCode: optionalCode,
      page: z.coerce.number().int().min(1).max(10000).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(req.query);
    ok(res, await db.readSnapshot((tx) => getChangeLog(tx, query)));
  });
  return router;
}
