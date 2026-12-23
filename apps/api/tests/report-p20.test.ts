import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  reportAgingQuerySchema,
  reportAgingSchema,
  reportCountVarianceQuerySchema,
  reportCountVarianceSchema,
  reportDetailsSchema,
  reportQuerySchema,
  reportStockSummaryQuerySchema,
  reportStockSummarySchema,
  reportTurnoverQuerySchema,
  reportTurnoverSchema,
  shanghaiToday,
  stockJournalReportQuerySchema,
  stockJournalReportSchema,
  listCellText,
  listFields,
} from '@wms/contracts';
import { reportFixture } from './report-fixture.ts';
import { shipmentCorrectionFixture, correctionInput } from './shipment-correction-fixture.ts';
import { reportMasters } from '../../../scripts/report-fixtures.ts';
import { exportCellText } from '../src/features/web-exports/export-cells.ts';

const targetSchemas: Record<string, { parse(value: unknown): unknown }> = {
  'report-details': reportQuerySchema,
  'report-stock-summary': reportStockSummaryQuerySchema,
  'report-turnover': reportTurnoverQuerySchema,
  'report-aging': reportAgingQuerySchema,
  'report-count-variance': reportCountVarianceQuerySchema,
  'stock-journal': stockJournalReportQuerySchema,
};
function assertRelatedParses(related: { kind: string; params: Record<string, string> }[]) {
  for (const item of related) {
    assert.ok(targetSchemas[item.kind], `unexpected related target ${item.kind}`);
    assert.doesNotThrow(
      () => targetSchemas[item.kind]!.parse(item.params),
      `${item.kind} related params must parse: ${JSON.stringify(item.params)}`,
    );
  }
}

async function insertJournal(
  f: Awaited<ReturnType<typeof reportFixture>>,
  input: {
    ownerCode: string;
    warehouseCode: string;
    productCode: string;
    day: string;
    packages: number;
    grams: number;
    sourceType?: string;
  },
) {
  const tonnes = (input.grams / 1_000_000).toFixed(4);
  const source = JSON.stringify({
    create_time: input.day,
    before_qty: 0,
    after_qty: input.packages,
    before_weight: '0.0000',
    after_weight: tonnes,
  });
  await f.db.run(
    `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,
      source_id,source_business_type,source_del_flag,source_row_json,packages_before,packages_after,
      tonnes_before,tonnes_after,effective_date,effective_date_source)
     VALUES(?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?)`,
    [
      input.warehouseCode,
      input.ownerCode,
      input.productCode,
      input.packages,
      tonnes,
      input.day,
      randomUUID(),
      input.sourceType ?? 'inbound',
      source,
      0,
      input.packages,
      '0.0000',
      tonnes,
      input.day.slice(0, 10),
      'created_at',
    ],
  );
}

