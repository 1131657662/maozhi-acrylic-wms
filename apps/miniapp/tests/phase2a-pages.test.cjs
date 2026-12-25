const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { installWx } = require('./helpers.cjs');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const api = require('../utils/api');
const definitions = require('../utils/custom-definitions');
const stockView = require('../utils/stock-view');
const bucketView = require('../utils/bucket-view');
const present = require('../utils/present');
const { STORAGE_KEYS } = require('../utils/constants');
const { createCatalogMethods, initialCatalogState } = require('../utils/catalog-panel');

const UUID = '123e4567-e89b-42d3-a456-426614174000';
const apiOriginals = new Map();
const definitionRequests = [];
let definitionResponder = null;
let defSeq = 0;

afterEach(() => {
  apiOriginals.forEach((fn, key) => {
    api[key] = fn;
  });
  apiOriginals.clear();
  definitionResponder = null;
  definitionRequests.length = 0;
  definitions.resetCustomFieldDefinitionCache();
  delete global.wx;
  delete global.Page;
});

function stubApi(overrides) {
  Object.keys(overrides).forEach((key) => {
    if (!apiOriginals.has(key)) apiOriginals.set(key, api[key]);
    api[key] = overrides[key];
  });
}

function stubDefinitions(responder) {
  definitionResponder = responder;
  stubApi({
    listCustomFieldDefinitions(params) {
      definitionRequests.push({
        objectType: params.objectType,
        status: params.status,
        page: params.page,
        pageSize: params.pageSize,
      });
      return definitionResponder(params);
    },
  });
}

function installPageWx() {
  const env = installWx({
    storage: {
      [STORAGE_KEYS.token]: 'tok',
      [STORAGE_KEYS.sessionMeta]: { username: 'operator1', role: 'operator' },
    },
    envVersion: 'develop',
  });
  for (const name of ['stopPullDownRefresh', 'pageScrollTo', 'navigateTo', 'redirectTo', 'navigateBack', 'switchTab', 'reLaunch']) {
    env.wx[name] = (opts) => env.calls.push({ kind: name, opts });
  }
  return env;
}

function loadPage(rel) {
  let captured = null;
  const previousPage = global.Page;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(ROOT, rel + '.js');
  delete require.cache[require.resolve(full)];
  try {
    require(full);
  } finally {
    global.Page = previousPage;
  }
  assert.ok(captured, `${rel} 未调用 Page()`);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data || {}));
  page.setData = function setData(patch, callback) {
    Object.assign(this.data, patch || {});
    if (typeof callback === 'function') callback();
  };
  return page;
}

async function flush(rounds = 80) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

