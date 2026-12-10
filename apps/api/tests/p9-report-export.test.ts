import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  listFields,
  reportStockSummarySchema,
  stockJournalReportSchema,
  type ExportRequest,
} from '@wms/contracts';
import { reportFixture } from './report-fixture.ts';
import { workbook } from './export-fixture.ts';
import { actor } from './fixture.ts';

/** P9 新 kind 的任务标题映射随 Web 子批扩展，这里直接读任务状态而不经过旧 job schema。 */
async function waitJob(f: Awaited<ReturnType<typeof reportFixture>>, id: string) {
  for (let index = 0; index < 1000; index++) {
    const job = await f.service.get(id);
    if (job.state !== 'running' && !(await f.service.current())) return job;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('export timeout');
}

test('P9 导出复用 viewToken：收发存汇总与库存流水按同快照导出', async () => {
  const f = await reportFixture();
  try {
    const summaryQuery = {
      source: 'erp-product',
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      product: 'RPT-P',
      groupBy: 'product',
      pageSize: '200',
    };
    const summary = reportStockSummarySchema.parse(
      (
        await f.api
          .get('/api/v1/web/reports/stock-summary')
          .query(summaryQuery)
          .set('Cookie', f.cookie)
          .expect(200)
      ).body.data,
    );
    const summaryRequest: ExportRequest = {
      requestId: randomUUID(),
      kind: 'report-stock-summary',
      scope: 'all',
      query: summaryQuery,
      columns: listFields['report-stock-summary'].map((field) => field.key),
      viewToken: summary.viewToken,
      selected: [],
    };
    const summaryJob = await f.service.create(summaryRequest, actor);
    const summaryReady = await waitJob(f, summaryJob.id);
    assert.equal(summaryReady.state, 'ready', summaryReady.error ?? '');
    assert.match(summaryReady.reportFilename ?? '', /收发存汇总/);
    const summaryBook = (await workbook(f, summaryJob.id)).book;
    const summarySheet = summaryBook.getWorksheet('导出记录')!;
    assert.equal(summarySheet.getCell(3, 1).value, listFields['report-stock-summary'][0]!.label);
    assert.ok(summaryBook.getWorksheet('收发存对账'));

    const journalQuery = {
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      product: 'RPT-P',
      pageSize: '200',
    };
    const journal = stockJournalReportSchema.parse(
      (
        await f.api
          .get('/api/v1/web/stock/journal')
          .query(journalQuery)
          .set('Cookie', f.cookie)
          .expect(200)
      ).body.data,
    );
    const journalRequest: ExportRequest = {
      requestId: randomUUID(),
      kind: 'stock-journal',
      scope: 'all',
      query: journalQuery,
      columns: listFields['stock-journal'].map((field) => field.key),
      viewToken: journal.viewToken,
      selected: [],
    };
    const journalJob = await f.service.create(journalRequest, actor);
    const journalReady = await waitJob(f, journalJob.id);
    assert.equal(journalReady.state, 'ready', journalReady.error ?? '');
    const journalBook = (await workbook(f, journalJob.id)).book;
    const journalSheet = journalBook.getWorksheet('导出记录')!;
    assert.equal(journalSheet.getCell(1, 1).value, listFields['stock-journal'][0]!.label);
    console.log(
      'P9_EXPORT',
      JSON.stringify({
        summaryRecords: summaryReady.processed,
        journalRecords: journalReady.processed,
        summaryFilename: summaryReady.reportFilename,
      }),
    );
  } finally {
    await f.dispose();
  }
});
