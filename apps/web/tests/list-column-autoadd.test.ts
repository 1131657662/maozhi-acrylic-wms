import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { ProColumns } from '@ant-design/pro-components';
import { listFields, WEB_LIST_VIEW_SCHEMA_VERSION, type ExportKind } from '@wms/contracts';
import { columnKey, mergeColumns } from '../src/components/BusinessList/column-config';
import { clampWidth, columnStateSchema, type ColumnStates } from '../src/components/BusinessList/column-settings';
import { defaultViewStorageKey, viewsStorageKey } from '../src/components/BusinessList/view-store';
import { resolveEntry } from '../src/components/BusinessList/view-entry';

type Row = Record<string, unknown>;

const col = (dataIndex: string, width: number, extra: Partial<ProColumns<Row>> = {}): ProColumns<Row> => ({
  title: dataIndex,
  dataIndex,
  width,
  ...extra,
});

/** 与页面默认列序一致：柜号（containerNo，160）紧随本车号（vehicleNo）之后。 */
const inboundAll = (): ProColumns<Row>[] => [
  { key: 'rowNumber', title: '序号', width: 48, minWidth: 48, fixed: 'left' },
  col('receiptNo', 220, { fixed: 'left', disable: { checkbox: true } }),
  col('createdAt', 180),
  col('ownerName', 160),
  col('warehouseName', 140),
  col('vehicleNo', 140),
  col('containerNo', 160),
  col('billType', 130),
  col('products', 220),
  col('effectiveBusinessDate', 120),
  col('status', 120, { fixed: 'right' }),
  col('postingState', 120, { fixed: 'right' }),
  col('action', 150, { key: 'action', valueType: 'option', fixed: 'right' }),
];

const outboundAll = (): ProColumns<Row>[] => [
  { key: 'rowNumber', title: '序号', width: 48, minWidth: 48, fixed: 'left' },
  col('orderNo', 220, { fixed: 'left', disable: { checkbox: true } }),
  col('createdAt', 180),
  col('plannedPackages', 100),
  col('ownerName', 140),
  col('customerName', 120),
  col('warehouseName', 140),
  col('vehicleNo', 140),
  col('containerNo', 160),
  col('billType', 130),
  col('products', 220),
  col('status', 120, { fixed: 'right' }),
  col('action', 150, { key: 'action', valueType: 'option', fixed: 'right' }),
];

/** 与入库页面 all 列同构（含 defaultHidden、hideInSetting 商品反查、hideInTable、option 操作列），用于 L3 b6b 场景回归。 */
const inboundWithExtras = (): ProColumns<Row>[] => [
  { key: 'rowNumber', title: '序号', width: 48, minWidth: 48, fixed: 'left' },
  col('receiptNo', 220, { fixed: 'left', disable: { checkbox: true } }),
  col('createdAt', 180),
  col('packages', 100),
  col('weightGrams', 120),
  col('ownerName', 160),
  col('warehouseName', 140),
  col('vehicleNo', 140),
  col('containerNo', 160),
  col('billType', 130),
  col('products', 220),
  col('matchedSummary', 300, { key: 'matchedSummary', hideInSetting: true }),
  col('deliveryNo', 160, { hideInTable: true }),
  col('createdBy', 120, { hideInTable: true }),
  col('effectiveBusinessDate', 110),
  col('status', 120, { fixed: 'right' }),
  col('postingState', 120, { fixed: 'right' }),
  col('productModels', 120),
  col('deliveryName', 160),
  col('deliveryPhone', 120),
  col('deliveryAddress', 160),
  col('action', 150, { key: 'action', valueType: 'option', fixed: 'right', disable: { checkbox: true } }),
];

/** L3 R1 b6b-preferences 轨迹：服务端保存 19 个 listFields 键（含 containerNo，不含 `action`/`rowNumber`/`matchedSummary`）。 */
const b6bSaved = (): ColumnStates => ({
  receiptNo: { show: true, order: 1, fixed: 'left', width: 320 },
  createdAt: { show: true, order: 2, width: 180 },
  packages: { show: true, order: 3, width: 100 },
  weightGrams: { show: true, order: 4, width: 120 },
  ownerName: { show: true, order: 5, width: 160 },
  vehicleNo: { show: true, order: 6, width: 140 },
  containerNo: { show: true, order: 7, width: 160 },
  billType: { show: true, order: 8, width: 130 },
  warehouseName: { show: true, order: 9, width: 140 },
  products: { show: true, order: 10, width: 220 },
  deliveryNo: { show: true, order: 11, width: 160 },
  createdBy: { show: true, order: 12, width: 120 },
  effectiveBusinessDate: { show: true, order: 13, width: 110 },
  productModels: { show: true, order: 14, width: 120 },
  deliveryName: { show: true, order: 15, width: 160 },
  deliveryPhone: { show: true, order: 16, width: 120 },
  deliveryAddress: { show: true, order: 17, width: 160 },
  status: { show: true, order: 18, fixed: 'right', width: 120 },
  postingState: { show: true, order: 19, fixed: 'right', width: 120 },
});

