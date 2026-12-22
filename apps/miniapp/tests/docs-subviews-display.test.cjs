'use strict';

/**
 * P13-WX 单据旧子视图（筛选弹层/出库详情/入库详情）只读显示投影合同测试。
 * 纯函数：只对既有展示串做字符串切片，不重算、不改入参、不访问 wx/网络/存储。
 */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const HELPER_PATH = path.join(ROOT, 'utils/docs-subviews-display.js');
const SOURCE = fs.readFileSync(HELPER_PATH, 'utf8');
const helper = require('../utils/docs-subviews-display');

function stripComments(code) {
  return String(code)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object') return value;
  Object.freeze(value);
  Object.keys(value).forEach((key) => deepFreeze(value[key]));
  return value;
}

function outboundDetailFixture() {
  return {
    kind: 'outbound',
    id: 'wx-out-01',
    titleRaw: '浙B·31268',
    statusLabel: '已出库',
    statusTone: 'success',
    statusPillTone: 'success',
    customerName: '甲纺织厂',
    ownerName: '加成新材料有限公司',
    warehouseName: '龙山库',
    orderNo: 'P13WX-20261220-01',
    lineCount: 2,
    hasMultipleLines: true,
    planDateText: '待确认',
    businessDateText: '2026-12-20',
    createdDateText: '2026-12-20 16:30',
    searchPlaceholder: '在本单查品名、型号、合同或批号',
    metrics: {
      plan: { available: true, packagesText: '5 包', weightText: '1.6000 吨', displayText: '5 包 / 1.6000 吨' },
      registered: { available: true, packagesText: '2 件', weightText: '0.0500 吨', displayText: '2 件 / 0.0500 吨' },
      actual: {
        available: true,
        packagesText: '1 包',
        weightText: '0.0250 吨',
        displayText: '1 包 / 0.0250 吨',
        label: '第2趟确认实发',
        tripNo: 2,
      },
      estimateText: '暂无可验证估算',
      source: { plannedPackages: 5, plannedWeightGrams: 1600000, confirmedMatched: true },
    },
    tripSummary: { available: true, packagesText: '2 包', weightText: '0.0500 吨', displayText: '2 包 / 0.0500 吨' },
    lines: [
      {
        id: 'line-1',
        key: 'line-1',
        lineNo: 1,
        productName: '腈纶短纤（有光）',
        nameText: '腈纶短纤（有光）',
        modelText: 'H815B 2.8D×64mm',
        metaText: '原单第 1 行 · 按包/吨 · 合同 HT-2612-01',
        quantitySummary: '计划 3 包 / 0.9600 吨',
        batchNoText: 'B1',
        gradeText: 'A',
        memoText: '备注原文',
        metrics: {
          plan: { available: true, packagesText: '3 包', weightText: '0.9600 吨', displayText: '3 包 / 0.9600 吨' },
          registered: { available: true, packagesText: '2 件', weightText: '0.0500 吨', displayText: '2 件 / 0.0500 吨' },
          actual: { available: true, displayText: '1 包 / 0.0250 吨', label: '第2趟确认实发' },
        },
        expanded: false,
        nameSegments: [{ key: 's1', text: '腈纶短纤（有光）', hit: false }],
        modelSegments: [{ key: 's2', text: 'H815B 2.8D×64mm', hit: false }],
        metaSegments: [{ key: 's3', text: '原单第 1 行 · 按包/吨 · 合同 HT-2612-01', hit: false }],
      },
      {
        id: 'line-2',
        key: 'line-2',
        lineNo: 2,
        productName: '腈纶短纤（半消光）',
        nameText: '腈纶短纤（半消光）',
        modelText: 'H815D 1.7D×38mm',
        metaText: '原单第 2 行 · 按包/吨 · 合同 HT-2612-01',
        quantitySummary: '计划 2 包 / 0.6400 吨',
        batchNoText: '',
        gradeText: '',
        memoText: '',
        metrics: {
          plan: { available: true, packagesText: '2 包', weightText: '0.6400 吨', displayText: '2 包 / 0.6400 吨' },
          registered: { available: false, packagesText: '待确认', weightText: '待确认', displayText: '待确认' },
          actual: { available: false, displayText: '待确认', label: '第2趟确认实发' },
        },
        expanded: false,
        nameSegments: [],
        modelSegments: [],
        metaSegments: [],
      },
    ],
  };
}

