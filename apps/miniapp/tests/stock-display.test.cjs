/**
 * P13-WX 库存页正式原型（双层库存账 · 分列核对）只读显示投影 helper 测试。
 *
 * 口径：utils/stock-display.js 只对既有展示字符串做纯字符串切片；
 * 不读取原始克/包/件数值，不做数值换算、四舍五入、求和或跨层合计；
 * 切分失败必须原串 fallback（不丢值、不显示 0）；不得修改入参或既有顺序/字段。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const UTILS_DIR = path.join(__dirname, '..', 'utils');
const DISPLAY_PATH = path.join(UTILS_DIR, 'stock-display.js');
const FIXTURE = require('./fixtures/stock-visual-real-snapshot.json');

function loadDisplay() {
  assert.equal(fs.existsSync(DISPLAY_PATH), true, '缺少只读显示投影 helper：apps/miniapp/utils/stock-display.js');
  delete require.cache[require.resolve(DISPLAY_PATH)];
  const mod = require(DISPLAY_PATH);
  ['splitUnit', 'splitLayerText', 'buildOverviewView', 'buildListDisplay'].forEach((name) => {
    assert.equal(typeof mod[name], 'function', `stock-display 缺导出函数：${name}`);
  });
  return mod;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

// 真实 9 组「按包/吨」与 2 组「按件重」展示原文（来源：RELATIONSHIPS §2.4 / E13 实际快照）。
const REAL_AGGREGATE_TEXTS = [
  ['65 包 · 20.8000 吨', '65', '包', '20.8000', '吨'],
  ['15 包 · 4.8000 吨', '15', '包', '4.8000', '吨'],
  ['30 包 · 9.6000 吨', '30', '包', '9.6000', '吨'],
  ['12 包 · 3.8400 吨', '12', '包', '3.8400', '吨'],
  ['16 包 · 5.1200 吨', '16', '包', '5.1200', '吨'],
  ['68 包 · 21.7600 吨', '68', '包', '21.7600', '吨'],
  ['24 包 · 7.6800 吨', '24', '包', '7.6800', '吨'],
  ['18 包 · 5.7600 吨', '18', '包', '5.7600', '吨'],
  ['10 包 · 3.2000 吨', '10', '包', '3.2000', '吨'],
];

const REAL_BUCKET_TEXTS = [
  ['57 件 · 18.5118 吨', '57', '件', '18.5118', '吨'],
  ['14 件 · 4.5296 吨', '14', '件', '4.5296', '吨'],
];

test('splitUnit：原文切片保留尾零/精度/单位，不重排数值', () => {
  const display = loadDisplay();
  const cases = [
    ['258 包', '258', '包'],
    ['82.5600 吨', '82.5600', '吨'],
    ['71 件', '71', '件'],
    ['23.0414 吨', '23.0414', '吨'],
    ['0 包', '0', '包'],
    ['0 件', '0', '件'],
    ['0.0000 吨', '0.0000', '吨'],
    ['1.2800 吨', '1.2800', '吨'],
    ['20.8000 吨', '20.8000', '吨'],
    ['4.5296 吨', '4.5296', '吨'],
    ['344.3 千克', '344.3', '千克'],
  ];
  cases.forEach(([text, numberText, unitText]) => {
    assert.deepEqual(
      display.splitUnit(text),
      { ok: true, numberText, unitText, text },
      `splitUnit 必须原样保留 "${text}"`,
    );
  });
  assert.deepEqual(display.splitUnit('82.5600 吨'), {
    ok: true,
    numberText: '82.5600',
    unitText: '吨',
    text: '82.5600 吨',
  });
});

test('splitUnit：不可解析/缺单位/空值时降级为原文且不抛异常', () => {
  const display = loadDisplay();
  const cases = [
    ['—', '—'],
    ['待确认', '待确认'],
    ['', ''],
    ['   ', '   '],
    ['包', '包'],
    ['258', '258'],
    [null, ''],
    [undefined, ''],
  ];
  cases.forEach(([input, raw]) => {
    assert.deepEqual(display.splitUnit(input), { ok: false, numberText: '', unitText: '', text: raw });
  });
});

test('splitLayerText：真实 9 组按包/吨 + 2 组按件重原文全部精确切分并可拼回原文', () => {
  const display = loadDisplay();
  REAL_AGGREGATE_TEXTS.concat(REAL_BUCKET_TEXTS).forEach(([text, n1, u1, n2, u2]) => {
    const result = display.splitLayerText(text);
    assert.deepEqual(result, {
      ok: true,
      first: { numberText: n1, unitText: u1 },
      second: { numberText: n2, unitText: u2 },
      fallbackText: text,
    });
    assert.equal(
      `${result.first.numberText} ${result.first.unitText} · ${result.second.numberText} ${result.second.unitText}`,
      text,
      `切分拼回必须与原文逐字一致："${text}"`,
    );
  });
});

test('splitLayerText：缺失/异常/多段/任一段失败均 ok:false 并保留原串 fallback', () => {
  const display = loadDisplay();
  const cases = [
    [null, ''],
    [undefined, ''],
    ['', ''],
    ['—', '—'],
    ['待确认', '待确认'],
    ['65 包', '65 包'],
    ['65包·20.8000吨', '65包·20.8000吨'],
    ['65 包 · 20.8000 吨 · 额外', '65 包 · 20.8000 吨 · 额外'],
    ['65 包 · 待确认', '65 包 · 待确认'],
    [' · ', ' · '],
    ['65 包 · ', '65 包 · '],
  ];
  cases.forEach(([input, raw]) => {
    assert.deepEqual(display.splitLayerText(input), {
      ok: false,
      first: null,
      second: null,
      fallbackText: raw,
    });
  });
});

test('buildOverviewView：真实服务端两层汇总分列切片，不出现跨层合计', () => {
  const display = loadDisplay();
  const summary = {
    aggregate: { packagesText: '258 包', weightText: '82.5600 吨', productCountText: '9 个商品' },
    buckets: { piecesText: '71 件', weightText: '23.0414 吨', productCountText: '2 个商品' },
    asOfText: '2026-12-20 22:34',
  };
  const before = clone(summary);
  const view = display.buildOverviewView(summary);
  assert.deepEqual(view, {
    aggregate: {
      ok: true,
      packages: { numberText: '258', unitText: '包' },
      weight: { numberText: '82.5600', unitText: '吨' },
      countText: '9 个商品',
      fallbackText: '258 包 · 82.5600 吨',
    },
    buckets: {
      ok: true,
      pieces: { numberText: '71', unitText: '件' },
      weight: { numberText: '23.0414', unitText: '吨' },
      countText: '2 个商品',
      fallbackText: '71 件 · 23.0414 吨',
    },
  });
  assert.deepEqual(summary, before, 'buildOverviewView 不得修改入参 summary');
  const serialized = JSON.stringify(view);
  ['329', '105.6014', '合计', '总计'].forEach((needle) => {
    assert.equal(serialized.includes(needle), false, `概览投影不得编造跨层合计：${needle}`);
  });
});

test('buildOverviewView：服务端零值原样显示；不可解析时 fallback 原文且不编造 0', () => {
  const display = loadDisplay();
  const zero = display.buildOverviewView({
    aggregate: { packagesText: '0 包', weightText: '0.0000 吨', productCountText: '0 个商品' },
    buckets: { piecesText: '0 件', weightText: '0.0000 吨', productCountText: '0 个商品' },
    asOfText: '—',
  });
  assert.equal(zero.aggregate.ok, true);
  assert.deepEqual(zero.aggregate.packages, { numberText: '0', unitText: '包' });
  assert.deepEqual(zero.aggregate.weight, { numberText: '0.0000', unitText: '吨' });
  assert.equal(zero.aggregate.countText, '0 个商品');
  assert.equal(zero.buckets.ok, true);
  assert.deepEqual(zero.buckets.pieces, { numberText: '0', unitText: '件' });
  assert.deepEqual(zero.buckets.weight, { numberText: '0.0000', unitText: '吨' });
  assert.equal(zero.buckets.countText, '0 个商品');

  const degraded = display.buildOverviewView({
    aggregate: { packagesText: '—', weightText: '—', productCountText: '—' },
    buckets: { piecesText: '71 件', weightText: '待确认', productCountText: '2 个商品' },
    asOfText: '—',
  });
  assert.equal(degraded.aggregate.ok, false);
  assert.equal(degraded.aggregate.packages, null);
  assert.equal(degraded.aggregate.weight, null);
  assert.equal(degraded.aggregate.fallbackText, '— · —');
  assert.equal(degraded.buckets.ok, false);
  assert.equal(degraded.buckets.pieces, null);
  assert.equal(degraded.buckets.weight, null);
  assert.equal(degraded.buckets.fallbackText, '71 件 · 待确认');
  assert.equal(JSON.stringify(degraded).includes('0.0000'), false, '不可解析不得退化成 0');
});

test('buildListDisplay：9 组真实分组投影两层读数、保留旧字段与原顺序、不修改入参', () => {
  const display = loadDisplay();
  const stockView = require('../utils/stock-view');
  const rawGroups = stockView.buildGroups(FIXTURE.aggregate.items, FIXTURE.buckets.items);
  const overview = stockView.buildOverview({
    groups: rawGroups,
    complete: true,
    aggregateSummary: FIXTURE.aggregate.summary,
    bucketSummary: FIXTURE.buckets.summary,
    asOf: FIXTURE.asOf,
    warehouseOptions: [],
  });
  assert.equal(overview.groups.length, 9);
  const inputGroups = overview.groups;
  const inputGroupsBefore = clone(inputGroups);
  const overviewBefore = clone(overview);

  const result = display.buildListDisplay({ overview, groups: inputGroups });

  assert.deepEqual(overview, overviewBefore, '不得修改 overview（含其 groups 引用）');
  assert.deepEqual(inputGroups, inputGroupsBefore, '不得修改入参 groups 或追加字段');
  assert.deepEqual(result.overviewView, display.buildOverviewView(overview.summary));
  assert.equal(result.groups.length, 9);
  assert.equal(overview.groups, inputGroups);

  const expectedLayers = [
    ['65', '包', '20.8000', '吨', null, null, null, null],
    ['15', '包', '4.8000', '吨', '57', '件', '18.5118', '吨'],
    ['30', '包', '9.6000', '吨', null, null, null, null],
    ['12', '包', '3.8400', '吨', null, null, null, null],
    ['16', '包', '5.1200', '吨', null, null, null, null],
    ['68', '包', '21.7600', '吨', '14', '件', '4.5296', '吨'],
    ['24', '包', '7.6800', '吨', null, null, null, null],
    ['18', '包', '5.7600', '吨', null, null, null, null],
    ['10', '包', '3.2000', '吨', null, null, null, null],
  ];
  result.groups.forEach((group, index) => {
    const original = inputGroups[index];
    assert.notEqual(group, original, '投影应为副本，不覆盖原分组对象');
    assert.equal(group.key, original.key);
    assert.equal(group.index, index);
    assert.equal(group.productName, original.productName);
    assert.equal(group.subTitle, original.subTitle);
    assert.equal(group.ownerName, original.ownerName);
    assert.equal(group.warehouseText, original.warehouseText);
    assert.equal(group.scopeText, original.scopeText);
    assert.deepEqual(group.aggregate, original.aggregate, '旧 aggregate 字段保持原值');
    assert.deepEqual(group.buckets, original.buckets, '旧 buckets 字段保持原值');
    const [n1, u1, n2, u2, bn1, bu1, bn2, bu2] = expectedLayers[index];
    if (original.aggregate) {
      assert.equal(group.aggregateView.ok, true);
      assert.deepEqual(group.aggregateView.first, { numberText: n1, unitText: u1 });
      assert.deepEqual(group.aggregateView.second, { numberText: n2, unitText: u2 });
      assert.equal(
        `${group.aggregateView.first.numberText} ${group.aggregateView.first.unitText} · ${group.aggregateView.second.numberText} ${group.aggregateView.second.unitText}`,
        original.aggregate.text,
      );
    } else {
      assert.equal(group.aggregateView, null);
    }
    if (original.buckets) {
      assert.equal(group.bucketsView.ok, true);
      assert.deepEqual(group.bucketsView.first, { numberText: bn1, unitText: bu1 });
      assert.deepEqual(group.bucketsView.second, { numberText: bn2, unitText: bu2 });
      assert.equal(
        `${group.bucketsView.first.numberText} ${group.bucketsView.first.unitText} · ${group.bucketsView.second.numberText} ${group.bucketsView.second.unitText}`,
        original.buckets.text,
      );
    } else {
      assert.equal(group.bucketsView, null, `第 ${index} 组无按件重层，投影必须为 null（不写 0 件）`);
    }
  });

  const serialized = JSON.stringify(result.groups);
  ['329', '105.6014', '合计', '总计', '两层合计'].forEach((needle) => {
    assert.equal(serialized.includes(needle), false, `卡片投影不得出现跨层合计/相加值：${needle}`);
  });
});

test('buildListDisplay：仅一层/缺失层保持 null，不换算也不补零', () => {
  const display = loadDisplay();
  const source = {
    summary: {
      aggregate: { packagesText: '258 包', weightText: '82.5600 吨', productCountText: '9 个商品' },
      buckets: { piecesText: '71 件', weightText: '23.0414 吨', productCountText: '2 个商品' },
      asOfText: '—',
    },
    groups: [
      {
        key: 'g-0',
        index: 0,
        productName: '只有包吨',
        aggregate: { text: '65 包 · 20.8000 吨' },
        buckets: null,
      },
      {
        key: 'g-1',
        index: 1,
        productName: '只有件重',
        aggregate: null,
        buckets: { text: '14 件 · 4.5296 吨' },
      },
    ],
  };
  const groupsBefore = clone(source.groups);
  const result = display.buildListDisplay({ overview: { summary: source.summary }, groups: source.groups });
  assert.equal(result.groups[0].aggregateView.ok, true);
  assert.equal(result.groups[0].bucketsView, null);
  assert.equal(result.groups[1].aggregateView, null);
  assert.equal(result.groups[1].bucketsView.ok, true);
  assert.deepEqual(result.groups[1].bucketsView.first, { numberText: '14', unitText: '件' });
  assert.deepEqual(result.groups[1].bucketsView.second, { numberText: '4.5296', unitText: '吨' });
  assert.deepEqual(source.groups, groupsBefore);
  assert.equal(JSON.stringify(result.groups).includes('0 件'), false);
  assert.equal(JSON.stringify(result.groups).includes('0 包'), false);
});

test('stock-display 源码静态：纯函数、无网络/wx/存储/数值重算入口', () => {
  assert.equal(fs.existsSync(DISPLAY_PATH), true, '缺少只读显示投影 helper：apps/miniapp/utils/stock-display.js');
  const source = fs.readFileSync(DISPLAY_PATH, 'utf8');
  [
    'Number(',
    'parseFloat',
    'parseInt',
    'toFixed',
    'Math.',
    'reduce(',
    'wx.',
    'require(',
    'fetch(',
    'XMLHttpRequest',
    'weightGrams',
    'pieceWeightGrams',
    'setStorageSync',
    'getStorageSync',
    'request(',
    'api.',
  ].forEach((token) => {
    assert.equal(source.includes(token), false, `stock-display 不得出现数值重算/网络/存储能力：${token}`);
  });
});