const keysOf = (columns: ProColumns<Row>[]): string[] => columns.map(columnKey);
const sortedKeys = (states: ColumnStates, keys: readonly string[]): string[] =>
  [...keys].sort((left, right) => (states[left]?.order ?? 0) - (states[right]?.order ?? 0));
const ordersOf = (states: ColumnStates): Record<string, number | undefined> =>
  Object.fromEntries(Object.entries(states).map(([key, value]) => [key, value.order]));

const savedInOrder = (
  keys: readonly string[],
  overrides: Record<string, Partial<NonNullable<ColumnStates[string]>>> = {},
): ColumnStates =>
  Object.fromEntries(keys.map((key, order) => [key, { ...overrides[key], order }]));

test('入/出库无偏好：柜号列按默认顺序出现在车号后（默认显示、不强制固定）', () => {
  for (const [kind, columns] of [
    ['inbound', inboundAll()],
    ['outbound', outboundAll()],
  ] as const) {
    const keys = keysOf(columns);
    const merged = mergeColumns(kind, columns, {});
    assert.deepEqual(sortedKeys(merged, keys), keys);
    keys.forEach((key, order) => assert.equal(merged[key]?.order, order));
    assert.equal(merged.containerNo?.show, true);
    assert.equal(merged.containerNo?.fixed, undefined);
    assert.equal(merged.containerNo?.width, 160);
    assert.equal(merged.containerNo?.order, (merged.vehicleNo?.order ?? -1) + 1);
  }
});

test('入库旧完整列序缺 containerNo：插入车号后并保留原列宽/顺序/固定/显隐', () => {
  const columns = inboundAll();
  const keys = keysOf(columns);
  // 旧用户把车号移到货主前，且把货主隐藏+左固定、把单号/车号调宽；旧偏好里没有柜号。
  const oldOrder = [
    'rowNumber', 'receiptNo', 'createdAt', 'vehicleNo', 'ownerName', 'warehouseName',
    'billType', 'products', 'effectiveBusinessDate', 'status', 'postingState', 'action',
  ];
  const saved = savedInOrder(oldOrder, {
    receiptNo: { width: 240 },
    vehicleNo: { width: 200, fixed: 'left' },
    ownerName: { show: false, width: 170, fixed: 'left' },
  });
  const snapshot = JSON.stringify(saved);
  const merged = mergeColumns('inbound', columns, saved);
  const expected = [
    'rowNumber', 'receiptNo', 'createdAt', 'vehicleNo', 'containerNo', 'ownerName', 'warehouseName',
    'billType', 'products', 'effectiveBusinessDate', 'status', 'postingState', 'action',
  ];
  assert.deepEqual(sortedKeys(merged, keys), expected);
  expected.forEach((key, order) => assert.equal(merged[key]?.order, order));
  assert.equal(merged.containerNo?.show, true);
  assert.equal(merged.containerNo?.fixed, undefined);
  assert.equal(merged.containerNo?.width, 160);
  assert.equal(merged.receiptNo?.width, 240);
  assert.equal(merged.vehicleNo?.width, 200);
  assert.equal(merged.vehicleNo?.fixed, 'left');
  assert.equal(merged.ownerName?.show, false);
  assert.equal(merged.ownerName?.width, 170);
  assert.equal(merged.ownerName?.fixed, 'left');
  // 不修改传入偏好、不自动回写；重复合并幂等。
  assert.equal(JSON.stringify(saved), snapshot);
  assert.deepEqual(mergeColumns('inbound', columns, merged), merged);
});

