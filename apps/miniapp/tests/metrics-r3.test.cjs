const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  computeOrderMetrics,
  computeLineMetrics,
  pendingConfirmation,
  confirmedActual,
  lineConfirmedActual,
} = require('../utils/metrics');

function makeOrder(overrides = {}) {
  return Object.assign(
    {
      id: 'order-1',
      status: 'confirmed',
      plannedPackages: 20,
      plannedWeightGrams: 500000,
      // 原始/整单累计值：仅用于证明 metrics 不读取它们。
      actualPackages: 10,
      actualWeightGrams: 250000,
      scanPackages: 99,
      scanWeightGrams: 9999999,
    },
    overrides,
  );
}

function makeLine(overrides = {}) {
  return Object.assign(
    {
      id: 'line-1',
      lineNo: 1,
      measureMode: 'piece_weight',
      plannedPackages: 10,
      plannedWeightGrams: 250000,
      actualPackages: 10,
      actualWeightGrams: 250000,
    },
    overrides,
  );
}

function makeWorkList(overrides = {}) {
  const items = overrides.items || [
    {
      id: 'item-1',
      lineId: 'line-1',
      lineNo: 1,
      status: 'active',
      reviewStatus: null,
      pieceCount: 2,
      weightGrams: 50000,
    },
  ];
  return Object.assign(
    {
      session: { id: 's1', tripId: 'trip-2', tripNo: 2, tripVehicleNo: '沪A12345', status: 'closed', attemptNo: 1 },
      order: { id: 'order-1', orderNo: 'OUT-001', status: 'confirmed' },
      lines: [
        { id: 'line-1', lineNo: 1, plannedPackages: 10, plannedWeightGrams: 250000 },
        { id: 'line-2', lineNo: 2, plannedPackages: 10, plannedWeightGrams: 250000 },
      ],
      items,
      events: [],
      summary: {
        itemCount: 1,
        packages: 2,
        weightGrams: 50000,
        pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
      },
      confirmed: {
        matched: true,
        packages: 2,
        weightGrams: 50000,
        lines: [
          { lineId: 'line-1', packages: 2, weightGrams: 50000 },
          { lineId: 'line-2', packages: 0, weightGrams: 0 },
        ],
      },
    },
    overrides,
  );
}

