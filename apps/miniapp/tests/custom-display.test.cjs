const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  isBlankCustomFieldValue,
  hasAnyCustomFieldValue,
  sortCustomFieldDefinitions,
  formatCustomFieldValue,
  buildCustomFieldRows,
} = require('../utils/custom-display');

const UUID = '123e4567-e89b-42d3-a456-426614174000';

function definition(dataType, decimalPlaces = null, unit = null) {
  return { dataType, decimalPlaces, unit };
}

function def(overrides) {
  return Object.assign(
    {
      objectType: 'outbound_line',
      fieldKey: 'color',
      label: '色号',
      dataType: 'text',
      unit: null,
      decimalPlaces: null,
      options: [],
      sortOrder: 1,
      active: true,
    },
    overrides || {},
  );
}

// ===== canonical parity（与 apps/api/tests/custom-field-format-parity.test.ts 同输入表） =====

test('custom-display canonical parity：空值/数字/单位/异常', () => {
  const numberNoScale = definition('number', null, null);
  const numberWithUnit = definition('number', 2, 'dtex');
  const percent = definition('number', 0, '%');

  for (const value of [undefined, null, '']) {
    assert.equal(formatCustomFieldValue(numberWithUnit, value), null);
    assert.equal(formatCustomFieldValue(definition('text'), value), null);
    assert.equal(formatCustomFieldValue(definition('select'), value), null);
    assert.equal(formatCustomFieldValue(definition('date'), value), null);
    assert.equal(formatCustomFieldValue(definition('boolean'), value), null);
  }

  assert.equal(formatCustomFieldValue(numberNoScale, 2.4), '2');
  assert.equal(formatCustomFieldValue(numberNoScale, 2.6), '3');
  assert.equal(formatCustomFieldValue(numberNoScale, 0), '0');
  assert.equal(formatCustomFieldValue(numberWithUnit, 2.5), '2.50 dtex');
  assert.equal(formatCustomFieldValue(numberWithUnit, 0), '0.00 dtex');
  assert.equal(formatCustomFieldValue(numberWithUnit, '2.5'), '2.50 dtex');
  assert.equal(formatCustomFieldValue(percent, 7), '7 %');
  assert.equal(formatCustomFieldValue(percent, -3), '-3 %');
  assert.equal(formatCustomFieldValue(numberWithUnit, '0.10'), '0.10 dtex');
  assert.equal(formatCustomFieldValue(definition('number', null, null), '0.10'), '0', 'dp=null 取 0 位');
  assert.equal(formatCustomFieldValue(definition('number', 2, null), '12.345'), '12.35');
  assert.equal(formatCustomFieldValue(numberWithUnit, 1234567890.12), '1234567890.12 dtex');
  assert.equal(formatCustomFieldValue(definition('number', 0, null), 1234567890), '1234567890');

  for (const value of [Number.NaN, 'NaN', 'not-a-number', Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    assert.equal(formatCustomFieldValue(numberWithUnit, value), null);
  }
});

test('custom-display canonical parity：布尔真值白名单与其余一律「否」', () => {
  const bool = definition('boolean');
  for (const value of [true, 1, '1', 'true']) {
    assert.equal(formatCustomFieldValue(bool, value), '是', `true-like ${String(value)}`);
  }
  for (const value of [false, 0, '0', 'false', 'yes', '是', 'TRUE', 'True', 2, -1]) {
    assert.equal(formatCustomFieldValue(bool, value), '否', `false-like ${String(value)}`);
  }
  assert.equal(formatCustomFieldValue(bool, ' 1 '), '否', '布尔白名单不 trim');
  for (const value of [undefined, null, '']) {
    assert.equal(formatCustomFieldValue(bool, value), null);
  }
});

test('custom-display canonical parity：文本/选项/日期原样、未知类型 null、不修改入参', () => {
  assert.equal(formatCustomFieldValue(definition('text'), '本白'), '本白');
  assert.equal(formatCustomFieldValue(definition('select'), '优等品'), '优等品');
  assert.equal(formatCustomFieldValue(definition('date'), '2026-12-31'), '2026-12-31');
  assert.equal(formatCustomFieldValue(definition('text'), '0'), '0');
  assert.equal(formatCustomFieldValue(definition('select'), '001'), '001');
  assert.equal(formatCustomFieldValue(definition('date'), '2026-02-28'), '2026-02-28');
  assert.equal(formatCustomFieldValue(definition('text'), '  前后空格  '), '  前后空格  ');
  assert.equal(formatCustomFieldValue(definition('text'), '第一行\n第二行'), '第一行\n第二行');
  assert.equal(formatCustomFieldValue(definition('text'), '长'.repeat(500)), '长'.repeat(500));
  const selectDef = Object.assign({}, definition('select'), { options: ['一等品'] });
  const selectBefore = JSON.stringify(selectDef);
  assert.equal(formatCustomFieldValue(selectDef, '选项原文已不在列表'), '选项原文已不在列表');
  assert.equal(JSON.stringify(selectDef), selectBefore, '不修改定义/选项');
  assert.equal(formatCustomFieldValue(definition('unknown'), 'x'), null);
  assert.equal(formatCustomFieldValue({}, 'x'), null);
  assert.equal(formatCustomFieldValue(null, 'x'), null);
  assert.equal(formatCustomFieldValue(definition('number', 2), '   '), null, 'D5 纯空白不展示');
  assert.equal(formatCustomFieldValue(definition('number', 101), 1), null, '异常小数位不抛错');
});

test('custom-display：空白判定与值驱动 hasAnyCustomFieldValue（false/0 有效）', () => {
  for (const value of [undefined, null, '', '   ', '\n\t']) {
    assert.equal(isBlankCustomFieldValue(value), true);
  }
  for (const value of [false, 0, '0', 'x', [], {}]) {
    assert.equal(isBlankCustomFieldValue(value), false);
  }
  assert.equal(hasAnyCustomFieldValue(null), false);
  assert.equal(hasAnyCustomFieldValue([]), false);
  assert.equal(hasAnyCustomFieldValue('x'), false);
  assert.equal(hasAnyCustomFieldValue({}), false);
  assert.equal(hasAnyCustomFieldValue({ a: '', b: '   ', c: null, d: undefined }), false);
  assert.equal(hasAnyCustomFieldValue({ a: false }), true);
  assert.equal(hasAnyCustomFieldValue({ a: 0 }), true);
  assert.equal(hasAnyCustomFieldValue({ a: '001' }), true);
  const inherited = Object.create({ inherited: 'x' });
  inherited.blank = '  ';
  assert.equal(hasAnyCustomFieldValue(inherited), false, '仅 own key');
});

test('custom-display：定义排序仅 active/有效/label 非空、sortOrder 升序且稳定、去重首个、不改入参', () => {
  const input = [
    def({ fieldKey: 'b', label: '乙', sortOrder: 2 }),
    def({ fieldKey: 'a', label: '甲', sortOrder: 1 }),
    def({ fieldKey: 'c', label: '丙', sortOrder: null }),
    def({ fieldKey: 'a', label: '重复甲', sortOrder: 0 }),
    def({ fieldKey: 'd', label: '丁', sortOrder: 1 }),
    def({ fieldKey: 'off', label: '停用', active: false, sortOrder: 0 }),
    def({ fieldKey: '', label: '无键', sortOrder: 0 }),
    def({ fieldKey: 'nolabel', label: '   ', sortOrder: 0 }),
    def({ fieldKey: 'badorder', label: '异常序', sortOrder: 'x' }),
  ];
  const snapshot = JSON.stringify(input);
  const sorted = sortCustomFieldDefinitions(input);
  assert.deepEqual(sorted.map((item) => item.fieldKey), ['a', 'd', 'b', 'c', 'badorder']);
  assert.equal(sorted[0].label, '甲', '重复 fieldKey 保留首个');
  assert.equal(sorted[3].sortOrder, null, '非数字置末（同末位按入参顺序：null 先于 "x"）');
  assert.equal(sorted[4].sortOrder, 'x');
  assert.equal(JSON.stringify(input), snapshot, '不修改入参定义数组/对象');
  assert.notEqual(sorted, input);
  assert.deepEqual(sortCustomFieldDefinitions(null), []);
  assert.deepEqual(sortCustomFieldDefinitions('x'), []);
});

test('custom-display buildCustomFieldRows：只输出启用+有值+格式化非空，false/0/UUID/空白口径', () => {
  const defs = [
    def({ fieldKey: 'color', label: ' 色号 ', dataType: 'text', sortOrder: 2 }),
    def({ fieldKey: 'qty', label: '数量', dataType: 'number', decimalPlaces: 2, unit: 'kg', sortOrder: 1 }),
    def({ fieldKey: 'zero', label: '零值', dataType: 'number', decimalPlaces: 0, sortOrder: 3 }),
    def({ fieldKey: 'urgent', label: '是否加急', dataType: 'boolean', sortOrder: 4 }),
    def({ fieldKey: 'urgent_false', label: '是否退回', dataType: 'boolean', sortOrder: 5 }),
    def({ fieldKey: 'blank', label: '空值', dataType: 'text', sortOrder: 6 }),
    def({ fieldKey: 'spaces', label: '空白', dataType: 'text', sortOrder: 7 }),
    def({ fieldKey: 'missing', label: '缺失', dataType: 'text', sortOrder: 8 }),
    def({ fieldKey: 'undefined_key', label: '未定义', dataType: 'text', sortOrder: 9 }),
    def({ fieldKey: 'disabled', label: '停用', dataType: 'text', sortOrder: 0, active: false }),
    def({ fieldKey: 'uuid_field', label: 'UUID 文本', dataType: 'text', sortOrder: 10 }),
    def({ fieldKey: 'unknown_type', label: '未知类型', dataType: 'mystery', sortOrder: 11 }),
    def({ fieldKey: 'date_field', label: '日期', dataType: 'date', sortOrder: 12 }),
    def({ fieldKey: 'select_field', label: '选项', dataType: 'select', sortOrder: 13 }),
    def({ fieldKey: 'long_text', label: '长文本', dataType: 'text', sortOrder: 14 }),
  ];
  const values = {
    color: '本白',
    qty: '12.5',
    zero: 0,
    urgent: false,
    urgent_false: 0,
    blank: '',
    spaces: '   ',
    missing: null,
    unknown_key: '值但无定义',
    disabled: '停用历史值不显示',
    uuid_field: UUID,
    unknown_type: 'x',
    date_field: '2026-12-22',
    select_field: '优等品（已不在选项列表）',
    long_text: `第一行\n第二行 ${'长'.repeat(300)}`,
  };
  const defsBefore = JSON.stringify(defs);
  const valuesBefore = JSON.stringify(values);
  const rows = buildCustomFieldRows(defs, values);
  assert.deepEqual(
    rows.map((row) => row.key),
    ['qty', 'color', 'zero', 'urgent', 'urgent_false', 'uuid_field', 'date_field', 'select_field', 'long_text'].filter((k) => k !== 'uuid_field'),
  );
  const byKey = (key) => rows.find((row) => row.key === key);
  assert.deepEqual(byKey('qty'), { key: 'qty', label: '数量', valueText: '12.50 kg' });
  assert.deepEqual(byKey('color'), { key: 'color', label: '色号', valueText: '本白' });
  assert.deepEqual(byKey('zero'), { key: 'zero', label: '零值', valueText: '0' });
  assert.deepEqual(byKey('urgent'), { key: 'urgent', label: '是否加急', valueText: '否' });
  assert.deepEqual(byKey('urgent_false'), { key: 'urgent_false', label: '是否退回', valueText: '否' });
  assert.equal(byKey('date_field').valueText, '2026-12-22');
  assert.equal(byKey('select_field').valueText, '优等品（已不在选项列表）');
  assert.equal(byKey('long_text').valueText.includes('\n'), true, '保留换行');
  assert.equal(byKey('long_text').valueText.includes('长'.repeat(20)), true, '长文全文不截断');
  assert.equal(JSON.stringify(rows).includes(UUID), false, 'UUID 形态原始值整行省略');
  assert.equal(rows.some((row) => row.key === 'disabled'), false);
  assert.equal(rows.some((row) => row.key === 'unknown_type'), false, '未知类型省略不文本回退');
  assert.equal(rows.some((row) => row.key === 'blank' || row.key === 'spaces' || row.key === 'missing'), false);
  assert.equal(rows.some((row) => row.key === 'unknown_key'), false);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), ['key', 'label', 'valueText'], '行只含最小展示字段');
    const serialized = JSON.stringify(row);
    for (const forbidden of ['id', 'updatedAt', 'description', 'required', 'searchable', 'exportable', 'fieldKey', 'objectType', 'options']) {
      assert.equal(Object.prototype.hasOwnProperty.call(row, forbidden), false);
    }
    assert.equal(serialized.includes('停用历史值'), false);
  }
  assert.equal(JSON.stringify(defs), defsBefore, '不修改定义入参');
  assert.equal(JSON.stringify(values), valuesBefore, '不修改值入参');
});

test('custom-display buildCustomFieldRows：异常入参安全、去重字段只输出一次、true 映射「是」', () => {
  assert.deepEqual(buildCustomFieldRows(null, null), []);
  assert.deepEqual(buildCustomFieldRows([], { a: 1 }), []);
  const defs = [
    def({ fieldKey: 'flag', label: '开关', dataType: 'boolean', sortOrder: 1 }),
    def({ fieldKey: 'flag', label: '重复开关', dataType: 'boolean', sortOrder: 2 }),
    def({ fieldKey: 'empty_text', label: '空文本', dataType: 'text', sortOrder: 3 }),
  ];
  const rows = buildCustomFieldRows(defs, { flag: true, empty_text: '  ' });
  assert.deepEqual(rows, [{ key: 'flag', label: '开关', valueText: '是' }]);
  assert.deepEqual(buildCustomFieldRows(defs, null), []);
  assert.deepEqual(buildCustomFieldRows(defs, ['flag']), []);
  assert.deepEqual(buildCustomFieldRows([def({ fieldKey: 'x', label: '   ' })], { x: 'y' }), []);
});