function inboundDetailFixture() {
  const weights = [25000, 25300, 25000, 25300, 25000, 25300, 25000, 25300, 25000, 25200];
  return {
    kind: 'inbound',
    id: 'wx-in-01',
    titleRaw: '加成新材料有限公司',
    ownerName: '加成新材料有限公司',
    statusLabel: '已入账',
    statusTone: 'success',
    statusPillTone: 'success',
    warehouseName: '二号库',
    receiptNo: 'P13WX-RK-20261219-01',
    packagesText: '18 包',
    weightText: '5.7600 吨',
    packagesLabel: '确认入库包数',
    weightLabel: '确认入库吨位',
    quantityLabel: '确认入库',
    metricsText: '18 包 / 5.7600 吨',
    businessDateText: '2026-12-19',
    createdDateText: '2026-12-19 11:00',
    billTypeText: '采购入库',
    vehicleNoText: '浙C·BX1366',
    deliveryNoText: '—',
    containerNoText: '—',
    memoText: '',
    lineCount: 2,
    searchPlaceholder: '在本单查品名、型号、合同或批号',
    lines: [
      {
        key: 'line-1',
        id: 'line-1',
        lineNo: 1,
        productName: '腈纶短纤（半消光）',
        productModel: 'H815D 2.2D×51mm',
        nameText: '腈纶短纤（半消光）',
        modelText: 'H815D 2.2D×51mm',
        measureMode: 'piece_weight',
        measureModeLabel: '按件重',
        isPieceWeight: true,
        batchNoText: 'JC260312A',
        gradeText: '一等品',
        metaText: '按件重 · 批号 JC260312A · 等级 一等品',
        packagesText: '10 包',
        weightText: '0.2515 吨',
        displayText: '10 包 / 0.2515 吨',
        pieceWeights: weights.map((g, index) => ({ key: `weight-${index}`, index: index + 1, text: `${(g / 1000).toFixed(1)} 千克` })),
        pieceWeightCount: 10,
        pieceWeightsText: weights.map((g) => `${(g / 1000).toFixed(1)} 千克`).join('、'),
        memoText: '',
        searchText: '腈纶短纤（半消光） H815D 2.2D×51mm 按件重 JC260312A 一等品',
        expanded: false,
        nameSegments: [],
        modelSegments: [],
        metaSegments: [],
      },
      {
        key: 'line-2',
        id: 'line-2',
        lineNo: 2,
        productName: '腈纶短纤（有光）',
        productModel: 'H815B 2.8D×64mm',
        nameText: '腈纶短纤（有光）',
        modelText: 'H815B 2.8D×64mm',
        measureMode: 'package_tonne',
        measureModeLabel: '按包/吨',
        isPieceWeight: false,
        batchNoText: '未分批',
        gradeText: '未分级',
        metaText: '按包/吨 · 批号 未分批 · 等级 未分级',
        packagesText: '8 包',
        weightText: '5.5085 吨',
        displayText: '8 包 / 5.5085 吨',
        pieceWeights: [],
        pieceWeightCount: 0,
        pieceWeightsText: '—',
        memoText: '按包吨入库',
        searchText: '腈纶短纤（有光） H815B 2.8D×64mm 按包/吨 未分批 未分级',
        expanded: false,
        nameSegments: [],
        modelSegments: [],
        metaSegments: [],
      },
    ],
  };
}

test('helper 导出合同：四个纯函数均存在；无 wx/api/存储/网络/数值换算/求和', () => {
  assert.deepEqual(Object.keys(helper).sort(), [
    'presentInboundDetailView',
    'presentOutboundDetailView',
    'splitValuePair',
    'splitValueUnit',
  ]);
  for (const key of Object.keys(helper)) assert.equal(typeof helper[key], 'function');
  const code = stripComments(SOURCE);
  for (const forbidden of [
    'Number(',
    'parseFloat',
    'parseInt',
    'toFixed',
    'Math.',
    'reduce(',
    'wx.',
    'api.',
    'getStorage',
    'setStorage',
    'request(',
    'Date(',
    'random',
  ]) {
    assert.equal(code.includes(forbidden), false, `helper 不应包含 ${forbidden}`);
  }
  // 仅作为展示串读取输入（不读原始数值字段）
  for (const raw of ['plannedPackages', 'plannedWeightGrams', 'actualPackages', 'actualWeightGrams', 'pieceWeightsGrams', 'weightGrams']) {
    assert.equal(code.includes(raw), false, `helper 不应读取原始数值字段 ${raw}`);
  }
  assert.equal(code.includes('+'), false, 'helper 不需要算术/拼接运算符，纯切片');
});