test('出库旧完整列序缺 containerNo：插入车号后并保留原列宽/顺序/固定/显隐', () => {
  const columns = outboundAll();
  const keys = keysOf(columns);
  const oldOrder = [
    'rowNumber', 'orderNo', 'createdAt', 'plannedPackages', 'vehicleNo', 'ownerName', 'customerName',
    'warehouseName', 'billType', 'products', 'status', 'action',
  ];
  const saved = savedInOrder(oldOrder, {
    orderNo: { width: 240 },
    vehicleNo: { width: 200, fixed: 'left' },
    customerName: { show: false, width: 130 },
  });
  const snapshot = JSON.stringify(saved);
  const merged = mergeColumns('outbound', columns, saved);
  const expected = [
    'rowNumber', 'orderNo', 'createdAt', 'plannedPackages', 'vehicleNo', 'containerNo', 'ownerName',
    'customerName', 'warehouseName', 'billType', 'products', 'status', 'action',
  ];
  assert.deepEqual(sortedKeys(merged, keys), expected);
  expected.forEach((key, order) => assert.equal(merged[key]?.order, order));
  assert.equal(merged.containerNo?.show, true);
  assert.equal(merged.containerNo?.fixed, undefined);
  assert.equal(merged.containerNo?.width, 160);
  assert.equal(merged.orderNo?.width, 240);
  assert.equal(merged.vehicleNo?.width, 200);
  assert.equal(merged.vehicleNo?.fixed, 'left');
  assert.equal(merged.customerName?.show, false);
  assert.equal(merged.customerName?.width, 130);
  assert.equal(JSON.stringify(saved), snapshot);
  assert.deepEqual(mergeColumns('outbound', columns, merged), merged);
});

test('部分 order / 旧列 key 缺失：只插入柜号，其余缺省列保持旧合并顺序，已删除 key 丢弃', () => {
  const columns = inboundAll();
  const keys = keysOf(columns);
  const saved: ColumnStates = {
    rowNumber: { order: 0 },
    createdAt: { order: 1 },
    warehouseName: { order: 2 },
    removed: { order: 3, width: 500 },
    ownerName: { width: 170 },
  };
  const merged = mergeColumns('inbound', columns, saved);
  const expected = [
    'rowNumber', 'receiptNo', 'createdAt', 'warehouseName', 'ownerName', 'vehicleNo', 'containerNo',
    'billType', 'products', 'effectiveBusinessDate', 'status', 'postingState', 'action',
  ];
  assert.deepEqual(sortedKeys(merged, keys), expected);
  expected.forEach((key, order) => assert.equal(merged[key]?.order, order));
  // 除柜号外，其余列相对顺序与旧合并（legacy）一致（缺省 order 的列保持旧默认 index 位置）。
  const legacy = legacyMerge('inbound', columns, saved);
  const withoutContainer = (list: string[]) => list.filter((key) => key !== 'containerNo');
  assert.deepEqual(withoutContainer(sortedKeys(merged, keys)), withoutContainer(sortedKeys(legacy, keys)));
  assert.equal(merged.removed, undefined);
  assert.equal(merged.ownerName?.show, true);
  assert.equal(merged.ownerName?.width, 170);
});

test('只存宽度（无 order）的旧记录：保持默认列序并保留宽度', () => {
  for (const [kind, columns] of [
    ['inbound', inboundAll()],
    ['outbound', outboundAll()],
  ] as const) {
    const keys = keysOf(columns);
    const saved: ColumnStates = {
      vehicleNo: { width: 210 },
      ownerName: { width: 180 },
      status: { width: 155, fixed: null },
    };
    const merged = mergeColumns(kind, columns, saved);
    assert.deepEqual(sortedKeys(merged, keys), keys);
    keys.forEach((key, order) => assert.equal(merged[key]?.order, order));
    assert.equal(merged.vehicleNo?.width, 210);
    assert.equal(merged.ownerName?.width, 180);
    assert.equal(merged.status?.width, 155);
    assert.equal(merged.status?.fixed, null);
    assert.equal(merged.containerNo?.show, true);
  }
});

test('前驱车号隐藏/固定/调宽时：柜号仍按默认位置插入且不跟随前驱显隐/固定', () => {
  const columns = inboundAll();
  const keys = keysOf(columns);
  const oldOrder = keys.filter((key) => key !== 'containerNo');
  const saved = savedInOrder(oldOrder, {
    vehicleNo: { show: false, fixed: 'left', width: 210 },
    status: { width: 155, fixed: null },
  });
  const merged = mergeColumns('inbound', columns, saved);
  const expected = [
    'rowNumber', 'receiptNo', 'createdAt', 'ownerName', 'warehouseName', 'vehicleNo', 'containerNo',
    'billType', 'products', 'effectiveBusinessDate', 'status', 'postingState', 'action',
  ];
  assert.deepEqual(sortedKeys(merged, keys), expected);
  expected.forEach((key, order) => assert.equal(merged[key]?.order, order));
  assert.equal(merged.vehicleNo?.show, false);
  assert.equal(merged.vehicleNo?.fixed, 'left');
  assert.equal(merged.vehicleNo?.width, 210);
  assert.equal(merged.containerNo?.show, true);
  assert.equal(merged.containerNo?.fixed, undefined);
  assert.equal(merged.containerNo?.width, 160);
  assert.equal(merged.containerNo?.order, (merged.vehicleNo?.order ?? -1) + 1);
  assert.equal(merged.status?.fixed, null);
  assert.equal(merged.status?.width, 155);
});

