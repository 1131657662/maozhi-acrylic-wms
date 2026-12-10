import { Router } from 'express';
import {
  reportKindSchema,
  reportQuerySchema,
  reportDetailsSchema,
  reportMonthlySchema,
  reportTurnoverQuerySchema,
  reportAgingQuerySchema,
  reportTurnoverSchema,
  reportAgingSchema,
  reportStockSummaryQuerySchema,
  reportStockSummarySchema,
  reportCountVarianceQuerySchema,
  reportCountVarianceSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ok, requireChannel } from '../../middleware/http.ts';
import { readReport } from './read.ts';
import { derivedReportReader } from './derived-read.ts';
import { stockSummaryReader } from './stock-summary.ts';
import { countVarianceReader } from './count-variance.ts';

export function reportRouter(db: Database, origins: string[]): Router {
  const router = Router();
  router.use('/web/reports', requireChannel('web', origins));
  router.get('/web/reports/:kind', async (req, res) => {
    const kind = reportKindSchema.parse('report-' + String(req.params.kind));
    if (kind === 'report-turnover') {
      const data = await db.readSnapshot(derivedReportReader(kind, reportTurnoverQuerySchema.parse(req.query)));
      ok(res, reportTurnoverSchema.parse(data));
      return;
    }
    if (kind === 'report-aging') {
      const data = await db.readSnapshot(derivedReportReader(kind, reportAgingQuerySchema.parse(req.query)));
      ok(res, reportAgingSchema.parse(data));
      return;
    }
    if (kind === 'report-stock-summary') {
      const data = await db.readSnapshot(
        stockSummaryReader(reportStockSummaryQuerySchema.parse(req.query)),
      );
      ok(res, reportStockSummarySchema.parse(data));
      return;
    }
    if (kind === 'report-count-variance') {
      const data = await db.readSnapshot(countVarianceReader(reportCountVarianceQuerySchema.parse(req.query)));
      ok(res, reportCountVarianceSchema.parse(data));
      return;
    }
    const data = await readReport(db, kind, reportQuerySchema.parse(req.query));
    ok(res, (kind === 'report-details' ? reportDetailsSchema : reportMonthlySchema).parse(data));
  });
  return router;
}