test('splitValueUnit：真实串切片保真（尾零/小数/单位原文不 trim 不换算）', () => {
  const cases = [
    ['5 包', '5', '包'],
    ['1.6000 吨', '1.6000', '吨'],
    ['18 包', '18', '包'],
    ['50 包', '50', '包'],
    ['0.0000 吨', '0.0000', '吨'],
    ['16.0000 吨', '16.0000', '吨'],
    ['5.7600 吨', '5.7600', '吨'],
    ['7.0430 吨', '7.0430', '吨'],
    ['10.8800 吨', '10.8800', '吨'],
    ['25.0 千克', '25.0', '千克'],
    ['5  包', '5 ', '包'],
  ];
  for (const [raw, numberText, unitText] of cases) {
    const view = helper.splitValueUnit(raw);
    assert.equal(view.ok, true, raw);
    assert.equal(view.numberText, numberText, raw);
    assert.equal(view.unitText, unitText, raw);
    assert.equal(view.fallbackText, raw, raw);
    assert.equal(`${view.numberText} ${view.unitText}`, raw, '切片拼回原串字符不变');
  }
});

test('splitValueUnit：空/缺单位/待确认/破折号/非字符串一律失败并保留原串 fallback', () => {
  for (const raw of ['', '待确认', '—', '5', '5 ', ' 5', ' ', '5  ', '5\t包', null, undefined, 5, '5 包 / 1 吨']) {
    if (raw === '5 包 / 1 吨') {
      // 多值串按最后一个空格仍可切片，但不属于单值调用场景；此例只验证不抛错且不丢原串。
      const view = helper.splitValueUnit(raw);
      assert.equal(view.fallbackText, raw);
      continue;
    }
    const view = helper.splitValueUnit(raw);
    assert.equal(view.ok, false, `应失败：${String(raw)}`);
    assert.equal(view.numberText, '');
    assert.equal(view.unitText, '');
    assert.equal(view.fallbackText, raw === null || raw === undefined ? '' : String(raw));
  }
});

test('splitValuePair：真实双列数量串保真；单值/缺单位/多斜线/待确认整串 fallback', () => {
  const cases = [
    ['15 包 / 5.0000 吨', '15', '包', '5.0000', '吨'],
    ['2 件 / 0.0500 吨', '2', '件', '0.0500', '吨'],
    ['18 包 / 5.7600 吨', '18', '包', '5.7600', '吨'],
    ['10 包 / 0.2515 吨', '10', '包', '0.2515', '吨'],
    ['3 包 / 0.9600 吨', '3', '包', '0.9600', '吨'],
    ['1 包 / 0.0250 吨', '1', '包', '0.0250', '吨'],
    ['0 件 / 0.0000 吨', '0', '件', '0.0000', '吨'],
  ];
  for (const [raw, n1, u1, n2, u2] of cases) {
    const view = helper.splitValuePair(raw);
    assert.equal(view.ok, true, raw);
    assert.deepEqual(view.first, { numberText: n1, unitText: u1 }, raw);
    assert.deepEqual(view.second, { numberText: n2, unitText: u2 }, raw);
    assert.equal(view.fallbackText, raw);
    assert.equal(`${view.first.numberText} ${view.first.unitText} / ${view.second.numberText} ${view.second.unitText}`, raw);
  }
  for (const raw of ['待确认', '—', '', '5 包', '15 包 / 5.0000 / 1 吨', '15 包 / 5.0000', '15 / 5.0000 吨', '15 包 / 5.0000 吨 ', null, undefined]) {
    const view = helper.splitValuePair(raw);
    assert.equal(view.ok, false, `应失败：${String(raw)}`);
    assert.equal(view.first, null);
    assert.equal(view.second, null);
    assert.equal(view.fallbackText, raw === null || raw === undefined ? '' : String(raw));
  }
});