test('hideInSetting 列忽略 saved 且其编号不干扰其他列', () => {
  const columns: ProColumns<Row>[] = [
    col('receiptNo', 220, { hideInSetting: true }),
    col('vehicleNo', 140),
    col('containerNo', 160),
    col('status', 120, { fixed: 'right' }),
  ];
  const merged = mergeColumns('inbound', columns, {
    receiptNo: { order: 9, show: false, width: 320, fixed: 'left' },
    vehicleNo: { order: 0, show: false, width: 200 },
    status: { order: 2 },
  });
  // hideInSetting：沿用既有规则（显隐/固定/顺序忽略 saved，宽度按 saved 合并），且不占用其他列编号。
  assert.equal(merged.receiptNo?.show, true);
  assert.equal(merged.receiptNo?.fixed, undefined);
  assert.equal(merged.receiptNo?.order, 0);
  assert.equal(merged.receiptNo?.width, 320);
  assert.equal(merged.vehicleNo?.order, 0);
  assert.equal(merged.containerNo?.order, 1);
  assert.equal(merged.status?.order, 2);
  assert.equal(merged.containerNo?.show, true);
  assert.deepEqual(sortedKeys(merged, ['vehicleNo', 'containerNo', 'status']), ['vehicleNo', 'containerNo', 'status']);
});

