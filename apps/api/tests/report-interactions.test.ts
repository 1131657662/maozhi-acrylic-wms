import test from 'node:test';
import assert from 'node:assert/strict';
import {
  reportDetailsSchema,
  reportStockSummarySchema,
  reportAgingSchema,
  reportQuerySchema,
  reportStockSummaryQuerySchema,
  reportTurnoverQuerySchema,
  reportAgingQuerySchema,
  reportCountVarianceQuerySchema,
  stockJournalReportQuerySchema,
  stockJournalTypeSchema,
  listFields,
} from '@wms/contracts';
import { relatedFor } from '../src/features/reports/envelope.ts';
import { derivedReportFixture, reportParams } from './report-fixture.ts';
import { cardDrilldown, chartDrilldown, rowDrilldown, canOpenStock } from '../../web/src/features/reports/drilldown.ts';

test('B7a-3 facets count report rows using other dimensions and keep full-type reconciliation', async () => {
  const f = await derivedReportFixture();
  try {
    const read = async (kind: string, extra = {}) =>
      (
        await f.api
          .get('/api/v1/web/reports/' + kind)
          .query({ ...reportParams, ...extra })
          .set('Cookie', f.cookie)
          .expect(200)
      ).body.data;
    const all = reportDetailsSchema.parse(await read('details'));
    const wh = all.facets.warehouses[0]!;
    assert.equal(wh.count, all.items.filter((row) => row.warehouseCode === wh.value).length);
    const filtered = reportDetailsSchema.parse(
      await read('details', { warehouseCodes: wh.value, movements: 'inbound', types: 'reversal' }),
    );
    assert.ok(filtered.items.every((row) => row.warehouseCode === wh.value && row.operationType === 'inbound.reverse'));
    assert.equal(filtered.facets.types.find((v) => v.value === 'reversal')!.count, filtered.total);
    const warehouseOnly = reportDetailsSchema.parse(await read('details', { warehouseCodes: wh.value }));
    assert.deepEqual(filtered.report.reconciliation, warehouseOnly.report.reconciliation);
    assert.equal(filtered.facets.movements.find((v) => v.value === 'outbound')!.count, 3);
    const union = reportDetailsSchema.parse(
      await read('details', { movements: 'inbound,outbound', types: 'inbound,outbound,reversal,correction' }),
    );
    assert.deepEqual(union.items, all.items);
    // 收发存汇总与明细同快照：图表合计=明细发生额之和，对账=同一投影；旧 monthly
    // 的 movements/types 参数仍被接受，但 P9 收发存只按期间/货主/仓库/商品/basis 筛选。
    const summary = reportStockSummarySchema.parse(await read('stock-summary'));
    assert.equal(summary.chart.kind, 'stock-summary');
    assert.equal(
      summary.chart.totals.inboundGrams,
      all.items.filter((row) => row.directionLabel === '入库').reduce((n, row) => n + row.weightGrams, 0),
    );
    assert.equal(
      summary.chart.totals.outboundGrams,
      all.items.filter((row) => row.directionLabel === '出库').reduce((n, row) => n + row.weightGrams, 0),
    );
    assert.deepEqual(summary.report.reconciliation, all.report.reconciliation);
    const legacy = reportStockSummarySchema.parse(
      await read('stock-summary', { movements: 'inbound', types: 'reversal' }),
    );
    assert.equal(legacy.total, summary.total);
    assert.deepEqual(legacy.chart.totals, summary.chart.totals);
    await f.api
      .get('/api/v1/web/reports/details')
      .query({ ...reportParams, types: '__proto__' })
      .set('Cookie', f.cookie)
      .expect(422);
    const query = { product: 'B3C', fromDay: '2026-02-02', toDay: '2026-03-02', cutoffDay: '2026-03-02' };
    const aging = reportAgingSchema.parse(await read('aging', query));
    for (const band of ['age0To30Grams', 'unagedGrams'] as const) {
      const selected = reportAgingSchema.parse(await read('aging', { ...query, band }));
      assert.deepEqual(
        selected.items,
        aging.items.filter((row) => row[band] !== null && row[band] !== 0),
      );
      for (const row of selected.items)
        assert.equal(
          row.closingGrams,
          [
            row.age0To30Grams,
            row.age31To90Grams,
            row.age91To180Grams,
            row.age181To365Grams,
            row.ageOver365Grams,
            row.unagedGrams,
          ].reduce<number>((sum, n) => sum + (n ?? 0), 0),
        );
    }
  } finally {
    await f.dispose();
  }
});

