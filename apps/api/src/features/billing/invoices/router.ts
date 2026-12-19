import { Router } from 'express';
import { billingInvoiceCorrectSchema, billingInvoiceConfirmSchema, billingListQuerySchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../../middleware/http.ts';
import { billingReadyFor, idempotencyKey, uuidOrThrow } from '../guards.ts';
import { confirmInvoices } from './confirm.ts';
import { correctInvoice } from './correct.ts';
import { getInvoiceDetail, getPublicPreview, listInvoices } from './read.ts';
import { exportInvoiceExcel } from '../excel/export.ts';

export function invoiceRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const web = requireChannel('web', origins);
  const admin = requireRole('admin');
  router.get('/invoices', web, async (req, res) => {
    await billingReadyFor(db);
    const query = billingListQuerySchema.parse(req.query);
    ok(res, await db.readSnapshot((tx) => listInvoices(tx, query)));
  });
  router.post('/invoices/confirm', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const input = billingInvoiceConfirmSchema.parse(req.body);
    ok(res, await confirmInvoices(db, input, idempotencyKey(req), actorFrom(res)));
  });
  router.get('/invoices/:id/preview', web, async (req, res) => {
    await billingReadyFor(db);
    ok(res, await db.readSnapshot((tx) => getPublicPreview(tx, uuidOrThrow(req.params.id))));
  });
  router.get('/invoices/:id/export.xlsx', web, async (req, res) => {
    await billingReadyFor(db);
    const id = uuidOrThrow(req.params.id);
    const output = await exportInvoiceExcel(db, id, actorFrom(res));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${output.fileName}"`);
    res.setHeader('Content-Length', String(output.buffer.length));
    res.status(200).send(output.buffer);
  });
  router.get('/invoices/:id', web, async (req, res) => {
    await billingReadyFor(db);
    ok(res, await db.readSnapshot((tx) => getInvoiceDetail(tx, uuidOrThrow(req.params.id))));
  });
  router.post('/invoices/:id/correct', web, admin, async (req, res) => {
    await billingReadyFor(db);
    const id = uuidOrThrow(req.params.id);
    const input = billingInvoiceCorrectSchema.parse(req.body);
    ok(res, await correctInvoice(db, id, input, idempotencyKey(req), actorFrom(res)));
  });
  return router;
}
