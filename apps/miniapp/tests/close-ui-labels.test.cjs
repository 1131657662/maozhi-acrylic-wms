const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  computeOrderMetrics,
  computeLineMetrics,
  confirmedTripNo,
} = require('../utils/metrics');
const {
  presentOrderSummary,
  presentDetail,
  presentReview,
} = require('../utils/present');
const { buildReviewView } = require('../utils/review-view');
const docsView = require('../utils/docs-view');
const { CONFIRMED_ACTUAL_LABELS } = require('../utils/labels');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const LINE_1 = 'line-1';
const LINE_2 = 'line-2';

function makeOrder(overrides = {}) {
  return Object.assign(
    {
      id: 'order-1',
      orderNo: 'OUT-001',
      status: 'partially_shipped',
      customerName: '收货方甲',
      vehicleNo: '沪A12345',
      ownerName: '货主甲',
      warehouseName: '一号仓',
      plannedPackages: 4,
      plannedWeightGrams: 1280000,
      // 整单累计投影（不是 confirmed 同趟值）：仅用于证明 metric 不挪用它。
      actualPackages: 4,
      actualWeightGrams: 1280000,
      lines: [
        {
          id: LINE_1,
          lineNo: 1,
          productName: '腈纶短纤',
          productModel: '3D',
          measureMode: 'piece_weight',
          plannedPackages: 4,
          plannedWeightGrams: 1280000,
          actualPackages: 4,
          actualWeightGrams: 1280000,
        },
        {
          id: LINE_2,
          lineNo: 2,
          productName: '腈纶长丝',
          productModel: '6D',
          measureMode: 'piece_weight',
          plannedPackages: 1,
          plannedWeightGrams: 25000,
          actualPackages: 0,
          actualWeightGrams: 0,
        },
      ],
    },
    overrides,
  );
}