test('presentOutboundDetailView：非对象原样返回；正常对象只追加只读 qtyView 且不改入参/顺序/引用', () => {
  assert.equal(helper.presentOutboundDetailView(null), null);
  assert.equal(helper.presentOutboundDetailView(undefined), undefined);
  assert.equal(helper.presentOutboundDetailView('x'), 'x');
  assert.equal(helper.presentOutboundDetailView(5), 5);

  const detail = deepFreeze(outboundDetailFixture());
  const keysBefore = Object.keys(detail);
  const snapshot = JSON.stringify(detail);
  const view = helper.presentOutboundDetailView(detail);
  assert.notEqual(view, detail);
  assert.ok(Array.isArray(view.lines));
  assert.notEqual(view.lines, detail.lines);
  assert.equal(JSON.stringify(detail), snapshot, '入参对象/数组/嵌套内容未被修改');
  assert.equal(view.lines.length, detail.lines.length);
  assert.deepEqual(Object.keys(view), keysBefore.concat('qtyView'), '既有键顺序保留，仅末尾追加 qtyView');
  assert.deepEqual(
    Object.keys(view.qtyView).sort(),
    ['planPackages', 'planWeight'],
  );
  assert.deepEqual(view.qtyView.planPackages, { ok: true, numberText: '5', unitText: '包', fallbackText: '5 包' });
  assert.deepEqual(view.qtyView.planWeight, { ok: true, numberText: '1.6000', unitText: '吨', fallbackText: '1.6000 吨' });

  view.lines.forEach((line, index) => {
    const original = detail.lines[index];
    assert.notEqual(line, original);
    assert.deepEqual(Object.keys(line), Object.keys(original).concat('qtyView'));
    for (const key of Object.keys(original)) {
      assert.deepEqual(line[key], original[key], `既有字段 ${key} 保真`);
    }
    if (['metrics', 'tripSummary', 'nameSegments', 'modelSegments', 'metaSegments'].some((key) => key in original)) {
      // 不深拷贝无关字段：引用保持一致（只追加只读视图）
      for (const key of ['metrics', 'tripSummary', 'nameSegments', 'modelSegments', 'metaSegments']) {
        if (key in original) assert.equal(line[key], original[key], `line.${key} 引用保留`);
      }
    }
  });
  assert.equal(view.lines[0].qtyView.plan.ok, true);
  assert.deepEqual(view.lines[0].qtyView.plan.first, { numberText: '3', unitText: '包' });
  assert.deepEqual(view.lines[0].qtyView.plan.second, { numberText: '0.9600', unitText: '吨' });
  assert.deepEqual(view.lines[0].qtyView.registered.first, { numberText: '2', unitText: '件' });
  assert.deepEqual(view.lines[0].qtyView.registered.second, { numberText: '0.0500', unitText: '吨' });
  assert.deepEqual(view.lines[0].qtyView.actual.first, { numberText: '1', unitText: '包' });
  assert.deepEqual(view.lines[0].qtyView.actual.second, { numberText: '0.0250', unitText: '吨' });
  assert.equal(view.lines[1].qtyView.plan.ok, true);
  assert.equal(view.lines[1].qtyView.registered.ok, false);
  assert.equal(view.lines[1].qtyView.registered.fallbackText, '待确认');
  assert.equal(view.lines[1].qtyView.actual.ok, false);
  assert.equal(view.lines[1].qtyView.actual.fallbackText, '待确认');
  // 不新增实发可用字段/不改既有标签/不改 metrics
  assert.equal('actualAvailable' in view.lines[0], false);
  assert.equal(view.lines[0].metrics.actual.available, true);
  assert.equal(view.lines[1].metrics.actual.available, false);
  assert.equal(view.lines[0].metrics.actual.label, '第2趟确认实发');
  assert.equal(view.metrics, detail.metrics);
  assert.equal(view.tripSummary, detail.tripSummary);
  assert.deepEqual(Object.keys(view.lines[0].qtyView), ['plan', 'registered', 'actual']);
});