function fieldDef(objectType, fieldKey, label, extra) {
  defSeq += 1;
  return Object.assign(
    {
      id: `00000000-0000-4000-8000-${String(defSeq).padStart(12, '0')}`,
      objectType,
      fieldKey,
      label,
      dataType: 'text',
      unit: null,
      decimalPlaces: null,
      required: true,
      searchable: true,
      exportable: true,
      options: [],
      sortOrder: defSeq,
      active: true,
      description: '定义描述敏感元数据',
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
    extra || {},
  );
}

function defsResponder(byType) {
  return (params) => {
    const items = ((byType && byType[params.objectType]) || []).filter(
      (item) => item && item.active === true && item.objectType === params.objectType,
    );
    return Promise.resolve({
      items: items.map((item) => Object.assign({}, item)),
      total: items.length,
      page: params.page || 1,
      pageSize: params.pageSize || 200,
    });
  };
}

function deferred() {
  let resolvePending;
  let rejectPending;
  const promise = new Promise((resolve, reject) => {
    resolvePending = resolve;
    rejectPending = reject;
  });
  return { promise, resolve: resolvePending, reject: rejectPending };
}

function outboundLine(overrides) {
  return Object.assign(
    {
      id: 'l1',
      lineNo: 1,
      productName: '短纤',
      productModel: 'H815B1.7RE64',
      productCode: '002',
      measureMode: 'package_tonne',
      batchNo: 'B1',
      grade: 'A',
      contractNo: 'HT-1',
      memo: '',
      plannedPackages: 2,
      plannedWeightGrams: 100000,
      actualPackages: 0,
      actualWeightGrams: 0,
      customFields: {},
    },
    overrides || {},
  );
}

function outboundOrder(lines, overrides) {
  return Object.assign(
    {
      id: 'order-1',
      orderNo: 'CK-20261112-001',
      status: 'open',
      customerName: '甲纺织厂',
      vehicleNo: '浙B·31268',
      ownerName: '来货方甲',
      warehouseName: '龙山库',
      lines,
    },
    overrides || {},
  );
}

function inboundLine(overrides) {
  return Object.assign(
    {
      id: 'il1',
      lineNo: 1,
      productName: '短纤',
      productModel: 'H815B1.7RE38',
      productCode: '003',
      measureMode: 'package_tonne',
      batchNo: 'B1',
      grade: 'A',
      packages: 2,
      weightGrams: 100000,
      pieceWeightsGrams: [],
      memo: '',
      customFields: {},
    },
    overrides || {},
  );
}

function inboundReceipt(lines, overrides) {
  return Object.assign(
    {
      id: 'receipt-1',
      receiptNo: 'RK-20261121-001',
      status: 'posted',
      ownerName: '来货方甲',
      warehouseName: '龙山库',
      vehicleNo: '浙B·31268',
      deliveryNo: 'SH-1',
      containerNo: null,
      businessDate: '2026-11-21',
      effectiveBusinessDate: '2026-11-21',
      packages: 3,
      weightGrams: 100000,
      memo: '',
      lines,
    },
    overrides || {},
  );
}

const ALL_DEFS = {
  outbound_header: [
    fieldDef('outbound_header', 'urgent', '是否加急', { dataType: 'boolean', sortOrder: 1 }),
    fieldDef('outbound_header', 'stale', '停用表头', { active: false, sortOrder: 0 }),
  ],
  inbound_header: [
    fieldDef('inbound_header', 'urgent', '是否加急', { dataType: 'boolean', sortOrder: 1 }),
  ],
  outbound_line: [fieldDef('outbound_line', 'line_note', '行备注', { sortOrder: 1 })],
  inbound_line: [fieldDef('inbound_line', 'line_note', '行备注', { sortOrder: 1 })],
  owner: [
    fieldDef('owner', 'owner_tier', '货主等级', { sortOrder: 1 }),
    fieldDef('owner', 'owner_region', '区域', { sortOrder: 2 }),
  ],
  product: [
    fieldDef('product', 'color', '颜色', { sortOrder: 5 }),
    fieldDef('product', 'spec', '规格', { sortOrder: 1 }),
    fieldDef('product', 'secret', '商品隐藏字段', { active: false, sortOrder: 0 }),
    fieldDef('product', 'uuid_only', '外部标识', { sortOrder: 2 }),
    fieldDef('product', 'inactive', '停用商品字段', { active: false, sortOrder: 0 }),
  ],
  batch: [fieldDef('batch', 'dye', '染色属性', { sortOrder: 1 })],
};

function assertNoMetadata(value, label) {
  const serialized = JSON.stringify(value);
  for (const forbidden of ['敏感元数据', '定义描述', 'updatedAt', 'searchable', 'exportable', 'required', 'objectType', 'fieldKey', 'customFieldsByObject', 'customFieldOrderByObject']) {
    assert.equal(serialized.includes(forbidden), false, `${label} 不得包含 ${forbidden}`);
  }
}

function outboundContext(overrides) {
  return Object.assign(
    {
      documentType: 'outbound',
      documentId: 'order-1',
      asOf: '2026-12-22T00:00:00.000Z',
      header: {
        customFields: { urgent: true },
        customFieldsByObject: { owner: { owner_tier: 'A类', owner_region: '华东', owner_hidden: '不显示' } },
      },
      lines: [
        {
          lineId: 'l1',
          customFields: { line_note: '行备注' },
          customFieldsByObject: {
            product: { color: '本白', spec: '1.2d', secret: '不应显示', uuid_only: UUID, inactive: '停用不显' },
            batch: { dye: '不褪色', batch_hidden: '不显示' },
          },
          customFieldOrderByObject: { product: ['color', 'uuid_only', 'inactive', 'missing', 'spec'] },
          customFieldSearchKeysByObject: { outbound_line: ['line_note'], product: ['color'], batch: ['dye'] },
        },
      ],
    },
    overrides || {},
  );
}

const EXPECTED_PRODUCT_ROWS = [
  { key: 'color', label: '颜色', valueText: '本白' },
  { key: 'spec', label: '规格', valueText: '1.2d' },
];
const EXPECTED_OWNER_ROWS = [
  { key: 'owner_tier', label: '货主等级', valueText: 'A类' },
  { key: 'owner_region', label: '区域', valueText: '华东' },
];
const EXPECTED_BATCH_ROWS = [{ key: 'dye', label: '染色属性', valueText: '不褪色' }];

// ===== detail / outbound-detail / inbound-detail：field-context =====

test('2a detail：field-context 提供头/行 own/owner/product/batch；product 按服务端顺序裁剪；交互重算保留；不泄元数据', async () => {
  installPageWx();
  const l1 = outboundLine({
    id: 'l1',
    lineNo: 1,
    productCode: '002',
    customFields: { line_note: '1B行回退值', fallback_only: '仅旧数据' },
  });
  const l2 = outboundLine({ id: 'l2', lineNo: 2, productCode: '003', productName: '长丝', customFields: { line_note: 'l2无上下文' } });
  const order = Object.assign(outboundOrder([l1, l2]), {
    customFields: { urgent: true, fallback_only: '仅旧表头' },
  });
  let contextArgs = null;
  stubApi({
    getOrder: async () => order,
    getWorkList: async () => null,
    getOutboundFieldContext: async (id, options) => {
      contextArgs = { id, options };
      return outboundContext();
    },
  });
  stubDefinitions(defsResponder(ALL_DEFS));
  const page = loadPage('pages/detail/index');
  page.onLoad({ id: 'order-1' });
  await flush();
  assert.equal(contextArgs.id, 'order-1');
  assert.equal(contextArgs.options.skipRelogin, true);
  assert.equal(contextArgs.options.skipAuthRedirect, true);
  assert.deepEqual(
    Array.from(new Set(definitionRequests.map((r) => r.objectType))).sort(),
    ['batch', 'outbound_header', 'outbound_line', 'owner', 'product'],
  );
  assert.deepEqual(page.data.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(page.data.order.headerFieldRows, page.data.headerFieldRows);
  assert.deepEqual(page.data.headerOwnerFieldRows, EXPECTED_OWNER_ROWS);
  const line1 = page.data.lines.find((line) => line.id === 'l1');
  const line2 = page.data.lines.find((line) => line.id === 'l2');
  assert.deepEqual(line1.fieldRows, [{ key: 'line_note', label: '行备注', valueText: '行备注' }]);
  assert.deepEqual(line1.productFieldRows, EXPECTED_PRODUCT_ROWS);
  assert.deepEqual(line1.batchFieldRows, EXPECTED_BATCH_ROWS);
  assert.deepEqual(line2.fieldRows, [], '上下文成功后以 field-context 为准，不用旧行值猜测');
  assert.deepEqual(line2.productFieldRows, []);
  assert.deepEqual(line2.batchFieldRows, []);
  assert.equal(line1.goodsCodeText, '002', '1A 商品编码保留');
  page.selectLine({ currentTarget: { dataset: { id: 'l1' } } });
  assert.deepEqual(page.data.selectedLine.productFieldRows, EXPECTED_PRODUCT_ROWS);
  assert.deepEqual(page.data.selectedLine.batchFieldRows, EXPECTED_BATCH_ROWS);
  const viewLine = page.data.displayLines.find((line) => line.id === 'l1');
  assert.deepEqual(viewLine.productFieldRows, EXPECTED_PRODUCT_ROWS);
  assert.deepEqual(viewLine.batchFieldRows, EXPECTED_BATCH_ROWS);
  // 搜索/排序后仍保留
  page.lineQueryChanged({ detail: '短纤' });
  assert.deepEqual(page.data.displayLines.find((line) => line.id === 'l1').productFieldRows, EXPECTED_PRODUCT_ROWS);
  page.lineQueryChanged({ detail: '' });
  page.changeLineSort({ currentTarget: { dataset: { value: 'code' } } });
  assert.deepEqual(page.data.displayLines.find((line) => line.id === 'l1').ownerRowAbsent, undefined);
  assert.deepEqual(page.data.displayLines.find((line) => line.id === 'l1').productFieldRows, EXPECTED_PRODUCT_ROWS);
  assertNoMetadata(page.data, 'detail');
});

test('2a detail：field-context 404/失败/空响应/过期 id 静默降级，保留 1B 既有字段行且基础详情不阻塞', async () => {
  for (const scenario of ['reject', 'null', 'mismatch']) {
    apiOriginals.forEach((fn, key) => {
      api[key] = fn;
    });
    apiOriginals.clear();
    definitionRequests.length = 0;
    definitions.resetCustomFieldDefinitionCache();
    installPageWx();
    const order = Object.assign(
      outboundOrder([outboundLine({ id: 'l1', customFields: { line_note: '1B行' } })]),
      { customFields: { urgent: true } },
    );
    stubApi({
      getOrder: async () => order,
      getWorkList: async () => null,
      getOutboundFieldContext: async () => {
        if (scenario === 'reject') throw new Error('404');
        if (scenario === 'null') return null;
        return outboundContext({ documentId: 'stale-order' });
      },
    });
    stubDefinitions(
      defsResponder({
        outbound_header: ALL_DEFS.outbound_header,
        outbound_line: ALL_DEFS.outbound_line,
      }),
    );
    const page = loadPage('pages/detail/index');
    page.onLoad({ id: 'order-1' });
    await flush();
    assert.equal(page.data.error, '', `${scenario} 不应阻塞基础详情`);
    assert.equal(page.data.order.id, 'order-1');
    assert.deepEqual(page.data.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }], `${scenario} 保留 1B 表头`);
    assert.deepEqual(page.data.lines[0].fieldRows, [{ key: 'line_note', label: '行备注', valueText: '1B行' }], `${scenario} 保留 1B 行`);
    assert.deepEqual(page.data.headerOwnerFieldRows, [], `${scenario} 不伪造 owner 行`);
    assert.equal(page.data.lines[0].productFieldRows, undefined);
    assert.equal(page.data.lines[0].batchFieldRows, undefined);
  }
});

test('2a detail：field-context 慢响应在 onUnload 后丢弃，不写字段 data', async () => {
  installPageWx();
  const pending = deferred();
  const order = Object.assign(outboundOrder([outboundLine({ id: 'l1', customFields: {} })]), {
    customFields: { urgent: true },
  });
  stubApi({
    getOrder: async () => order,
    getWorkList: async () => null,
    getOutboundFieldContext: () => pending.promise,
  });
  stubDefinitions(defsResponder(ALL_DEFS));
  const page = loadPage('pages/detail/index');
  page.onLoad({ id: 'order-1' });
  await flush();
  page.onUnload();
  const snapshot = JSON.stringify(page.data);
  pending.resolve(outboundContext());
  await flush();
  assert.equal(JSON.stringify(page.data), snapshot, '卸载后迟到 field-context 不得 setData');
});

