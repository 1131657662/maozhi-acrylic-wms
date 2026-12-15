import { Router } from 'express';
import {
  reportKindSchema,
  reportQuerySchema,
  reportDetailsSchema,
  reportTurnoverQuerySchema,
  reportAgingQuerySchema,
  reportTurnoverSchema,
  reportAgingSchema,
  reportStockSummaryQuerySchema,
  reportStockSummarySchema,
  reportCountVarianceQuerySchema,
  reportCountVarianceSchema,
  reportDateRangeIssue,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ok, requireChannel } from '../../middleware/http.ts';
import { AppError } from '../../shared/errors.ts';
import { readReport } from './read.ts';
import { derivedReportReader } from './derived-read.ts';
import { stockSummaryReader } from './stock-summary.ts';
import { countVarianceReader } from './count-variance.ts';

function validDay(day: string | undefined): day is string {
  return (
    day !== undefined &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    new Date(day + 'T00:00:00Z').toISOString().slice(0, 10) === day
  );
}
/**
 * N16（P20）：日期倒置/超长在 schema 之前给出具体中文原因。
 * 中间件会把 zod custom issue 统一转成通用提示，因此由路由层抛 AppError 保留可读文案；
 * 未来日期仍由各 reader 的 REPORT_FUTURE 校验。
 */
function assertReportRange(query: Record<string, unknown>): void {
  const fromDay = typeof query.fromDay === 'string' ? query.fromDay : undefined;
  const toDay = typeof query.toDay === 'string' ? query.toDay : undefined;
  if (!validDay(fromDay) || !validDay(toDay)) return;
  const issue = reportDateRangeIssue(fromDay, toDay);
  if (issue) throw new AppError('REPORT_RANGE', issue, 422);
}

export function reportRouter(db: Database, origins: string[]): Router {
  const router = Router();
  router.use('/web/reports', requireChannel('web', origins));
  router.get('/web/reports/:kind', async (req, res) => {
    assertReportRange(req.query as Record<string, unknown>);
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
    ok(res, reportDetailsSchema.parse(data));
  });
  return router;
}
