import { Router } from 'express';
import { batchPreviewCommandSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ok, requireChannel, requireRole } from '../../middleware/http.ts';
import { AppError } from '../../shared/errors.ts';
import { webListController } from './controller.ts';
import { executeBatchPreview } from './batch-preview.ts';
import {
  reportDateRangeIssue,
  stockJournalReportQuerySchema,
  stockJournalReportSchema,
} from '@wms/contracts';
import { journalReportReader } from './journal.ts';

function validDay(day: string | undefined): day is string {
  return (
    day !== undefined &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    new Date(day + 'T00:00:00Z').toISOString().slice(0, 10) === day
  );
}
/**
 * N16（P20，t25）：流水 fromDay/toDay 倒置/超长在 schema 之前给出具体中文原因。
 * 中间件会把 zod custom issue 统一转成通用提示，因此由路由层抛 AppError；未来/asOf 仍由 reader 校验。
 */
function assertReportRange(query: Record<string, unknown>): void {
  const fromDay = typeof query.fromDay === 'string' ? query.fromDay : undefined;
  const toDay = typeof query.toDay === 'string' ? query.toDay : undefined;
  if (!validDay(fromDay) || !validDay(toDay)) return;
  const issue = reportDateRangeIssue(fromDay, toDay);
  if (issue) throw new AppError('REPORT_RANGE', issue, 422);
}

export function webListRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const controller = webListController(db);
  router.use('/web/lists', requireChannel('web', origins));
  router.get('/web/lists/inbound', controller.inbound);
  router.get('/web/lists/outbound', controller.outbound);
  router.get('/web/lists/stock', controller.stock);
  // P19：客户图只读数据（单货主、全量分组、字段权限裁剪）；不生成图片、不写库存/审计。
  router.get('/web/stock/customer-image', requireChannel('web', origins), controller.stockImage);
  router.get('/web/lists/:kind/statuses', controller.statuses);
  // P9：库存流水报表读模型（复用 stock_journal；只读、无新表/迁移/写链）。
  router.get('/web/stock/journal', requireChannel('web', origins), async (req, res) => {
    assertReportRange(req.query as Record<string, unknown>);
    const data = await db.readSnapshot(journalReportReader(stockJournalReportQuerySchema.parse(req.query)));
    ok(res, stockJournalReportSchema.parse(data));
  });
  // P8-L：批量撤销前一次只读预览，与批量撤销同一 web + admin 边界；不写库存/审计。
  router.post(
    '/web/lifecycle/batch-preview',
    requireChannel('web', origins),
    requireRole('admin'),
    async (req, res) => {
      const input = batchPreviewCommandSchema.parse(req.body);
      ok(res, await db.readSnapshot((tx) => executeBatchPreview(tx, input)));
    },
  );
  return router;
}
