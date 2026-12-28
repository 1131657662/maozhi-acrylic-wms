const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  computeOrderMetrics,
  computeLineMetrics,
  validWorkItems,
  registeredSummary,
} = require('../utils/metrics');
const {
  presentOrderSummary,
  presentDetail,
  groupOutboundCards,
  presentReview,
  presentBucketOptions,
  presentWorkHistory,
  presentStockList,
  presentStockLayers,
  presentInboundRow,
  presentInboundDetail,
  presentCatalogResult,
  presentMe,
} = require('../utils/present');
const {
  orderStatusLabel,
  reviewReasons,
  workItemStatusLabel,
  inboundStatusLabel,
} = require('../utils/labels');
const { formatTonnes, formatKg, formatTonnesText } = require('../utils/format');

const PRODUCT_UUID = '7ddad035-eb83-11f1-9f86-00155d547359';
const OWNER_CODE = 'S0001';
const WAREHOUSE_CODE = 'WH-INTERNAL-01';

function makeValidSelectItem(overrides = {}) {
  return Object.assign(
    {
      id: 'item-1',
      sessionId: 'session-1',
      orderId: 'order-1',
      lineId: 'line-1',
      lineNo: 1,
      ownerName: '来货方甲',
      productName: '腈纶短纤',
      productModel: '3D',
      batchId: 'batch-actual-1',
      batchNo: 'B-A',
      grade: 'A',
      barcode: null,
      unitWeightGrams: 25000,
      pieceCount: 2,
      weightGrams: 50000,
      weightSource: 'manual',
      scanFactId: null,
      source: 'miniapp',
      entryMethod: 'select',
      status: 'active',
      recordedAt: '2026-12-19T10:00:00.000Z',
      clientKey: 'client-key-1',
      ...overrides,
    },
  );
}

function makeWorkList(overrides = {}) {
  const valid = makeValidSelectItem();
  const pending = makeValidSelectItem({
    id: 'item-2',
    lineId: 'line-2',
    lineNo: 2,
    barcode: '0012aB',
    entryMethod: 'scan',
    batchNo: 'PLAN-BATCH',
    grade: 'PLAN-GRADE',
    unitWeightGrams: 25300,
    pieceCount: 1,
    weightGrams: 25300,
    status: 'active',
    reviewStatus: 'pending',
    reviewReasons: ['directory_corrected'],
    clientKey: 'client-key-2',
  });
  const revoked = makeValidSelectItem({
    id: 'item-3',
    pieceCount: 1,
    weightGrams: 25000,
    status: 'revoked',
    revokeReason: '重复登记',
    endedAt: '2026-12-19T10:10:00.000Z',
    clientKey: 'client-key-3',
  });
  return Object.assign(
    {
      session: {
        id: 'session-1',
        attemptNo: 1,
        tripNo: 2,
        status: 'open',
        version: 4,
        createdAt: '2026-12-19T09:00:00.000Z',
        updatedAt: '2026-12-19T10:10:00.000Z',
      },
      order: {
        id: 'order-1',
        orderNo: 'OUT-001',
        status: 'open',
        ownerName: '来货方甲',
        warehouseCode: WAREHOUSE_CODE,
        customerName: '收货方甲',
      },
      lines: [
        { id: 'line-1', lineNo: 1, productName: '腈纶短纤', plannedPackages: 5, plannedWeightGrams: 125000 },
        { id: 'line-2', lineNo: 2, productName: '腈纶长丝', plannedPackages: 1, plannedWeightGrams: 25300 },
      ],
      items: [valid, pending, revoked],
      events: [
        {
          id: 'ev-1',
          action: 'session.created',
          channel: 'miniapp',
          actor: 'operator1',
          detail: { attemptNo: 1, tripNo: 2 },
          createdAt: '2026-12-19T09:00:00.000Z',
        },
        {
          id: 'ev-2',
          action: 'item.added',
          channel: 'miniapp',
          actor: 'operator1',
          detail: {
            barcode: '0012aB',
            lineNo: 2,
            pieceCount: 1,
            entryMethod: 'scan',
            scanFactId: '11111111-1111-4111-8111-111111111111',
          },
          createdAt: '2026-12-19T09:01:00.000Z',
        },
        {
          id: 'ev-3',
          action: 'item.replaced',
          channel: 'miniapp',
          actor: 'operator1',
          detail: {
            barcode: 'OLD-01',
            lineNo: 1,
            reason: '破损',
            replacedByItemId: '22222222-2222-4222-8222-222222222222',
          },
          createdAt: '2026-12-19T09:02:00.000Z',
        },
      ],
      summary: {
        itemCount: 1,
        packages: 2,
        weightGrams: 50000,
        pendingReview: { itemCount: 1, packages: 1, weightGrams: 25300 },
      },
    },
    overrides,
  );
}

function makeOrder(overrides = {}) {
  return Object.assign(
    {
      id: 'order-1',
      orderNo: 'OUT-001',
      status: 'open',
      customerName: '收货方甲',
      customerCode: 'C001',
      vehicleNo: '沪A12345',
      ownerCode: OWNER_CODE,
      ownerName: '来货方甲',
      warehouseCode: WAREHOUSE_CODE,
      warehouseName: '上海一号仓',
      plannedPackages: 5,
      plannedWeightGrams: 125000,
      actualPackages: 0,
      actualWeightGrams: 0,
      scanPackages: 99,
      scanWeightGrams: 99999999,
      facts: [{ id: 'fact-should-not-be-used', weightGrams: 1000000 }],
    },
    overrides,
  );
}

test('标签映射只展示中文，不泄露库值或未知原因码', () => {
  assert.equal(orderStatusLabel('open'), '计划中');
  assert.equal(orderStatusLabel('partially_shipped'), '部分发货');
  assert.equal(orderStatusLabel('some_internal_state'), '状态待确认');
  assert.equal(workItemStatusLabel({ status: 'active', reviewStatus: 'pending' }).label, '待核对');
  assert.equal(workItemStatusLabel({ status: 'revoked' }).label, '已撤回');
  assert.equal(workItemStatusLabel({ status: 'replaced' }).label, '已被替换');
  assert.deepEqual(reviewReasons(['unmapped', 'raw_internal_code']), [
    '条码在当前货主目录未映射商品，待核对',
    '有待核对项，请到网页端核实',
  ]);
  assert.equal(inboundStatusLabel({ postingState: 'confirmed', status: 'confirmed' }), '已入账');
  assert.equal(inboundStatusLabel({ postingState: 'legacy', status: 'confirmed' }), '已入账（历史）');
  assert.equal(inboundStatusLabel({ postingState: 'reversed', status: 'confirmed' }), '已冲销');
});

