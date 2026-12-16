import { strict as assert } from 'node:assert';
import test from 'node:test';
import { displayColumn } from '../src/components/BusinessList/column-config';
import { filterText, filterValue } from '../src/components/BusinessList/filter-text';
import { filterValues } from '../src/components/BusinessList/filters';
import { acceptedParamKeys, resolveEntry } from '../src/components/BusinessList/view-entry';
import { defaultViewStorageKey, viewsStorageKey } from '../src/components/BusinessList/view-store';
import { WEB_LIST_VIEW_SCHEMA_VERSION } from '@wms/contracts';

test('P21 高级筛选回填与 chips 文案：containerNo 进入 filterValues / filterText', () => {
  assert.equal(filterValues({ containerNo: 'TGHU1234567', keyword: '入库单' }).containerNo, 'TGHU1234567');
  assert.equal(filterText.fields.containerNo, '柜号');
  assert.equal(filterValue('containerNo', 'TGHU1234567', 'inbound'), 'TGHU1234567');
  assert.equal(filterValue('containerNo', 'TGHU1234567', 'outbound'), 'TGHU1234567');
  // D5：入库 keyword chips 标签改「单号 / 柜号」；出库保持「关键字」。
  assert.equal(filterText.inboundKeyword, '单号 / 柜号');
  assert.equal(filterText.outboundKeyword, '关键字');
});

test('P21 保存/默认视图接受 containerNo 参数（仅 inbound/outbound）', () => {
  assert.ok(acceptedParamKeys('inbound').includes('containerNo'));
  assert.ok(acceptedParamKeys('outbound').includes('containerNo'));
  assert.ok(!acceptedParamKeys('audit').includes('containerNo'));
  const storage = new Map<string, string>();
  const stub = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true, writable: true });
  try {
    for (const kind of ['inbound', 'outbound'] as const) {
      const view = {
        schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION,
        name: '含柜号视图',
        params: { containerNo: 'TGHU1234567' },
        columns: { vehicleNo: { order: 0, width: 140 } },
      };
      storage.set(viewsStorageKey(kind, 'admin'), JSON.stringify([view]));
      storage.set(defaultViewStorageKey(kind, 'admin'), JSON.stringify({ name: '含柜号视图' }));
      const entry = resolveEntry({ kind, identity: 'admin' }, new URLSearchParams());
      assert.equal(entry.mode, 'default');
      assert.equal(entry.view?.name, '含柜号视图');
      assert.equal(entry.notice, null);
    }
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test('P21 出库车号/柜号保留页面自定义 render（多趟摘要 + 查看），其他 kind/列仍走默认展示', () => {
  const overflow = (text: string) => text;
  const render = () => 'custom';
  for (const dataIndex of ['vehicleNo', 'containerNo']) {
    const outbound = displayColumn('outbound', { title: dataIndex, dataIndex, render }, overflow);
    assert.equal(outbound.render, render);
  }
  // inbound 不启用该保留；非目标出库列仍走 listCellText 默认展示。
  const inbound = displayColumn('inbound', { title: '柜号', dataIndex: 'containerNo', render }, overflow);
  assert.notEqual(inbound.render, render);
  const outboundOwner = displayColumn('outbound', { title: '货主', dataIndex: 'ownerName', render }, overflow);
  assert.notEqual(outboundOwner.render, render);
  assert.equal(typeof outboundOwner.render, 'function');
});
