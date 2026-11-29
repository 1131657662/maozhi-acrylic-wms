import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listCellText, displayProductCode, isInternalProductCode, productLabel } from '@wms/contracts';

const UUID = '7ddad035-eb83-11f1-9f86-00155d547359';
const LEGACY = 'ACR-032';

test('P2-1 T2-1 商品内部 UUID 编码不在列表/导出文案中出现', () => {
  assert.equal(isInternalProductCode(UUID), true);
  assert.equal(isInternalProductCode(LEGACY), false);
  assert.equal(displayProductCode(UUID), '—');
  assert.equal(displayProductCode(LEGACY), LEGACY);
  assert.equal(productLabel('腈纶短纤', UUID), '腈纶短纤');
  assert.equal(productLabel('腈纶短纤', LEGACY), '腈纶短纤 · ACR-032');

  const field = { key: 'productCode', label: '商品编码', width: 24, type: 'text' as const };
  for (const kind of ['stock', 'report-turnover', 'inbound', 'outbound'] as const)
    assert.equal(listCellText(kind, field, { productCode: UUID }), '-');
  assert.equal(listCellText('stock', field, { productCode: LEGACY }), LEGACY);
  assert.equal(listCellText('report-turnover', field, { productCode: LEGACY }), LEGACY);
});
