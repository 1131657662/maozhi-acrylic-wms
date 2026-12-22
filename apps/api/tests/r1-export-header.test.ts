import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { listFields, type ExportKind, type ExportRequest } from '@wms/contracts';
import { reportFixture } from './report-fixture.ts';
import { waitExport, workbook } from './export-fixture.ts';
import { actor } from './fixture.ts';
import { REPORT_HEADER_ROW } from '../src/features/web-exports/report-header.ts';
import {
  describeReportScope,
  parseReportScopeQuery,
  type ReportScopeDirectory,
} from '../src/features/web-exports/report-scope.ts';

const owner = 'S0002';
const directory: ReportScopeDirectory = {
  owners: new Map([[owner, '合成货主甲']]),
  warehouses: new Map([['WH002', '成品仓']]),
  products: new Map([['P0002', '腈纶短纤（1.5dtex）']]),
};
const days = { fromDay: '2026-12-01', toDay: '2026-12-18' };

test('R1 F27 范围说明纯函数：按 kind 解析实际筛选，正确货主/仓库/商品、盘盈/库龄/变动/周转，无内部水位或无关项', () => {
  const describe = (kind: Parameters<typeof parseReportScopeQuery>[0], input: Record<string, string>) =>
    describeReportScope(kind, parseReportScopeQuery(kind, input), directory);

  const variance = describe('report-count-variance', {
    ...days,
    owner,
    direction: 'surplus',
    scope: 'diff',
  });
  assert.equal(
    variance.text,
    '日期范围：2026-12-01 至 2026-12-18；货主：合成货主甲；仓库：全部；商品：全部；盘点行范围：只看有差异；差异方向：盘盈',
  );
  assert.doesNotMatch(variance.text, /方向：全部|类型：|仓库选择|库龄|S0002/);
  assert.equal(
    describe('report-count-variance', { ...days, direction: 'shortage', scope: 'all' }).text,
    '日期范围：2026-12-01 至 2026-12-18；货主：全部货主；仓库：全部；商品：全部；盘点行范围：全部盘点行；差异方向：盘亏',
  );

  const aging = describe('report-aging', {
    ...days,
    source: 'erp-product',
    owner,
    warehouseCodes: 'WH002',
    warehouse: '成品',
    productCode: 'P0002',
    product: '短纤',
    cutoffDay: '2026-12-18',
    quick: 'over90',
  });
  assert.equal(
    aging.text,
    '日期范围：2026-12-01 至 2026-12-18；货主：合成货主甲；仓库：成品仓（且名称或编码含“成品”）；商品：腈纶短纤（1.5dtex）（且名称或编码含“短纤”）；库龄截止日：2026-12-18；库龄范围：超 90 天',
  );
  assert.doesNotMatch(aging.text, /方向：|类型：|仓库选择|全部库龄|WH002|P0002|S0002/);
  assert.match(
    describe('report-aging', { ...days, source: 'erp-product', cutoffDay: '2026-12-18', quick: 'all' }).text,
    /库龄范围：全部库龄$/,
  );
  assert.match(
    describe('report-aging', {
      ...days,
      source: 'erp-product',
      cutoffDay: '2026-12-18',
      band: 'age91To180Grams',
      quick: 'unaged',
    }).text,
    /库龄范围：91–180 天、不可归龄/,
  );
  assert.match(
    describe('report-aging', { ...days, source: 'erp-product', cutoffDay: '2026-12-18', band: 'age91To180Grams' }).text,
    /库龄范围：91–180 天/,
  );

  for (const [category, label] of [
    ['noOutbound', '无出库'],
    ['calculable', '可计算'],
    ['empty', '次数为空'],
    ['all', '全部'],
  ] as const) {
    const turnover = describe('report-turnover', {
      ...days,
      source: 'erp-product',
      owner,
      warehouseCodes: 'WH002',
      category,
    });
    assert.match(turnover.text, new RegExp(`周转分类：${label}$`));
    assert.match(turnover.text, /货主：合成货主甲/);
    assert.match(turnover.text, /仓库：成品仓/);
    assert.doesNotMatch(turnover.text, /方向：|类型：|仓库选择|WH002|S0002/);
  }

  const moved = describe('report-stock-summary', {
    ...days,
    source: 'erp-product',
    owner,
    warehouseCodes: 'WH002',
    productCode: 'P0002',
    groupBy: 'owner',
    activity: 'moved',
    // 汇总仅为兼容旧调用接收这些字段，不得回显为方向/类型。
    movement: 'inbound',
    movements: 'inbound,outbound',
    types: 'inbound',
  });
  assert.equal(
    moved.text,
    '日期范围：2026-12-01 至 2026-12-18；货主：合成货主甲；仓库：成品仓；商品：腈纶短纤（1.5dtex）；汇总维度：货主；变动情况：本期有变动',
  );
  assert.doesNotMatch(moved.text, /方向：|类型：|仓库选择|WH002|P0002|S0002/);
  assert.match(
    describe('report-stock-summary', { ...days, source: 'erp-product', groupBy: 'warehouse', activity: 'unmoved' }).text,
    /汇总维度：货主\+仓库；变动情况：无变动/,
  );
  assert.match(
    describe('report-stock-summary', { ...days, source: 'erp-product' }).text,
    /汇总维度：货主\+仓库\+商品；变动情况：全部$/,
  );

  const details = describe('report-details', {
    ...days,
    source: 'erp-product',
    owner,
    warehouseCodes: 'WH002',
    productCode: 'P0002',
    movements: 'inbound,outbound',
    types: 'inbound,correction',
  });
  assert.match(details.text, /方向：入库、出库；类型：入库、更正$/);
  assert.equal(
    describe('report-details', { ...days, source: 'erp-product', movement: 'outbound' }).text,
    '日期范围：2026-12-01 至 2026-12-18；货主：全部货主；仓库：全部；商品：全部；方向：出库；类型：全部',
  );
  assert.equal(
    describe('report-details', { ...days, source: 'erp-product' }).text,
    '日期范围：2026-12-01 至 2026-12-18；货主：全部货主；仓库：全部；商品：全部；方向：全部；类型：全部',
  );

  // 缺失名称用业务占位，绝不回显内部 code。
  const missing = describe('report-turnover', {
    ...days,
    source: 'erp-product',
    owner: 'S9999',
    warehouseCodes: 'WH999',
    productCode: 'P9999',
  });
  assert.match(missing.text, /货主：未识别货主/);
  assert.match(missing.text, /仓库：未识别仓库/);
  assert.match(missing.text, /商品：未识别商品/);
  assert.doesNotMatch(missing.text, /S9999|WH999|P9999/);
});