test('B7a-3 six drilldowns whitelist conditions, preserve basis, whole-month range and gate current stock', () => {
  const params = {
    fromDay: '2026-01-10',
    toDay: '2026-03-20',
    cutoffDay: '2026-03-20',
    basis: 'restated',
    warehouseCodes: 'A,B',
    product: '腈纶',
    movement: 'all',
    types: 'inbound,reversal',
    viewToken: 'must-not-copy',
    selected: 'must-not-copy',
  };
  const row = { period: '2026-01', warehouseCode: 'A', productCode: 'P', documentId: 'doc', directionLabel: '入库' };
  const urls = [
    rowDrilldown('report-stock-summary', params, row)!,
    rowDrilldown('report-turnover', params, row)!,
    chartDrilldown('aging', params, { name: '', seriesIndex: 5 }),
    rowDrilldown('report-details', params, row)!,
    cardDrilldown('monthly', params, 0),
  ];
  for (const href of urls) {
    const url = new URL(href, 'http://local');
    assert.equal(url.searchParams.get('basis'), 'restated');
    assert.ok(url.searchParams.has('fromDay'));
    assert.ok(!href.includes('must-not-copy'));
  }
  // P20 R01（f09560fa，Wave 2）：点击月份直接进入该月整月范围（fromDay=当月 1 日、toDay=月末），不与表格本期求交；
  // 本行 period=2026-01，故覆盖入参 fromDay=2026-01-10 / toDay=2026-03-20。
  const monthly = new URL(urls[0]!, 'http://local');
  assert.equal(monthly.searchParams.get('fromDay'), '2026-01-01');
  assert.equal(monthly.searchParams.get('toDay'), '2026-01-31');
  assert.match(urls[1]!, /movement=outbound/);
  assert.match(urls[1]!, /drilldown=turnover/);
  assert.match(urls[2]!, /band=unagedGrams/);
  assert.equal(canOpenStock(params), false);
  assert.equal(rowDrilldown('report-aging', params, row), undefined);
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  // P61-2：报表库龄下钻已改到查询页 `/stock/query?...`；旧 `/stock?...` 断言过期（2026-12-08 T15）。
  assert.match(rowDrilldown('report-aging', { ...params, cutoffDay: today }, row)!, /^\/stock\/query\?/);
});

const targetSchemas: Record<string, { parse(value: unknown): unknown }> = {
  'report-details': reportQuerySchema,
  'report-stock-summary': reportStockSummaryQuerySchema,
  'report-turnover': reportTurnoverQuerySchema,
  'report-aging': reportAgingQuerySchema,
  'report-count-variance': reportCountVarianceQuerySchema,
  'stock-journal': stockJournalReportQuerySchema,
};

function assertRelatedParses(related: ReturnType<typeof relatedFor>) {
  for (const item of related) {
    assert.ok(targetSchemas[item.kind], `unexpected target ${item.kind}`);
    assert.doesNotThrow(
      () => targetSchemas[item.kind]!.parse(item.params),
      `${item.kind} related params must parse: ${JSON.stringify(item.params)}`,
    );
  }
}

