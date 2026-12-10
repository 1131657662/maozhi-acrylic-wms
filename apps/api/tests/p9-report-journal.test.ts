import test from 'node:test';
import assert from 'node:assert/strict';
import { stockJournalReportSchema } from '@wms/contracts';
import { reportFixture } from './report-fixture.ts';
import { decimalToGrams } from '../src/db/weight.ts';

const range = { fromDay: '2026-01-01', toDay: '2026-03-31', product: 'RPT-P', pageSize: '20' };

test('P9 库存流水：复用 stock_journal，分页/筛选/合计/KPI/facet 同快照', async () => {
  const f = await reportFixture();
  try {
    const read = async (query: Record<string, string>) =>
      stockJournalReportSchema.parse(
        (
          await f.api
            .get('/api/v1/web/stock/journal')
            .query(query)
            .set('Cookie', f.cookie)
            .expect(200)
        ).body.data,
      );
    const data = await read(range);
    assert.ok(data.items.length > 0);
    assert.equal(data.watermarks.asOf, data.asOf);
    assert.ok(data.watermarks.journalMaxId > 0);
    assert.equal(data.totals.movementCount, data.total);
    assert.equal(data.emptyReason, null);
    assert.ok(data.summary.kpis.some((item) => item.key === 'inboundGrams'));
    assert.ok(data.facets.warehouses.length > 0);
    assert.ok(data.facets.types.length > 0);
    for (const row of data.items) {
      assert.ok(row.typeLabel.length > 0);
      assert.ok(['入库', '出库', '调整'].includes(row.directionLabel));
      assert.ok(Date.parse(row.createdAt) > 0);
      assert.equal(row.checkState, row.beforePackages === null ? '不可验证' : '可验证');
    }

    const outbound = await read({ ...range, types: 'outbound' });
    assert.ok(outbound.items.length > 0);
    assert.ok(outbound.items.every((row) => row.type === 'outbound' && row.directionLabel === '出库'));

    const aggregate = await read({ ...range, layer: 'aggregate' });
    assert.ok(aggregate.items.every((row) => row.inventoryLayer === 'aggregate'));

    const empty = await read({ ...range, product: 'RPT-NOT-EXIST' });
    assert.equal(empty.total, 0);
    assert.equal(empty.emptyReason, 'no-data');
    assert.equal(empty.items.length, 0);

    await f.api
      .get('/api/v1/web/stock/journal')
      .query({ ...range, asOf: '2099-01-01T00:00:00.000Z' })
      .set('Cookie', f.cookie)
      .expect(422);
    await f.api
      .get('/api/v1/web/stock/journal')
      .query({ ...range, fromDay: '2026-04-01' })
      .set('Cookie', f.cookie)
      .expect(422);
    console.log(
      'P9_JOURNAL',
      JSON.stringify({ total: data.total, layers: data.facets.layers, asOf: data.asOf }),
    );
  } finally {
    await f.dispose();
  }
});

test('P9 库存流水：asOf 同时是数据上界与快照水位，期末结存按同 asOf 截断', async () => {
  const f = await reportFixture();
  try {
    const read = async (query: Record<string, string>) =>
      stockJournalReportSchema.parse(
        (
          await f.api
            .get('/api/v1/web/stock/journal')
            .query(query)
            .set('Cookie', f.cookie)
            .expect(200)
        ).body.data,
      );
    const cell = { ...range, product: 'RPT-P1', warehouse: 'RPT-W1', pageSize: '200' };
    const full = await read(cell);
    assert.ok(full.total > 0);
    const early = await read({ ...cell, asOf: '2025-12-01T00:00:00Z' });
    assert.equal(early.total, 0);
    assert.equal(early.watermarks.journalMaxId, 0);
    assert.equal(early.totals.closingPackages, null);
    assert.equal(early.totals.closingGrams, null);
    assert.equal(early.emptyReason, 'no-data');
    const mid = await read({ ...cell, asOf: '2026-02-15T00:00:00Z' });
    assert.equal(mid.asOf, '2026-02-15T00:00:00.000Z');
    assert.equal(mid.watermarks.asOf, mid.asOf);
    assert.ok(mid.total > 0 && mid.total < full.total);
    assert.ok(mid.watermarks.journalMaxId < full.watermarks.journalMaxId);
    assert.ok(
      mid.items.every((row) => Date.parse(row.createdAt) < Date.parse('2026-02-15T00:00:00Z')),
    );
    const last = await f.db.get(
      `SELECT packages_after,tonnes_after FROM stock_journal
      WHERE warehouse_code='RPT-W1' AND product_code='RPT-P1' AND source_del_flag=0
        AND packages_after IS NOT NULL AND tonnes_after IS NOT NULL
        AND DATE_ADD(created_at,INTERVAL 8 HOUR)<?
      ORDER BY id DESC LIMIT 1`,
      ['2026-02-15 08:00:00.000'],
    );
    assert.ok(last, 'fixture 应有 asOf 之前的末笔余额');
    assert.equal(mid.totals.closingPackages, Number(last.packages_after));
    assert.equal(mid.totals.closingGrams, decimalToGrams(last.tonnes_after));
    console.log(
      'P9_JOURNAL_ASOF',
      JSON.stringify({
        early: early.total,
        mid: mid.total,
        full: full.total,
        midWatermark: mid.watermarks.journalMaxId,
      }),
    );
  } finally {
    await f.dispose();
  }
});