test('P20 报表后端：related 目标 schema、R05/R06 边界、R07 原因、N13–N16 与流水精确过滤/N06', async () => {
  const f = await reportFixture();
  try {
    const base = {
      source: 'erp-product',
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      pageSize: '200',
    };
    const asOf = '2026-03-20T00:00:00.000Z';
    const report = async (kind: string, query: Record<string, string>) =>
      (
        await f.api
          .get('/api/v1/web/reports/' + kind)
          .query(query)
          .set('Cookie', f.cookie)
          .expect(200)
      ).body.data as { related: { kind: string; params: Record<string, string> }[]; meta: Record<string, any> };
    const journal = async (query: Record<string, string>) =>
      stockJournalReportSchema.parse(
        (
          await f.api
            .get('/api/v1/web/stock/journal')
            .query(query)
            .set('Cookie', f.cookie)
            .expect(200)
        ).body.data,
      );

    // R03/R04/N04/N13：明细→汇总/流水的相关参数按目标白名单产出，asOf 保留、汇总不带类型。
    const detailsQuery = {
      ...base,
      product: 'RPT-P',
      movements: 'inbound',
      types: 'inbound,reversal',
      asOf,
    };
    const details = reportDetailsSchema.parse(await report('details', detailsQuery));
    assert.ok(details.total > 0);
    assertRelatedParses(details.related);
    assert.equal(details.meta.asOf, asOf);
    assert.equal(details.watermarks.asOf, asOf);
    assert.equal(details.meta.filters.asOf, asOf);
    const detailsJournal = details.related.find((item) => item.kind === 'stock-journal')!;
    assert.equal(detailsJournal.params.types, 'inbound', 'R05：明细→流水去掉 reversal 保留其余类型');
    assert.equal(detailsJournal.params.asOf, asOf);
    for (const key of ['basis', 'source', 'scope', 'movements', 'movement'])
      assert.equal(key in detailsJournal.params, false, `流水不接受 ${key}`);
    const detailsSummary = details.related.find((item) => item.kind === 'report-stock-summary')!;
    assert.equal(detailsSummary.params.asOf, asOf);
    for (const key of ['types', 'movements', 'movement'])
      assert.equal(key in detailsSummary.params, false, `R06：汇总相关出口不带 ${key}`);

    // R05：明细自身保留 reversal 查询与旧 URL；仅 reversal 时不产生可误跳转的流水链接。
    const reversal = reportDetailsSchema.parse(
      await report('details', { ...base, product: 'RPT-P', types: 'reversal' }),
    );
    assert.ok(reversal.total > 0, '明细 reversal 查询保留');
    assert.ok(reversal.items.every((row) => row.operationType.endsWith('.reverse')));
    assert.equal(
      reversal.related.some((item) => item.kind === 'stock-journal'),
      false,
      '仅 reversal 不生成可误跳的流水链接',
    );
    assertRelatedParses(reversal.related);

    // t29 F-02：明细→流水只有范围精确可表达时才产出链接；单方向（含关联更正）抑制并提示。
    const outboundDetails = reportDetailsSchema.parse(
      await report('details', { ...base, product: 'RPT-P', movement: 'outbound' }),
    );
    assert.equal(
      outboundDetails.related.some((item) => item.kind === 'stock-journal'),
      false,
      'movement=outbound（含关联更正）无法按方向拆分，抑制流水链接',
    );
    assertRelatedParses(outboundDetails.related);

    const bothDirectionsDetails = reportDetailsSchema.parse(
      await report('details', { ...base, product: 'RPT-P', movements: 'inbound,outbound' }),
    );
    const bothDirectionsLink = bothDirectionsDetails.related.find((item) => item.kind === 'stock-journal')!;
    assert.ok(bothDirectionsLink, 'movements=inbound,outbound 生成流水链接');
    assert.equal(bothDirectionsLink.params.types, 'inbound,outbound,correction');
    assertRelatedParses(bothDirectionsDetails.related);
    const bothDirectionsRows = await journal({ ...bothDirectionsLink.params, pageSize: '200' });
    assert.ok(bothDirectionsRows.total > 0);
    assert.ok(
      bothDirectionsRows.items.every(
        (row) => row.type === 'inbound' || row.type === 'outbound' || row.type === 'correction',
      ),
    );

    // 单方向仅当 types 同时包含该方向与 reversal（且无 correction）时范围精确，映射为流水该方向。
    const directedDetails = reportDetailsSchema.parse(
      await report('details', {
        ...base,
        product: 'RPT-P',
        movement: 'inbound',
        types: 'inbound,reversal',
      }),
    );
    const directedLink = directedDetails.related.find((item) => item.kind === 'stock-journal')!;
    assert.ok(directedLink, 'movement=inbound&types=inbound,reversal 精确映射流水链接');
    assert.equal(directedLink.params.types, 'inbound');
    assertRelatedParses(directedDetails.related);
    assert.ok(
      directedDetails.items.some((row) => row.operationType.endsWith('.reverse')),
      '源明细含入库撤销行',
    );
    const directedRows = await journal({ ...directedLink.params, pageSize: '200' });
    assert.ok(directedRows.total > 0);
    assert.equal(directedRows.total, directedDetails.total, '流水 inbound 与明细入库方向+撤销范围一致');
    assert.ok(directedRows.items.every((row) => row.type === 'inbound'));

    const conflictCases: Record<string, string>[] = [
      { movement: 'inbound' },
      { movement: 'outbound' },
      { movement: 'inbound', types: 'inbound' },
      { movement: 'outbound', types: 'outbound' },
      { movement: 'outbound', types: 'inbound' },
      { movement: 'inbound', types: 'outbound' },
      { movement: 'inbound', types: 'correction' },
      { movement: 'inbound', types: 'inbound,correction' },
      { types: 'inbound' },
      { types: 'inbound,outbound' },
      { types: 'reversal' },
    ];
    for (const conflict of conflictCases) {
      const data = reportDetailsSchema.parse(
        await report('details', { ...base, product: 'RPT-P', ...conflict }),
      );
      assert.equal(
        data.related.some((item) => item.kind === 'stock-journal'),
        false,
        `方向/类型不可映射时抑制流水链接：${JSON.stringify(conflict)}`,
      );
      assertRelatedParses(data.related);
    }

    // R06：汇总 API 兼容接收旧方向/类型但不使用；meta.filters 与 related 均不携带。
    const summaryPlain = reportStockSummarySchema.parse(
      await report('stock-summary', { ...base, groupBy: 'product' }),
    );
    const summaryLegacy = reportStockSummarySchema.parse(
      await report('stock-summary', {
        ...base,
        groupBy: 'product',
        movement: 'inbound',
        movements: 'inbound,outbound',
        types: 'inbound,reversal',
      }),
    );
    assert.equal(summaryLegacy.total, summaryPlain.total);
    assert.deepEqual(summaryLegacy.items, summaryPlain.items);
    assert.deepEqual(summaryLegacy.chart.totals, summaryPlain.chart.totals);
    for (const key of ['movement', 'movements', 'types'])
      assert.equal(key in summaryLegacy.meta.filters, false, `汇总 meta.filters 不带 ${key}`);
    assert.equal(summaryLegacy.meta.filters.movements, undefined);
    for (const item of summaryLegacy.related)
      for (const key of ['movement', 'movements', 'types', 'groupBy', 'activity', 'trendMonths'])
        assert.equal(key in item.params, false, `汇总 related 不带 ${key}`);
    assertRelatedParses(summaryLegacy.related);
    // N15：汇总仓库 facet count 统一为报表行数（非不同商品数）。
    const summaryWarehouse = reportStockSummarySchema.parse(
      await report('stock-summary', { ...base, warehouseCodes: 'RPT-W1', groupBy: 'product' }),
    );
    assert.equal(summaryWarehouse.items.length, summaryWarehouse.total);
    assert.equal(
      summaryWarehouse.facets.warehouses.find((item) => item.value === 'RPT-W1')!.count,
      summaryWarehouse.items.filter((row) => row.warehouseCode === 'RPT-W1').length,
    );

    // R07：周转趋势区分 no-data / insufficient-points / unverifiable，并给出具体原因。
    const trendRange = {
      source: 'erp-product',
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      product: 'RPT-GAP',
    };
    const trend = reportTurnoverSchema.parse(await report('turnover', trendRange));
    assert.equal(trend.chart.empty, false);
    assert.ok(trend.chart.points.length >= 2);
    assert.ok(trend.chart.points.every((point) => point.turnoverDays === null));
    assert.equal(trend.chart.emptyReason, 'unverifiable');
    assert.ok(
      trend.chart.reasons.some((reason) => reason.includes('数据不足') || reason.includes('不足 2 个')),
      JSON.stringify(trend.chart.reasons),
    );
    assertRelatedParses(trend.related);
    const oneMonth = reportTurnoverSchema.parse(
      await report('turnover', { ...trendRange, toDay: '2026-01-31' }),
    );
    assert.equal(oneMonth.chart.emptyReason, 'insufficient-points');
    assert.ok(oneMonth.chart.reasons.some((reason) => reason.includes('不足 2 个完整月')));
    const noData = reportTurnoverSchema.parse(
      await report('turnover', { ...trendRange, product: 'RPT-NOT-EXIST' }),
    );
    assert.equal(noData.chart.empty, true);
    assert.equal(noData.chart.emptyReason, 'no-data');
    // N14：category 保留在生效筛选中，但不写入目标不支持的目标页参数。
    const category = reportTurnoverSchema.parse(
      await report('turnover', { ...trendRange, category: 'calculable' }),
    );
    assert.equal(category.meta.filters.category, 'calculable');
    for (const item of category.related) assert.equal('category' in item.params, false);
    assertRelatedParses(category.related);

    // R03/N13：库龄→明细去掉 cutoffDay/band/quick，保留期间与 asOf；流水目标去掉库龄专属参数。
    const agingQuery = {
      source: 'erp-product',
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      cutoffDay: '2026-03-31',
      product: 'RPT-P',
      band: 'over90',
      quick: 'all',
      asOf,
    };
    const aging = reportAgingSchema.parse(await report('aging', agingQuery));
    assertRelatedParses(aging.related);
    // P20-27/N12：覆盖率/超 90 天占比展示 1 位小数；未知保持 null。
    for (const row of aging.items)
      if (row.coverage !== null) assert.match(row.coverage, /^-?\d+\.\d%$/, `coverage 1 位：${row.coverage}`);
    if (aging.chart.over90Percent !== null)
      assert.match(aging.chart.over90Percent, /^-?\d+\.\d$/, 'over90Percent 1 位（字符串不带 %）');
    const agingDetails = aging.related.find((item) => item.kind === 'report-details')!;
    for (const key of ['cutoffDay', 'band', 'quick'])
      assert.equal(key in agingDetails.params, false, `库龄→明细不带 ${key}`);
    assert.equal(agingDetails.params.fromDay, agingQuery.fromDay);
    assert.equal(agingDetails.params.toDay, agingQuery.toDay);
    assert.equal(agingDetails.params.asOf, asOf);
    const agingJournal = aging.related.find((item) => item.kind === 'stock-journal')!;
    assert.equal(agingJournal.params.asOf, asOf);
    for (const key of ['cutoffDay', 'band', 'quick', 'basis', 'source', 'scope'])
      assert.equal(key in agingJournal.params, false, `库龄→流水不带 ${key}`);

    // N16：盘点差异→流水不再携带 basis=posted 等无意义条件。
    const variance = reportCountVarianceSchema.parse(
      await report('count-variance', { fromDay: '2026-01-01', toDay: '2026-03-31' }),
    );
    assertRelatedParses(variance.related);
    const varianceJournal = variance.related[0]!;
    assert.equal(varianceJournal.kind, 'stock-journal');
    for (const key of ['basis', 'scope', 'direction', 'sortBy', 'sortDirection'])
      assert.equal(key in varianceJournal.params, false, `盘点差异→流水不带 ${key}`);

    // N16：日期倒置/超长/未来分别给出具体中文原因。
    const inverted = await f.api
      .get('/api/v1/web/reports/details')
      .query({ ...base, product: 'RPT-P', fromDay: '2026-03-31', toDay: '2026-01-01' })
      .set('Cookie', f.cookie)
      .expect(422);
    assert.match(inverted.body.message, /开始日期不能晚于结束日期/);
    const tooLong = await f.api
      .get('/api/v1/web/reports/stock-summary')
      .query({ ...base, fromDay: '2025-01-01', toDay: '2026-03-31' })
      .set('Cookie', f.cookie)
      .expect(422);
    assert.match(tooLong.body.message, /不能超过 367 天/);
    const today = shanghaiToday();
    const nextDay = new Date(Date.parse(today + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
    const futureDay = new Date(Date.parse(nextDay + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
    const future = await f.api
      .get('/api/v1/web/reports/details')
      .query({ ...base, product: 'RPT-P', fromDay: nextDay, toDay: futureDay })
      .set('Cookie', f.cookie)
      .expect(422);
  assert.match(future.body.message, /截止日期不能晚于今天/);

    // R05/N13/N04：流水→明细/汇总保留 types/asOf/owner，丢 layer/sourceNo 等目标不支持条件；
    // 流水类型域不新增 reversal。
    const journalData = await journal({
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      product: 'RPT-P',
      types: 'outbound',
      pageSize: '200',
      asOf,
    });
    assert.ok(journalData.total > 0);
    assertRelatedParses(journalData.related);
    const journalDetails = journalData.related.find((item) => item.kind === 'report-details')!;
    assert.equal(journalDetails.params.movement, 'outbound');
    assert.equal(journalDetails.params.types, 'outbound,reversal');
    assert.equal(journalDetails.params.asOf, asOf);
    assert.equal(journalDetails.params.scope, 'inventory');
    assert.equal(journalDetails.params.source, undefined);
    const journalSummary = journalData.related.find((item) => item.kind === 'report-stock-summary')!;
    assert.equal('types' in journalSummary.params, false);
    assert.equal(journalSummary.params.scope, 'inventory');

    // t29 F-01：流水专属类型 adjustment/stocktake/import/unknown 及与可表达类型混合均无法
    // 范围精确映射明细 → 抑制明细链接（不再只做值域过滤）；summary 链接保留。
    for (const type of ['adjustment', 'stocktake', 'import', 'unknown']) {
      const data = await journal({
        fromDay: '2026-01-01',
        toDay: '2026-03-31',
        types: type,
        pageSize: '200',
      });
      assert.equal(
        data.related.some((item) => item.kind === 'report-details'),
        false,
        `流水 types=${type} 抑制明细链接`,
      );
      assert.ok(
        data.related.some((item) => item.kind === 'report-stock-summary'),
        '汇总链接不携带 types，保留',
      );
      assertRelatedParses(data.related);
    }
    const mixedJournal = await journal({
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      types: 'inbound,adjustment',
      pageSize: '200',
    });
    assert.equal(
      mixedJournal.related.some((item) => item.kind === 'report-details'),
      false,
      '不可表达类型混合时抑制明细链接（避免静默丢弃 adjustment 行）',
    );
    assert.ok(mixedJournal.related.some((item) => item.kind === 'report-stock-summary'));
    assertRelatedParses(mixedJournal.related);
    // 可表达组合：流水 types=inbound → 明细 movement=inbound + types=inbound,reversal；
    // 源/目标返回行范围（含撤销行）一致。
    const inboundJournal = await journal({
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      product: 'RPT-P',
      types: 'inbound',
      pageSize: '200',
    });
    assert.ok(inboundJournal.total > 0);
    const inboundDetailsLink = inboundJournal.related.find((item) => item.kind === 'report-details')!;
    assert.ok(inboundDetailsLink, '流水 inbound 精确映射明细链接');
    assert.equal(inboundDetailsLink.params.movement, 'inbound');
    assert.equal(inboundDetailsLink.params.types, 'inbound,reversal');
    assertRelatedParses(inboundJournal.related);
    const inboundDetailsRows = reportDetailsSchema.parse(
      await report('details', { ...inboundDetailsLink.params, pageSize: '200' }),
    );
    assert.equal(inboundDetailsRows.total, inboundJournal.total, '源流水 inbound 与目标明细范围一致');
    assert.ok(inboundDetailsRows.items.every((row) => row.directionLabel === '入库'));
    assert.ok(
      inboundDetailsRows.items.some((row) => row.operationType.endsWith('.reverse')),
      '目标明细含入库撤销行（与流水 inbound family 合并撤销一致）',
    );

    await f.api
      .get('/api/v1/web/stock/journal')
      .query({ fromDay: '2026-01-01', toDay: '2026-03-31', types: 'reversal' })
      .set('Cookie', f.cookie)
      .expect(422);

    // N16（P20-24/t25）：流水日期倒置/超长在 schema 前给出具体中文 REPORT_RANGE 422，
    // 不再落通用 VALIDATION_ERROR；合法/旧参数不回退，未来 asOf 仍为 REPORT_FUTURE。
    const journalInverted = await f.api
      .get('/api/v1/web/stock/journal')
      .query({ fromDay: '2026-03-31', toDay: '2026-01-31' })
      .set('Cookie', f.cookie)
      .expect(422);
    assert.equal(journalInverted.body.code, 'REPORT_RANGE');
    assert.match(journalInverted.body.message, /开始日期不能晚于结束日期/);
    assert.notEqual(journalInverted.body.code, 'VALIDATION_ERROR');
    const journalTooLong = await f.api
      .get('/api/v1/web/stock/journal')
      .query({ fromDay: '2025-01-01', toDay: '2026-03-31' })
      .set('Cookie', f.cookie)
      .expect(422);
    assert.equal(journalTooLong.body.code, 'REPORT_RANGE');
    assert.match(journalTooLong.body.message, /日期范围不能超过 367 天/);
    const legacyJournal = await f.api
      .get('/api/v1/web/stock/journal')
      .query({
        fromDay: '2026-01-01',
        toDay: '2026-03-31',
        warehouse: 'RPT-W1',
        product: 'RPT-P',
        types: 'outbound',
        pageSize: '20',
      })
      .set('Cookie', f.cookie)
      .expect(200);
    assert.ok(legacyJournal.body.data.total > 0, '合法日期与旧流水参数（warehouse/product/types）不回退');
    assert.ok(
      legacyJournal.body.data.items.every(
        (row: { type: string }) => row.type === 'outbound',
      ),
    );
    const futureAsOf = await f.api
      .get('/api/v1/web/stock/journal')
      .query({
        fromDay: '2026-01-01',
        toDay: '2026-03-31',
        asOf: '2099-01-01T00:00:00.000Z',
      })
      .set('Cookie', f.cookie)
      .expect(422);
    assert.equal(futureAsOf.body.code, 'REPORT_FUTURE');
    assert.match(futureAsOf.body.message, /数据截止时间不能晚于当前时间/);

    // P20 流水精确过滤 + N06 默认启用货主规则。
    const ownerCode = String((await f.db.get('SELECT code FROM master_owners WHERE is_default=1'))!.code);
    await reportMasters(f.db, 'RPT-P1X');
    await reportMasters(f.db, 'RPT-W1X');
    await insertJournal(f, {
      ownerCode,
      warehouseCode: 'RPT-W1',
      productCode: 'RPT-P1X',
      day: '2026-02-15 10:00:00',
      packages: 1,
      grams: 300_000,
    });
    await insertJournal(f, {
      ownerCode,
      warehouseCode: 'RPT-W1X',
      productCode: 'RPT-P1',
      day: '2026-02-16 10:00:00',
      packages: 1,
      grams: 300_000,
    });
    await f.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES('S9100','停用货主历史',0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    await insertJournal(f, {
      ownerCode: 'S9100',
      warehouseCode: 'RPT-W1',
      productCode: 'RPT-P1',
      day: '2026-02-17 10:00:00',
      packages: 1,
      grams: 300_000,
    });

    const fuzzy = await journal({
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      warehouse: 'RPT-W1',
      product: 'RPT-P1',
      pageSize: '200',
    });
    assert.ok(fuzzy.items.some((row) => row.productCode === 'RPT-P1X'), '旧模糊商品参数仍命中包含项');
    assert.ok(fuzzy.items.some((row) => row.warehouseCode === 'RPT-W1X'), '旧模糊仓库参数仍命中包含项');
    assert.equal(
      fuzzy.items.some((row) => row.ownerCode === 'S9100'),
      false,
      'N06：未选货主默认仅启用货主',
    );

    const exact = await journal({
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      warehouseCodes: 'RPT-W1',
      productCode: 'RPT-P1',
      pageSize: '200',
    });
    const exactItems = await (async () => {
      const all: typeof exact.items = [];
      for (let page = 1; page <= Math.ceil(exact.total / 200); page++) {
        const pageData = await journal({
          fromDay: '2026-01-01',
          toDay: '2026-03-31',
          warehouseCodes: 'RPT-W1',
          productCode: 'RPT-P1',
          pageSize: '200',
          page: String(page),
        });
        all.push(...pageData.items);
      }
      return all;
    })();
    assert.ok(exact.total > 0);
    assert.ok(exactItems.every((row) => row.warehouseCode === 'RPT-W1'));
    assert.ok(exactItems.every((row) => row.productCode === 'RPT-P1'));
    assert.equal(
      exactItems.some((row) => row.productCode === 'RPT-P1X' || row.warehouseCode === 'RPT-W1X'),
      false,
      '精确参数不命中包含项（003 不命中 1003）',
    );
    assert.equal(
      exactItems.some((row) => row.ownerCode === 'S9100'),
      false,
      'N06：停用货主历史默认不出现',
    );

    const inactive = await journal({
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      warehouseCodes: 'RPT-W1',
      productCode: 'RPT-P1',
      owner: 'S9100',
      types: 'inbound,outbound,correction',
      pageSize: '200',
    });
    assert.equal(inactive.total, 1, 'N06：显式选择停用货主可查看历史流水');
    assert.equal(inactive.items[0]!.ownerCode, 'S9100');
    assertRelatedParses(inactive.related);
    const inactiveDetails = inactive.related.find((item) => item.kind === 'report-details')!;
    assert.equal(inactiveDetails.params.owner, 'S9100');
    assert.equal(inactiveDetails.params.warehouseCodes, 'RPT-W1');
    assert.equal(inactiveDetails.params.productCode, 'RPT-P1');
    assert.equal(inactiveDetails.params.types, 'inbound,outbound,reversal,correction');

    // 精确参数与旧模糊参数并存时按 AND 生效。
    const combined = await journal({
      fromDay: '2026-01-01',
      toDay: '2026-03-31',
      warehouse: 'RPT-W1',
      product: 'RPT-P1',
      warehouseCodes: 'RPT-W1',
      productCode: 'RPT-P1',
      pageSize: '200',
    });
    assert.equal(combined.total, exact.total);
    assert.deepEqual(
      combined.items.map((row) => row.id),
      exact.items.map((row) => row.id),
    );
  } finally {
    await f.dispose();
  }
});

test('P20 R05 correction 正向回归：明细/流水筛选、相关链接与返回行', async () => {
  const c = await shipmentCorrectionFixture();
  try {
    await c.send(`${c.path}/corrections`, await correctionInput(c, 2, 50)).expect(200);
    const today = shanghaiToday();
    const readDetails = async (extra: Record<string, string>) =>
      reportDetailsSchema.parse(
        (
          await c.web
            .get('/api/v1/web/reports/details')
            .query({
              source: 'erp-product',
              fromDay: today,
              toDay: today,
              product: 'ACR-032',
              pageSize: '200',
              ...extra,
            })
            .expect(200)
        ).body.data,
      );
    const details = reportDetailsSchema.parse(
      (
        await c.web
          .get('/api/v1/web/reports/details')
          .query({
            source: 'erp-product',
            fromDay: today,
            toDay: today,
            product: 'ACR-032',
            types: 'correction',
            pageSize: '200',
          })
          .expect(200)
      ).body.data,
    );
    assert.ok(details.total > 0, '明细 correction 查询返回行');
    assert.ok(details.items.every((row) => row.operationType === 'stock.correct'));
    assert.ok(details.items.every((row) => row.operationLabel.includes('更正')));
    const detailsJournal = details.related.find((item) => item.kind === 'stock-journal')!;
    assert.equal(detailsJournal.params.types, 'correction');
    assertRelatedParses(details.related);

    const journal = stockJournalReportSchema.parse(
      (
        await c.web
          .get('/api/v1/web/stock/journal')
          .query({
            fromDay: today,
            toDay: today,
            productCode: 'ACR-032',
            types: 'correction',
            pageSize: '200',
          })
          .expect(200)
      ).body.data,
    );
    assert.ok(journal.total > 0, '流水 correction 查询返回行');
    assert.ok(journal.items.every((row) => row.type === 'correction' && row.typeLabel === '更正'));
    assert.ok(journal.facets.types.some((item) => item.value === 'correction'));
    assertRelatedParses(journal.related);
    const journalDetails = journal.related.find((item) => item.kind === 'report-details')!;
    assert.equal(journalDetails.params.types, 'correction');
    assert.equal(journalDetails.params.scope, 'inventory');
    assert.equal(journalDetails.params.asOf, undefined);

    // t29 F-02（真实 correction fixture）：明细方向筛选会包含 stock.correct（family 归入入/出库）；
    // 单方向无法在流水按方向拆分更正 → 抑制流水链接；双向可精确映射为 inbound,outbound,correction。
    const outboundDirection = await readDetails({ movement: 'outbound' });
    assert.ok(
      outboundDirection.items.some((row) => row.operationType === 'stock.correct'),
      'movement=outbound 源明细含更正行',
    );
    assert.equal(
      outboundDirection.related.some((item) => item.kind === 'stock-journal'),
      false,
      '单方向含关联更正无法按方向拆分 → 抑制流水链接',
    );
    assertRelatedParses(outboundDirection.related);

    const inboundDirection = await readDetails({ movement: 'inbound' });
    assert.equal(
      inboundDirection.related.some((item) => item.kind === 'stock-journal'),
      false,
      'movement=inbound 同样无法按方向拆分更正 → 抑制流水链接',
    );
    assertRelatedParses(inboundDirection.related);

    const bothDirections = await readDetails({ movements: 'inbound,outbound' });
    assert.ok(
      bothDirections.items.some((row) => row.operationType === 'stock.correct'),
      'movements=inbound,outbound 源明细含更正行',
    );
    const bothDirectionsLink = bothDirections.related.find((item) => item.kind === 'stock-journal')!;
    assert.ok(bothDirectionsLink, '双向范围可精确映射流水链接');
    assert.equal(bothDirectionsLink.params.types, 'inbound,outbound,correction');
    assertRelatedParses(bothDirections.related);
    const bothDirectionsJournal = stockJournalReportSchema.parse(
      (
        await c.web
          .get('/api/v1/web/stock/journal')
          .query({ ...bothDirectionsLink.params, pageSize: '200' })
          .expect(200)
      ).body.data,
    );
    assert.equal(
      bothDirectionsJournal.total,
      bothDirections.total,
      'movements=双向明细与流水返回行数一致（保留更正行）',
    );
    assert.ok(
      bothDirectionsJournal.items.some((row) => row.type === 'correction'),
      '目标流水含更正行',
    );
    assert.ok(
      bothDirectionsJournal.items.every((row) =>
        ['inbound', 'outbound', 'correction'].includes(row.type),
      ),
    );
  } finally {
    await c.dispose();
  }
});

test('P20 t61 N12：单件重量 1 位 kg（其他 kilograms 3 位）、百分比 1 位与零/未知', () => {
  const pieceField = listFields['report-details'].find((field) => field.key === 'pieceWeightGrams')!;
  assert.equal(pieceField.type, 'kilograms');
  assert.equal(listCellText('report-details', pieceField, { pieceWeightGrams: 305_500 }), '305.5');
  assert.equal(listCellText('report-details', pieceField, { pieceWeightGrams: 305_000 }), '305.0');
  assert.equal(listCellText('report-details', pieceField, { pieceWeightGrams: 0 }), '0.0');
  assert.equal(listCellText('report-details', pieceField, { pieceWeightGrams: null }), '-');
  assert.equal(
    exportCellText('report-details', pieceField, { pieceWeightGrams: 305_500 }),
    '305.5',
    '导出与表格/API 同一 1 位 kg 字符串',
  );

  // 非 pieceWeightGrams 的 kilograms 字段仍为 3 位，不泛化。
  const genericKg = { ...pieceField, key: 'otherWeightGrams' };
  assert.equal(listCellText('report-details', genericKg, { otherWeightGrams: 305_500 }), '305.500');
  assert.equal(listCellText('report-details', genericKg, { otherWeightGrams: 0 }), '0.000');
  assert.equal(listCellText('report-details', genericKg, { otherWeightGrams: null }), '-');

  // coverage 文本列沿用 API 1 位字符串（导出不二次舍入），未知为 '-'。
  const coverageField = listFields['report-aging'].find((field) => field.key === 'coverage')!;
  assert.equal(listCellText('report-aging', coverageField, { coverage: '80.0%' }), '80.0%');
  assert.equal(listCellText('report-aging', coverageField, { coverage: '0.0%' }), '0.0%');
  assert.equal(listCellText('report-aging', coverageField, { coverage: null }), '-');
  assert.equal(exportCellText('report-aging', coverageField, { coverage: '80.0%' }), '80.0%');
});