test('A 第二趟：上一趟原始实发 10 不冲减本趟；未匹配一律待确认，匹配后只显示本趟有效 2', () => {
  const order = makeOrder();
  const secondTripUnconfirmed = makeWorkList({
    confirmed: {
      matched: false,
      packages: null,
      weightGrams: null,
      lines: [
        { lineId: 'line-1', packages: null, weightGrams: null },
        { lineId: 'line-2', packages: null, weightGrams: null },
      ],
    },
  });
  const pending = computeOrderMetrics(order, secondTripUnconfirmed);
  assert.equal(pending.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(pending.actual.displayText, '待确认');
  assert.equal(pending.unconfirmed.displayText, '待确认');
  assert.equal(pending.source.confirmedMatched, false);
  assert.equal(pending.source.confirmedActual, null);
  assert.equal(pending.source.pendingDiff, null);
  assert.equal(JSON.stringify(pending).includes('10 包'), false);

  const pendingLine = computeLineMetrics(order, makeLine(), secondTripUnconfirmed);
  assert.equal(pendingLine.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(pendingLine.actual.displayText, '待确认');
  assert.equal(pendingLine.unconfirmed.displayText, '待确认');

  // 本趟确认后 matched=true 且 effective 值为本趟 2，不显示上一趟/整单 10。
  const secondTripMatched = makeWorkList({
    confirmed: {
      matched: true,
      packages: 2,
      weightGrams: 50000,
      lines: [
        { lineId: 'line-1', packages: 2, weightGrams: 50000 },
        { lineId: 'line-2', packages: 0, weightGrams: 0 },
      ],
    },
  });
  const confirmed = computeOrderMetrics(order, secondTripMatched);
  assert.equal(confirmed.actual.displayText, '2 包 / 0.0500 吨');
  assert.equal(confirmed.unconfirmed.displayText, '0 件 / 0.0000 吨');
  assert.equal(confirmed.source.confirmedActual.packages, 2);
  assert.equal(JSON.stringify(confirmed).includes('10 包'), false);
});

test('A 实发更正：confirmed effective（8）覆盖原始实际（10），并用于未确认差额', () => {
  const order = makeOrder({ actualPackages: 10, actualWeightGrams: 250000 });
  const workList = makeWorkList({
    items: [
      { id: 'item-1', lineId: 'line-1', lineNo: 1, status: 'active', reviewStatus: null, pieceCount: 3, weightGrams: 75000 },
    ],
    summary: {
      itemCount: 1,
      packages: 3,
      weightGrams: 75000,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
    confirmed: {
      matched: true,
      packages: 8,
      weightGrams: 200000,
      lines: [
        { lineId: 'line-1', packages: 2, weightGrams: 50000 },
        { lineId: 'line-2', packages: 6, weightGrams: 150000 },
      ],
    },
  });
  const orderMetrics = computeOrderMetrics(order, workList);
  assert.equal(orderMetrics.actual.displayText, '8 包 / 0.2000 吨');
  assert.equal(orderMetrics.unconfirmed.displayText, '0 件 / 0.0000 吨');
  assert.equal(orderMetrics.actual.displayText.includes('10 包'), false);

  const correctedLine = computeLineMetrics(order, makeLine(), workList);
  assert.equal(correctedLine.actual.displayText, '2 件 / 0.0500 吨');
  assert.equal(correctedLine.unconfirmed.displayText, '1 件 / 0.0250 吨');
  assert.equal(correctedLine.source.confirmedActual.packages, 2);
  const otherLine = computeLineMetrics(order, makeLine({ id: 'line-2', lineNo: 2 }), workList);
  // line-2 当前没有有效作业项（registered=0），实际有效确认 6 > 0，clamp 为 0。
  assert.equal(otherLine.actual.displayText, '6 件 / 0.1500 吨');
  assert.equal(otherLine.unconfirmed.displayText, '0 件 / 0.0000 吨');
});

test('A offset/撤销更正：有效值归零或回退时只显示 effective；匹配时 0 合法，未匹配不显示 0', () => {
  const order = makeOrder({ actualPackages: 10, actualWeightGrams: 250000 });
  // 撤销/offset 后有效实发归零，但 registered 仍为 2：未确认余量为 2，不得把 0 当已确认。
  const revoked = makeWorkList({
    confirmed: {
      matched: true,
      packages: 0,
      weightGrams: 0,
      lines: [
        { lineId: 'line-1', packages: 0, weightGrams: 0 },
        { lineId: 'line-2', packages: 0, weightGrams: 0 },
      ],
    },
  });
  const revokedMetrics = computeOrderMetrics(order, revoked);
  assert.equal(revokedMetrics.actual.available, true);
  assert.equal(revokedMetrics.actual.displayText, '0 包 / 0.0000 吨');
  assert.equal(revokedMetrics.unconfirmed.displayText, '2 件 / 0.0500 吨');
  const revokedLine = computeLineMetrics(order, makeLine(), revoked);
  assert.equal(revokedLine.actual.displayText, '0 件 / 0.0000 吨');
  assert.equal(revokedLine.unconfirmed.displayText, '2 件 / 0.0500 吨');

  // offset 回退：10 -> 6；原始仍为 10。
  const rolledBack = makeWorkList({
    confirmed: {
      matched: true,
      packages: 6,
      weightGrams: 150000,
      lines: [
        { lineId: 'line-1', packages: 6, weightGrams: 150000 },
        { lineId: 'line-2', packages: 0, weightGrams: 0 },
      ],
    },
  });
  const rolledBackMetrics = computeOrderMetrics(order, rolledBack);
  assert.equal(rolledBackMetrics.actual.displayText, '6 包 / 0.1500 吨');
  assert.equal(rolledBackMetrics.unconfirmed.displayText, '0 件 / 0.0000 吨');
  assert.equal(rolledBackMetrics.actual.displayText.includes('10 包'), false);

  // 未匹配时即使服务端给 0 也显示待确认，不算已核对。
  const unmatchedZero = makeWorkList({
    confirmed: {
      matched: false,
      packages: 0,
      weightGrams: 0,
      lines: [
        { lineId: 'line-1', packages: 0, weightGrams: 0 },
        { lineId: 'line-2', packages: 0, weightGrams: 0 },
      ],
    },
  });
  const unmatchedMetrics = computeOrderMetrics(order, unmatchedZero);
  assert.equal(unmatchedMetrics.actual.displayText, '待确认');
  assert.equal(unmatchedMetrics.unconfirmed.displayText, '待确认');
  assert.equal(unmatchedMetrics.source.pendingDiff, null);
});

test('A 整单短关：已有确认按 effective；未确认余量不当已确认；缺行有效值显示待确认', () => {
  const order = makeOrder({ status: 'short_closed', actualPackages: 10, actualWeightGrams: 250000 });
  const workList = makeWorkList({
    items: [
      { id: 'item-1', lineId: 'line-1', lineNo: 1, status: 'active', reviewStatus: null, pieceCount: 4, weightGrams: 100000 },
      { id: 'item-2', lineId: 'line-2', lineNo: 2, status: 'active', reviewStatus: null, pieceCount: 2, weightGrams: 50000 },
    ],
    summary: {
      itemCount: 2,
      packages: 6,
      weightGrams: 150000,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
    confirmed: {
      matched: true,
      packages: 5,
      weightGrams: 125000,
      lines: [
        { lineId: 'line-1', packages: 5, weightGrams: 125000 },
        { lineId: 'line-2', packages: 0, weightGrams: 0 },
      ],
    },
  });
  const orderMetrics = computeOrderMetrics(order, workList);
  assert.equal(orderMetrics.actual.displayText, '5 包 / 0.1250 吨');
  assert.equal(orderMetrics.unconfirmed.displayText, '1 件 / 0.0250 吨');

  const line1 = computeLineMetrics(order, makeLine({ id: 'line-1' }), workList);
  assert.equal(line1.actual.displayText, '5 件 / 0.1250 吨');
  assert.equal(line1.unconfirmed.displayText, '0 件 / 0.0000 吨');

  const line2 = computeLineMetrics(order, makeLine({ id: 'line-2', lineNo: 2 }), workList);
  assert.equal(line2.actual.available, true);
  assert.equal(line2.actual.displayText, '0 件 / 0.0000 吨');
  // 已登记 2 件但有效确认 0：未确认余量 2 件，不能当作已确认。
  assert.equal(line2.unconfirmed.displayText, '2 件 / 0.0500 吨');

  // 行有效值缺失（null）→ 待确认，不按 0 或订单级值替代。
  const partial = makeWorkList({
    confirmed: {
      matched: true,
      packages: 5,
      weightGrams: 125000,
      lines: [{ lineId: 'line-1', packages: 5, weightGrams: 125000 }],
    },
  });
  const missingLine = computeLineMetrics(order, makeLine({ id: 'line-2', lineNo: 2 }), partial);
  assert.equal(missingLine.actual.displayText, '待确认');
  assert.equal(missingLine.unconfirmed.displayText, '待确认');
  const nullLine = makeWorkList({
    confirmed: {
      matched: true,
      packages: 5,
      weightGrams: 125000,
      lines: [
        { lineId: 'line-1', packages: 5, weightGrams: 125000 },
        { lineId: 'line-2', packages: null, weightGrams: null },
      ],
    },
  });
  const nullLineMetrics = computeLineMetrics(order, makeLine({ id: 'line-2', lineNo: 2 }), nullLine);
  assert.equal(nullLineMetrics.actual.displayText, '待确认');
  assert.equal(nullLineMetrics.unconfirmed.displayText, '待确认');
});

test('A 未确认/多作业版本/无 trip（matched=false 或缺失）与缺 registered：一律待确认，不读原始 actual', () => {
  const order = makeOrder({ status: 'confirmed', actualPackages: 10, actualWeightGrams: 250000 });
  const unmatchedVariants = [
    makeWorkList({ confirmed: undefined }),
    makeWorkList({ confirmed: null }),
    makeWorkList({
      confirmed: { matched: false, packages: null, weightGrams: null, lines: [] },
    }),
    makeWorkList({
      session: { id: 's1', tripId: null, tripNo: null, status: 'closed', attemptNo: 1 },
      confirmed: { matched: false, packages: null, weightGrams: null, lines: [] },
    }),
  ];
  for (const variant of unmatchedVariants) {
    const metrics = computeOrderMetrics(order, variant);
    assert.equal(metrics.registered.displayText, '2 件 / 0.0500 吨');
    assert.equal(metrics.actual.displayText, '待确认');
    assert.equal(metrics.unconfirmed.displayText, '待确认');
    assert.equal(metrics.source.confirmedActual, null);
    assert.equal(metrics.source.pendingDiff, null);
    const line = computeLineMetrics(order, makeLine(), variant);
    assert.equal(line.actual.displayText, '待确认');
    assert.equal(line.unconfirmed.displayText, '待确认');
  }

  // 多版本/未确认场景即使订单状态是 confirmed 且 raw actual 非 0，也不显示数字。
  assert.equal(confirmedActual(order), null);
  assert.equal(lineConfirmedActual(order, 'line-1'), null);
  assert.equal(confirmedActual(makeWorkList({ confirmed: { matched: true, packages: null, weightGrams: null, lines: [] } })), null);
  assert.equal(
    lineConfirmedActual(
      makeWorkList({ confirmed: { matched: true, packages: 2, weightGrams: 50000, lines: [{ lineId: 'line-1', packages: null, weightGrams: 50000 }] } }),
      'line-1',
    ),
    null,
  );

  // matched=true 且 effective 齐全，但 registered 缺失：Web 实发可显示，尚未确认量仍待确认。
  const matched = makeWorkList({
    summary: undefined,
    items: undefined,
    confirmed: {
      matched: true,
      packages: 5,
      weightGrams: 125000,
      lines: [{ lineId: 'line-1', packages: 5, weightGrams: 125000 }],
    },
  });
  const noRegistered = computeOrderMetrics(order, matched);
  assert.equal(noRegistered.registered.displayText, '待确认');
  assert.equal(noRegistered.actual.displayText, '5 包 / 0.1250 吨');
  assert.equal(noRegistered.unconfirmed.displayText, '待确认');
  const lineNoRegistered = computeLineMetrics(order, makeLine(), matched);
  assert.equal(lineNoRegistered.registered.displayText, '待确认');
  assert.equal(lineNoRegistered.actual.displayText, '5 件 / 0.1250 吨');
  assert.equal(lineNoRegistered.unconfirmed.displayText, '待确认');
});

test('A clamp 仅在匹配时：匹配且登记小于实发取 0；未匹配返回 null 不返回 0', () => {
  const registered = { packages: 2, weightGrams: 50000 };
  const actual = { packages: 4, weightGrams: 100000 };
  assert.deepEqual(pendingConfirmation(registered, actual, true), { packages: 0, weightGrams: 0 });
  assert.equal(pendingConfirmation(registered, actual, false), null);
  assert.equal(pendingConfirmation(registered, actual, undefined), null);
  assert.equal(pendingConfirmation(null, actual, true), null);
  assert.equal(pendingConfirmation(registered, null, true), null);
  assert.equal(
    pendingConfirmation({ packages: 2, weightGrams: 50000 }, { packages: 1, weightGrams: 25000 }, true).packages,
    1,
  );
});