test('重量与件重格式化：吨四位、件重千克、空值显示待确认', () => {
  assert.equal(formatTonnes(302500), '0.3025');
  assert.equal(formatTonnes(null), '待确认');
  assert.equal(formatTonnesText(50000), '0.0500 吨');
  assert.equal(formatKg(25000), '25.0 千克');
  assert.equal(formatKg(25300), '25.3 千克');
  assert.equal(formatKg(100), '0.1 千克');
  assert.equal(formatKg(undefined), '待确认');
});

test('四类数量标签来源分离：已登记只取 summary，Web 实发只认已确认，尚未确认量取同口径差', () => {
  const order = makeOrder();
  const workList = makeWorkList();
  assert.equal(validWorkItems(workList).length, 1);
  assert.equal(validWorkItems(workList)[0].id, 'item-1');
  assert.deepEqual(registeredSummary(workList), { packages: 2, weightGrams: 50000, itemCount: 1 });

  const metrics = computeOrderMetrics(order, workList);
  assert.equal(metrics.plan.displayText, '5 包 / 0.1250 吨');
  assert.equal(metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(metrics.actual.displayText, '待确认');
  assert.equal(metrics.unconfirmed.displayText, '待确认');
  assert.equal(metrics.estimateText, '暂无可验证估算');
  assert.equal(metrics.source.registered.packages, 2);
  assert.equal(metrics.source.confirmedActual, null);

  // summary 是唯一订单级来源：即使明细被篡改或缺失，也不从 facts/scanPackages 重算。
  const summaryOnly = makeWorkList({ items: [] });
  const fromSummary = computeOrderMetrics(order, summaryOnly);
  assert.equal(fromSummary.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(fromSummary.registered.displayText.includes('99'), false);
});

test('Web 确认实发：只取 confirmed.matched 的有效值，未匹配显示待确认，匹配时差额按 max(已登记−实发,0)', () => {
  const workList = makeWorkList();
  const open = computeOrderMetrics(makeOrder({ status: 'open' }), workList);
  assert.equal(open.actual.displayText, '待确认');
  assert.equal(open.unconfirmed.displayText, '待确认');
  assert.equal(open.source.confirmedMatched, false);

  const matchedList = (confirmed) => Object.assign({}, workList, { confirmed });
  const withRawActual = makeOrder({
    status: 'confirmed',
    actualPackages: 99,
    actualWeightGrams: 999999,
  });
  const confirmed = computeOrderMetrics(
    withRawActual,
    matchedList({
      matched: true,
      packages: 1,
      weightGrams: 25000,
      lines: [{ lineId: 'line-1', packages: 1, weightGrams: 25000 }],
    }),
  );
  assert.equal(confirmed.actual.displayText, '1 包 / 0.0250 吨');
  assert.equal(confirmed.unconfirmed.displayText, '1 件 / 0.0250 吨');
  assert.equal(confirmed.source.confirmedMatched, true);
  assert.deepEqual(confirmed.source.confirmedActual, { packages: 1, weightGrams: 25000 });

  const over = computeOrderMetrics(
    withRawActual,
    matchedList({
      matched: true,
      packages: 4,
      weightGrams: 100000,
      lines: [{ lineId: 'line-1', packages: 4, weightGrams: 100000 }],
    }),
  );
  assert.equal(over.actual.displayText, '4 包 / 0.1000 吨');
  assert.equal(over.unconfirmed.displayText, '0 件 / 0.0000 吨');

  const confirmedZero = computeOrderMetrics(
    withRawActual,
    matchedList({
      matched: true,
      packages: 0,
      weightGrams: 0,
      lines: [{ lineId: 'line-1', packages: 0, weightGrams: 0 }],
    }),
  );
  assert.equal(confirmedZero.actual.available, true);
  assert.equal(confirmedZero.actual.displayText, '0 包 / 0.0000 吨');
  assert.equal(confirmedZero.unconfirmed.displayText, '2 件 / 0.0500 吨');

  // matched=false 或缺失：即使携带 raw actual/0 也一律显示待确认，绝不 clamp 成 0。
  const unmatched = computeOrderMetrics(
    withRawActual,
    matchedList({ matched: false, packages: 0, weightGrams: 0, lines: [] }),
  );
  assert.equal(unmatched.actual.displayText, '待确认');
  assert.equal(unmatched.unconfirmed.displayText, '待确认');
  assert.equal(unmatched.source.confirmedActual, null);
  assert.equal(unmatched.source.pendingDiff, null);
});

test('已登记作业量排除待核对/撤回/替换，不把 scanPackages/facts 当工作量', () => {
  const order = makeOrder();
  const noWorkList = computeOrderMetrics(order, null);
  assert.equal(noWorkList.registered.displayText, '待确认');
  const zeroSummary = computeOrderMetrics(order, {
    items: [],
    summary: { itemCount: 0, packages: 0, weightGrams: 0, pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 } },
  });
  assert.equal(zeroSummary.registered.available, true);
  assert.equal(zeroSummary.registered.displayText, '0 件 / 0.0000 吨');
  assert.equal(zeroSummary.registered.displayText.includes('99'), false);
});

test('行级口径：按行汇总有效项并应用相同单位、待核对排除与 confirmed 行级有效实发差', () => {
  const order = makeOrder({ status: 'confirmed', actualPackages: 99, actualWeightGrams: 999999 });
  const baseList = makeWorkList();
  const workList = Object.assign({}, baseList, {
    confirmed: {
      matched: true,
      packages: 1,
      weightGrams: 25000,
      lines: [
        { lineId: 'line-1', packages: 1, weightGrams: 25000 },
        { lineId: 'line-2', packages: null, weightGrams: null },
      ],
    },
  });
  workList.items.push(
    makeValidSelectItem({
      id: 'item-4',
      lineId: 'line-1',
      pieceCount: 3,
      weightGrams: 75000,
      status: 'revoked',
    }),
    makeValidSelectItem({
      id: 'item-5',
      lineId: 'line-1',
      pieceCount: 1,
      weightGrams: 25000,
      status: 'active',
      reviewStatus: 'pending',
      reviewReasons: ['line_changed'],
    }),
  );
  const pieceLine = {
    id: 'line-1',
    lineNo: 1,
    productName: '腈纶短纤',
    productModel: '3D',
    measureMode: 'piece_weight',
    plannedPackages: 5,
    plannedWeightGrams: 100000,
    actualPackages: 1,
    actualWeightGrams: 25000,
    batchNo: null,
    grade: 'A',
  };
  const metrics = computeLineMetrics(order, pieceLine, workList);
  assert.equal(metrics.plan.displayText, '5 件 / 0.1000 吨');
  assert.equal(metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(metrics.actual.displayText, '1 件 / 0.0250 吨');
  assert.equal(metrics.unconfirmed.displayText, '1 件 / 0.0250 吨');
  assert.equal(metrics.estimateText, '暂无可验证估算');

  const packageLine = {
    id: 'line-1',
    lineNo: 1,
    measureMode: 'package_tonne',
    plannedPackages: 5,
    plannedWeightGrams: 100000,
    actualPackages: 1,
    actualWeightGrams: 25000,
  };
  const packageMetrics = computeLineMetrics(order, packageLine, workList);
  assert.equal(packageMetrics.plan.displayText, '5 包 / 0.1000 吨');
  assert.equal(packageMetrics.registered.displayText, '2 包 / 0.0500 吨');
  assert.equal(packageMetrics.actual.displayText, '1 包 / 0.0250 吨');
  assert.equal(metrics.source.confirmedMatched, true);
  assert.equal(metrics.source.confirmedActual.packages, 1);

  // 行未匹配到 effective 值：即使订单 confirmed.matched=true 也显示待确认，不借用订单级或 raw actual。
  const unmatchedLine = { ...pieceLine, id: 'line-unknown', actualPackages: 5, actualWeightGrams: 125000 };
  const unmatchedMetrics = computeLineMetrics(order, unmatchedLine, workList);
  assert.equal(unmatchedMetrics.actual.displayText, '待确认');
  assert.equal(unmatchedMetrics.unconfirmed.displayText, '待确认');
  assert.equal(unmatchedMetrics.source.confirmedMatched, false);
});

test('发货详情与列表不显示内部 UUID/货主编码/仓库编码，计划与实发标签分离', () => {
  const order = makeOrder({
    lines: [
      {
        id: 'line-1',
        productCode: PRODUCT_UUID,
        productName: '腈纶短纤',
        productModel: '3D',
        measureMode: 'piece_weight',
        batchNo: null,
        grade: 'A',
        plannedPackages: 5,
        plannedWeightGrams: 100000,
        actualPackages: 0,
        actualWeightGrams: 0,
      },
    ],
  });
  const detail = presentDetail(order, makeWorkList());
  assert.equal(detail.metrics.plan.displayText, '5 包 / 0.1250 吨');
  assert.equal(detail.metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(detail.metrics.actual.displayText, '待确认');
  assert.equal(detail.lines[0].productLabel, '腈纶短纤 · 3D');
  assert.equal(detail.lines[0].planBatchText, '不限制');
  assert.equal(detail.lines[0].planGradeText, 'A');
  assert.equal(detail.lines[0].metrics.registered.displayText, '2 件 / 0.0500 吨');
  const json = JSON.stringify(detail);
  assert.equal(json.includes(PRODUCT_UUID), false);
  assert.equal(json.includes(OWNER_CODE), false);
  assert.equal(json.includes(WAREHOUSE_CODE), false);
  assert.equal('ownerCode' in detail, false);
  assert.equal('warehouseCode' in detail, false);
  assert.equal('productCode' in detail.lines[0], false);
  assert.equal(detail.lines[0].goodsCodeText, '', '内部 productCode 的净化展示字段为空');
  assert.equal('goodsCodeText' in detail.lines[0], true);
});

test('同车分卡：同车不同收货方分开，同车同收货方合并，缺车号不跨单合并', () => {
  const a = presentOrderSummary(makeOrder({ id: 'o1', customerName: '收货方甲' }), null);
  const b = presentOrderSummary(makeOrder({ id: 'o2', customerName: '收货方乙' }), null);
  const c = presentOrderSummary(makeOrder({ id: 'o3', customerName: '收货方甲', ownerName: '来货方乙' }), null);
  const d = presentOrderSummary(makeOrder({ id: 'o4', vehicleNo: '', customerName: '收货方甲' }), null);
  const e = presentOrderSummary(makeOrder({ id: 'o5', vehicleNo: '', customerName: '收货方甲' }), null);
  const cards = groupOutboundCards([a, b, c, d, e]);
  assert.equal(cards.length, 4);
  assert.equal(cards[0].vehicleNo, '沪A12345');
  assert.equal(cards[0].customerName, '收货方甲');
  assert.deepEqual(cards[0].orders.map((order) => order.id), ['o1', 'o3']);
  assert.equal(cards[0].ownerText, '来货方甲、来货方乙');
  assert.equal(cards[1].customerName, '收货方乙');
  assert.equal(cards[1].orders.length, 1);
  assert.equal(cards[2].orders.length, 1);
  assert.equal(cards[3].orders.length, 1);
});

test('本趟复核分列有效/待核对/历史/事件，条码预填不复制计划批号等级为实物', () => {
  const order = makeOrder({ warehouseName: '上海一号仓' });
  const view = presentReview(order, makeWorkList());
  assert.equal(view.validItems.length, 1);
  assert.equal(view.pendingItems.length, 1);
  assert.equal(view.historyItems.length, 1);
  assert.equal(view.validItems[0].statusLabel, '有效');
  assert.equal(view.validItems[0].bucketNote.includes('实际桶来源'), true);
  assert.equal(view.validItems[0].bucketText, '批号 B-A · 等级 A · 件重 25.0 千克');

  const pendingScan = view.pendingItems[0];
  assert.equal(pendingScan.statusLabel, '待核对');
  assert.equal(pendingScan.batchNoText, '未确认');
  assert.equal(pendingScan.gradeText, '未确认');
  assert.equal(pendingScan.bucketText.includes('PLAN-BATCH'), false);
  assert.equal(pendingScan.bucketText.includes('PLAN-GRADE'), false);
  assert.equal(pendingScan.bucketNote.includes('未选定实际件重桶'), true);
  assert.deepEqual(pendingScan.reviewReasons, ['目录商品已纠正，原记录保留待核对']);

  const revoked = view.historyItems[0];
  assert.equal(revoked.statusLabel, '已撤回');
  assert.equal(revoked.revokeReasonText, '原因：重复登记');

  assert.equal(view.summary.itemCountText, '1 项');
  assert.equal(view.summary.packagesText, '2 件');
  assert.equal(view.summary.pendingCountText, '1 项');
  assert.equal(view.summary.pendingPackagesText, '1 件');
  assert.equal(view.metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(view.metrics.plan.displayText, '5 包 / 0.1250 吨');

  assert.equal(view.events[0].actionLabel, '开始本趟作业');
  assert.equal(view.events[1].actionLabel, '新增一条记录');
  assert.equal(view.events[1].text.includes('条码 0012aB'), true);
  assert.equal(view.events[1].text.includes('11111111-1111-4111-8111-111111111111'), false);
  assert.equal(view.events[2].actionLabel, '换包替换');
  assert.equal(view.events[2].text, '换包第 1 行 · 原条码 OLD-01 · 原因：破损');
  assert.equal(view.events[2].text.includes('22222222-2222-4222-8222-222222222222'), false);
  const eventJson = JSON.stringify(view.events);
  assert.equal(eventJson.includes('session.created'), false);
  assert.equal(eventJson.includes('item.replaced'), false);
});

test('选件重候选按实际桶完整键分列，同重不同批/等级不合并，可选数不超候选', () => {
  const options = {
    revision: 1,
    digest: 'a'.repeat(64),
    lines: [
      {
        lineId: 'line-1',
        measureMode: 'piece_weight',
        productCode: PRODUCT_UUID,
        productName: '腈纶短纤',
        batchId: null,
        batchNo: null,
        grade: null,
        buckets: [
          {
            id: 'line-1:batch-actual-1:A:25000',
            batchId: 'batch-actual-1',
            batchNo: 'B1',
            grade: 'A',
            pieceWeightGrams: 25000,
            pieces: 5,
            weightGrams: 125000,
          },
          {
            id: 'line-1:batch-2:B:25000',
            batchId: 'batch-2',
            batchNo: 'B2',
            grade: 'B',
            pieceWeightGrams: 25000,
            pieces: 4,
            weightGrams: 100000,
          },
          {
            id: 'line-1:batch-1:B:25300',
            batchId: 'batch-1',
            batchNo: 'B1',
            grade: 'B',
            pieceWeightGrams: 25300,
            pieces: 2,
            weightGrams: 50600,
          },
        ],
      },
    ],
  };
  const view = presentBucketOptions(options, 'line-1', null, makeWorkList());
  assert.equal(view.bucketCount, 3);
  assert.equal(new Set(view.buckets.map((bucket) => bucket.key)).size, 3);
  assert.deepEqual(view.buckets.map((bucket) => `${bucket.batchNoText}/${bucket.gradeText}`), [
    'B1/A',
    'B2/B',
    'B1/B',
  ]);
  assert.equal(view.planBatchText, '不限制');
  assert.equal(view.planGradeText, '不限制');
  assert.equal(view.buckets[0].alreadySelectedPieces, 2);
  assert.equal(view.buckets[0].availablePieces, 3);
  assert.equal(view.buckets[0].availableText, '候选可用 5 件；本趟已选 2 件；还可选 3 件');
  assert.equal(view.buckets[1].availablePieces, 4);
  assert.equal(view.buckets[2].pieceWeightText, '25.3 千克');
  assert.equal(view.buckets[2].availablePieces, 2);
  assert.equal(view.buckets[0].piecesText, '5 件');
  assert.equal(JSON.stringify(view).includes(PRODUCT_UUID), false);

  const empty = presentBucketOptions({ ...options, lines: [{ ...options.lines[0], buckets: [] }] }, 'line-1', null, null);
  assert.equal(empty.bucketCount, 0);
  assert.deepEqual(empty.buckets, []);
});

test('F-05 换包模式排除被替换原项：库存=已选仍可换包，换包上限=候选-其他已选', () => {
  const original = makeValidSelectItem({ id: 'item-original', pieceCount: 2, weightGrams: 50000 });
  const other = makeValidSelectItem({ id: 'item-other', pieceCount: 2, weightGrams: 50000 });
  function optionsWithPieces(pieces) {
    return {
      lines: [
        {
          lineId: 'line-1',
          measureMode: 'piece_weight',
          productName: '腈纶短纤',
          batchId: null,
          batchNo: null,
          grade: null,
          buckets: [
            {
              id: 'line-1:batch-actual-1:A:25000',
              batchId: 'batch-actual-1',
              batchNo: 'B-A',
              grade: 'A',
              pieceWeightGrams: 25000,
              pieces,
              weightGrams: pieces * 25000,
            },
          ],
        },
      ],
    };
  }
  // 候选库存 2 件 = 原项已选 2 件：普通读取无可选，换包应排除原项后有 2 件可选。
  const equalStockList = makeWorkList({ items: [original] });
  const normalView = presentBucketOptions(optionsWithPieces(2), 'line-1', null, equalStockList);
  assert.equal(normalView.buckets[0].alreadySelectedPieces, 2);
  assert.equal(normalView.buckets[0].availablePieces, 0);
  assert.equal(normalView.buckets[0].selectable, false);
  const replaceView = presentBucketOptions(
    optionsWithPieces(2),
    'line-1',
    null,
    equalStockList,
    'item-original',
  );
  assert.equal(replaceView.buckets[0].alreadySelectedPieces, 0);
  assert.equal(replaceView.buckets[0].availablePieces, 2);
  assert.equal(replaceView.buckets[0].selectable, true);

  // 候选 4 件，原项 2 件 + 其他有效已选 2 件：换包可用 = 4 - 2（其他）= 2，不含原项。
  const withOtherList = makeWorkList({ items: [original, other] });
  const replaceWithOther = presentBucketOptions(
    optionsWithPieces(4),
    'line-1',
    null,
    withOtherList,
    'item-original',
  );
  assert.equal(replaceWithOther.buckets[0].alreadySelectedPieces, 2);
  assert.equal(replaceWithOther.buckets[0].availablePieces, 2);
  assert.equal(replaceWithOther.buckets[0].availableText, '候选可用 4 件；本趟已选 2 件；还可选 2 件');
  const withoutExclusion = presentBucketOptions(optionsWithPieces(4), 'line-1', null, withOtherList);
  assert.equal(withoutExclusion.buckets[0].alreadySelectedPieces, 4);
  assert.equal(withoutExclusion.buckets[0].availablePieces, 0);
});

test('我的作业/回执按作业次分组，仅数据本人项，待核对原因中文且无仓库编码', () => {
  const history = {
    total: 3,
    page: 1,
    pageSize: 20,
    items: [
      {
        orderId: 'order-1',
        orderNo: 'OUT-001',
        orderStatus: 'open',
        ownerName: '来货方甲',
        warehouseCode: WAREHOUSE_CODE,
        customerName: '收货方甲',
        sessionId: 'session-1',
        tripNo: 2,
        attemptNo: 1,
        sessionStatus: 'open',
        lineId: 'line-2',
        lineNo: 2,
        productName: '腈纶短纤',
        productModel: '3D',
        barcode: '0012aB',
        pieceCount: 1,
        weightGrams: 25300,
        batchNo: 'PLAN-BATCH',
        grade: 'PLAN-GRADE',
        pieceWeightGrams: 25300,
        source: 'miniapp',
        entryMethod: 'scan',
        status: 'active',
        reviewStatus: 'pending',
        reviewReasons: ['line_changed'],
        recordedAt: '2026-12-19T10:00:00.000Z',
        endedAt: null,
        clientKey: 'client-key-2',
      },
      {
        orderId: 'order-1',
        orderNo: 'OUT-001',
        orderStatus: 'open',
        ownerName: '来货方甲',
        warehouseCode: WAREHOUSE_CODE,
        customerName: '收货方甲',
        sessionId: 'session-1',
        tripNo: 2,
        attemptNo: 1,
        sessionStatus: 'open',
        lineId: 'line-1',
        lineNo: 1,
        productName: '腈纶短纤',
        productModel: '3D',
        barcode: null,
        pieceCount: 2,
        weightGrams: 50000,
        batchNo: 'B-A',
        grade: 'A',
        pieceWeightGrams: 25000,
        source: 'miniapp',
        entryMethod: 'select',
        status: 'active',
        reviewStatus: null,
        reviewReasons: [],
        recordedAt: '2026-12-19T09:30:00.000Z',
        endedAt: null,
        clientKey: 'client-key-1',
      },
      {
        orderId: 'order-2',
        orderNo: 'OUT-002',
        orderStatus: 'confirmed',
        ownerName: '来货方乙',
        warehouseCode: WAREHOUSE_CODE,
        customerName: '收货方乙',
        sessionId: 'session-2',
        tripNo: null,
        attemptNo: 2,
        sessionStatus: 'closed',
        lineId: 'line-9',
        lineNo: 1,
        productName: '腈纶长丝',
        productModel: null,
        barcode: null,
        pieceCount: 1,
        weightGrams: 25000,
        batchNo: 'B-X',
        grade: 'B',
        pieceWeightGrams: 25000,
        source: 'miniapp',
        entryMethod: 'select',
        status: 'replaced',
        reviewStatus: null,
        reviewReasons: [],
        recordedAt: '2026-12-18T10:00:00.000Z',
        endedAt: '2026-12-18T10:05:00.000Z',
        clientKey: 'client-key-9',
      },
    ],
  };
  const view = presentWorkHistory(history);
  assert.equal(view.total, 3);
  assert.equal(view.groups.length, 2);
  assert.equal(view.groups[0].items.length, 2);
  assert.equal(view.groups[0].orderNo, 'OUT-001');
  assert.equal(view.groups[0].sessionText, '第 1 次作业 · 第 2 趟 · 进行中');
  const pendingRecord = view.groups[0].items[0];
  assert.equal(pendingRecord.statusLabel, '待核对');
  assert.equal(pendingRecord.batchNoText, '未确认');
  assert.equal(pendingRecord.gradeText, '未确认');
  assert.deepEqual(pendingRecord.reviewReasons, ['订单计划行或商品已变更，待核对']);
  assert.equal(view.groups[0].items[1].statusLabel, '有效');
  assert.equal(view.groups[0].items[1].batchNoText, 'B-A');
  assert.equal(view.groups[1].items[0].statusLabel, '已被替换');
  assert.equal(view.groups[1].sessionText, '第 2 次作业 · 已关闭');
  const json = JSON.stringify(view.groups);
  assert.equal(json.includes(WAREHOUSE_CODE), false);
  assert.equal(json.includes('warehouseCode'), false);
  assert.equal(json.includes('clientKey'), false);
});

test('库存只读视图包含双计量与 asOf，不泄露内部编码；入库只读保留逐件重量', () => {
  const stock = presentStockList({
    items: [
      {
        id: 'internal-bucket-id',
        warehouseCode: WAREHOUSE_CODE,
        warehouseName: '上海一号仓',
        ownerCode: OWNER_CODE,
        ownerName: '来货方甲',
        productCode: PRODUCT_UUID,
        productName: '腈纶短纤',
        productModel: '3D',
        batchId: 'batch-1',
        batchNo: null,
        grade: 'A',
        pieceWeightGrams: 25000,
        pieces: 3,
        weightGrams: 75000,
        lastInboundAt: '2026-12-19T08:00:00.000Z',
      },
    ],
    total: 1,
    page: 1,
    pageSize: 20,
    summary: { pieces: 3, weightGrams: 75000 },
    asOf: '2026-12-19T10:30:00.000Z',
  });
  assert.equal(stock.items.length, 1);
  assert.equal(stock.items[0].warehouseName, '上海一号仓');
  assert.equal(stock.items[0].ownerName, '来货方甲');
  assert.equal(stock.items[0].productLabel, '腈纶短纤 · 3D');
  assert.equal(stock.items[0].batchNoText, '未分批');
  assert.equal(stock.items[0].gradeText, 'A');
  assert.equal(stock.items[0].pieceWeightText, '25.0 千克');
  assert.equal(stock.items[0].piecesText, '3 件');
  assert.equal(stock.items[0].weightText, '0.0750 吨');
  assert.equal(stock.summaryPiecesText, '3 件');
  assert.equal(stock.summaryWeightText, '0.0750 吨');
  assert.notEqual(stock.asOfText, '—');
  const stockJson = JSON.stringify(stock);
  assert.equal(stockJson.includes(OWNER_CODE), false);
  assert.equal(stockJson.includes(WAREHOUSE_CODE), false);
  assert.equal(stockJson.includes(PRODUCT_UUID), false);
  assert.equal(stockJson.includes('internal-bucket-id'), false);

  const inbound = presentInboundDetail({
    id: 'in-1',
    receiptNo: 'IN-001',
    status: 'confirmed',
    postingState: 'confirmed',
    ownerCode: OWNER_CODE,
    ownerName: '来货方甲',
    warehouseCode: WAREHOUSE_CODE,
    warehouseName: '上海一号仓',
    billType: 'purchase',
    vehicleNo: '沪B00001',
    deliveryNo: null,
    containerNo: null,
    createdAt: '2026-12-19T08:00:00.000Z',
    businessDate: '2026-12-19',
    effectiveBusinessDate: '2026-12-19',
    memo: null,
    packages: 2,
    weightGrams: 50300,
    lines: [
      {
        id: 'in-line-1',
        productCode: PRODUCT_UUID,
        productName: '腈纶短纤',
        productModel: '3D',
        measureMode: 'piece_weight',
        batchId: 'batch-1',
        batchNo: 'B1',
        grade: 'A',
        pieceWeightsGrams: [25000, 25300],
        packages: 2,
        weightGrams: 50300,
        memo: null,
      },
    ],
  });
  assert.equal(inbound.statusLabel, '已入账');
  assert.equal(inbound.id, 'in-1');
  assert.equal(inbound.billTypeLabel, '采购入库');
  assert.equal(inbound.vehicleNo, '沪B00001');
  assert.equal(inbound.lines.length, 1);
  assert.equal(inbound.lines[0].measureModeLabel, '按件重');
  assert.equal(inbound.lines[0].pieceWeightsText, '25.0 千克、25.3 千克');
  assert.equal(inbound.lines[0].batchNoText, 'B1');
  const inboundJson = JSON.stringify(inbound);
  assert.equal(inboundJson.includes(OWNER_CODE), false);
  assert.equal(inboundJson.includes(WAREHOUSE_CODE), false);
  assert.equal(inboundJson.includes(PRODUCT_UUID), false);
  assert.equal(inboundJson.includes('batch-1'), false);
});

test('B 双层库存视图：包吨聚合层与件重实桶层分列、汇总与总数取服务端、不泄露内部编码', () => {
  const layers = presentStockLayers({
    asOf: '2026-12-19T10:30:00.000Z',
    aggregate: {
      items: [
        {
          layer: 'aggregate',
          key: 'agg-key-1',
          warehouseCode: WAREHOUSE_CODE,
          warehouseName: '上海一号仓',
          ownerCode: OWNER_CODE,
          ownerName: '来货方甲',
          productCode: PRODUCT_UUID,
          productName: '腈纶短纤',
          productModel: '3D',
          packages: 20,
          weightGrams: 500000,
        },
      ],
      total: 7,
      page: 1,
      pageSize: 20,
      summary: { packages: 123, weightGrams: 3075000, productCount: 4 },
    },
    buckets: {
      items: [
        {
          layer: 'bucket',
          key: 'bucket-key-1',
          warehouseCode: WAREHOUSE_CODE,
          warehouseName: '上海一号仓',
          ownerCode: OWNER_CODE,
          ownerName: '来货方甲',
          productCode: PRODUCT_UUID,
          productName: '腈纶短纤',
          productModel: '3D',
          batchNo: null,
          grade: 'A',
          pieceWeightGrams: 25000,
          pieces: 3,
          weightGrams: 75000,
        },
      ],
      total: 9,
      page: 1,
      pageSize: 20,
      summary: { pieces: 45, weightGrams: 1125000, productCount: 2 },
    },
  });
  assert.equal(layers.aggregate.items.length, 1);
  assert.equal(layers.aggregate.items[0].layerLabel, '包吨聚合层');
  assert.equal(layers.aggregate.items[0].productLabel, '腈纶短纤 · 3D');
  assert.equal(layers.aggregate.items[0].packagesText, '20 包');
  assert.equal(layers.aggregate.items[0].weightText, '0.5000 吨');
  assert.equal(layers.aggregate.total, 7);
  assert.equal(layers.aggregate.summaryPackagesText, '123 包');
  assert.equal(layers.aggregate.summaryWeightText, '3.0750 吨');
  assert.equal(layers.aggregate.summaryProductCountText, '4 个商品');

  assert.equal(layers.buckets.items.length, 1);
  assert.equal(layers.buckets.items[0].layerLabel, '件重实桶层');
  assert.equal(layers.buckets.items[0].batchNoText, '未分批');
  assert.equal(layers.buckets.items[0].gradeText, 'A');
  assert.equal(layers.buckets.items[0].pieceWeightText, '25.0 千克');
  assert.equal(layers.buckets.items[0].piecesText, '3 件');
  assert.equal(layers.buckets.items[0].weightText, '0.0750 吨');
  assert.equal(layers.buckets.total, 9);
  assert.equal(layers.buckets.summaryPiecesText, '45 件');
  assert.equal(layers.buckets.summaryWeightText, '1.1250 吨');
  assert.equal(layers.buckets.summaryProductCountText, '2 个商品');
  assert.equal(layers.asOfText === '—', false);
  const json = JSON.stringify(layers);
  assert.equal(json.includes(OWNER_CODE), false);
  assert.equal(json.includes(WAREHOUSE_CODE), false);
  assert.equal(json.includes(PRODUCT_UUID), false);
  // 两层合计不混加：聚合汇总包数/桶汇总件数分别独立保留。
  assert.equal(json.includes('168 包'), false);
});

test('F-02 入库列表投影保留 id：多条入库单可按各自 id 区分并跳转详情', () => {
  const first = presentInboundRow({
    id: 'in-1',
    receiptNo: 'IN-001',
    status: 'confirmed',
    postingState: 'confirmed',
    ownerName: '来货方甲',
    warehouseName: '上海一号仓',
    packages: 2,
    weightGrams: 50000,
    createdAt: '2026-12-19T08:00:00.000Z',
  });
  const second = presentInboundRow({
    id: 'in-2',
    receiptNo: 'IN-002',
    status: 'confirmed',
    postingState: 'confirmed',
    ownerName: '来货方乙',
    warehouseName: '上海二号仓',
    packages: 1,
    weightGrams: 25000,
    createdAt: '2026-12-19T09:00:00.000Z',
  });
  assert.equal(first.id, 'in-1');
  assert.equal(second.id, 'in-2');
  assert.notEqual(first.id, second.id);
  const seen = new Set();
  const merged = [first, second, first].filter((item) => {
    if (!item || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  assert.deepEqual(merged.map((item) => item.id), ['in-1', 'in-2']);
  assert.deepEqual(merged.map((item) => item.receiptNo), ['IN-001', 'IN-002']);
});

test('条码资料查询只展示当前目录字段：未映射/未找到不伪造商品，不输出内部商品编码', () => {
  const mapped = presentCatalogResult(
    {
      found: true,
      barcode: '0012aB',
      ownerCode: OWNER_CODE,
      sourceSpec: '批次来源说明',
      weightGrams: 25000,
      mappingStatus: 'mapped',
      productName: '腈纶短纤',
      productModel: '3D',
      productCode: PRODUCT_UUID,
      productExternalCode: 'ACR-032',
    },
    '来货方甲',
  );
  assert.equal(mapped.mapped, true);
  assert.equal(mapped.statusText, '已映射商品');
  assert.equal(mapped.ownerName, '来货方甲');
  assert.equal(mapped.productLabel, '腈纶短纤 · 3D');
  assert.equal(mapped.weightText, '25.0 千克');
  assert.equal(mapped.externalCodeText, 'ACR-032');
  assert.equal(mapped.goodsCodeText, '', '未赋业务编码的内部值不作为商品编码显示');
  const mappedJson = JSON.stringify(mapped);
  assert.equal(mappedJson.includes(OWNER_CODE), false);
  assert.equal(mappedJson.includes(PRODUCT_UUID), false);

  const unmapped = presentCatalogResult(
    {
      found: true,
      barcode: '00001',
      sourceSpec: null,
      weightGrams: null,
      mappingStatus: 'unmapped',
      productName: '不应显示',
      productModel: null,
      productCode: PRODUCT_UUID,
      productExternalCode: null,
    },
    '来货方甲',
  );
  assert.equal(unmapped.mapped, false);
  assert.equal(unmapped.statusText, '未映射商品');
  assert.equal(unmapped.productLabel, '');
  assert.equal(unmapped.goodsCodeText, '', '未映射不显示商品编码');
  assert.equal(JSON.stringify(unmapped).includes('不应显示'), false);
  assert.equal(JSON.stringify(unmapped).includes(PRODUCT_UUID), false);

  const missing = presentCatalogResult({ found: false, barcode: '00002' }, '来货方甲');
  assert.equal(missing.found, false);
  assert.equal(missing.mapped, false);
  assert.equal(missing.statusText, '未找到');
  assert.equal(missing.productLabel, '');

  const ambiguous = presentCatalogResult(
    { found: true, barcode: '00003', mappingStatus: 'ambiguous', productName: '不明确商品' },
    '来货方甲',
  );
  assert.equal(ambiguous.found, true);
  assert.equal(ambiguous.mapped, false);
  assert.equal(ambiguous.statusText, '映射有歧义');
  assert.equal(ambiguous.productLabel, '');
});

test('我的账号视图显示名回退用户名、角色/绑定来自服务端字段', () => {
  const me = presentMe({
    username: 'operator1',
    displayName: null,
    role: 'operator',
    miniappBound: true,
    miniappLastLoginAt: '2026-12-19T10:00:00.000Z',
    openid: 'should-not-be-read',
  });
  assert.equal(me.displayName, 'operator1');
  assert.equal(me.username, 'operator1');
  assert.equal(me.roleLabel, '仓管员');
  assert.equal(me.boundLabel, '已绑定当前微信');
  assert.equal(me.lastLoginText === '暂无记录', false);
  assert.equal(JSON.stringify(me).includes('should-not-be-read'), false);
  const unbound = presentMe({ username: 'u2', displayName: '仓管员乙', role: 'admin', miniappBound: false });
  assert.equal(unbound.roleLabel, '管理员');
  assert.equal(unbound.boundLabel, '未绑定当前微信');
});

test('本趟口径：正常单据仅当活动趟与 open 会话匹配时计入汇总/行状态，否则零口径并保留 Web 确认实发', () => {
  const lines = [
    {
      id: 'line-1',
      lineNo: 1,
      productName: '腈纶短纤',
      productModel: '3D',
      measureMode: 'package_tonne',
      contractNo: 'HT-1',
      plannedPackages: 5,
      plannedWeightGrams: 125000,
      actualPackages: 0,
      actualWeightGrams: 0,
    },
    {
      id: 'line-2',
      lineNo: 2,
      productName: '腈纶长丝',
      productModel: '6D',
      measureMode: 'package_tonne',
      contractNo: 'HT-2',
      plannedPackages: 2,
      plannedWeightGrams: 25000,
      actualPackages: 0,
      actualWeightGrams: 0,
    },
  ];
  const order = makeOrder({ status: 'partially_shipped', lines });
  const closedSession = {
    id: 'session-old',
    attemptNo: 1,
    status: 'closed',
    tripId: 'trip-old',
    tripNo: 1,
    tripVehicleNo: '沪A12345',
    tripStatus: 'confirmed',
  };
  const oldValid = makeValidSelectItem({
    id: 'old-valid',
    sessionId: 'session-old',
    lineId: 'line-1',
    pieceCount: 3,
    weightGrams: 75000,
  });
  const oldPending = makeValidSelectItem({
    id: 'old-pending',
    sessionId: 'session-old',
    lineId: 'line-2',
    lineNo: 2,
    pieceCount: 1,
    weightGrams: 25000,
    status: 'active',
    reviewStatus: 'pending',
    reviewReasons: ['line_changed'],
  });
  const oldRevoked = makeValidSelectItem({
    id: 'old-revoked',
    sessionId: 'session-old',
    lineId: 'line-1',
    status: 'revoked',
  });
  const confirmed = {
    matched: true,
    packages: 1,
    weightGrams: 320000,
    lines: [
      { lineId: 'line-1', packages: 1, weightGrams: 320000 },
      { lineId: 'line-2', packages: null, weightGrams: null },
    ],
  };
  const closedWorkList = makeWorkList({
    session: closedSession,
    items: [oldValid, oldPending, oldRevoked],
    summary: {
      itemCount: 1,
      packages: 3,
      weightGrams: 75000,
      pendingReview: { itemCount: 1, packages: 1, weightGrams: 25000 },
    },
    confirmed,
    context: {
      activeTrip: null,
      latestSession: {
        id: 'session-old',
        status: 'closed',
        tripId: 'trip-old',
        tripNo: 1,
        tripVehicleNo: '沪A12345',
      },
    },
  });

  // Web 部分确认后：activeTrip=null、上一趟会话 closed，旧 summary/items 不得计入当前详情。
  const afterConfirm = presentDetail(order, closedWorkList);
  assert.equal(afterConfirm.canViewTrip, false);
  assert.equal(afterConfirm.hasActiveTrip, false);
  assert.deepEqual(afterConfirm.tripSummary, {
    available: true,
    packagesText: '0 包',
    weightText: '0.0000 吨',
    displayText: '0 包 / 0.0000 吨',
    pendingCount: 0,
  });
  assert.equal(afterConfirm.metrics.registered.displayText, '0 件 / 0.0000 吨');
  assert.equal(afterConfirm.metrics.unconfirmed.displayText, '0 件 / 0.0000 吨');
  assert.equal(afterConfirm.metrics.actual.displayText, '1 包 / 0.3200 吨');
  assert.equal(afterConfirm.lines[0].stateLabel, '尚未登记');
  assert.equal(afterConfirm.lines[0].lineState, 'unregistered');
  assert.equal(afterConfirm.lines[0].pendingCount, 0);
  assert.equal(afterConfirm.lines[0].metrics.registered.displayText, '0 包 / 0.0000 吨');
  assert.equal(afterConfirm.lines[0].metrics.actual.displayText, '1 包 / 0.3200 吨');
  assert.equal(afterConfirm.lines[1].stateLabel, '尚未登记');
  assert.equal(afterConfirm.lines[1].pendingCount, 0, '旧趟待核对不得计入当前趟');
  assert.equal(afterConfirm.lines[1].metrics.registered.displayText, '0 包 / 0.0000 吨');
  assert.equal(afterConfirm.lines[1].metrics.actual.displayText, '待确认');
  assert.equal(closedWorkList.items.length, 3, '只读展示不得修改原 work-list');
  assert.equal(closedWorkList.summary.packages, 3);

  // 新活动趟已存在但最新会话仍是已关闭旧会话：同样零口径，且不开放旧趟入口。
  const activeTrip = { id: 'trip-new', tripNo: 2, vehicleNo: '沪A12345', status: 'loading' };
  const mismatched = presentDetail(
    order,
    Object.assign({}, closedWorkList, {
      context: { activeTrip, latestSession: closedSession },
    }),
  );
  assert.equal(mismatched.hasActiveTrip, true);
  assert.equal(mismatched.canViewTrip, false);
  assert.equal(mismatched.tripSummary.displayText, '0 包 / 0.0000 吨');
  assert.equal(mismatched.metrics.registered.displayText, '0 件 / 0.0000 吨');
  assert.equal(mismatched.metrics.actual.displayText, '1 包 / 0.3200 吨');
  assert.equal(mismatched.lines[0].stateLabel, '尚未登记');
  assert.equal(mismatched.lines[1].pendingCount, 0);

  // 活动趟 + open 且同趟/同车/同趟号的会话：R4 正常口径保持不变。
  const openSession = {
    id: 'session-1',
    attemptNo: 1,
    status: 'open',
    tripId: 'trip-1',
    tripNo: 2,
    tripVehicleNo: '沪A12345',
    tripStatus: 'loading',
  };
  const activeWorkList = makeWorkList({
    session: openSession,
    context: {
      activeTrip: { id: 'trip-1', tripNo: 2, vehicleNo: '沪A12345', status: 'loading' },
      latestSession: openSession,
    },
  });
  const active = presentDetail(order, activeWorkList);
  assert.equal(active.hasActiveTrip, true);
  assert.equal(active.canViewTrip, true);
  assert.equal(active.tripSummary.displayText, '2 包 / 0.0500 吨');
  assert.equal(active.metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(active.lines[0].stateLabel, '已登记');
  assert.equal(active.lines[0].metrics.registered.displayText, '2 包 / 0.0500 吨');
  assert.equal(active.lines[1].stateLabel, '有待核对');
  assert.equal(active.lines[1].pendingCount, 1);

  // 旧服务无 context：保持 R4 兼容口径，不把未知当零。
  const legacy = presentDetail(order, makeWorkList());
  assert.equal(legacy.canViewTrip, true);
  assert.equal(legacy.tripSummary.displayText, '2 包 / 0.0500 吨');
  assert.equal(legacy.metrics.registered.displayText, '2 件 / 0.0500 吨');
  assert.equal(legacy.lines[0].stateLabel, '已登记');
});

test('frozen 历史口径不变：即使 activeTrip 为空/会话关闭仍按 R4 展示汇总、行状态与待核对', () => {
  const frozenOrder = makeOrder({
    status: 'frozen',
    lines: [
      {
        id: 'line-1',
        lineNo: 1,
        productName: '腈纶短纤',
        productModel: '3D',
        measureMode: 'package_tonne',
        plannedPackages: 5,
        plannedWeightGrams: 125000,
        actualPackages: 0,
        actualWeightGrams: 0,
      },
      {
        id: 'line-2',
        lineNo: 2,
        productName: '腈纶长丝',
        productModel: '6D',
        measureMode: 'package_tonne',
        plannedPackages: 2,
        plannedWeightGrams: 25000,
        actualPackages: 0,
        actualWeightGrams: 0,
      },
    ],
  });
  const workList = makeWorkList({
    session: {
      id: 'session-old',
      attemptNo: 1,
      status: 'closed',
      tripId: 'trip-old',
      tripNo: 1,
      tripVehicleNo: '沪A12345',
      tripStatus: 'confirmed',
    },
    items: [
      makeValidSelectItem({
        id: 'old-valid',
        sessionId: 'session-old',
        lineId: 'line-1',
        pieceCount: 3,
        weightGrams: 75000,
      }),
      makeValidSelectItem({
        id: 'old-pending',
        sessionId: 'session-old',
        lineId: 'line-2',
        lineNo: 2,
        pieceCount: 1,
        weightGrams: 25000,
        status: 'active',
        reviewStatus: 'pending',
      }),
    ],
    summary: {
      itemCount: 1,
      packages: 3,
      weightGrams: 75000,
      pendingReview: { itemCount: 1, packages: 1, weightGrams: 25000 },
    },
    confirmed: {
      matched: true,
      packages: 1,
      weightGrams: 320000,
      lines: [{ lineId: 'line-1', packages: 1, weightGrams: 320000 }],
    },
    context: {
      activeTrip: null,
      latestSession: {
        id: 'session-old',
        status: 'closed',
        tripId: 'trip-old',
        tripNo: 1,
        tripVehicleNo: '沪A12345',
      },
    },
  });
  const frozen = presentDetail(frozenOrder, workList);
  assert.equal(frozen.canViewTrip, true);
  assert.equal(frozen.hasActiveTrip, false);
  assert.equal(frozen.tripSummary.displayText, '3 包 / 0.0750 吨');
  assert.equal(frozen.metrics.registered.displayText, '3 件 / 0.0750 吨');
  assert.equal(frozen.metrics.actual.displayText, '1 包 / 0.3200 吨');
  assert.equal(frozen.lines[0].stateLabel, '已登记');
  assert.equal(frozen.lines[0].metrics.registered.displayText, '3 包 / 0.0750 吨');
  assert.equal(frozen.lines[1].stateLabel, '有待核对');
  assert.equal(frozen.lines[1].pendingCount, 1);
});