test('R1 F27 真实 XLSX 回读：五类报表信息行/范围行/列头/行数与数据一致，无流水水位与原始 asOf', async () => {
  const f = await reportFixture();
  try {
    const ownerRow = (await f.db.get('SELECT code,name FROM master_owners WHERE is_default=1'))!;
    const ownerCode = String(ownerRow.code);
    const ownerName = String(ownerRow.name);
    const warehouse = (await f.db.get('SELECT code,name FROM master_warehouses WHERE code=?', ['RPT-W1']))!;
    const warehouseName = String(warehouse.name);
    const product = (await f.db.get('SELECT code,name,model FROM master_products WHERE code=?', ['RPT-P1']))!;
    const productName = String(product.name);
    const productModel = product.model == null ? '' : String(product.model).trim();
    const productDisplay =
      productModel && productModel !== productName ? `${productName}（${productModel}）` : productName;
    const gapProduct = (await f.db.get('SELECT code,name,model FROM master_products WHERE code=?', ['RPT-GAP']))!;
    const gapName = String(gapProduct.name);
    const gapModel = gapProduct.model == null ? '' : String(gapProduct.model).trim();
    const gapDisplay = gapModel && gapModel !== gapName ? `${gapName}（${gapModel}）` : gapName;

    // 盘点差异真实数据：RPT-W1 的 RPT-P1 盘盈 2 包（供方向/范围与导出数据行回读）。
    const stocktakeId = randomUUID();
    const operationId = randomUUID();
    await f.db.run(
      `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
       VALUES(?,'stocktake.post','r1-export-count','R1 F27 导出回读','owner',UTC_TIMESTAMP(3))`,
      [operationId],
    );
    await f.db.run(
      `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,inventory_layer,status,snapshot_at,
        journal_watermark,snapshot_hash,revision,line_count,created_by,operation_id)
       VALUES(?,?,?,'warehouse','aggregate','completed','2026-02-10 02:00:00',0,?,0,1,'owner',?)`,
      [stocktakeId, 'R1-F27-ST-0001', 'RPT-W1', 'a'.repeat(64), operationId],
    );
    await f.db.run(
      `INSERT INTO stocktake_snapshots(stocktake_id,owner_code,product_code,product_name,packages,weight_tonnes)
       VALUES(?,?,?,?,10,'10.0000')`,
      [stocktakeId, ownerCode, 'RPT-P1', productName],
    );
    await f.db.run(
      `INSERT INTO stocktake_readings(stocktake_id,product_code,packages,weight_tonnes,revision)
       VALUES(?,'RPT-P1',12,'12.0000',0)`,
      [stocktakeId],
    );

    const cases: Array<{
      kind: ExportKind;
      path: string;
      query: Record<string, string>;
      expected: string[];
      forbidden: string[];
    }> = [
      {
        kind: 'report-details',
        path: '/api/v1/web/reports/details',
        query: {
          source: 'erp-product',
          fromDay: '2026-01-01',
          toDay: '2026-03-31',
          owner: ownerCode,
          warehouseCodes: 'RPT-W1',
          productCode: 'RPT-P1',
          movements: 'inbound',
          types: 'inbound',
          pageSize: '200',
        },
        expected: [
          `货主：${ownerName}`,
          `仓库：${warehouseName}`,
          `商品：${productDisplay}`,
          '方向：入库',
          '类型：入库',
        ],
        forbidden: ['方向：全部', '类型：全部', '仓库选择', '库龄', '流水水位'],
      },
      {
        kind: 'report-stock-summary',
        path: '/api/v1/web/reports/stock-summary',
        query: {
          source: 'erp-product',
          fromDay: '2026-01-01',
          toDay: '2026-03-31',
          owner: ownerCode,
          warehouseCodes: 'RPT-W1',
          productCode: 'RPT-P1',
          groupBy: 'owner',
          activity: 'moved',
          pageSize: '200',
        },
        expected: [
          `货主：${ownerName}`,
          `仓库：${warehouseName}`,
          `商品：${productDisplay}`,
          '汇总维度：货主',
          '变动情况：本期有变动',
        ],
        forbidden: ['方向：', '类型：', '仓库选择', '流水水位'],
      },
      {
        kind: 'report-turnover',
        path: '/api/v1/web/reports/turnover',
        query: {
          source: 'erp-product',
          fromDay: '2026-01-01',
          toDay: '2026-03-31',
          owner: ownerCode,
          warehouseCodes: 'RPT-W1',
          productCode: 'RPT-P1',
          category: 'all',
          pageSize: '200',
        },
        expected: [
          `货主：${ownerName}`,
          `仓库：${warehouseName}`,
          `商品：${productDisplay}`,
          '周转分类：全部',
        ],
        forbidden: ['方向：', '类型：', '仓库选择', '流水水位'],
      },
      {
        kind: 'report-aging',
        path: '/api/v1/web/reports/aging',
        query: {
          source: 'erp-product',
          fromDay: '2026-01-01',
          toDay: '2026-03-31',
          owner: ownerCode,
          warehouseCodes: 'RPT-W1',
          productCode: 'RPT-GAP',
          cutoffDay: '2026-03-31',
          quick: 'all',
          pageSize: '200',
        },
        expected: [
          `货主：${ownerName}`,
          `仓库：${warehouseName}`,
          `商品：${gapDisplay}`,
          '库龄截止日：2026-03-31',
          '库龄范围：全部库龄',
        ],
        forbidden: ['方向：', '类型：', '仓库选择', '流水水位'],
      },
      {
        kind: 'report-count-variance',
        path: '/api/v1/web/reports/count-variance',
        query: {
          fromDay: '2026-01-01',
          toDay: '2026-03-31',
          owner: ownerCode,
          warehouse: 'RPT-W1',
          product: 'RPT-P1',
          scope: 'diff',
          direction: 'surplus',
          pageSize: '200',
        },
        expected: [
          `货主：${ownerName}`,
          '仓库：名称或编码含“RPT-W1”',
          '商品：名称或编码含“RPT-P1”',
          '盘点行范围：只看有差异',
          '差异方向：盘盈',
        ],
        forbidden: ['方向：全部', '类型：全部', '仓库选择', '库龄', '流水水位'],
      },
    ];

    for (const entry of cases) {
      const api = (
        await f.api.get(entry.path).query(entry.query).set('Cookie', f.cookie).expect(200)
      ).body.data as { items: unknown[]; total: number; viewToken: string };
      const request: ExportRequest = {
        requestId: randomUUID(),
        kind: entry.kind,
        scope: 'all',
        query: entry.query,
        columns: listFields[entry.kind].map((field) => field.key),
        viewToken: api.viewToken,
        selected: [],
      };
      const job = await f.service.create(request, actor);
      const ready = await waitExport(f, job.id);
      assert.equal(ready.state, 'ready', `${entry.kind}: ${ready.error ?? ''}`);
      const { book, sheet } = await workbook(f, job.id);
      assert.equal(book.worksheets[0]!.name, '导出记录');
      const info = sheet.getRow(1).getCell(1).text;
      const filters = sheet.getRow(2).getCell(1).text;
      assert.match(info, /^[^；]+；统计方式：入账视图·按入账日期；数据截至：\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}；/, entry.kind);
      assert.match(info, /生成时间：\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}；操作人：owner$/, entry.kind);
      assert.doesNotMatch(info, /流水水位|journalMaxId|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}|Z；/, entry.kind);
      assert.match(filters, /^日期范围：2026-01-01 至 2026-03-31；/, entry.kind);
      for (const expected of entry.expected) assert.ok(filters.includes(expected), `${entry.kind}: ${expected} in ${filters}`);
      for (const forbidden of entry.forbidden)
        assert.ok(!filters.includes(forbidden), `${entry.kind}: unexpected ${forbidden} in ${filters}`);
      assert.doesNotMatch(filters, /[0-9a-f]{8}-[0-9a-f-]{27}|viewToken|stock_journal/i);
      // 列头仍在 REPORT_HEADER_ROW（第 3 行），与屏幕列定义同源；数据行数 = 同筛选导出范围 total；末行合计。
      const labels = listFields[entry.kind].map((field) => field.label);
      assert.deepEqual(
        Array.from({ length: labels.length }, (_, i) => sheet.getCell(REPORT_HEADER_ROW, i + 1).text),
        labels,
        entry.kind,
      );
      assert.equal(sheet.rowCount, api.total + REPORT_HEADER_ROW + 1, `${entry.kind} rows`);
      if (entry.kind === 'report-count-variance') assert.ok(api.total >= 1, '盘点差异含盘盈行');
      assert.match(sheet.getRow(sheet.rowCount).getCell(1).text, /^合计（\d+/, entry.kind);
    }
  } finally {
    await f.dispose();
  }
});