test('旧保存视图/默认视图缺 containerNo：同一合并自动补列，key/schema/优先级不变', () => {
  const columns = inboundAll();
  const oldOrder = keysOf(columns).filter((key) => key !== 'containerNo');
  const oldViewColumns = savedInOrder(oldOrder, {
    vehicleNo: { width: 200, fixed: 'left' },
    ownerName: { show: false, width: 170 },
  });
  // 旧视图 columns（无 containerNo、完整旧 order）仍是合法旧格式。
  assert.doesNotThrow(() => columnStateSchema.parse(oldViewColumns));
  assert.equal(viewsStorageKey('inbound', 'admin'), 'b6b-list-views:admin:inbound:v1');
  assert.equal(defaultViewStorageKey('inbound', 'admin'), 'b6b-list-default-view:admin:inbound:v1');
  assert.equal(defaultViewStorageKey('outbound', 'admin'), 'b6b-list-default-view:admin:outbound:v1');
  assert.equal(WEB_LIST_VIEW_SCHEMA_VERSION, 1);

  const storage = new Map<string, string>();
  const stub = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
    removeItem: (key: string) => void storage.delete(key),
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: stub, configurable: true, writable: true });
  try {
    const view = {
      schemaVersion: WEB_LIST_VIEW_SCHEMA_VERSION,
      name: '旧视图',
      params: { status: 'confirmed' },
      columns: oldViewColumns,
    };
    storage.set(viewsStorageKey('inbound', 'admin'), JSON.stringify([view]));
    storage.set(defaultViewStorageKey('inbound', 'admin'), JSON.stringify({ name: '旧视图' }));
    const entry = resolveEntry({ kind: 'inbound', identity: 'admin' }, new URLSearchParams());
    assert.equal(entry.mode, 'default');
    assert.equal(entry.view?.name, '旧视图');
    // 默认视图 overlay / 保存视图 applyColumns / 服务端偏好读取均走同一 mergeColumns。
    const fromView = mergeColumns('inbound', columns, entry.view!.columns);
    const fromPrefs = mergeColumns('inbound', columns, oldViewColumns);
    assert.deepEqual(fromView, fromPrefs);
    assert.deepEqual(sortedKeys(fromView, keysOf(columns)), [
      'rowNumber', 'receiptNo', 'createdAt', 'ownerName', 'warehouseName', 'vehicleNo', 'containerNo',
      'billType', 'products', 'effectiveBusinessDate', 'status', 'postingState', 'action',
    ]);
    assert.equal(fromView.containerNo?.order, (fromView.vehicleNo?.order ?? -1) + 1);
    assert.equal(fromView.containerNo?.show, true);
    assert.equal(fromView.vehicleNo?.width, 200);
    assert.equal(fromView.vehicleNo?.fixed, 'left');
    assert.equal(fromView.ownerName?.show, false);
    assert.equal(fromView.ownerName?.width, 170);
    // P10 入口优先级不变：URL 显式业务筛选 > 默认视图。
    const explicit = resolveEntry({ kind: 'inbound', identity: 'admin' }, new URLSearchParams('vehicleNo=B12345'));
    assert.equal(explicit.mode, 'url');
    assert.equal(explicit.view, null);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

/** 改动前 mergeColumns 的逐字参考实现，用于 D-10 其他 kind 回归对照。 */
function legacyMerge<Row>(kind: ExportKind, columns: ProColumns<Row>[], saved: ColumnStates): ColumnStates {
  return Object.fromEntries(
    columns.map((column, index) => {
      const key = columnKey(column);
      const fixed: 'left' | 'right' | undefined =
        column.fixed === true || column.fixed === 'left' || column.fixed === 'start'
          ? 'left'
          : column.fixed === 'right' || column.fixed === 'end'
            ? 'right'
            : undefined;
      const defaults = {
        show: !column.hideInTable && !listFields[kind].find((field) => field.key === key)?.defaultHidden,
        fixed,
        order: index,
        width: clampWidth(saved[key]?.width ?? Number(column.width), column.minWidth),
      };
      return [
        key,
        column.hideInSetting
          ? defaults
          : {
              ...defaults,
              ...saved[key],
              width: defaults.width,
              fixed: saved[key]?.fixed === undefined ? fixed : saved[key]!.fixed,
              ...(typeof column.disable === 'object' && column.disable.checkbox ? { show: true } : {}),
            },
      ];
    }),
  );
}

test('kind 边界：仅 inbound/outbound 对 containerNo 自动插入；其余列与 kind 旧行为逐项不变（D-10）', () => {
  const generic = (): ProColumns<Row>[] => [col('a', 100), col('b', 120), col('c', 140)];
  const withNew = (): ProColumns<Row>[] => [col('a', 100), col('n', 130), col('b', 120), col('c', 140)];
  const withContainer = (): ProColumns<Row>[] => [
    col('a', 100),
    col('vehicleNo', 140),
    col('containerNo', 160),
    col('b', 120),
    col('c', 140),
  ];
  const containerSaved: ColumnStates = { a: { order: 1 }, vehicleNo: { order: 0 }, b: { order: 2 }, c: { order: 3 } };
  const cases: { columns: ProColumns<Row>[]; saved: ColumnStates }[] = [
    { columns: generic(), saved: {} },
    {
      columns: generic(),
      saved: { b: { order: 0, width: 200, show: false, fixed: 'left' }, a: { order: 1 }, c: { order: 2 } },
    },
    { columns: generic(), saved: { b: { order: 0 }, c: { width: 150 } } },
    { columns: generic(), saved: { b: { width: 200 } } },
    { columns: withNew(), saved: { a: { order: 1 }, b: { order: 0 }, c: { order: 2 } } },
  ];
  const otherKinds: ExportKind[] = [
    'stock',
    'audit',
    'report-details',
    'report-stock-summary',
    'report-turnover',
    'report-aging',
    'report-count-variance',
    'stock-journal',
  ];
  for (const kind of otherKinds) {
    for (const item of cases) {
      assert.deepEqual(mergeColumns(kind, item.columns, item.saved), legacyMerge(kind, item.columns, item.saved));
    }
    assert.deepEqual(
      mergeColumns(kind, withContainer(), containerSaved),
      legacyMerge(kind, withContainer(), containerSaved),
    );
    // 新增列（缺省 order）仍按旧的默认 index 合并，不按前驱插入/重编号。
    const added = mergeColumns(kind, withNew(), { a: { order: 1 }, b: { order: 0 }, c: { order: 2 } });
    assert.equal(added.b?.order, 0);
    assert.equal(added.a?.order, 1);
    assert.equal(added.n?.order, 1);
    assert.equal(added.c?.order, 2);
  }
  // 无 containerNo 列（或柜号已有显式 order）时，入/出库与所有 kind 一样保持 legacy 列序/order。
  for (const kind of ['inbound', 'outbound'] as const) {
    for (const item of cases) {
      assert.deepEqual(mergeColumns(kind, item.columns, item.saved), legacyMerge(kind, item.columns, item.saved));
    }
  }
  for (const kind of ['inbound', 'outbound'] as const) {
    const columns = withNew();
    const saved: ColumnStates = { a: { order: 1 }, b: { order: 0 }, c: { order: 2 } };
    const added = mergeColumns(kind, columns, saved);
    assert.deepEqual(ordersOf(added), { a: 1, n: 1, b: 0, c: 2 });
    assert.deepEqual(added, legacyMerge(kind, columns, saved));
    // 只有 containerNo 会按默认前驱（vehicleNo）自动插入并重编号；普通缺省列 n 不被插入。
    const withContainerResult = mergeColumns(kind, withContainer(), containerSaved);
    assert.deepEqual(ordersOf(withContainerResult), { vehicleNo: 0, containerNo: 1, a: 2, b: 3, c: 4 });
    const legacyContainer = legacyMerge(kind, withContainer(), containerSaved);
    for (const key of ['a', 'vehicleNo', 'containerNo', 'b', 'c']) {
      assert.equal(withContainerResult[key]?.show, legacyContainer[key]?.show);
      assert.equal(withContainerResult[key]?.fixed, legacyContainer[key]?.fixed);
      assert.equal(withContainerResult[key]?.width, legacyContainer[key]?.width);
    }
  }
});

test('L3 E3 b6b：服务端偏好含 containerNo、缺 action 时整表与 legacy deepEqual（action 仍在右固定组末尾）', () => {
  const columns = inboundWithExtras();
  const keys = keysOf(columns);
  const saved = b6bSaved();
  const merged = mergeColumns('inbound', columns, saved);
  const legacy = legacyMerge('inbound', columns, saved);
  assert.deepEqual(merged, legacy);
  assert.equal(merged.action?.order, 21);
  assert.equal(merged.action?.show, true);
  assert.equal(merged.action?.fixed, 'right');
  // 右固定组列序：status → postingState → action（旧行为；修复前 action 会被插到 deliveryAddress 后）。
  const rightFixed = keys.filter((key) => merged[key]?.fixed === 'right');
  assert.deepEqual(sortedKeys(merged, rightFixed), ['status', 'postingState', 'action']);
  // 未持久化的 rowNumber 与 hideInSetting 的 matchedSummary 保持 legacy 默认 order。
  assert.equal(merged.rowNumber?.order, 0);
  assert.equal(merged.matchedSummary?.order, 11);
});

test('L3 E3 b6b 旧偏好（不含 containerNo 且 action 未持久化）：只补柜号到车号后，其余相对顺序与 legacy 一致', () => {
  const columns = inboundWithExtras();
  const saved: ColumnStates = { ...b6bSaved() };
  delete saved.containerNo;
  const merged = mergeColumns('inbound', columns, saved);
  const legacy = legacyMerge('inbound', columns, saved);
  const activeKeys = keysOf(columns).filter(
    (key) => !columns.find((column) => columnKey(column) === key)?.hideInSetting,
  );
  const sequenceOf = (states: ColumnStates) =>
    [...activeKeys].sort((left, right) => (states[left]?.order ?? 0) - (states[right]?.order ?? 0));
  const mergedSequence = sequenceOf(merged);
  const legacySequence = sequenceOf(legacy);
  const withoutContainer = (list: string[]) => list.filter((key) => key !== 'containerNo');
  assert.deepEqual(withoutContainer(mergedSequence), withoutContainer(legacySequence));
  assert.equal(mergedSequence.indexOf('containerNo'), mergedSequence.indexOf('vehicleNo') + 1);
  assert.equal(mergedSequence[mergedSequence.length - 1], 'action');
  assert.equal(merged.action?.show, true);
  assert.equal(merged.action?.fixed, 'right');
  assert.equal(merged.receiptNo?.width, 320);
  assert.equal(merged.status?.fixed, 'right');
  // 除柜号外的列宽/显隐/固定/相对顺序均不变，且不修改传入偏好；输出幂等。
  for (const key of activeKeys) {
    if (key === 'containerNo') continue;
    assert.equal(merged[key]?.show, legacy[key]?.show);
    assert.equal(merged[key]?.fixed, legacy[key]?.fixed);
    assert.equal(merged[key]?.width, legacy[key]?.width);
  }
  assert.equal(saved.containerNo, undefined);
  assert.deepEqual(mergeColumns('inbound', columns, merged), merged);
});