test('presentOutboundDetailView：缺失 metrics/待确认/空 lines 自动回退不抛错', () => {
  const broken = deepFreeze({
    id: 'x',
    titleRaw: '车号',
    metrics: { plan: { available: false, packagesText: '待确认', weightText: '待确认', displayText: '待确认' } },
    lines: [
      { id: 'l1', metrics: null },
      { id: 'l2', metrics: { plan: { displayText: '待确认' }, registered: { displayText: '待确认' }, actual: { displayText: '待确认', available: false, label: 'Web 确认实发' } } },
      null,
    ],
  });
  const view = helper.presentOutboundDetailView(broken);
  assert.equal(view.qtyView.planPackages.ok, false);
  assert.equal(view.qtyView.planPackages.fallbackText, '待确认');
  assert.equal(view.qtyView.planWeight.ok, false);
  assert.equal(view.lines.length, 3);
  assert.equal(view.lines[0].qtyView.plan.ok, false);
  assert.equal(view.lines[0].qtyView.plan.fallbackText, '');
  assert.equal(view.lines[1].qtyView.plan.ok, false);
  assert.equal(view.lines[1].qtyView.plan.fallbackText, '待确认');
  assert.equal(view.lines[1].qtyView.actual.ok, false);
  assert.equal(view.lines[1].metrics.actual.available, false);
  const noMetrics = helper.presentOutboundDetailView(deepFreeze({ id: 'n', lines: [] }));
  assert.equal(noMetrics.qtyView.planPackages.ok, false);
  assert.equal(noMetrics.qtyView.planWeight.ok, false);
  assert.deepEqual(noMetrics.lines, []);
  const noLines = helper.presentOutboundDetailView(deepFreeze({ id: 'm', metrics: null }));
  assert.deepEqual(noLines.lines, []);
  assert.equal(helper.presentOutboundDetailView(deepFreeze({})).qtyView.planPackages.fallbackText, '');
});

test('presentInboundDetailView：只追加 qtyView（根 packages/weight、行 displayText），入库口径字段原样保真', () => {
  assert.equal(helper.presentInboundDetailView(null), null);
  assert.equal(helper.presentInboundDetailView(undefined), undefined);
  assert.equal(helper.presentInboundDetailView('x'), 'x');
  const receipt = deepFreeze(inboundDetailFixture());
  const keysBefore = Object.keys(receipt);
  const snapshot = JSON.stringify(receipt);
  const view = helper.presentInboundDetailView(receipt);
  assert.notEqual(view, receipt);
  assert.equal(JSON.stringify(receipt), snapshot);
  assert.equal(view.lines.length, receipt.lines.length);
  assert.notEqual(view.lines, receipt.lines);
  assert.deepEqual(Object.keys(view), keysBefore.concat('qtyView'));
  assert.deepEqual(view.qtyView.packages, { ok: true, numberText: '18', unitText: '包', fallbackText: '18 包' });
  assert.deepEqual(view.qtyView.weight, { ok: true, numberText: '5.7600', unitText: '吨', fallbackText: '5.7600 吨' });
  view.lines.forEach((line, index) => {
    const original = receipt.lines[index];
    assert.notEqual(line, original);
    assert.deepEqual(Object.keys(line), Object.keys(original).concat('qtyView'));
    for (const key of Object.keys(original)) assert.deepEqual(line[key], original[key], `line.${key} 保真`);
    assert.equal(line.pieceWeights, original.pieceWeights, 'pieceWeights 引用原样保留');
  });
  assert.equal(view.lines[0].qtyView.ok, true);
  assert.deepEqual(view.lines[0].qtyView.first, { numberText: '10', unitText: '包' });
  assert.deepEqual(view.lines[0].qtyView.second, { numberText: '0.2515', unitText: '吨' });
  assert.equal(view.lines[1].qtyView.ok, true);
  assert.deepEqual(view.lines[1].qtyView.first, { numberText: '8', unitText: '包' });
  assert.deepEqual(view.lines[1].qtyView.second, { numberText: '5.5085', unitText: '吨' });
  // 入库口径原文/数据保留；无实发字段/无三组数量
  assert.equal(view.quantityLabel, '确认入库');
  assert.equal(view.packagesLabel, '确认入库包数');
  assert.equal(view.weightLabel, '确认入库吨位');
  assert.equal(view.lines[0].pieceWeightsText, receipt.lines[0].pieceWeightsText);
  assert.equal(view.lines[0].displayText, receipt.lines[0].displayText);
  assert.equal('actual' in view.lines[0], false);
  assert.equal('actual' in view.qtyView, false);
  assert.equal('registered' in view.lines[0].qtyView, false);
  assert.equal('plan' in view.lines[0].qtyView, false);
});