test('P20 R03/R04/N04 相关分析按目标 schema 白名单产出，R05/R06 边界与 N13/N14 asOf/category', () => {
  const base = {
    fromDay: '2026-01-15',
    toDay: '2026-03-20',
    basis: 'posted' as const,
    asOf: '2026-03-20T00:00:00.000Z',
    source: 'erp-product',
  };
  const detailsQuery = {
    ...base,
    owner: ['S0001'],
    warehouse: '主仓',
    product: '腈纶',
    warehouseCodes: 'W1',
    productCode: 'P1',
    movement: 'inbound',
    types: 'inbound,reversal',
    cutoffDay: '2026-03-20',
  };
  const details = relatedFor('report-details', detailsQuery);
  assertRelatedParses(details);
  const detailsJournal = details.find((item) => item.kind === 'stock-journal')!;
  assert.ok(detailsJournal);
  assert.equal(detailsJournal.params.types, 'inbound');
  assert.equal(detailsJournal.params.asOf, base.asOf);
  for (const key of ['basis', 'source', 'scope', 'movement', 'movements', 'cutoffDay'])
    assert.equal(key in detailsJournal.params, false, `流水不接受 ${key}`);
  const detailsSummary = details.find((item) => item.kind === 'report-stock-summary')!;
  assert.equal('types' in detailsSummary.params, false, 'R06：汇总相关出口不带类型');
  assert.equal('movement' in detailsSummary.params, false);
  assert.equal(detailsSummary.params.asOf, base.asOf);

  // R05/t29：仅 reversal、以及无法范围精确表达的类型组合（reversal+correction+outbound）抑制流水链接。
  const onlyReversal = relatedFor('report-details', { ...base, types: 'reversal' });
  assert.deepEqual(
    onlyReversal.map((item) => item.kind),
    ['report-stock-summary'],
  );
  assertRelatedParses(onlyReversal);
  const mixed = relatedFor('report-details', { ...base, types: 'reversal,correction,outbound' });
  assert.deepEqual(
    mixed.map((item) => item.kind),
    ['report-stock-summary'],
  );
  assertRelatedParses(mixed);
  // t29 范围精确映射：同时选中 inbound/outbound/reversal（不含 correction）才映射为流水 inbound,outbound；
  // 仅 correction 映射为流水 correction。
  const bothWithReversal = relatedFor('report-details', {
    ...base,
    movements: 'inbound,outbound',
    types: 'inbound,outbound,reversal',
  });
  assert.equal(
    bothWithReversal.find((item) => item.kind === 'stock-journal')!.params.types,
    'inbound,outbound',
  );
  assertRelatedParses(bothWithReversal);
  const correctionOnly = relatedFor('report-details', { ...base, types: 'correction' });
  assert.equal(
    correctionOnly.find((item) => item.kind === 'stock-journal')!.params.types,
    'correction',
  );
  assertRelatedParses(correctionOnly);
  // 明细自身保留 reversal/correction 类型域，流水类型域不新增 reversal。
  assert.ok((stockJournalTypeSchema.options as readonly string[]).includes('correction'));
  assert.equal((stockJournalTypeSchema.options as readonly string[]).includes('reversal'), false);

  // R06：汇总入口接受旧方向/类型但相关出口全部清理；周转目标 schema 可解析。
  const summaryQuery = {
    ...base,
    owner: ['S0001'],
    warehouse: '主仓',
    product: '腈纶',
    warehouseCodes: 'W1',
    productCode: 'P1',
    movement: 'inbound',
    movements: 'inbound,outbound',
    types: 'inbound,reversal',
    groupBy: 'product' as const,
    activity: 'moved',
    trendMonths: 6,
  };
  const summary = relatedFor('report-stock-summary', summaryQuery);
  assert.deepEqual(
    summary.map((item) => item.kind),
    ['report-details', 'report-turnover'],
  );
  assertRelatedParses(summary);
  for (const item of summary)
    for (const key of ['movement', 'movements', 'types', 'groupBy', 'activity', 'trendMonths'])
      assert.equal(key in item.params, false, `summary related 不带 ${key}`);
  for (const key of ['fromDay', 'toDay', 'basis', 'asOf', 'source', 'warehouse', 'product', 'warehouseCodes', 'productCode'])
    assert.equal(
      summary[0]!.params[key],
      (summaryQuery as Record<string, unknown>)[key],
      `summary related 保留 ${key}`,
    );
  assert.equal(summary[0]!.params.owner, 'S0001');

  const turnover = relatedFor('report-turnover', { ...base, category: 'calculable' });
  assertRelatedParses(turnover);
  for (const item of turnover) assert.equal('category' in item.params, false, '目标不支持 category');

  const agingQuery = {
    ...base,
    cutoffDay: '2026-03-20',
    band: 'over90',
    quick: 'over90',
  };
  const aging = relatedFor('report-aging', agingQuery);
  assertRelatedParses(aging);
  const agingDetails = aging.find((item) => item.kind === 'report-details')!;
  for (const key of ['cutoffDay', 'band', 'quick']) assert.equal(key in agingDetails.params, false, `R03 去掉 ${key}`);
  assert.equal(agingDetails.params.fromDay, base.fromDay);
  assert.equal(agingDetails.params.toDay, base.toDay);
  const agingJournal = aging.find((item) => item.kind === 'stock-journal')!;
  assert.equal(agingJournal.params.asOf, base.asOf);
  for (const key of ['basis', 'source', 'scope', 'cutoffDay', 'band', 'quick'])
    assert.equal(key in agingJournal.params, false, `流水不接受 ${key}`);

  const countVariance = relatedFor('report-count-variance', {
    fromDay: '2026-01-01',
    toDay: '2026-03-31',
    owner: ['S0001'],
    warehouse: '主仓',
    product: '腈纶',
    scope: 'diff',
    direction: 'shortage',
    sortBy: 'documentNo',
    sortDirection: 'asc',
  });
  assertRelatedParses(countVariance);
  const varianceJournal = countVariance[0]!;
  assert.equal(varianceJournal.kind, 'stock-journal');
  for (const key of ['basis', 'direction', 'sortBy', 'sortDirection', 'scope'])
    assert.equal(key in varianceJournal.params, false, `N16/N11 不带 ${key}`);

  const journal = relatedFor('stock-journal', {
    fromDay: base.fromDay,
    toDay: base.toDay,
    basis: 'posted' as const,
    asOf: base.asOf,
    owner: ['S0001'],
    warehouse: '主仓',
    product: '腈纶',
    scope: 'inventory',
    types: 'correction',
    layer: 'aggregate',
    sourceNo: 'IN-001',
  });
  assertRelatedParses(journal);
  const journalDetails = journal.find((item) => item.kind === 'report-details')!;
  assert.equal(journalDetails.params.types, 'correction');
  assert.equal(journalDetails.params.scope, 'inventory');
  for (const key of ['layer', 'sourceNo']) assert.equal(key in journalDetails.params, false, `明细不接受 ${key}`);
  const journalSummary = journal.find((item) => item.kind === 'report-stock-summary')!;
  assert.equal('types' in journalSummary.params, false, '汇总不接受类型');
  assert.equal(journalSummary.params.scope, 'inventory');
});

