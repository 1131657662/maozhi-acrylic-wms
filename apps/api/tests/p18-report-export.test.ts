import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { listCellText, listFields, type ExportRequest, type ListField, type ReportKind } from '@wms/contracts';
import { reportFixture, reportParams } from './report-fixture.ts';
import { waitExport, workbook } from './export-fixture.ts';
import { actor } from './fixture.ts';
import { REPORT_HEADER_ROW } from '../src/features/web-exports/report-header.ts';
import { exportCellText } from '../src/features/web-exports/export-cells.ts';

const nameField: ListField = { key: 'productName', label: '商品名称', width: 40, type: 'text' };
const reportKinds = [
  'report-details',
  'report-stock-summary',
  'report-turnover',
  'report-aging',
  'report-count-variance',
  'stock-journal',
] as const;

test('P18 导出：报表/库存流水 productName 携带规格，无规格仅名称且不输出 null/undefined', () => {
  for (const kind of reportKinds) {
    // 屏幕契约：contracts.listCellText 保持原语义（只名称），Web 列自身拼第二行规格，不得重复。
    assert.equal(
      listCellText(kind, nameField, { productName: '腈纶短纤', productModel: '1.5dtex × 38mm' }),
      '腈纶短纤',
      `${kind} 屏幕单元格不拼规格`,
    );
    assert.equal(
      exportCellText(kind, nameField, { productName: '腈纶短纤', productModel: '1.5dtex × 38mm' }),
      '腈纶短纤（1.5dtex × 38mm）',
      kind,
    );
    for (const empty of [undefined, null, '', '   '])
      assert.equal(
        exportCellText(kind, nameField, { productName: '腈纶短纤', productModel: empty }),
        '腈纶短纤',
        `${kind}/${String(empty)}`,
      );
    // 名称/规格已有括号、引号、逗号等特殊字符时按原文安全拼接，不额外转义/截断。
    assert.equal(
      exportCellText(kind, nameField, { productName: '腈纶（原）",A', productModel: '规格（B）,"C' }),
      '腈纶（原）",A（规格（B）,"C）',
    );
    // 名称缺失给安全占位，绝不把 null/undefined/规格拼进名称列。
    assert.equal(exportCellText(kind, nameField, { productName: null, productModel: '规格A' }), '-');
    assert.equal(exportCellText(kind, nameField, { productName: '腈纶短纤', productModel: null }), '腈纶短纤');
    assert.ok(!exportCellText(kind, nameField, { productName: '腈纶短纤', productModel: '规格A' }).match(/null|undefined/));
  }
  // 库存导出有独立 productModel 列，不改变既有 productName 文案。
  assert.equal(exportCellText('stock', nameField, { productName: '腈纶短纤', productModel: '规格A' }), '腈纶短纤');
});

