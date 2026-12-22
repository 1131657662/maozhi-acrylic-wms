/**
 * P13-WX 单据页默认清单（按日归档 · 单据凭证）只读显示投影单元测试。
 *
 * 仅验证 docs-display.js 的纯字符串切片语义：
 * 真实数量串全覆盖、尾零原样、异常回退、不改入参、不读原始数值、无写操作/依赖。
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SOURCE = fs.readFileSync(path.join(ROOT, 'utils/docs-display.js'), 'utf8');
const { parseDocQuantity, applyCardViews } = require('../utils/docs-display');

function assertParsed(raw, label, first, second) {
  const view = parseDocQuantity(raw);
  assert.equal(view.ok, true, `应可切片：${raw}`);
  assert.equal(view.label, label);
  assert.deepEqual(view.first, { numberText: first[0], unitText: first[1] });
  assert.deepEqual(view.second, { numberText: second[0], unitText: second[1] });
  assert.equal(view.fallbackText, raw);
  const rebuilt =
    view.label +
    ' ' +
    view.first.numberText +
    ' ' +
    view.first.unitText +
    ' / ' +
    view.second.numberText +
    ' ' +
    view.second.unitText;
  assert.equal(rebuilt, raw, '逐段拼接应还原原串');
}

test('真实出库计划串：label/包/吨原文切片，尾零与精度完全保留', () => {
  assertParsed('计划 5 包 / 1.6000 吨', '计划', ['5', '包'], ['1.6000', '吨']);
  assertParsed('计划 4 包 / 1.2800 吨', '计划', ['4', '包'], ['1.2800', '吨']);
  assertParsed('计划 34 包 / 10.8800 吨', '计划', ['34', '包'], ['10.8800', '吨']);
  assertParsed('计划 22 包 / 7.0430 吨', '计划', ['22', '包'], ['7.0430', '吨']);
  assertParsed('计划 9 包 / 2.8800 吨', '计划', ['9', '包'], ['2.8800', '吨']);
  assertParsed('计划 27 包 / 9.1550 吨', '计划', ['27', '包'], ['9.1550', '吨']);
  assertParsed('计划 20 包 / 6.0000 吨', '计划', ['20', '包'], ['6.0000', '吨']);
  assertParsed('计划 8 包 / 2.5630 吨', '计划', ['8', '包'], ['2.5630', '吨']);
});

test('真实出库整单累计实发串：保留标签与四位小数尾零', () => {
  assertParsed('整单累计实发 5 包 / 1.6000 吨', '整单累计实发', ['5', '包'], ['1.6000', '吨']);
  assertParsed('整单累计实发 3 包 / 0.9600 吨', '整单累计实发', ['3', '包'], ['0.9600', '吨']);
  assertParsed('整单累计实发 4 包 / 1.2800 吨', '整单累计实发', ['4', '包'], ['1.2800', '吨']);
  assertParsed('整单累计实发 2 包 / 0.6400 吨', '整单累计实发', ['2', '包'], ['0.6400', '吨']);
  assertParsed('整单累计实发 20 包 / 6.0000 吨', '整单累计实发', ['20', '包'], ['6.0000', '吨']);
});

test('真实入库串：确认入库/入库两口径，永不改写成实发', () => {
  assertParsed('确认入库 8 包 / 2.5630 吨', '确认入库', ['8', '包'], ['2.5630', '吨']);
  assertParsed('确认入库 50 包 / 16.0000 吨', '确认入库', ['50', '包'], ['16.0000', '吨']);
  assertParsed('确认入库 4 包 / 1.2800 吨', '确认入库', ['4', '包'], ['1.2800', '吨']);
  assertParsed('确认入库 2 包 / 0.6400 吨', '确认入库', ['2', '包'], ['0.6400', '吨']);
  assertParsed('入库 18 包 / 5.7600 吨', '入库', ['18', '包'], ['5.7600', '吨']);
  for (const raw of ['确认入库 8 包 / 2.5630 吨', '入库 18 包 / 5.7600 吨']) {
    const view = parseDocQuantity(raw);
    assert.equal(view.label.includes('实发'), false);
    assert.equal(JSON.stringify(view).includes('整单累计实发'), false);
  }
});

test('零值与尾零不被归一化：0.0000 / 0 包 / 大数字原文保留', () => {
  assertParsed('计划 0 包 / 0.0000 吨', '计划', ['0', '包'], ['0.0000', '吨']);
  assertParsed('整单累计实发 0 包 / 0.0000 吨', '整单累计实发', ['0', '包'], ['0.0000', '吨']);
  assertParsed('计划 1234 包 / 12345.6789 吨', '计划', ['1234', '包'], ['12345.6789', '吨']);
  assert.equal(parseDocQuantity('计划 0 包 / 0.0000 吨').second.numberText, '0.0000');
});

test('异常/降级：一律 ok:false 且 fallbackText 为原串，不抛异常、不造零', () => {
  const cases = [
    ['', ''],
    [null, ''],
    [undefined, ''],
    ['待确认', '待确认'],
    ['计划 待确认', '计划 待确认'],
    ['计划 27 包', '计划 27 包'],
    ['计划 27 包 /', '计划 27 包 /'],
    ['计划 27 包 / ', '计划 27 包 / '],
    ['计划 27 包 / 9.1550', '计划 27 包 / 9.1550'],
    ['a / b / c', 'a / b / c'],
    ['计划27包/9.1550吨', '计划27包/9.1550吨'],
    [' 计划 27 包 / 9.1550 吨', ' 计划 27 包 / 9.1550 吨'],
    ['计划 27 包 / 9.1550 吨 ', '计划 27 包 / 9.1550 吨 '],
  ];
  for (const [input, expectedFallback] of cases) {
    const view = parseDocQuantity(input);
    assert.equal(view.ok, false, `应回退：${JSON.stringify(input)}`);
    assert.equal(view.label, '');
    assert.equal(view.first, null);
    assert.equal(view.second, null);
    assert.equal(view.fallbackText, expectedFallback);
  }
});

test('applyCardViews：仅追加只读视图，不改入参/顺序/旧字段，actualText 空串为 null', () => {
  const cards = [
    {
      id: 'a',
      kind: 'outbound',
      quantityText: '计划 5 包 / 1.6000 吨',
      actualText: '整单累计实发 5 包 / 1.6000 吨',
      titleRaw: '浙B·31268',
      matches: [],
    },
    {
      id: 'b',
      kind: 'outbound',
      quantityText: '计划 待确认',
      actualText: '',
      titleRaw: '车号待确认',
    },
    {
      id: 'c',
      kind: 'inbound',
      quantityText: '入库 18 包 / 5.7600 吨',
      actualText: '',
    },
  ];
  const snapshot = JSON.parse(JSON.stringify(cards));
  const result = applyCardViews(cards);
  assert.deepEqual(cards, snapshot, '入参卡片与数组不得被修改');
  assert.notEqual(result, cards, '返回新数组');
  assert.equal(result.length, 3);
  assert.deepEqual(result.map((card) => card.id), ['a', 'b', 'c']);
  for (let i = 0; i < cards.length; i += 1) {
    assert.notEqual(result[i], cards[i], '每卡返回新对象');
    for (const key of Object.keys(cards[i])) {
      assert.deepEqual(result[i][key], cards[i][key], `旧字段 ${key} 原值不变`);
    }
  }
  assert.deepEqual(result[0].quantityView, {
    ok: true,
    label: '计划',
    first: { numberText: '5', unitText: '包' },
    second: { numberText: '1.6000', unitText: '吨' },
    fallbackText: '计划 5 包 / 1.6000 吨',
  });
  assert.equal(result[0].actualView.ok, true);
  assert.equal(result[0].actualView.label, '整单累计实发');
  assert.equal(result[1].quantityView.ok, false);
  assert.equal(result[1].quantityView.fallbackText, '计划 待确认');
  assert.equal(result[1].actualView, null);
  assert.equal(result[2].actualView, null);
  assert.equal(result[2].quantityView.ok, true);
  assert.equal(result[2].quantityView.label, '入库');
  assert.equal('actualText' in result[0], true);
  assert.equal('lines' in result[0], false);
});

test('applyCardViews 容错：非数组/空数组返回空数组，空卡保持原位，不丢不增', () => {
  assert.deepEqual(applyCardViews(null), []);
  assert.deepEqual(applyCardViews(undefined), []);
  assert.deepEqual(applyCardViews({}), []);
  assert.deepEqual(applyCardViews([]), []);
  const mixed = [null, { id: 'x', quantityText: '计划 1 包 / 0.2500 吨', actualText: '' }];
  const result = applyCardViews(mixed);
  assert.equal(result.length, 2);
  assert.equal(result[0], null);
  assert.equal(result[1].id, 'x');
});

test('静态：helper 为纯只读字符串切片，不含数值换算/求和/外部依赖/写操作', () => {
  const CODE = SOURCE.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/require\s*\(/.test(CODE), false, 'helper 不 require 任何模块');
  assert.equal(/\bwx\b/.test(CODE), false, 'helper 不引用 wx');
  for (const forbidden of [
    /\bNumber\s*\(/,
    /\bparseFloat\s*\(/,
    /\bparseInt\s*\(/,
    /\.toFixed\s*\(/,
    /\bMath\s*\./,
    /\.reduce\s*\(/,
    /packages\s*[+*/-]/,
    /weightGrams/,
    /plannedPackages|plannedWeightGrams|actualPackages|actualWeightGrams/,
    /\bapi\b/,
    /Storage/,
    /setData|writeFile|request\(/,
    /toLocaleString|Intl\./,
  ]) {
    assert.equal(forbidden.test(CODE), false, `helper 不应出现 ${forbidden}`);
  }
  assert.equal(/module\.exports/.test(CODE), true);
  assert.equal(typeof parseDocQuantity, 'function');
  assert.equal(typeof applyCardViews, 'function');
});