test('P20 t29 范围精确相关映射：流水 family↔明细 eventType（reversal/correction）与不可表达抑制', () => {
  const detailsBase = {
    fromDay: '2026-01-01',
    toDay: '2026-03-31',
    basis: 'posted' as const,
    source: 'erp-product',
  };
  const journalBase = {
    fromDay: '2026-01-01',
    toDay: '2026-03-31',
    basis: 'posted' as const,
    scope: 'inventory',
  };

  // F-01：流水 family 合并撤销、明细按 eventType；只有范围精确可表达时才产出明细链接。
  const journalMappings: { types: string; expected: { movement?: string; types: string } }[] = [
    { types: 'inbound', expected: { movement: 'inbound', types: 'inbound,reversal' } },
    { types: 'outbound', expected: { movement: 'outbound', types: 'outbound,reversal' } },
    { types: 'inbound,outbound', expected: { types: 'inbound,outbound,reversal' } },
    { types: 'correction', expected: { types: 'correction' } },
    {
      types: 'inbound,outbound,correction',
      expected: { types: 'inbound,outbound,reversal,correction' },
    },
  ];
  for (const { types, expected } of journalMappings) {
    const related = relatedFor('stock-journal', { ...journalBase, types });
    const details = related.find((item) => item.kind === 'report-details');
    assert.ok(details, `流水 types=${types} 可精确映射明细`);
    assert.equal(details!.params.movement, expected.movement, `流水 types=${types} movement`);
    assert.equal(details!.params.types, expected.types, `流水 types=${types} 明细 types`);
    assert.equal(details!.params.types.includes('reversal'), expected.types.includes('reversal'));
    assertRelatedParses(related);
  }
  // F-01：无 types（含 adjustment/stocktake/import/unknown 全 family）、不可表达值、方向+更正混合 → 抑制明细链接。
  for (const types of [
    undefined,
    'adjustment',
    'stocktake',
    'import',
    'unknown',
    'inbound,adjustment',
    'correction,stocktake',
    'outbound,import,unknown',
    'inbound,correction',
    'outbound,correction',
    'inbound,outbound,adjustment',
    'reversal',
  ]) {
    const query = types === undefined ? { ...journalBase } : { ...journalBase, types };
    const related = relatedFor('stock-journal', query);
    assert.equal(
      related.some((item) => item.kind === 'report-details'),
      false,
      `流水 types=${String(types)} 抑制明细链接（范围无法精确表达）`,
    );
    assert.equal(
      related.some((item) => item.kind === 'report-stock-summary'),
      true,
      '汇总链接不携带 types，保留',
    );
    assertRelatedParses(related);
  }

  // F-02：明细→流水范围精确映射（流水只接受 types 单一过滤）。
  const detailsMappings: { query: Record<string, string>; expected: string }[] = [
    // 无方向/双向：inbound/outbound 与 reversal 对齐才可映射；correction 独立映射（含方向扫描更正行）。
    { query: {}, expected: 'inbound,outbound,correction' },
    { query: { movement: 'all' }, expected: 'inbound,outbound,correction' },
    { query: { movements: 'inbound,outbound' }, expected: 'inbound,outbound,correction' },
    { query: { types: 'inbound,outbound,reversal' }, expected: 'inbound,outbound' },
    { query: { types: 'inbound,outbound,reversal,correction' }, expected: 'inbound,outbound,correction' },
    { query: { types: 'correction' }, expected: 'correction' },
    {
      query: { movements: 'inbound,outbound', types: 'inbound,outbound,reversal' },
      expected: 'inbound,outbound',
    },
    { query: { movements: 'inbound,outbound', types: 'correction' }, expected: 'correction' },
    // 单方向：仅当 types 同时包含该方向与 reversal 且不含 correction 时，映射为该方向 family（含撤销）。
    { query: { movement: 'inbound', types: 'inbound,reversal' }, expected: 'inbound' },
    { query: { movement: 'outbound', types: 'outbound,reversal' }, expected: 'outbound' },
    { query: { movements: 'inbound', types: 'inbound,reversal' }, expected: 'inbound' },
    {
      query: { movement: 'outbound', movements: 'inbound', types: 'inbound,reversal' },
      expected: 'inbound',
    },
    {
      query: { movement: 'inbound', types: 'inbound,reversal,outbound' },
      expected: 'inbound',
    },
  ];
  for (const { query, expected } of detailsMappings) {
    const related = relatedFor('report-details', { ...detailsBase, ...query });
    const journal = related.find((item) => item.kind === 'stock-journal');
    assert.ok(journal, `${JSON.stringify(query)} 映射流水链接`);
    assert.equal(journal!.params.types, expected, `${JSON.stringify(query)} → ${expected}`);
    assertRelatedParses(related);
  }

  // F-02：无法精确表达（仅方向含关联更正行、仅 types 会静默纳入撤销、单方向+更正/冲突、reversal 混合等）→ 抑制流水链接。
  for (const query of [
    { movement: 'inbound' },
    { movement: 'outbound' },
    { movement: 'inbound', types: 'inbound' },
    { movement: 'outbound', types: 'outbound' },
    { movement: 'inbound', types: 'outbound' },
    { movement: 'outbound', types: 'inbound' },
    { movement: 'inbound', types: 'correction' },
    { movement: 'inbound', types: 'inbound,correction' },
    { movement: 'inbound', types: 'correction,reversal' },
    { movement: 'inbound', types: 'reversal' },
    { types: 'inbound' },
    { types: 'outbound' },
    { types: 'reversal' },
    { types: 'reversal,correction,outbound' },
    { types: 'inbound,reversal' },
    { types: 'inbound,reversal,correction' },
    { types: 'inbound,outbound' },
    { types: 'inbound,outbound,correction' },
    { movements: 'inbound,outbound', types: 'inbound' },
    { movements: 'inbound,outbound', types: 'inbound,reversal' },
  ]) {
    const related = relatedFor('report-details', { ...detailsBase, ...query });
    assert.equal(
      related.some((item) => item.kind === 'stock-journal'),
      false,
      `${JSON.stringify(query)} 抑制流水链接（范围无法精确表达）`,
    );
    assert.ok(related.some((item) => item.kind === 'report-stock-summary'), '汇总链接仍保留');
    assertRelatedParses(related);
  }
});

