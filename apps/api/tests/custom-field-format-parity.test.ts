import assert from 'node:assert/strict';
import test from 'node:test';
import { formatCustomFieldValue } from '@wms/contracts';

type FormatDefinition = Parameters<typeof formatCustomFieldValue>[0];

function definition(
  dataType: FormatDefinition['dataType'],
  decimalPlaces: number | null = null,
  unit: string | null = null,
): FormatDefinition {
  return { dataType, decimalPlaces, unit };
}

test('自定义字段 canonical 格式化 parity：空值/数字/单位/异常', () => {
  const numberNoScale = definition('number', null, null);
  const numberWithUnit = definition('number', 2, 'dtex');
  const percent = definition('number', 0, '%');

  // 空值统一 null（展示层据实际值决定是否渲染，不把空值当 0/否）。
  for (const value of [undefined, null, '']) {
    assert.equal(formatCustomFieldValue(numberWithUnit, value), null);
    assert.equal(formatCustomFieldValue(definition('text'), value), null);
    assert.equal(formatCustomFieldValue(definition('select'), value), null);
    assert.equal(formatCustomFieldValue(definition('date'), value), null);
    assert.equal(formatCustomFieldValue(definition('boolean'), value), null);
  }

  // decimalPlaces=null 按 0 位；0 是有效值；有单位时以「值 单位」追加。
  assert.equal(formatCustomFieldValue(numberNoScale, 2.4), '2');
  assert.equal(formatCustomFieldValue(numberNoScale, 2.6), '3');
  assert.equal(formatCustomFieldValue(numberNoScale, 0), '0');
  assert.equal(formatCustomFieldValue(numberWithUnit, 2.5), '2.50 dtex');
  assert.equal(formatCustomFieldValue(numberWithUnit, 0), '0.00 dtex');
  assert.equal(formatCustomFieldValue(numberWithUnit, '2.5'), '2.50 dtex');
  assert.equal(formatCustomFieldValue(percent, 7), '7 %');
  assert.equal(formatCustomFieldValue(percent, -3), '-3 %');

  // 不可解析/非有限数字返回 null，不输出 NaN/Infinity。
  assert.equal(formatCustomFieldValue(numberWithUnit, Number.NaN), null);
  assert.equal(formatCustomFieldValue(numberWithUnit, 'NaN'), null);
  assert.equal(formatCustomFieldValue(numberWithUnit, 'not-a-number'), null);
  assert.equal(formatCustomFieldValue(numberWithUnit, Number.POSITIVE_INFINITY), null);
  assert.equal(formatCustomFieldValue(numberWithUnit, Number.NEGATIVE_INFINITY), null);
  assert.equal(formatCustomFieldValue(numberNoScale, undefined), null);
});

test('自定义字段 canonical 格式化 parity：布尔真值白名单与固定「是/否」', () => {
  const boolean = definition('boolean');
  for (const value of [true, 1, '1', 'true']) {
    assert.equal(formatCustomFieldValue(boolean, value), '是', `true-like ${String(value)}`);
  }
  // 其余非空值一律「否」；false 是有效值，不能当空值省略。
  for (const value of [false, 0, '0', 'false', 'yes', '是', 'TRUE', 'True', 2, -1]) {
    assert.equal(formatCustomFieldValue(boolean, value), '否', `false-like ${String(value)}`);
  }
  for (const value of [undefined, null, '']) {
    assert.equal(formatCustomFieldValue(boolean, value), null);
  }
});

test('自定义字段 canonical 格式化 parity：文本/选项/日期按字符串原样', () => {
  assert.equal(formatCustomFieldValue(definition('text'), '本白'), '本白');
  assert.equal(formatCustomFieldValue(definition('select'), '优等品'), '优等品');
  assert.equal(formatCustomFieldValue(definition('date'), '2026-12-31'), '2026-12-31');
  assert.equal(formatCustomFieldValue(definition('text'), '0'), '0');
  assert.equal(formatCustomFieldValue(definition('select'), '001'), '001');
  assert.equal(formatCustomFieldValue(definition('date'), '2026-02-28'), '2026-02-28');
  assert.equal(formatCustomFieldValue(definition('text'), '  前后空格  '), '  前后空格  ');
});
