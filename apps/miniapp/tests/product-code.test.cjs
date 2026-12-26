const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const REPO_ROOT = path.join(ROOT, '..', '..');
const { INTERNAL_PRODUCT_CODE, isInternalProductCode, productCodeText } = require('../utils/product-code');

const UUID_LOWER = '0f8fad5b-d9cb-469f-a165-70867728950e';
const UUID_UPPER = '0F8FAD5B-D9CB-469F-A165-70867728950E';
const UUID_MIXED = '0f8FAD5b-D9cb-469F-a165-70867728950E';

test('product-code：正则与 contracts 同规则（大小写不敏感）', () => {
  const contract = fs.readFileSync(path.join(REPO_ROOT, 'packages/contracts/src/product-code.ts'), 'utf8');
  const match = contract.match(/const INTERNAL_PRODUCT_CODE = (\/.*\/i);/);
  assert.ok(match, 'contracts 应声明 INTERNAL_PRODUCT_CODE');
  assert.equal(INTERNAL_PRODUCT_CODE.toString(), match[1], '小程序副本必须与 contracts 完全一致');
  assert.equal(INTERNAL_PRODUCT_CODE.flags.includes('i'), true);
  assert.equal(INTERNAL_PRODUCT_CODE.source, '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$');
});

test('product-code：非内部编码原文展示，前导零/大小写/连字符不丢', () => {
  for (const code of ['002', '003', '010', '011', '014', '0', '000', 'ACR-H815B-28', 'acr-h815b-28', 'A-001']) {
    assert.equal(productCodeText(code), code, `应原样显示 ${code}`);
    assert.equal(isInternalProductCode(code), false);
  }
  assert.equal(productCodeText('  002  '), '002', '仅去首尾空白，不丢前导零');
  assert.equal(productCodeText('  ACR-H815B-28  '), 'ACR-H815B-28');
});

test('product-code：内部 UUID 形态（含空白包裹）不展示，不抛错', () => {
  for (const code of [UUID_LOWER, UUID_UPPER, UUID_MIXED]) {
    assert.equal(isInternalProductCode(code), true);
    assert.equal(productCodeText(code), '');
  }
  assert.equal(productCodeText(`  ${UUID_LOWER}  `), '', '空白包裹的内部编码按展示规则隐藏');
  assert.equal(isInternalProductCode(`  ${UUID_LOWER}  `), false, '规则本身不 trim（与 contracts 一致）');
  assert.equal(isInternalProductCode('not-a-uuid'), false);
  assert.equal(productCodeText('not-a-uuid'), 'not-a-uuid');
});

test('product-code：空/非字符串返回空串，不抛错', () => {
  for (const value of [null, undefined, '', '   ', '\n\t', 123, 0, true, false, {}, [], () => '002']) {
    assert.equal(productCodeText(value), '');
  }
  for (const value of [null, undefined, '', 123, true, {}, []]) {
    assert.equal(isInternalProductCode(value), false);
  }
});

test('product-code：纯只读，不依赖 wx/Number/parseInt/toFixed/Math', () => {
  const source = fs.readFileSync(path.join(ROOT, 'utils/product-code.js'), 'utf8');
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  assert.equal(code.includes('wx.'), false, '不依赖 wx');
  assert.equal(/require\s*\(/.test(code), false, '无外部依赖');
  for (const forbidden of ['Number(', 'parseInt', 'parseFloat', 'toFixed', 'Math.', 'setStorage', 'setData']) {
    assert.equal(code.includes(forbidden), false, `不得使用 ${forbidden}`);
  }
});