test('2a outbound-detail：field-context 头/行分组展示、搜索展开保留、失败降级保留 1B；只读 GET 含字段上下文', async () => {
  installPageWx();
  const order = Object.assign(
    outboundOrder([
      outboundLine({ id: 'l1', lineNo: 1, customFields: { line_note: '旧行' } }),
      outboundLine({ id: 'l2', lineNo: 2, productName: '长丝', customFields: {} }),
    ]),
    { customFields: { urgent: true, fallback: '旧表头' } },
  );
  stubApi({ getOrder: async () => order, getWorkList: async () => null, getOutboundFieldContext: async () => outboundContext() });
  stubDefinitions(defsResponder(ALL_DEFS));
  const page = loadPage('pages/outbound-detail/index');
  page.onLoad({ id: 'order-1' });
  await flush();
  assert.equal(page.data.detailError, '');
  assert.deepEqual(page.data.detail.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(page.data.detail.headerOwnerFieldRows, EXPECTED_OWNER_ROWS);
  const line1 = page.data.detail.lines.find((line) => line.id === 'l1');
  assert.deepEqual(line1.productFieldRows, EXPECTED_PRODUCT_ROWS);
  assert.deepEqual(line1.batchFieldRows, EXPECTED_BATCH_ROWS);
  assert.deepEqual(line1.fieldRows, [{ key: 'line_note', label: '行备注', valueText: '行备注' }]);
  assert.deepEqual(page.data.detailLines.find((line) => line.id === 'l1').productFieldRows, EXPECTED_PRODUCT_ROWS);
  page.detailQueryChanged && page.detailQueryChanged({ detail: { value: 'l-2' } });
  await flush(5);
  page.clearDetailQuery && page.clearDetailQuery();
  await flush(5);
  assert.deepEqual(page.data.detailLines.find((line) => line.id === 'l1').productFieldRows, EXPECTED_PRODUCT_ROWS);
  assertNoMetadata(page.data, 'outbound-detail');

  // 失败降级
  apiOriginals.forEach((fn, key) => {
    api[key] = fn;
  });
  apiOriginals.clear();
  definitionRequests.length = 0;
  definitions.resetCustomFieldDefinitionCache();
  installPageWx();
  stubApi({
    getOrder: async () => order,
    getWorkList: async () => null,
    getOutboundFieldContext: async () => {
      throw new Error('404');
    },
  });
  stubDefinitions(defsResponder({ outbound_header: ALL_DEFS.outbound_header, outbound_line: ALL_DEFS.outbound_line }));
  const fallback = loadPage('pages/outbound-detail/index');
  fallback.onLoad({ id: 'order-1' });
  await flush();
  assert.equal(fallback.data.detailError, '');
  assert.deepEqual(fallback.data.detail.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(fallback.data.detail.lines[0].fieldRows, [{ key: 'line_note', label: '行备注', valueText: '旧行' }]);
  assert.equal(fallback.data.detail.headerOwnerFieldRows, undefined);
  assert.equal(fallback.data.detail.lines[0].productFieldRows, undefined);
});

test('2a inbound-detail：field-context inbound 头/行/商品/批次展示与展开保留；失败保留 1B', async () => {
  installPageWx();
  const l1 = inboundLine({ id: 'il1', lineNo: 1, customFields: { line_note: '旧行' } });
  const l2 = inboundLine({ id: 'il2', lineNo: 2, productName: '长丝', customFields: {} });
  const receipt = Object.assign(inboundReceipt([l1, l2]), { customFields: { urgent: true, fallback: '旧表头' } });
  const inboundContext = {
    documentType: 'inbound',
    documentId: 'receipt-1',
    asOf: '2026-12-22T00:00:00.000Z',
    header: outboundContext().header,
    lines: [
      {
        lineId: 'il1',
        customFields: { line_note: '入库行备注' },
        customFieldsByObject: {
          product: { color: '本白', spec: '2.4d', secret: '不应显示', uuid_only: UUID },
          batch: { dye: '入库批属性' },
        },
        customFieldOrderByObject: { product: ['spec', 'color'] },
        customFieldSearchKeysByObject: { inbound_line: ['line_note'], product: ['spec'], batch: ['dye'] },
      },
    ],
  };
  stubApi({ getInbound: async () => receipt, getInboundFieldContext: async () => inboundContext });
  stubDefinitions(defsResponder(ALL_DEFS));
  const page = loadPage('pages/inbound-detail/index');
  page.onLoad({ id: 'receipt-1' });
  await flush();
  assert.deepEqual(page.data.receipt.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(page.data.receipt.headerOwnerFieldRows, EXPECTED_OWNER_ROWS);
  const line1 = page.data.receipt.lines.find((line) => line.id === 'il1');
  assert.deepEqual(line1.fieldRows, [{ key: 'line_note', label: '行备注', valueText: '入库行备注' }]);
  assert.deepEqual(line1.productFieldRows, [
    { key: 'spec', label: '规格', valueText: '2.4d' },
    { key: 'color', label: '颜色', valueText: '本白' },
  ]);
  assert.deepEqual(line1.batchFieldRows, [{ key: 'dye', label: '染色属性', valueText: '入库批属性' }]);
  const visible1 = page.data.visibleLines.find((line) => line.id === 'il1');
  assert.deepEqual(visible1.productFieldRows, line1.productFieldRows);
  assert.deepEqual(visible1.batchFieldRows, line1.batchFieldRows);
  const lineKey = visible1.key;
  page.toggleLine({ currentTarget: { dataset: { key: lineKey } } });
  assert.equal(page.data.visibleLines.find((line) => line.id === 'il1').expanded, true);
  assert.deepEqual(page.data.visibleLines.find((line) => line.id === 'il1').productFieldRows, line1.productFieldRows);
  assertNoMetadata(page.data, 'inbound-detail');

  // 失败降级
  apiOriginals.forEach((fn, key) => {
    api[key] = fn;
  });
  apiOriginals.clear();
  definitionRequests.length = 0;
  definitions.resetCustomFieldDefinitionCache();
  installPageWx();
  stubApi({
    getInbound: async () => receipt,
    getInboundFieldContext: async () => {
      throw new Error('404');
    },
  });
  stubDefinitions(defsResponder({ inbound_header: ALL_DEFS.inbound_header, inbound_line: ALL_DEFS.inbound_line }));
  const fallback = loadPage('pages/inbound-detail/index');
  fallback.onLoad({ id: 'receipt-1' });
  await flush();
  assert.equal(fallback.data.error, '');
  assert.deepEqual(fallback.data.receipt.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(fallback.data.receipt.lines[0].fieldRows, [{ key: 'line_note', label: '行备注', valueText: '旧行' }]);
  assert.equal(fallback.data.receipt.headerOwnerFieldRows, undefined);
  assert.equal(fallback.data.receipt.lines[0].productFieldRows, undefined);
});

// ===== docs 列表 =====

function docsOutboundItem() {
  return {
    id: 'doc-o1',
    orderNo: 'CK-001',
    status: 'open',
    vehicleNo: '浙B·31268',
    customerName: '甲纺织厂',
    ownerCode: 'S0001',
    ownerName: '来货方甲',
    warehouseCode: 'WH1',
    warehouseName: '龙山库',
    businessDate: '2026-12-22',
    effectiveBusinessDate: '2026-12-22',
    createdAt: '2026-12-22T01:00:00.000Z',
    lineCount: 2,
    plannedPackages: 5,
    plannedWeightGrams: 1000000,
    actualPackages: 0,
    actualWeightGrams: 0,
    customFields: { urgent: false, fallback_only: '旧表头' },
    customFieldsByObject: { owner: { owner_tier: 'A类', owner_region: '华东', owner_hidden: 'x' } },
    matchedHeaderFields: [],
    matchedLines: [
      {
        lineId: 'dl1',
        lineNo: 1,
        productCode: '002',
        productName: '短纤',
        productModel: 'H815B1.7RE64',
        contractNo: 'HT-1',
        measureMode: 'package_tonne',
        batchNo: 'B1',
        grade: 'A',
        packageType: '大包',
        plannedPackages: 2,
        plannedWeightGrams: 500000,
        scanPackages: null,
        scanWeightGrams: null,
        actualPackages: 0,
        actualWeightGrams: 0,
        remainingPackages: 2,
        remainingWeightGrams: 500000,
        cancelledPackages: 0,
        cancelledWeightGrams: 0,
        customFields: { line_note: '命中行字段' },
        customFieldsByObject: {
          product: { color: '本白', spec: '1.2d', secret: '不应显示', uuid_only: UUID },
          batch: { dye: '不褪色' },
        },
        customFieldOrderByObject: { product: ['color', 'uuid_only', 'secret', 'spec'] },
        matchedFields: [],
      },
    ],
  };
}

test('2a docs 列表：卡片自身/货主字段与命中行自身/商品/批次字段；不造无命中行；不显示命中/搜索提示；失败降级；切入库使用 inbound 类型', async () => {
  installPageWx();
  const item = docsOutboundItem();
  const inboundItem = {
    id: 'doc-i1',
    receiptNo: 'RK-001',
    status: 'posted',
    postingState: 'posted',
    vehicleNo: '浙B·31268',
    deliveryNo: 'SH-1',
    ownerCode: 'S0001',
    ownerName: '来货方甲',
    warehouseCode: 'WH1',
    warehouseName: '龙山库',
    businessDate: '2026-12-22',
    effectiveBusinessDate: '2026-12-22',
    createdAt: '2026-12-22T01:00:00.000Z',
    lineCount: 1,
    packages: 3,
    weightGrams: 1000000,
    customFields: { urgent: true },
    customFieldsByObject: { owner: { owner_tier: 'B类' } },
    matchedHeaderFields: [],
    matchedLines: [
      {
        lineId: 'di1',
        lineNo: 1,
        productCode: '003',
        productName: '短纤',
        productModel: 'H815B1.7RE38',
        batchNo: 'B2',
        grade: '优等品',
        measureMode: 'package_tonne',
        packageType: '大包',
        packages: 3,
        weightGrams: 1000000,
        customFields: { line_note: '入库命中行' },
        customFieldsByObject: { product: { spec: '2.4d' }, batch: { dye: '入库批属性' } },
        customFieldOrderByObject: { product: ['spec'] },
        matchedFields: [],
      },
    ],
  };
  stubApi({
    listDocOrders: async () => ({
      items: [item],
      total: 1,
      page: 1,
      pageSize: 10,
      facets: { owners: [], warehouses: [], statuses: [] },
    }),
    listDocInbounds: async () => ({
      items: [inboundItem],
      total: 1,
      page: 1,
      pageSize: 10,
      facets: { owners: [], warehouses: [], statuses: [] },
    }),
  });
  stubDefinitions(defsResponder(ALL_DEFS));
  const page = loadPage('pages/docs/index');
  page.onShow();
  await flush();
  assert.equal(page.data.cards.length, 1);
  const card = page.data.cards[0];
  assert.deepEqual(card.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '否' }]);
  assert.deepEqual(card.ownerFieldRows, [
    { key: 'owner_tier', label: '货主 · 货主等级', valueText: 'A类' },
    { key: 'owner_region', label: '货主 · 区域', valueText: '华东' },
  ]);
  assert.equal(card.matches.length, 1, '不得把无命中行造出来');
  const hit = card.matches[0];
  assert.deepEqual(hit.ownFieldRows, [{ key: 'line_note', label: '行备注', valueText: '命中行字段' }]);
  assert.deepEqual(hit.productFieldRows, [
    { key: 'color', label: '商品 · 颜色', valueText: '本白' },
    { key: 'spec', label: '商品 · 规格', valueText: '1.2d' },
  ]);
  assert.deepEqual(hit.batchFieldRows, [{ key: 'dye', label: '批次 · 染色属性', valueText: '不褪色' }]);
  assert.equal(hit.hasGoodsCode, true);
  assert.equal(JSON.stringify(card).includes('searchNotice'), false);
  assert.equal(JSON.stringify(card).includes('matchedFields'), false);
  assert.equal(JSON.stringify(page.data.cards).includes(UUID), false, 'UUID 值不得显示在卡片');
  assert.equal(JSON.stringify(page.data.groups).includes(UUID), false, 'UUID 值不得显示在分组视图');
  assert.equal(JSON.stringify(page.data.cards).includes('不应显示'), false, '停用/隐藏字段不显示');
  assertNoMetadata(page.data.cards, 'docs cards');
  assertNoMetadata(page.data.groups, 'docs groups');

  // 切入库：inbound_header/inbound_line 类型
  page.selectMode({ currentTarget: { dataset: { value: 'inbound' } } });
  await flush();
  assert.equal(page.data.cards.length, 1);
  const inCard = page.data.cards[0];
  assert.deepEqual(inCard.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(inCard.ownerFieldRows, [{ key: 'owner_tier', label: '货主 · 货主等级', valueText: 'B类' }]);
  assert.deepEqual(inCard.matches[0].ownFieldRows, [{ key: 'line_note', label: '行备注', valueText: '入库命中行' }]);
  assert.deepEqual(inCard.matches[0].productFieldRows, [{ key: 'spec', label: '商品 · 规格', valueText: '2.4d' }]);
  assert.deepEqual(inCard.matches[0].batchFieldRows, [{ key: 'dye', label: '批次 · 染色属性', valueText: '入库批属性' }]);

  // 定义失败静默降级：卡片基础内容仍在，不注入动态字段
  apiOriginals.forEach((fn, key) => {
    api[key] = fn;
  });
  apiOriginals.clear();
  definitionRequests.length = 0;
  definitions.resetCustomFieldDefinitionCache();
  installPageWx();
  stubApi({
    listDocOrders: async () => ({
      items: [item],
      total: 1,
      page: 1,
      pageSize: 10,
      facets: { owners: [], warehouses: [], statuses: [] },
    }),
  });
  stubDefinitions(() => Promise.reject(new Error('503')));
  const failed = loadPage('pages/docs/index');
  failed.onShow();
  await flush();
  assert.equal(failed.data.error, '');
  assert.equal(failed.data.cards.length, 1);
  assert.equal(failed.data.cards[0].headerFieldRows, undefined);
  assert.equal(failed.data.cards[0].matches[0].productFieldRows, undefined);
  assert.equal(failed.data.cards[0].titleRaw, '浙B·31268');
});

// ===== outbound 发货列表：仅表头 + 货主字段 =====

test('2a outbound 列表：仅表头 outbound_header + owner 字段；保留分组/展开/加载更多；空值不渲染', async () => {
  installPageWx();
  const orderA = {
    id: 'o1',
    orderNo: 'OUT-001',
    status: 'open',
    customerName: '甲纺织厂',
    ownerCode: 'S0001',
    ownerName: '来货方甲',
    warehouseCode: 'WH1',
    warehouseName: '龙山库',
    vehicleNo: '浙B·31268',
    taskState: 'pending',
    customFields: { urgent: true },
    customFieldsByObject: { owner: { owner_tier: 'A类', owner_region: '华东' } },
    customFieldOrderByObject: { product: ['color'] },
    lines: [],
  };
  const orderB = Object.assign({}, orderA, {
    id: 'o2',
    orderNo: 'OUT-002',
    customerName: '乙纺织厂',
    customFields: {},
    customFieldsByObject: {},
  });
  stubApi({
    listOrders: async () => ({ items: [orderA, orderB], total: 2, page: 1, pageSize: 10, counts: { all: 2, pending: 2, working: 0, confirmed: 0, other: 0 } }),
    getWorkList: async () => null,
  });
  stubDefinitions(defsResponder(ALL_DEFS));
  const page = loadPage('pages/outbound/index');
  page.onLoad();
  page.onShow();
  await flush();
  assert.deepEqual(Array.from(new Set(definitionRequests.map((r) => r.objectType))).sort(), ['outbound_header', 'owner']);
  const cardA = page.data.cards.find((card) => card.id === 'o1');
  assert.deepEqual(cardA.customFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(cardA.ownerCustomFieldRows, EXPECTED_OWNER_ROWS);
  const cardB = page.data.cards.find((card) => card.id === 'o2');
  assert.equal(cardB.customFieldRows, undefined);
  assert.equal(cardB.ownerCustomFieldRows, undefined, '空值订单不新增字段节点');
  page.toggleQuantities({ currentTarget: { dataset: { id: 'o1' } } });
  assert.equal(page.data.cards.find((card) => card.id === 'o1').expanded, true);
  assert.deepEqual(page.data.cards.find((card) => card.id === 'o1').ownerCustomFieldRows, EXPECTED_OWNER_ROWS);
  assertNoMetadata(page.data, 'outbound');
  // 不请求行/商品字段；无行字段节点
  assert.equal(definitionRequests.some((r) => r.objectType === 'outbound_line' || r.objectType === 'product'), false);
  assert.equal(read('pages/outbound/index.wxml').includes('item.fieldRows'), false);
});

// ===== catalog 条码资料（catalog 顺序例外） =====

function makeCatalogPage() {
  const methods = createCatalogMethods('');
  const page = Object.assign({ data: initialCatalogState('') }, methods);
  page.setData = function setData(patch) {
    Object.assign(this.data, patch || {});
  };
  page.data.owners = [{ code: 'S0001', name: '来货方甲' }];
  page.data.ownerIndex = 1;
  page.data.ownerDisplayName = '来货方甲';
  page.data.barcode = '0012AB';
  page.__catalog = { '': { ownerPage: 1, ownerTotal: 1, selectedOwnerCode: 'S0001', gate: require('../utils/request-sequence').createRequestGate() } };
  return page;
}

test('2a catalog：仅 mapped 同货主 product 自身 customFields 按 order 例外排序 + 货主字段；未映射不请求/不显示；无 batch', async () => {
  installPageWx();
  const lookup = {
    found: true,
    barcode: '0012AB',
    ownerCode: 'S0001',
    sourceSpec: 'H815B1.7RE64',
    weightGrams: 300,
    mappingStatus: 'mapped',
    productName: '短纤',
    productModel: 'H815B1.7RE64',
    productCode: '002',
    productExternalCode: 'EXT-002',
    customFields: { color: '本白', spec: '1.2d', secret: '不应显示', uuid_only: UUID },
    customFieldsByObject: { owner: { owner_tier: 'A类', owner_region: '华东' } },
    customFieldOrderByObject: { product: ['color', 'uuid_only', 'secret', 'spec'] },
  };
  stubApi({ catalogLookup: async () => lookup });
  stubDefinitions(defsResponder(ALL_DEFS));
  let page = makeCatalogPage();
  await page.lookup();
  await flush();
  assert.deepEqual(page.data.result.productFieldRows, EXPECTED_PRODUCT_ROWS);
  assert.deepEqual(page.data.result.ownerFieldRows, EXPECTED_OWNER_ROWS);
  assert.equal(page.data.result.goodsCodeText, '002');
  assert.equal(page.data.result.externalCodeText, 'EXT-002');
  assertNoMetadata(page.data.result, 'catalog');
  assert.equal(JSON.stringify(page.data.result).includes(UUID), false);

  // 未映射：忽略任何字段、零定义请求、不显示
  definitionRequests.length = 0;
  definitions.resetCustomFieldDefinitionCache();
  stubApi({
    catalogLookup: async () => ({
      found: true,
      barcode: '0012AB',
      ownerCode: 'S0001',
      sourceSpec: null,
      weightGrams: null,
      mappingStatus: 'unmapped',
      productName: null,
      productModel: null,
      productCode: null,
      productExternalCode: null,
      customFields: { color: '本白' },
      customFieldsByObject: { owner: { owner_tier: 'A类' } },
      customFieldOrderByObject: { product: ['color'] },
    }),
  });
  page = makeCatalogPage();
  await page.lookup();
  await flush();
  assert.equal(page.data.result.productFieldRows, undefined);
  assert.equal(page.data.result.ownerFieldRows, undefined);
  assert.equal(definitionRequests.length, 0, '未映射不请求字段定义');
  // 页面静态：catalog/stock 条码结果无 batch 字段
  assert.equal(read('pages/catalog/index.wxml').includes('batchFieldRows'), false);
  assert.equal(read('pages/catalog/index.wxml').includes('loadBatch'), false);
});

// ===== bucket-options 选件候选 =====

const BUCKET_DEFS = {
  product: [
    fieldDef('product', 'color', '颜色', { sortOrder: 1 }),
    fieldDef('product', 'spec', '规格', { sortOrder: 2 }),
    fieldDef('product', 'secret', '隐藏', { active: false, sortOrder: 0 }),
  ],
  batch: [fieldDef('batch', 'dye', '批次染色', { sortOrder: 1 })],
  owner: [fieldDef('owner', 'owner_tier', '货主等级', { sortOrder: 1 })],
};

function candidate(overrides) {
  return Object.assign(
    {
      key: 'c1',
      id: 'b1',
      batchId: 'batch-1',
      batchNoText: 'B1',
      grade: 'A',
      gradeText: 'A',
      pieceWeightGrams: 300,
      pieceWeightText: '300 g',
      weightText: '0.3 kg',
      pieces: 5,
      selectedPieces: 0,
      alreadySelectedPieces: 0,
      availablePieces: 5,
      availableText: '候选可用 5 件',
      canPlus: true,
      canMinus: false,
      selectable: true,
      customFieldsByObject: {
        product: { color: '本白', spec: '1.2d', secret: '不应显示' },
        batch: { dye: '候选1批次' },
        owner: { owner_tier: 'A类' },
      },
      customFieldOrderByObject: { product: ['color', 'secret', 'spec'] },
      customFieldSearchKeysByObject: { product: ['color'], batch: ['dye'] },
    },
    overrides || {},
  );
}

test('2a bucket-view：候选商品/批次/货主字段按真实候选归属；order 裁剪；不同批次不串值；无批次值不造批次行；不改选择字段', () => {
  const line = {
    buckets: [
      candidate({ key: 'c1', id: 'b1', batchId: 'batch-1', customFieldsByObject: { product: { color: '本白', spec: '1.2d', secret: '不应显示' }, batch: { dye: '候选1批次' }, owner: { owner_tier: 'A类' } } }),
      candidate({
        key: 'c2',
        id: 'b2',
        batchId: 'batch-2',
        batchNoText: 'B2',
        customFieldsByObject: { product: { color: '本白', spec: '1.2d' }, batch: { dye: '候选2批次' }, owner: { owner_tier: 'A类' } },
        customFieldOrderByObject: { product: ['spec', 'color'] },
      }),
      candidate({
        key: 'c3',
        id: 'b3',
        batchId: 'batch-3',
        batchNoText: 'B3',
        grade: 'B',
        customFieldsByObject: { product: { color: '本白' }, owner: { owner_tier: 'A类' } },
        customFieldOrderByObject: { product: ['color'] },
      }),
    ],
  };
  const groups = bucketView.groupBuckets(line, BUCKET_DEFS);
  assert.equal(groups.length, 3, '真实候选分组数量不变');
  const g1 = groups.find((group) => group.batchId === 'batch-1');
  assert.deepEqual(g1.productFieldRows, [{ key: 'color', label: '颜色', valueText: '本白' }, { key: 'spec', label: '规格', valueText: '1.2d' }]);
  assert.deepEqual(g1.batchFieldRows, [{ key: 'dye', label: '批次染色', valueText: '候选1批次' }]);
  assert.deepEqual(g1.ownerFieldRows, [{ key: 'owner_tier', label: '货主等级', valueText: 'A类' }]);
  assert.equal(g1.batchId, 'batch-1');
  assert.equal(g1.rows.length, 1);
  assert.equal(g1.rows[0].availablePieces, 5, '选择字段不变');
  assert.equal(g1.rows[0].selectable, true);
  const g2 = groups.find((group) => group.batchId === 'batch-2');
  assert.deepEqual(g2.batchFieldRows, [{ key: 'dye', label: '批次染色', valueText: '候选2批次' }], '不同真实候选批次不串值');
  assert.deepEqual(g2.productFieldRows.map((row) => row.key), ['spec', 'color'], '各候选按自身 order');
  const g3 = groups.find((group) => group.batchId === 'batch-3');
  assert.equal(g3.batchFieldRows, undefined, '无批次值不造批次字段行');
  assert.equal(g3.productFieldRows.length, 1);

  // presentBucketOptions 透传新字段但页面展示只需最小行；不改变 key/availablePieces/submit 语义
  const presented = present.presentBucketOptions(
    { lines: [{ lineId: 'l1', measureMode: 'piece_weight', buckets: line.buckets }] },
    'l1',
    null,
    null,
  );
  assert.equal(presented.buckets.length, 3);
  presented.buckets.forEach((bucket, index) => {
    assert.equal(bucket.key, line.buckets[index].id, '既有 key 语义不变（id 优先）');
    assert.equal(bucket.availablePieces, line.buckets[index].availablePieces, 'availablePieces 不变');
    assert.equal(bucket.selectable, true);
    assert.deepEqual(bucket.customFieldsByObject, line.buckets[index].customFieldsByObject);
    assert.deepEqual(bucket.customFieldOrderByObject, line.buckets[index].customFieldOrderByObject);
    assert.deepEqual(bucket.customFieldSearchKeysByObject, line.buckets[index].customFieldSearchKeysByObject);
  });
  const reserialized = bucketView.groupBuckets(presented, BUCKET_DEFS);
  assert.deepEqual(reserialized.find((group) => group.batchId === 'batch-1').batchFieldRows, g1.batchFieldRows);
  assert.equal(JSON.stringify(groups).includes('不应显示'), false);
  assertNoMetadata(groups, 'bucket groups');
});

// ===== stock：viewFields/对象归属/批次块/viewFields 裁剪 =====

function stockDefs() {
  return {
    product: [
      fieldDef('product', 'color', '颜色', { sortOrder: 1 }),
      fieldDef('product', 'spec', '规格', { sortOrder: 2 }),
      fieldDef('product', 'secret', '隐藏字段', { active: false, sortOrder: 0 }),
      fieldDef('product', 'uuid_only', '外部标识', { sortOrder: 3 }),
    ],
    owner: [
      fieldDef('owner', 'owner_tier', '货主等级', { sortOrder: 2 }),
      fieldDef('owner', 'owner_region', '区域', { sortOrder: 1 }),
    ],
    batch: [fieldDef('batch', 'dye', '批次染色', { sortOrder: 1 })],
  };
}

function aggRow(over) {
  return Object.assign(
    {
      layer: 'aggregate',
      key: 'agg-1',
      warehouseCode: 'WH1',
      warehouseName: '龙山库',
      ownerCode: 'S0001',
      ownerName: '来货方甲',
      productCode: '002',
      productName: '短纤',
      productModel: 'H815B1.7RE64',
      packages: 5,
      weightGrams: 1000000,
      customFields: { color: '本白', spec: '1.2d', secret: '不应显示', uuid_only: UUID, extra: '不在view' },
      customFieldsByObject: { owner: { owner_tier: 'A类', owner_region: '华东', owner_hidden: 'x' } },
      display: { viewFields: ['cf:spec', 'cf:secret', 'cf:uuid_only', 'cf:color'] },
      matchedFields: [],
    },
    over || {},
  );
}

function stockBucketRow(over) {
  return Object.assign(
    {
      layer: 'bucket',
      key: 'bucket-1',
      warehouseCode: 'WH1',
      warehouseName: '龙山库',
      ownerCode: 'S0001',
      ownerName: '来货方甲',
      productCode: '002',
      productName: '短纤',
      productModel: 'H815B1.7RE64',
      batchNo: 'B1',
      grade: 'A',
      pieceWeightGrams: 300,
      pieces: 2,
      weightGrams: 600,
      customFields: { color: '本白', spec: '1.2d', secret: '不应显示', uuid_only: UUID, extra: '不在view' },
      customFieldsByObject: { batch: { dye: '不褪色', batch_hidden: 'x' }, owner: { owner_tier: 'A类', owner_region: '华东', owner_hidden: 'x' } },
      display: { viewFields: ['cf:spec', 'cf:secret', 'cf:uuid_only', 'cf:color'] },
      matchedFields: [],
    },
    over || {},
  );
}

function stockSummary() {
  return {
    aggregate: { packages: 5, weightGrams: 1000000, productCount: 1 },
    buckets: { pieces: 2, weightGrams: 600, productCount: 1 },
    asOf: '2026-12-22T00:00:00.000Z',
  };
}

test('2a stock-view：product 按 display.viewFields 裁剪排序；owner 去重；batch 只在真实批次块；聚合无批次不造位', () => {
  const defs = stockDefs();
  const groups = stockView.buildGroups([aggRow()], [stockBucketRow()]);
  assert.equal(groups.length, 1);
  const overview = stockView.buildOverview({
    groups,
    complete: true,
    aggregateSummary: { packages: 5, weightGrams: 1000000, productCount: 1 },
    bucketSummary: { pieces: 2, weightGrams: 600, productCount: 1 },
    asOf: '2026-12-22T00:00:00.000Z',
    definitions: defs,
  });
  assert.equal(overview.blocked, false);
  const card = overview.groups[0];
  assert.deepEqual(card.productFieldRows, [
    { key: 'spec', label: '规格', valueText: '1.2d' },
    { key: 'color', label: '颜色', valueText: '本白' },
  ], '按 viewFields（spec→color）裁剪，secret 停用/UUID 省略');
  assert.deepEqual(card.ownerFieldRows, [
    { key: 'owner_region', label: '区域', valueText: '华东' },
    { key: 'owner_tier', label: '货主等级', valueText: 'A类' },
  ], 'owner 按全局定义顺序且不重复');
  assert.equal(card.batchFieldRows, undefined, '商品卡不得混入批次字段');

  const detail = stockView.buildDetail(groups[0], { batch: '', kg: '' }, { expandedKeys: {}, definitions: defs, warehouseOptions: [] });
  assert.deepEqual(detail.productFieldRows, card.productFieldRows);
  assert.deepEqual(detail.ownerFieldRows, card.ownerFieldRows);
  assert.equal(detail.batchFieldRows, undefined, '明细头仍是商品/货主，不取第一行批次');
  const batchGroups = detail.bucketLayer.warehouses[0].batchGroups;
  assert.equal(batchGroups.length, 1);
  assert.deepEqual(batchGroups[0].batchFieldRows, [{ key: 'dye', label: '批次染色', valueText: '不褪色' }]);

  // 同批号/等级但批次字段不同 → 分开真实批次块，不取第一行
  const secondBatch = stockBucketRow({ key: 'bucket-2', batchNo: 'B1', grade: 'A', customFieldsByObject: { batch: { dye: '另一批' }, owner: { owner_tier: 'A类', owner_region: '华东' } } });
  const groupsSplit = stockView.buildGroups([aggRow()], [stockBucketRow(), secondBatch]);
  const detailSplit = stockView.buildDetail(groupsSplit[0], { batch: '', kg: '' }, { expandedKeys: {}, definitions: defs, warehouseOptions: [] });
  const splitGroups = detailSplit.bucketLayer.warehouses[0].batchGroups;
  assert.equal(splitGroups.length, 2, '不同批次字段的真实桶不得合并成同一批次块');
  assert.deepEqual(splitGroups.map((group) => group.batchFieldRows[0].valueText).sort(), ['不褪色', '另一批']);
  assert.equal(splitGroups.some((group) => group.key === 'bg-0-0'), true);

  // 仅聚合层：无 bucket 层，不造 batch block/批次行
  const aggOnly = stockView.buildGroups([aggRow()], []);
  const aggDetail = stockView.buildDetail(aggOnly[0], { batch: '', kg: '' }, { expandedKeys: {}, definitions: defs, warehouseOptions: [] });
  assert.equal(aggDetail.bucketLayer.exists, false);
  assert.equal(aggDetail.batchFieldRows, undefined);
  assert.deepEqual(aggDetail.productFieldRows, card.productFieldRows);
  assert.deepEqual(aggDetail.ownerFieldRows, card.ownerFieldRows);

  // 仅 bucket 行：商品/owner 仍显示；batch 只在真实批次块
  const bucketOnly = stockView.buildGroups([], [stockBucketRow()]);
  const bucketDetail = stockView.buildDetail(bucketOnly[0], { batch: '', kg: '' }, { expandedKeys: {}, definitions: defs, warehouseOptions: [] });
  assert.deepEqual(bucketDetail.productFieldRows, card.productFieldRows);
  assert.deepEqual(bucketDetail.ownerFieldRows, card.ownerFieldRows);
  assert.equal(bucketDetail.bucketLayer.warehouses[0].batchGroups[0].batchFieldRows.length, 1);
  assertNoMetadata(overview, 'stock overview');
  assertNoMetadata(detail, 'stock detail');
});

test('2a stock-view：按标签找货 hits 带商品/货主行，真实批次行仅留在批次块；无定义/无值不新增字段', () => {
  const defs = stockDefs();
  const groups = stockView.buildGroups([aggRow()], [stockBucketRow()]);
  const filter = { batch: 'B1', kg: '' };
  const result = stockView.buildLabelResult({
    groups,
    filter,
    knownRows: [stockBucketRow()],
    knownSummary: { pieces: 2, weightGrams: 600 },
    bucketSummary: { pieces: 2, weightGrams: 600, productCount: 1 },
    aggregateSummary: { packages: 5, weightGrams: 1000000, productCount: 1 },
    warehouseOptions: [],
    definitions: defs,
  });
  assert.equal(result.hits.length, 1);
  assert.deepEqual(result.hits[0].productFieldRows, [
    { key: 'spec', label: '规格', valueText: '1.2d' },
    { key: 'color', label: '颜色', valueText: '本白' },
  ]);
  assert.deepEqual(result.hits[0].ownerFieldRows, [
    { key: 'owner_region', label: '区域', valueText: '华东' },
    { key: 'owner_tier', label: '货主等级', valueText: 'A类' },
  ]);
  assert.equal(result.hits[0].batchFieldRows, undefined, '标签命中卡不混批次字段');
  result.unresolved.forEach((row) => {
    assert.equal(row.batchFieldRows, undefined, '资料不足行不造批次字段');
    if (row.productFieldRows) assert.equal(row.productFieldRows.length > 0, true);
  });
  // 未提供定义：旧结果保持不变，无新增字段
  const plain = stockView.buildLabelResult({
    groups: stockView.buildGroups([aggRow()], [stockBucketRow()]),
    filter,
    knownRows: [stockBucketRow()],
    knownSummary: { pieces: 2, weightGrams: 600 },
    bucketSummary: { pieces: 2, weightGrams: 600, productCount: 1 },
    aggregateSummary: { packages: 5, weightGrams: 1000000, productCount: 1 },
    warehouseOptions: [],
  });
  assert.equal(plain.hits[0].productFieldRows, undefined);
  assert.equal(plain.hits[0].ownerFieldRows, undefined);
  assert.equal(plain.hits[0].batchFieldRows, undefined);
});

test('2a stock 页面：stockFieldTypes 值驱动；loadStockFieldDefs 经 helper 加载并回调 onStockFieldDefsReady；buildListPatch 使用 definitions', async () => {
  installPageWx();
  stubDefinitions(defsResponder(ALL_DEFS));
  const page = loadPage('pages/stock/index');
  const snapshot = {
    asOf: '2026-12-22T00:00:00.000Z',
    snapshotVersion: 'sha256:' + 'a'.repeat(64),
    complete: true,
    limits: { aggregateRows: 2000, bucketRows: 6000, labelRows: 2000 },
    aggregate: { items: [aggRow()], total: 1, summary: { packages: 5, weightGrams: 1000000, productCount: 1 } },
    buckets: { items: [stockBucketRow()], total: 1, summary: { pieces: 2, weightGrams: 600, productCount: 1 } },
    labelMatch: null,
  };
  assert.deepEqual(page.stockFieldTypes(snapshot), ['product', 'owner', 'batch']);
  const plainSnapshot = Object.assign({}, snapshot, {
    aggregate: { items: [Object.assign({}, aggRow(), { customFields: {}, customFieldsByObject: {} })], total: 1, summary: snapshot.aggregate.summary },
    buckets: { items: [], total: 0, summary: { pieces: 0, weightGrams: 0, productCount: 0 } },
  });
  assert.deepEqual(page.stockFieldTypes(plainSnapshot), [], '无值零类型/零请求');
  let ready = 0;
  page.gate = { isCurrent: () => true };
  page.onStockFieldDefsReady = () => {
    ready += 1;
  };
  page.loadStockFieldDefs(snapshot, 1);
  await flush();
  assert.equal(ready, 1);
  assert.equal(page._stockFieldDefs.product.length, 3);
  assert.equal(page._stockFieldDefs.owner.length, 2);
  assert.equal(page._stockFieldDefs.batch.length, 1);
  assert.deepEqual(definitionRequests.map((r) => r.objectType).sort(), ['batch', 'owner', 'product']);
  page.data.warehouseOptions = [];
  const patch = page.buildListPatch(snapshot);
  const group = patch.groups[0];
  assert.deepEqual(group.productFieldRows, [
    { key: 'spec', label: '规格', valueText: '1.2d' },
    { key: 'color', label: '颜色', valueText: '本白' },
  ]);
  assert.deepEqual(group.ownerFieldRows.length, 2);
  assert.equal(group.batchFieldRows, undefined);
  // 旧快照刷新无值：重置类型后不请求定义
  definitionRequests.length = 0;
  definitions.resetCustomFieldDefinitionCache();
  page.onStockFieldDefsReady = () => {
    ready += 1;
  };
  page.loadStockFieldDefs(plainSnapshot, 1);
  await flush();
  assert.equal(definitionRequests.length, 0);
  assert.equal(ready, 1, '无值不触发回调/不新增字段');
});

test('2a bucket 页面：loadBucketFieldRows 经定义 helper 加载后重建候选组字段；product order/batch/owner 均来自真实候选', async () => {
  installPageWx();
  stubDefinitions(defsResponder(BUCKET_DEFS));
  const presented = present.presentBucketOptions(
    { lines: [{ lineId: 'l1', measureMode: 'piece_weight', buckets: [candidate()] }] },
    'l1',
    null,
    null,
  );
  const page = loadPage('pages/bucket/index');
  page._bucketLine = presented;
  page._bucketFieldDefs = {};
  page._allGroups = bucketView.groupBuckets(presented, {});
  page._expanded = {};
  page.data.groups = [];
  page.data.searchKeyword = '';
  page.data.buckets = [];
  page.loadBucketFieldRows();
  await flush();
  assert.deepEqual(Array.from(new Set(definitionRequests.map((r) => r.objectType))).sort(), ['batch', 'owner', 'product']);
  assert.equal(page.data.groups.length, 1);
  const group = page.data.groups[0];
  assert.deepEqual(group.productFieldRows, [
    { key: 'color', label: '颜色', valueText: '本白' },
    { key: 'spec', label: '规格', valueText: '1.2d' },
  ]);
  assert.deepEqual(group.batchFieldRows, [{ key: 'dye', label: '批次染色', valueText: '候选1批次' }]);
  assert.deepEqual(group.ownerFieldRows, [{ key: 'owner_tier', label: '货主等级', valueText: 'A类' }]);
  assert.equal(page.data.buckets.length, 1);
  assert.equal(page.data.buckets[0].availablePieces, 5);
  assert.equal(page.data.buckets[0].selectable, true);
  assertNoMetadata(page.data.groups, 'bucket page groups');
});

test('2a catalog-panel：定义回调带 lookupSeq 会话序号；查询结果修改/清空后迟到定义不得复活或写入', async () => {
  installPageWx();
  const pendingProduct = deferred();
  const pendingOwner = deferred();
  stubDefinitions((params) =>
    params.objectType === 'product' ? pendingProduct.promise : pendingOwner.promise,
  );
  const lookup = {
    found: true,
    barcode: '0012AB',
    ownerCode: 'S0001',
    sourceSpec: null,
    weightGrams: null,
    mappingStatus: 'mapped',
    productName: '短纤',
    productModel: 'H815B1.7RE64',
    productCode: '002',
    productExternalCode: null,
    customFields: { color: '本白' },
    customFieldsByObject: { owner: { owner_tier: 'A类' } },
    customFieldOrderByObject: { product: ['color'] },
  };
  stubApi({ catalogLookup: async () => lookup });
  const page = makeCatalogPage();
  await page.lookup();
  await flush(5);
  assert.equal(page.data.result.mapped, true);
  page.barcodeChanged({ detail: '9999999999999' });
  assert.equal(page.data.result, null);
  pendingProduct.resolve({
    items: [fieldDef('product', 'color', '颜色')],
    total: 1,
    page: 1,
    pageSize: 200,
  });
  pendingOwner.resolve({
    items: [fieldDef('owner', 'owner_tier', '货主等级')],
    total: 1,
    page: 1,
    pageSize: 200,
  });
  await flush();
  assert.equal(page.data.result, null, '条码已修改：迟到定义不得写回/复活旧结果');
  // 新一轮查询成功并应用定义
  stubDefinitions(
    defsResponder({
      product: [fieldDef('product', 'color', '颜色', { sortOrder: 1 })],
      owner: [fieldDef('owner', 'owner_tier', '货主等级', { sortOrder: 1 })],
    }),
  );
  page.barcodeChanged({ detail: '0012AB' });
  await page.lookup();
  await flush();
  assert.deepEqual(page.data.result.productFieldRows, [{ key: 'color', label: '颜色', valueText: '本白' }]);
  assert.deepEqual(page.data.result.ownerFieldRows, [{ key: 'owner_tier', label: '货主等级', valueText: 'A类' }]);
});

test('2a stock-snapshot：validateSnapshot 保留行上新字段（customFields/customFieldsByObject/display）不剥离；旧快照无字段行为不变', () => {
  const stockSnapshot = require('../utils/stock-snapshot');
  const snapshot = {
    asOf: '2026-12-22T00:00:00.000Z',
    snapshotVersion: 'sha256:' + 'b'.repeat(64),
    complete: true,
    limits: { aggregateRows: 2000, bucketRows: 6000, labelRows: 2000 },
    aggregate: {
      complete: true,
      items: [aggRow()],
      total: 1,
      summary: { packages: 5, weightGrams: 1000000, productCount: 1 },
    },
    buckets: {
      complete: true,
      items: [stockBucketRow()],
      total: 1,
      summary: { pieces: 2, weightGrams: 600, productCount: 1 },
    },
    labelMatch: null,
  };
  const checked = stockSnapshot.validateSnapshot(snapshot);
  assert.equal(checked.ok, true);
  assert.deepEqual(checked.snapshot.aggregate.items[0].customFields, snapshot.aggregate.items[0].customFields);
  assert.deepEqual(checked.snapshot.aggregate.items[0].display, { viewFields: ['cf:spec', 'cf:secret', 'cf:uuid_only', 'cf:color'] });
  assert.deepEqual(checked.snapshot.aggregate.items[0].customFieldsByObject, { owner: { owner_tier: 'A类', owner_region: '华东', owner_hidden: 'x' } });
  assert.deepEqual(checked.snapshot.buckets.items[0].customFieldsByObject.batch, { dye: '不褪色', batch_hidden: 'x' });
  assert.deepEqual(checked.snapshot.buckets.items[0].display.viewFields, ['cf:spec', 'cf:secret', 'cf:uuid_only', 'cf:color']);
  const plain = JSON.parse(JSON.stringify(snapshot));
  delete plain.aggregate.items[0].customFields;
  delete plain.aggregate.items[0].customFieldsByObject;
  delete plain.aggregate.items[0].display;
  delete plain.buckets.items[0].customFields;
  delete plain.buckets.items[0].customFieldsByObject;
  delete plain.buckets.items[0].display;
  assert.equal(stockSnapshot.validateSnapshot(plain).ok, true, '旧/无字段响应仍可校验');
});

test('2a 静态补充：库存条码资料 sheet 复用 catalog 新映射字段；标签结果展示商品/货主字段；stock-subviews WXSS 作用域与 token 保持', () => {
  const stockWxml = read('pages/stock/index.wxml');
  const stockDetailWxml = read('pages/stock-detail/index.wxml');
  assert.ok(stockWxml.includes('catResult.productFieldRows'));
  assert.ok(stockWxml.includes('catResult.ownerFieldRows'));
  assert.ok(stockWxml.includes('item.productFieldRows'));
  assert.ok(stockWxml.includes('item.ownerFieldRows'));
  assert.equal(stockWxml.includes('batch.batchFieldRows'), false, '批次字段块随商品明细迁到独立原生页');
  assert.ok(stockDetailWxml.includes('batch.batchFieldRows'), '独立明细页保留批次字段块');
  assert.ok(stockDetailWxml.includes('detail.matchedFieldRows.length'), '独立明细页保留命中字段块');
  assert.equal(stockWxml.includes('loadBatch'), false);
  const stockWxss = read('pages/stock/index.wxss');
  const subAt = stockWxss.indexOf('库存子视图视觉');
  assert.ok(subAt > 0);
  const subSource = stockWxss.slice(subAt);
  assert.ok(subSource.includes('.stock-subviews .cf-block'));
  assert.equal(subSource.includes('.stock-list-v2 .cf-block'), false, '列表 cf 规则位于子视图 marker 之前');
  const listPart = stockWxss.slice(0, subAt);
  assert.ok(listPart.includes('.stock-list-v2 .cf-block'), '列表作用域覆盖默认列表商品卡');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(subSource), false);
  assert.equal(/\brgba?\s*\(/.test(subSource), false);
});

// ===== 静态约束 2a =====

test('2a 静态约束：新增 GET 只在 api.js/helper；页面不直接调用 field-context API；不改写请求；不绑定 fieldKey/不渲染 raw values', () => {
  for (const page of ['pages/detail/index.js', 'pages/outbound-detail/index.js', 'pages/inbound-detail/index.js']) {
    const js = read(page);
    assert.equal(js.includes('api.getOutboundFieldContext'), false, `${page} 必须经 helper 调用`);
    assert.equal(js.includes('api.getInboundFieldContext'), false, `${page} 必须经 helper 调用`);
    assert.ok(js.includes('loadDocumentFieldContext'), `${page} helper 接入`);
    assert.equal(js.includes('searchNotice'), false, `${page} 不展示 2b 搜索提示`);
  }
  for (const page of ['pages/docs/index.js', 'pages/stock/index.js', 'pages/outbound/index.js']) {
    const js = read(page);
    assert.equal(/api\.(save|create|update|delete|confirm|submit)/i.test(js), false, `${page} 不新增写方法`);
    assert.ok(js.includes('loadActiveDefinitions'), `${page} 经定义 helper 加载`);
  }
  const outboundWxml = read('pages/outbound/index.wxml');
  assert.ok(outboundWxml.includes('item.ownerCustomFieldRows'));
  assert.equal(outboundWxml.includes('{{row.fieldKey}}'), false);
  for (const wxml of ['pages/detail/index.wxml', 'pages/outbound-detail/index.wxml', 'pages/inbound-detail/index.wxml', 'pages/docs/index.wxml', 'pages/stock/index.wxml', 'pages/bucket/index.wxml', 'pages/catalog/index.wxml']) {
    const text = read(wxml);
    assert.equal(text.includes('{{row.fieldKey}}'), false, `${wxml} 不直接渲染 fieldKey`);
    assert.equal(text.includes('{{row.objectType}}'), false);
  }
  const helper = read('utils/field-context.js');
  assert.equal(/wx\.setStorage|console\.(log|warn|error)/.test(helper), false, 'field-context helper 不写 storage/不打印');
  assert.ok(helper.includes('skipRelogin: true'));
  assert.ok(helper.includes('skipAuthRedirect: true'));
  assert.ok(read('utils/catalog-panel.js').includes('buildOrderedFieldRows'), 'catalog 使用 order 例外');
  assert.ok(read('utils/catalog-panel.js').includes('customFieldOrderByObject.product'));
  assert.ok(read('utils/stock-view.js').includes('rawFieldKeysFromViewFields'));
  assert.ok(read('utils/bucket-view.js').includes('buildObjectFieldRows'));
});