function makeWorkList(tripNo, confirmedPackages, confirmedWeight, overrides = {}) {
  const matched = confirmedPackages !== null && confirmedWeight !== null;
  const session = Object.assign(
    {
      id: `sess-trip-${tripNo}`,
      attemptNo: 1,
      status: 'closed',
      tripId: tripNo === null ? null : `trip-${tripNo}`,
      tripNo,
      tripVehicleNo: '沪A12345',
      tripStatus: tripNo === null ? null : 'confirmed',
    },
    overrides.session || {},
  );
  const summary = Object.assign(
    {
      itemCount: 2,
      packages: 2,
      weightGrams: 640000,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
    overrides.summary || {},
  );
  const lines = [
    { id: LINE_1, lineNo: 1, measureMode: 'piece_weight', plannedPackages: 4, plannedWeightGrams: 1280000 },
    { id: LINE_2, lineNo: 2, measureMode: 'piece_weight', plannedPackages: 1, plannedWeightGrams: 25000 },
  ];
  const confirmed = Object.assign(
    matched
      ? {
          matched: true,
          packages: confirmedPackages,
          weightGrams: confirmedWeight,
          lines: [
            { lineId: LINE_1, packages: confirmedPackages, weightGrams: confirmedWeight },
            { lineId: LINE_2, packages: 0, weightGrams: 0 },
          ],
        }
      : {
          matched: false,
          packages: null,
          weightGrams: null,
          lines: [
            { lineId: LINE_1, packages: null, weightGrams: null },
            { lineId: LINE_2, packages: null, weightGrams: null },
          ],
        },
    overrides.confirmed || {},
  );
  return Object.assign(
    {
      session,
      order: { id: 'order-1', orderNo: 'OUT-001', status: 'partially_shipped' },
      lines,
      items: [
        { id: 'item-1', lineId: LINE_1, lineNo: 1, status: 'active', reviewStatus: null, pieceCount: 2, weightGrams: 640000 },
      ],
      events: [],
      summary,
      confirmed,
      context: {
        activeTrip: null,
        latestSession: {
          id: session.id,
          attemptNo: 1,
          status: 'closed',
          tripId: session.tripId,
          tripNo: session.tripNo,
          tripVehicleNo: '沪A12345',
        },
      },
    },
    overrides.top || {},
  );
}

test('LINK-UX-01 两趟各 2 件：confirmed 数值仍为同趟 2，标签分别为第1/2趟；整单 4 不被挪用', () => {
  const order = makeOrder();
  const trip1 = makeWorkList(1, 2, 640000);
  const trip2 = makeWorkList(2, 2, 640000);

  const m1 = computeOrderMetrics(makeOrder({ actualPackages: 2, actualWeightGrams: 640000 }), trip1);
  assert.equal(m1.actual.displayText, '2 包 / 0.6400 吨');
  assert.equal(m1.actual.label, '第1趟确认实发');
  assert.equal(m1.actual.tripNo, 1);
  assert.equal(m1.source.confirmedTripNo, 1);
  assert.equal(m1.unconfirmed.displayText, '0 件 / 0.0000 吨');

  const m2 = computeOrderMetrics(order, trip2);
  assert.equal(m2.actual.displayText, '2 包 / 0.6400 吨');
  assert.equal(m2.actual.label, '第2趟确认实发');
  assert.equal(m2.actual.tripNo, 2);
  assert.equal(m2.source.confirmedActual.packages, 2);
  assert.equal(JSON.stringify(m2.actual).includes('4 包'), false, '第2趟 confirmed 不得变成整单 4');

  const l1 = computeLineMetrics(order, order.lines[0], trip1);
  const l2 = computeLineMetrics(order, order.lines[0], trip2);
  assert.equal(l1.actual.displayText, '2 件 / 0.6400 吨');
  assert.equal(l1.actual.label, '第1趟确认实发');
  assert.equal(l2.actual.displayText, '2 件 / 0.6400 吨');
  assert.equal(l2.actual.label, '第2趟确认实发');
  // 第二行第2趟有效确认 0：0 合法但必须仍是第2趟，不借用订单级或整单 4。
  const line2 = computeLineMetrics(order, order.lines[1], trip2);
  assert.equal(line2.actual.available, true);
  assert.equal(line2.actual.displayText, '0 件 / 0.0000 吨');
  assert.equal(line2.actual.label, '第2趟确认实发');

  // 整单累计只由 docs 服务端投影展示，明确范围，不改成第2趟 2，也不回写成同趟 confirmed。
  const card = docsView.presentOutboundDocCard(
    Object.assign({}, order, {
      status: 'partially_shipped',
      lineCount: 2,
      matchedLines: [],
    }),
    '',
  );
  assert.equal(card.quantityText, '计划 4 包 / 1.2800 吨');
  assert.equal(card.actualText, '整单累计实发 4 包 / 1.2800 吨');
  assert.equal(card.actualText.includes('第2趟'), false);
  assert.equal(docsView.OUTBOUND_CUMULATIVE_ACTUAL_LABEL, '整单累计实发');

  // 未确认状态不得把服务端投影 0 或整单 actual 当实发。
  const unconfirmedCard = docsView.presentOutboundDocCard(
    Object.assign({}, order, { status: 'open', lineCount: 2, matchedLines: [] }),
    '',
  );
  assert.equal(unconfirmedCard.actualText, '');
});

test('LINK-UX-01 无活动趟但历史已确认：列表/详情/单据详情/复核仍标第2趟且值仍为 2（不被整单 4 取代）', () => {
  const order = makeOrder();
  const trip2History = makeWorkList(2, 2, 640000);
  const metrics = computeOrderMetrics(order, trip2History);
  assert.equal(metrics.actual.label, '第2趟确认实发');
  assert.equal(metrics.actual.displayText, '2 包 / 0.6400 吨');

  const summary = presentOrderSummary(order, trip2History);
  assert.equal(summary.hasActiveTrip, false);
  assert.equal(summary.metrics.registered.displayText, '0 件 / 0.0000 吨', '本趟现场已记按无活动趟归零');
  assert.equal(summary.metrics.actual.label, '第2趟确认实发');
  assert.equal(summary.metrics.actual.displayText, '2 包 / 0.6400 吨');

  const detail = presentDetail(order, trip2History);
  assert.equal(detail.metrics.actual.label, '第2趟确认实发');
  assert.equal(detail.metrics.actual.displayText, '2 包 / 0.6400 吨');
  assert.equal(detail.lines[0].metrics.actual.label, '第2趟确认实发');
  assert.equal(detail.lines[0].metrics.actual.displayText, '2 件 / 0.6400 吨');

  const docDetail = docsView.presentOutboundDocDetail(order, trip2History);
  assert.equal(docDetail.metrics.actual.label, '第2趟确认实发');
  assert.equal(docDetail.metrics.actual.displayText, '2 包 / 0.6400 吨');
  assert.equal(docDetail.lines[0].metrics.actual.label, '第2趟确认实发');
  assert.equal(docDetail.lines[0].metrics.actual.displayText, '2 件 / 0.6400 吨');
  assert.equal(docDetail.lines[0].quantitySummary, '计划 4 件 / 1.2800 吨');

  const review = presentReview(order, trip2History, '', {
    customerName: '收货方甲',
    ownerName: '货主甲',
    warehouseName: '一号仓',
    vehicleNo: '沪A12345',
    tripLabel: '第2趟',
  });
  assert.equal(review.metrics.actual.label, '第2趟确认实发');
  assert.equal(review.metrics.actual.displayText, '2 包 / 0.6400 吨');
  const rv = buildReviewView(review, trip2History, {});
  assert.equal(rv.actualLabel, '第2趟确认实发');
  assert.equal(rv.actualDisplay, '2 包 / 0.6400 吨');

  // 即使 context 里有更新/其它活动趟，confirmed 也只跟同快照 session.tripNo=2，不跟 activeTrip。
  const withOtherActive = makeWorkList(2, 2, 640000, {
    top: {
      context: {
        activeTrip: { id: 'trip-3', tripNo: 3, vehicleNo: '沪A12345', status: 'loading' },
        latestSession: { id: 'sess-trip-2', attemptNo: 1, status: 'closed', tripId: 'trip-2', tripNo: 2 },
      },
    },
  });
  assert.equal(confirmedTripNo(withOtherActive), 2);
  assert.equal(computeOrderMetrics(order, withOtherActive).actual.label, '第2趟确认实发');
});

test('LINK-UX-01 matched=false/缺失继续待确认且无伪确趟次；趟次缺失不造趟次', () => {
  const order = makeOrder();
  const pendingVariants = [
    makeWorkList(2, null, null),
    makeWorkList(2, null, null, {
      confirmed: { matched: false, packages: 0, weightGrams: 0, lines: [] },
    }),
    makeWorkList(2, 2, 640000, {
      confirmed: { packages: null, weightGrams: null, lines: [{ lineId: LINE_1, packages: null, weightGrams: null }] },
    }),
    Object.assign(makeWorkList(2, 2, 640000), { confirmed: undefined }),
  ];
  for (const workList of pendingVariants) {
    const metrics = computeOrderMetrics(order, workList);
    assert.equal(metrics.actual.available, false);
    assert.equal(metrics.actual.displayText, '待确认');
    assert.equal(metrics.actual.label, 'Web 确认实发');
    assert.equal(metrics.actual.tripNo, null);
    assert.equal(metrics.source.confirmedTripNo, null);
    assert.equal(metrics.actual.label.includes('第'), false);
    const line = computeLineMetrics(order, order.lines[0], workList);
    assert.equal(line.actual.displayText, '待确认');
    assert.equal(line.actual.label, 'Web 确认实发');
    assert.equal(line.actual.tripNo, null);
    const detail = presentDetail(order, workList);
    assert.equal(detail.metrics.actual.label, 'Web 确认实发');
    assert.equal(detail.metrics.actual.displayText, '待确认');
    assert.equal(detail.lines[0].metrics.actual.label, 'Web 确认实发');
    const review = presentReview(order, workList, '', null);
    const rv = buildReviewView(review, workList, {});
    assert.equal(rv.actualLabel, 'Web 确认实发');
    assert.equal(rv.actualDisplay, '待确认');
  }
  assert.equal(CONFIRMED_ACTUAL_LABELS.pending, 'Web 确认实发');
  assert.equal(CONFIRMED_ACTUAL_LABELS.tripUnknown, '确认实发（趟次待确认）');

  // matched=true 但 session.tripNo 缺失：不得伪造“第1趟/第2趟”，明确显示趟次待确认。
  const noTripNo = makeWorkList(null, 2, 640000);
  assert.equal(confirmedTripNo(noTripNo), null);
  const noTripMetrics = computeOrderMetrics(order, noTripNo);
  assert.equal(noTripMetrics.actual.displayText, '2 包 / 0.6400 吨');
  assert.equal(noTripMetrics.actual.label, '确认实发（趟次待确认）');
  assert.equal(noTripMetrics.actual.tripNo, null);
  assert.equal(noTripMetrics.actual.label.includes('第'), false);

  for (const badTripNo of [0, -1, 1.5, 'abc', '', null]) {
    const invalid = makeWorkList(badTripNo, 2, 640000);
    const invalidMetrics = computeOrderMetrics(order, invalid);
    assert.equal(invalidMetrics.actual.label, '确认实发（趟次待确认）', `非法趟次 ${String(badTripNo)} 不得造趟次`);
  }
});

test('LINK-UX-01 有效更正/撤销后同趟值与标签一致；additive confirmed.tripNo 可作为权威来源', () => {
  const order = makeOrder();
  const corrected = makeWorkList(2, 8, 2000000, {
    confirmed: {
      lines: [
        { lineId: LINE_1, packages: 8, weightGrams: 2000000 },
        { lineId: LINE_2, packages: 0, weightGrams: 0 },
      ],
    },
    summary: {
      itemCount: 1,
      packages: 3,
      weightGrams: 750000,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
  });
  const correctedMetrics = computeOrderMetrics(order, corrected);
  assert.equal(correctedMetrics.actual.displayText, '8 包 / 2.0000 吨');
  assert.equal(correctedMetrics.actual.label, '第2趟确认实发');
  assert.equal(JSON.stringify(correctedMetrics.actual).includes('10 包'), false);
  const correctedLine = computeLineMetrics(order, order.lines[0], corrected);
  assert.equal(correctedLine.actual.displayText, '8 件 / 2.0000 吨');
  assert.equal(correctedLine.actual.label, '第2趟确认实发');
  assert.equal(correctedLine.unconfirmed.displayText, '0 件 / 0.0000 吨');

  // 撤销/offset 后有效实发归零或回退：同趟标签仍在，0 合法，未确认差额如实显示。
  const revoked = makeWorkList(2, 0, 0, {
    summary: {
      itemCount: 1,
      packages: 2,
      weightGrams: 640000,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
  });
  const revokedMetrics = computeOrderMetrics(order, revoked);
  assert.equal(revokedMetrics.actual.available, true);
  assert.equal(revokedMetrics.actual.displayText, '0 包 / 0.0000 吨');
  assert.equal(revokedMetrics.actual.label, '第2趟确认实发');
  assert.equal(revokedMetrics.unconfirmed.displayText, '2 件 / 0.6400 吨');

  const rolledBack = makeWorkList(2, 6, 150000);
  const rolledMetrics = computeOrderMetrics(order, rolledBack);
  assert.equal(rolledMetrics.actual.displayText, '6 包 / 0.1500 吨');
  assert.equal(rolledMetrics.actual.label, '第2趟确认实发');

  // 若未来服务端在 confirmed 上 additively 给出 tripNo，优先使用它；session 仍为回退权威来源。
  const direct = makeWorkList(2, 2, 640000, { confirmed: { tripNo: 5 } });
  assert.equal(confirmedTripNo(direct), 5);
  assert.equal(computeOrderMetrics(order, direct).actual.label, '第5趟确认实发');
  const stringTrip = makeWorkList('3', 2, 640000);
  assert.equal(computeOrderMetrics(order, stringTrip).actual.label, '第3趟确认实发');
});

test('LINK-UX-01 模板覆盖：列表/详情/单据详情/复核标签均取动态趟次字段，无静态未限定“Web 确认实发”指标标签', () => {
  const outboundWxml = read('pages/outbound/index.wxml');
  const detailWxml = read('pages/detail/index.wxml');
  const docsWxml = read('pages/docs/index.wxml');
  const outboundDetailWxml = read('pages/outbound-detail/index.wxml');
  const reviewWxml = read('pages/review/index.wxml');
  assert.ok(outboundWxml.includes('{{item.metrics.actual.label}}'));
  assert.ok(detailWxml.includes('{{order.metrics.actual.label}}'));
  assert.ok(outboundDetailWxml.includes('{{item.metrics.actual.label}}'), '出库详情独立页必须保留动态趟次标签');
  assert.ok(reviewWxml.includes('{{view.metrics.actual.label}}'));
  assert.ok(docsWxml.includes('{{card.actualText}}'));
  assert.equal(docsWxml.includes('{{item.metrics.actual.label}}'), false, 'docs 清单页不再渲染详情行动态标签');
  assert.equal(docsWxml.includes('>Web 确认实发<'), false);
  for (const [name, source] of [
    ['outbound', outboundWxml],
    ['detail', detailWxml],
    ['outbound-detail', outboundDetailWxml],
    ['docs', docsWxml],
    ['review', reviewWxml],
  ]) {
    assert.equal(source.includes('>Web 确认实发<'), false, `${name} WXML 仍有未限定趟次的确认实发标签`);
  }
});