test('presentInboundDetailView：待确认/缺单位/空串回退原串；缺少 lines 不抛错', () => {
  const receipt = deepFreeze({
    id: 'in',
    receiptNo: 'RK',
    packagesText: '待确认',
    weightText: '—',
    quantityLabel: '入库',
    lines: [
      { key: 'a', displayText: '待确认', pieceWeights: [] },
      { key: 'b', displayText: '2 件 / 0.0500 吨', pieceWeights: [{ key: 'w0', text: '25.0 千克' }] },
    ],
  });
  const view = helper.presentInboundDetailView(receipt);
  assert.equal(view.qtyView.packages.ok, false);
  assert.equal(view.qtyView.packages.fallbackText, '待确认');
  assert.equal(view.qtyView.weight.ok, false);
  assert.equal(view.qtyView.weight.fallbackText, '—');
  assert.equal(view.lines[0].qtyView.ok, false);
  assert.equal(view.lines[0].qtyView.fallbackText, '待确认');
  assert.equal(view.lines[1].qtyView.ok, true);
  assert.equal(view.lines[1].qtyView.fallbackText, '2 件 / 0.0500 吨');
  const noLines = helper.presentInboundDetailView(deepFreeze({ id: 'x', receiptNo: 'RK', packagesText: '0 包', weightText: '0.0000 吨' }));
  assert.deepEqual(noLines.lines, []);
  assert.equal(noLines.qtyView.packages.ok, true);
  assert.equal(noLines.qtyView.weight.numberText, '0.0000');
});

test('真实列表夹具只读投影：6 出库/2 入库原文数量串切片保真（不改列表卡数据）', () => {
  const fixture = require('./fixtures/docs-visual-real.json');
  const docsView = require('../utils/docs-view');
  const cards = fixture.outbound.map((raw) => docsView.presentOutboundDocCard(raw, fixture.facets));
  assert.equal(cards.length, 6);
  assert.equal(cards[0].quantityText, '计划 5 包 / 1.6000 吨');
  const split = helper.splitValuePair(cards[0].quantityText.replace(/^计划 /, ''));
  assert.equal(split.ok, true);
  assert.deepEqual(split.first, { numberText: '5', unitText: '包' });
  assert.deepEqual(split.second, { numberText: '1.6000', unitText: '吨' });
  const actualCard = docsView.presentOutboundDocCard(fixture.outbound[4], fixture.facets);
  assert.equal(actualCard.actualText, '整单累计实发 5 包 / 1.6000 吨');
  const actual = helper.splitValuePair(actualCard.actualText.replace(/^整单累计实发 /, ''));
  assert.equal(actual.ok, true);
  assert.deepEqual(actual.first, { numberText: '5', unitText: '包' });
  assert.deepEqual(actual.second, { numberText: '1.6000', unitText: '吨' });
  const inbounds = fixture.inbound.map((raw) => docsView.presentInboundDocCard(raw, fixture.inboundFacets));
  assert.equal(inbounds.length, 2);
  assert.equal(inbounds[0].quantityText, '入库 18 包 / 5.7600 吨');
  // 列表卡串含口径标签前缀；helper 只按原串字符切片，不改写/不丢原文（详情行 displayText 无前缀）。
  const labeled = helper.splitValuePair(inbounds[0].quantityText);
  assert.equal(labeled.fallbackText, '入库 18 包 / 5.7600 吨');
  assert.equal(labeled.ok, true);
  assert.deepEqual(labeled.first, { numberText: '入库 18', unitText: '包' });
  assert.deepEqual(labeled.second, { numberText: '5.7600', unitText: '吨' });
});
