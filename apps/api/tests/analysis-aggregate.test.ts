import test from 'node:test';
import assert from 'node:assert/strict';
import type { AnalysisQuery } from '@wms/contracts';
import type { LedgerEvent } from '../src/features/reports/types.ts';
import { heatmapSeries, movementAggregation, resolveGoLiveDate } from '../src/features/analysis/aggregate.ts';

const query: AnalysisQuery = { fromDay: '2026-11-01', toDay: '2026-11-30', basis: 'posted' };

function event(input: {
  family: 'inbound' | 'outbound';
  productCode: string;
  partnerCode?: string | null;
  grams: number;
  localTime?: string | null;
}): LedgerEvent {
  return {
    family: input.family,
    productCode: input.productCode,
    partnerCode: input.partnerCode ?? null,
    weightGrams: input.grams,
    packages: 1,
    localTime: input.localTime === undefined ? '2026-11-03 12:00:00.000000' : input.localTime,
  } as LedgerEvent;
}

test('analysis aggregates effective flows and uses business-code tie breaks', () => {
  const result = movementAggregation(
    [
      event({ family: 'outbound', productCode: 'SKU-Z', partnerCode: 'CUS-B', grams: 500 }),
      event({ family: 'outbound', productCode: 'SKU-A', partnerCode: 'CUS-A', grams: 500 }),
      event({ family: 'inbound', productCode: 'SKU-B', partnerCode: 'SUP-C', grams: 9_000 }),
      event({ family: 'inbound', productCode: 'SKU-A', partnerCode: 'SUP-B', grams: 300 }),
      event({ family: 'inbound', productCode: 'SKU-Z', partnerCode: 'SUP-A', grams: 300 }),
    ],
    query,
  );

  assert.deepEqual(
    result.tops.products.map((item) => item.code),
    ['SKU-A', 'SKU-Z'],
  );
  assert.deepEqual(
    result.tops.customers.map((item) => item.code),
    ['CUS-A', 'CUS-B'],
  );
  assert.deepEqual(
    result.tops.suppliers.map((item) => item.code),
    ['SUP-C', 'SUP-A', 'SUP-B'],
  );
  assert.equal(result.tops.products[0]?.rankedGrams, 500);
  assert.equal(result.tops.products[0]?.inboundGrams, 300);
  assert.equal(result.comparison.current.outboundGrams, 1000);
  assert.deepEqual(
    result.monthly.find((point) => point.month === '2026-11'),
    {
      month: '2026-11',
      inboundGrams: 9600,
      outboundGrams: 1000,
      inboundPackages: 3,
      outboundPackages: 2,
    },
  );
  assert.equal(result.monthly.length, 12);
});

test('all 183 verified days use unsigned throughput and retain the signed balance', () => {
  for (const [inbound, outbound, throughput, net] of [
    [67_262_500, 5_098_500, 72_361_000, 62_164_000],
    [5_000_000, 5_000_000, 10_000_000, 0],
    [-200, -300, 500, 100],
  ] as const) {
    const movement = movementAggregation(
      [
        event({ family: 'inbound', productCode: 'SKU', grams: inbound }),
        event({ family: 'outbound', productCode: 'SKU', grams: outbound }),
      ],
      query,
    );
    const { days } = heatmapSeries(movement, resolveGoLiveDate('2025-01-01', null));
    assert.equal(days.length, 183);
    assert.ok(days.every((day) => day.throughputGrams !== null && day.throughputGrams >= 0));
    assert.deepEqual(
      days.find((day) => day.day === '2026-11-03'),
      {
        day: '2026-11-03',
        inboundGrams: inbound,
        outboundGrams: -outbound,
        throughputGrams: throughput,
        netGrams: net,
      },
    );
  }
});

test('Top rankings remain stable when tied events arrive in a different order', () => {
  const rows = [
    event({ family: 'outbound', productCode: 'SKU-Z', grams: 500 }),
    event({ family: 'outbound', productCode: 'SKU-A', grams: 500 }),
  ];
  const rankCodes = (events: LedgerEvent[]) =>
    movementAggregation(events, query).tops.products.map((item) => item.code);
  assert.deepEqual(rankCodes(rows), ['SKU-A', 'SKU-Z']);
  assert.deepEqual(rankCodes([...rows].reverse()), ['SKU-A', 'SKU-Z']);
});

test('analysis heatmap preserves verified zero separately from unknown dates', () => {
  const start = resolveGoLiveDate('2025-01-01', null);
  const empty = heatmapSeries(movementAggregation([], query), start);
  assert.equal(empty.days.length, 183);
  assert.ok(empty.days.every((point) => point.throughputGrams === 0 && point.netGrams === 0));

  const unknown = heatmapSeries(
    movementAggregation([event({ family: 'outbound', productCode: 'SKU-A', grams: 100, localTime: null })], query),
    start,
  );
  assert.equal(unknown.days.length, 183);
  assert.ok(unknown.days.every((point) => point.throughputGrams === null && point.netGrams === null));
});

test('configured start wins; the inclusive boundary separates unknown, no movement and signed flows', () => {
  const start = resolveGoLiveDate('2026-11-02', '2024-12-31');
  const rows = [
    event({ family: 'outbound', productCode: 'SKU', grams: 700 }),
    event({ family: 'inbound', productCode: 'SKU', grams: 400 }),
  ];
  const heatmap = heatmapSeries(movementAggregation(rows, query), start);
  assert.equal(heatmap.goLiveSource, 'configured');
  assert.deepEqual(heatmap.days.filter(({ day }) => day >= '2026-11-01').slice(0, 4), [
    { day: '2026-11-01', inboundGrams: null, outboundGrams: null, throughputGrams: null, netGrams: null },
    { day: '2026-11-02', inboundGrams: 0, outboundGrams: 0, throughputGrams: 0, netGrams: 0 },
    { day: '2026-11-03', inboundGrams: 400, outboundGrams: -700, throughputGrams: 1100, netGrams: -300 },
    { day: '2026-11-04', inboundGrams: 0, outboundGrams: 0, throughputGrams: 0, netGrams: 0 },
  ]);
});

test('missing configuration falls back to the posted day even outside the window; missing evidence never yields zero', () => {
  assert.deepEqual(resolveGoLiveDate(null, '2024-01-01'), { date: '2024-01-01', source: 'earliest-movement' });
  for (const start of [resolveGoLiveDate(null, null), resolveGoLiveDate('2026-02-30', '2024-01-01')]) {
    const heatmap = heatmapSeries(movementAggregation([], query), start);
    assert.equal(heatmap.goLiveSource, 'unavailable');
    assert.ok(heatmap.days.every((day) => day.throughputGrams === null && day.netGrams === null));
  }
  const reverse = event({ family: 'outbound', productCode: 'SKU', grams: -700 });
  assert.equal(
    heatmapSeries(movementAggregation([reverse], query), resolveGoLiveDate(null, '2024-01-01')).days.find(
      (row) => row.day === '2026-11-03',
    )?.netGrams,
    700,
  );
});

test('Top rankings only include the selected range', () => {
  const result = movementAggregation(
    [
      event({ family: 'outbound', productCode: 'SKU-A', grams: 100 }),
      event({ family: 'outbound', productCode: 'SKU-Z', grams: 999, localTime: '2026-10-31 23:59:59.000000' }),
    ],
    query,
  );
  assert.deepEqual(
    result.tops.products.map((item) => item.code),
    ['SKU-A'],
  );
});