test('P18 导出：报表 XLSX 与库存流水 XLSX/CSV 的商品名称列与屏幕一致带规格', async () => {
  const f = await reportFixture();
  try {
    await f.db.run("UPDATE master_products SET model='规格导出A' WHERE code='RPT-P1'");
    const reportQueries: Partial<Record<ReportKind, Record<string, string>>> = {
      'report-details': { ...reportParams },
      'report-stock-summary': { ...reportParams, groupBy: 'product' },
      'report-turnover': { ...reportParams },
      'report-aging': { ...reportParams, cutoffDay: '2026-03-31' },
    };
    for (const kind of ['report-details', 'report-stock-summary', 'report-turnover', 'report-aging'] as const) {
      const query = reportQueries[kind]!;
      const response = (
        await f.api
          .get('/api/v1/web/reports/' + kind.slice(7))
          .query(query)
          .set('Cookie', f.cookie)
          .expect(200)
      ).body.data as {
        items: Record<string, unknown>[];
        viewToken: string;
      };
      const columns = [listFields[kind][0]!.key, 'productName'];
      const input: ExportRequest = {
        requestId: randomUUID(),
        kind,
        scope: 'all',
        query,
        columns,
        viewToken: response.viewToken,
        selected: [],
      };
      const job = await f.service.create(input, actor);
      const ready = await waitExport(f, job.id);
      assert.equal(ready.state, 'ready', `${kind}: ${ready.error ?? ''}`);
      assert.deepEqual(ready.columns, columns.map((key) => ({ key, label: listFields[kind].find((f) => f.key === key)!.label })));
      const { sheet } = await workbook(f, job.id);
      assert.equal(sheet.getCell(REPORT_HEADER_ROW, 2).text, '商品名称');
      const expected = response.items.map((row) => {
        const name = String(row.productName);
        const model = row.productModel == null ? '' : String(row.productModel).trim();
        return model ? `${name}（${model}）` : name;
      });
      const actual = Array.from({ length: expected.length }, (_, index) =>
        sheet.getCell(REPORT_HEADER_ROW + 1 + index, 2).text,
      );
      assert.deepEqual(actual, expected, `${kind} 商品名称列`);
      const withModel = expected.filter((value) => value.includes('（规格导出A）'));
      const withoutModel = expected.filter((value) => !value.includes('（'));
      assert.ok(withModel.length > 0, `${kind} 需要含规格的行`);
      assert.ok(withoutModel.length > 0, `${kind} 需要无规格的行`);
      assert.ok(actual.every((value) => !/null|undefined/.test(value)));
    }

    // 库存流水：屏幕/导出默认均为商品名称列（规格合并进名称），XLSX 与 CSV 同一文案。
    const journalQuery = {
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      product: 'RPT-P',
      pageSize: '200',
    };
    const journal = (
      await f.api
        .get('/api/v1/web/stock/journal')
        .query(journalQuery)
        .set('Cookie', f.cookie)
        .expect(200)
    ).body.data as { items: Record<string, unknown>[]; viewToken: string };
    const journalExpected = journal.items.map((row) => {
      const name = String(row.productName);
      const model = row.productModel == null ? '' : String(row.productModel).trim();
      return model ? `${name}（${model}）` : name;
    });
    assert.ok(journalExpected.some((value) => value.includes('（规格导出A）')));
    assert.ok(journalExpected.some((value) => !value.includes('（')));
    const journalColumns = ['createdAt', 'productName'];
    const xlsxJob = await f.service.create(
      {
        requestId: randomUUID(),
        kind: 'stock-journal',
        scope: 'all',
        query: journalQuery,
        columns: journalColumns,
        viewToken: journal.viewToken,
        selected: [],
      },
      actor,
    );
    const xlsxReady = await waitExport(f, xlsxJob.id);
    assert.equal(xlsxReady.state, 'ready', xlsxReady.error ?? '');
    const { sheet: journalSheet } = await workbook(f, xlsxJob.id);
    assert.equal(journalSheet.getCell(1, 2).text, '商品名称');
    assert.deepEqual(
      Array.from({ length: journalExpected.length }, (_, index) =>
        journalSheet.getCell(2 + index, 2).text,
      ),
      journalExpected,
    );

    const csvJob = await f.service.create(
      {
        requestId: randomUUID(),
        kind: 'stock-journal',
        scope: 'all',
        query: journalQuery,
        columns: journalColumns,
        viewToken: journal.viewToken,
        selected: [],
        format: 'csv',
      },
      actor,
    );
    const csvReady = await waitExport(f, csvJob.id);
    assert.equal(csvReady.state, 'ready', csvReady.error ?? '');
    const csvFile = await f.service.download(csvJob.id);
    const csv = await readFile(csvFile.path, 'utf8');
    assert.ok(csv.includes('商品名称'), 'CSV 表头保持一致');
    for (const value of journalExpected)
      assert.ok(
        csv.includes(value.includes(',') || value.includes('"') ? `"${value.replaceAll('"', '""')}"` : value),
        `CSV 包含 ${value}`,
      );
    assert.ok(!csv.includes('undefined'));
    console.log(
      'P18_EXPORT_SPEC',
      JSON.stringify({
        reports: 4,
        journalRows: journalExpected.length,
        withSpec: journalExpected.filter((value) => value.includes('（规格导出A）')).length,
      }),
    );
  } finally {
    await f.dispose();
  }
});