test('P20 N16 日期倒置/超长分别提示；R10 productModel 统一「规格」且周转/库龄纳入', () => {
  const inverted = reportQuerySchema.safeParse({
    source: 'erp-product',
    fromDay: '2026-03-31',
    toDay: '2026-01-01',
  });
  assert.equal(inverted.success, false);
  assert.ok(
    inverted.error!.issues.some((issue) => issue.message.includes('开始日期不能晚于结束日期')),
    JSON.stringify(inverted.error!.issues),
  );
  const tooLong = reportQuerySchema.safeParse({
    source: 'erp-product',
    fromDay: '2025-01-01',
    toDay: '2026-03-31',
  });
  assert.equal(tooLong.success, false);
  assert.ok(
    tooLong.error!.issues.some((issue) => issue.message.includes('不能超过 367 天')),
    JSON.stringify(tooLong.error!.issues),
  );
  const journalInverted = stockJournalReportQuerySchema.safeParse({
    fromDay: '2026-03-31',
    toDay: '2026-01-01',
  });
  assert.equal(journalInverted.success, false);
  assert.ok(
    journalInverted.error!.issues.some((issue) => issue.message.includes('开始日期不能晚于结束日期')),
  );

  for (const kind of [
    'report-details',
    'report-stock-summary',
    'report-turnover',
    'report-aging',
    'report-count-variance',
  ] as const) {
    const field = listFields[kind].find((item) => item.key === 'productModel');
    assert.ok(field, `${kind} 仍保留 productModel 字段`);
    assert.equal(field!.label, '规格', `${kind} productModel 标签统一为规格`);
  }
});
