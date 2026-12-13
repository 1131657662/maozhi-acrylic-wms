import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Correction, Detail } from '@wms/contracts';
import { effectiveLine, effectiveShipment, type EffectiveContext } from '../src/features/corrections/effective.ts';
import type { ShipmentBasis } from '../src/features/corrections/shipment-basis.ts';
import { shipmentDisplay } from '../src/features/shipments/display.ts';

const quantity = (packages: number) => ({ packages, weightGrams: packages * 300000 });
const original = { id: 'line', productCode: 'P1', productName: '测试商品', ...quantity(100) };
const shipments: ShipmentBasis[] = [40, 60].map((packages, i) => ({
  shipmentLineId: String(i + 1),
  shipmentId: `shipment${i + 1}`,
  seq: i + 1,
  vehicleNo: '测试车',
  shippedAt: '',
  lineId: 'line',
  productCode: 'P1',
  disposition: 'shipped' as const,
  original: quantity(packages),
  journalId: BigInt(i * 10 + 1),
}));
function correction(input: {
  id?: string;
  target?: string;
  before: number;
  after: number;
  offset?: boolean;
}): Correction {
  return {
    id: input.id ?? 'correction',
    number: 'GZ-001',
    kind: 'outbound',
    originalId: 'order',
    previousCorrectionId: null,
    revision: 1,
    reason: '核对数量',
    actor: 'owner',
    createdAt: '',
    operationId: 'operation',
    offsetOperationId: input.offset ? 'reverse' : null,
    lines: [
      {
        originalLineId: 'line',
        shipmentLineId: input.target ?? null,
        measureMode: 'package_tonne',
        productCode: 'P1',
        before: quantity(input.before),
        after: quantity(input.after),
        delta: quantity(input.after - input.before),
        buckets: [],
      },
    ],
  };
}
function context(journals: [string, bigint][] = [['correction', 15n]]): EffectiveContext {
  return { shipments, correctionJournals: new Map(journals) };
}
test('effective quantities retain shipment-specific before values when more shipments follow', () => {
  const record = correction({ target: '1', before: 40, after: 30 });
  const result = effectiveLine(original, [record], context([['correction', 5n]]));
  assert.deepEqual(result.effective, quantity(90));
  assert.deepEqual(effectiveShipment(shipments[0]!, [record]).effective, quantity(30));
  assert.deepEqual(effectiveShipment(shipments[1]!, [record]).effective, quantity(60));
});
test('NULL legacy corrections use order quantity at correction time, not future shipments', () => {
  const record = correction({ before: 40, after: 30 });
  assert.deepEqual(effectiveLine(original, [record], context([['correction', 5n]])).effective, quantity(90));
  assert.deepEqual(effectiveShipment(shipments[0]!, [record]).effective, quantity(40));
});
test('legacy order delta and targeted shipment delta are counted once with independent before values', () => {
  const records = [
    correction({ id: 'legacy', before: 100, after: 90 }),
    correction({ target: '2', before: 60, after: 50 }),
  ];
  const result = effectiveLine(
    original,
    records,
    context([
      ['legacy', 12n],
      ['correction', 15n],
    ]),
  );
  assert.deepEqual(result.effective, quantity(80));
  assert.deepEqual(result.delta, quantity(-20));
  assert.deepEqual(effectiveShipment(shipments[1]!, records).effective, quantity(50));
});
test('offset corrections remain verifiable evidence but no longer affect effective quantity', () => {
  const records = [
    correction({ id: 'first', target: '2', before: 60, after: 50, offset: true }),
    correction({ target: '2', before: 50, after: 45, offset: true }),
  ];
  assert.deepEqual(
    effectiveLine(
      original,
      records,
      context([
        ['first', 12n],
        ['correction', 15n],
      ]),
    ).effective,
    quantity(100),
  );
  assert.deepEqual(effectiveShipment(shipments[1]!, records).effective, quantity(60));
});
test('future shipment references and mismatched shipment before quantities are rejected', () => {
  assert.throws(
    () => effectiveLine(original, [correction({ target: '2', before: 60, after: 50 })], context([['correction', 5n]])),
    /尚未发货/,
  );
  assert.throws(
    () => effectiveLine(original, [correction({ target: '2', before: 100, after: 90 })], context()),
    /更正前值/,
  );
});
/**
 * P15-A：短关/撤销/作废的「待发 0」是状态门禁，不是把有效已发重算成计划量。
 * 样本 CK-20261112-005：计划 100、有效已发 80、待发 20；短关后只把待发归零。
 */
test('terminal order keeps effective shipped and gates pending to zero', () => {
  const order = (status: string, actual: number, corrected: number, cancelled: number) =>
    ({
      id: 'order',
      status,
      revision: 1,
      digest: 'a'.repeat(64),
      vehicleNo: '测试车',
      plannedPackages: 100,
      plannedWeightGrams: 30000000,
      actualPackages: actual,
      actualWeightGrams: actual * 300000,
      remainingPackages: 0,
      remainingWeightGrams: 0,
      facts: [],
      lines: [
        {
          id: 'line',
          productCode: 'P1',
          productName: '测试商品',
          contractNo: null,
          memo: null,
          measureMode: 'package_tonne',
          plannedPackages: 100,
          plannedWeightGrams: 30000000,
          actualPackages: actual,
          actualWeightGrams: actual * 300000,
          cancelledPackages: cancelled,
          cancelledWeightGrams: cancelled * 300000,
          pendingClosed: cancelled > 0,
        },
      ],
      corrections: {
        lines: [{ originalLineId: 'line', productCode: 'P1', effective: quantity(corrected), delta: quantity(0) }],
        effective: quantity(corrected),
      },
    }) as unknown as Detail;
  const triplet = (status: string, actual: number, corrected: number, cancelled: number) => {
    const line = shipmentDisplay(order(status, actual, corrected, cancelled)).lines[0]!;
    return [line.plannedPackages, line.effectivePackages, line.remainingPackages];
  };
  assert.deepEqual(triplet('partially_shipped', 100, 80, 0), [100, 80, 20], '部分发货：有效已发 80、待发 20');
  assert.deepEqual(triplet('short_closed', 100, 80, 20), [100, 80, 0], '短关：待发 0，有效已发仍 80');
  assert.deepEqual(triplet('cancelled', 100, 100, 0), [100, 100, 0], '撤销：更正被冲销回原始 100，待发 0');
  assert.deepEqual(triplet('voided', 0, 0, 0), [100, 0, 0], '作废：未发货，有效已发 0、待发 0');
});
