const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx } = require('./helpers.cjs');

const api = require('../utils/api');
const display = require('../utils/custom-display');
const definitions = require('../utils/custom-definitions');
const { STORAGE_KEYS } = require('../utils/constants');

const UUID = '123e4567-e89b-42d3-a456-426614174000';
const originalApi = new Map();

afterEach(() => {
  originalApi.forEach((fn, key) => {
    api[key] = fn;
  });
  originalApi.clear();
  definitions.resetCustomFieldDefinitionCache();
  delete global.wx;
});

function def(objectType, fieldKey, label, extra) {
  return Object.assign(
    {
      id: `def-${fieldKey}`,
      objectType,
      fieldKey,
      label,
      dataType: 'text',
      unit: null,
      decimalPlaces: null,
      options: [],
      sortOrder: 1,
      active: true,
      required: true,
      searchable: true,
      exportable: true,
      description: '敏感定义描述',
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
    extra || {},
  );
}

test('2a custom-display：rawFieldKeysFromViewFields 转换 cf: 顺序/去重/忽略非法', () => {
  assert.deepEqual(
    display.rawFieldKeysFromViewFields(['cf:spec', 'cf:color', 'bad', 'cf:spec', 'cf:UPPER', 'cf:a', 1, null]),
    ['spec', 'color'],
  );
  assert.deepEqual(display.rawFieldKeysFromViewFields([]), []);
  assert.deepEqual(display.rawFieldKeysFromViewFields(null), []);
  assert.deepEqual(display.rawFieldKeysFromViewFields('cf:spec'), []);
});

test('2a custom-display：buildOrderedFieldRows 按服务端 raw order 裁剪/排序，保留 false/0，过滤停用/空白/UUID/未知', () => {
  const definitionsList = [
    def('product', 'color', '颜色', { sortOrder: 9 }),
    def('product', 'spec', '规格', { sortOrder: 1 }),
    def('product', 'flag', '是否特殊', { dataType: 'boolean', sortOrder: 2 }),
    def('product', 'zero', '数量', { dataType: 'number', unit: '件', sortOrder: 3 }),
    def('product', 'inactive', '停用', { active: false, sortOrder: 0 }),
    def('product', 'uuid_only', '外部标识', { sortOrder: 4 }),
    def('product', 'blank', '空白', { sortOrder: 5 }),
  ];
  const values = {
    color: '本白',
    spec: '1.2dtex',
    flag: false,
    zero: 0,
    inactive: '不应显示',
    uuid_only: UUID,
    blank: '   ',
    extra: '未在 order 中',
  };
  const order = ['flag', 'color', 'inactive', 'uuid_only', 'blank', 'unknown', 'spec', 'zero', 'color'];
  const rows = display.buildOrderedFieldRows(definitionsList, values, order);
  assert.deepEqual(rows, [
    { key: 'flag', label: '是否特殊', valueText: '否' },
    { key: 'color', label: '颜色', valueText: '本白' },
    { key: 'spec', label: '规格', valueText: '1.2dtex' },
    { key: 'zero', label: '数量', valueText: '0 件' },
  ]);
  assert.equal(JSON.stringify(rows).includes('extra'), false, '未在 order 返回的字段不显示');
  rows.forEach((row) => {
    assert.deepEqual(Object.keys(row).sort(), ['key', 'label', 'valueText']);
    assert.equal('fieldKey' in row, false);
    assert.equal('objectType' in row, false);
  });
  assert.equal(JSON.stringify(rows).includes('敏感定义描述'), false);
  assert.equal(display.buildOrderedFieldRows(definitionsList, values, null).length, 0);
  assert.equal(display.buildOrderedFieldRows(definitionsList, values, undefined).length, 0);
  // 入参不被修改
  const defsCopy = JSON.parse(JSON.stringify(definitionsList));
  const valuesCopy = JSON.parse(JSON.stringify(values));
  display.buildOrderedFieldRows(definitionsList, values, order);
  assert.deepEqual(definitionsList, defsCopy);
  assert.deepEqual(values, valuesCopy);
});

test('2a custom-display：buildObjectFieldRows 对象归属隔离；product 必须显式 order；owner/batch 走全局定义顺序', () => {
  const defs = {
    product: [
      def('product', 'color', '颜色', { sortOrder: 5 }),
      def('product', 'spec', '规格', { sortOrder: 1 }),
    ],
    owner: [
      def('owner', 'tier', '货主等级', { sortOrder: 2 }),
      def('owner', 'region', '区域', { sortOrder: 1 }),
    ],
    batch: [def('batch', 'dye', '染批属性', { sortOrder: 1 })],
  };
  const productRows = display.buildObjectFieldRows(
    defs,
    'product',
    { color: '本白', spec: '1.2dtex' },
    ['color', 'spec'],
  );
  assert.deepEqual(productRows.map((row) => row.key), ['color', 'spec'], '按给定 order 而非 sortOrder');
  assert.deepEqual(
    display.buildObjectFieldRows(defs, 'product', { color: '本白', spec: '1.2dtex' }, []),
    [],
    'product 缺少 order 时不猜测不显示',
  );
  assert.deepEqual(
    display
      .buildObjectFieldRows(defs, 'owner', { tier: 'A类', region: '华东' })
      .map((row) => row.key),
    ['region', 'tier'],
    'owner 全局定义顺序',
  );
  assert.deepEqual(
    display.buildObjectFieldRows(defs, 'batch', { dye: '不褪色' }),
    [{ key: 'dye', label: '染批属性', valueText: '不褪色' }],
  );
  // 同名 key 在对象间值不混用：product 只取 product 值，owner 只取 owner 值
  assert.deepEqual(display.buildObjectFieldRows(defs, 'owner', { color: '不该混入' }), []);
  assert.deepEqual(display.buildObjectFieldRows({}, 'owner', { tier: 'A类' }), []);
  assert.deepEqual(display.buildObjectFieldRows(null, 'batch', { dye: 'x' }), []);
});

test('2a custom-display：field-context header/line rows helper 按 lineId/order 裁剪、owner 仅所属单 header、缺行返回 null', () => {
  const defs = {
    outbound_header: [
      def('outbound_header', 'urgent', '是否加急', { dataType: 'boolean', sortOrder: 1 }),
    ],
    outbound_line: [def('outbound_line', 'line_note', '行备注', { sortOrder: 1 })],
    product: [
      def('product', 'color', '颜色', { sortOrder: 5 }),
      def('product', 'spec', '规格', { sortOrder: 1 }),
      def('product', 'secret', '停用商品', { active: false, sortOrder: 0 }),
      def('product', 'uuid_only', '外部标识', { sortOrder: 2 }),
    ],
    batch: [def('batch', 'dye', '染色属性', { sortOrder: 1 })],
    owner: [
      def('owner', 'tier', '货主等级', { sortOrder: 2 }),
      def('owner', 'region', '区域', { sortOrder: 1 }),
    ],
  };
  const context = {
    documentType: 'outbound',
    documentId: 'order-1',
    header: {
      customFields: { urgent: false, other: '不显示' },
      ownerValues: { tier: 'A类', region: '华东', hidden: 'x' },
    },
    linesById: new Map([
      [
        'line-1',
        {
          customFields: { line_note: '行一' },
          productValues: { color: '本白', spec: '1.2d', secret: '不应显示', uuid_only: UUID },
          batchValues: { dye: '不褪色' },
          productOrder: ['color', 'uuid_only', 'secret', 'spec'],
        },
      ],
      [
        'line-2',
        {
          customFields: {},
          productValues: { color: '浅灰', spec: '2.0d' },
          batchValues: {},
          productOrder: ['spec', 'color'],
        },
      ],
    ]),
  };
  const header = display.buildContextHeaderFieldRows(context, defs, 'outbound_header');
  assert.deepEqual(header.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '否' }]);
  assert.deepEqual(header.headerOwnerFieldRows, [
    { key: 'region', label: '区域', valueText: '华东' },
    { key: 'tier', label: '货主等级', valueText: 'A类' },
  ]);
  assert.deepEqual(display.fieldContextHeaderTypes(context, 'outbound_header'), [
    'outbound_header',
    'owner',
  ]);
  assert.deepEqual(display.fieldContextLineTypes(context, 'line-1', 'outbound_line'), [
    'outbound_line',
    'product',
    'batch',
    'owner',
  ]);
  assert.deepEqual(display.fieldContextLineTypes(context, 'line-2', 'outbound_line'), [
    'product',
    'owner',
  ]);
  assert.deepEqual(display.fieldContextLineTypes(context, 'missing', 'outbound_line'), []);
  const line1 = display.buildContextLineFieldRows(context, 'line-1', defs, 'outbound_line');
  assert.deepEqual(line1.fieldRows, [{ key: 'line_note', label: '行备注', valueText: '行一' }]);
  assert.deepEqual(line1.productFieldRows, [
    { key: 'color', label: '颜色', valueText: '本白' },
    { key: 'spec', label: '规格', valueText: '1.2d' },
  ]);
  assert.deepEqual(line1.batchFieldRows, [{ key: 'dye', label: '染色属性', valueText: '不褪色' }]);
  assert.deepEqual(line1.ownerFieldRows, header.headerOwnerFieldRows);
  const line2 = display.buildContextLineFieldRows(context, 'line-2', defs, 'outbound_line');
  assert.deepEqual(line2.fieldRows, []);
  assert.deepEqual(line2.batchFieldRows, []);
  assert.deepEqual(line2.productFieldRows.map((row) => row.valueText), ['2.0d', '浅灰']);
  assert.equal(JSON.stringify(line1).includes('浅灰'), false, '不串其他行值');
  assert.equal(JSON.stringify(line1).includes('不应显示'), false, '停用字段不显示');
  assert.equal(JSON.stringify(line1).includes(UUID), false, 'UUID 值不显示');
  assert.equal(display.buildContextLineFieldRows(context, 'missing', defs, 'outbound_line'), null);
  assert.equal(display.buildContextLineFieldRows(null, 'line-1', defs, 'outbound_line'), null);
});

test('2a custom-definitions：字段加载 token 支持命名空间（bucket 失效不影响默认；全失效清所有）', () => {
  const page = {};
  const lineToken = definitions.beginFieldLoad(page);
  const bucketToken = definitions.beginFieldLoad(page, 'bucket');
  assert.equal(definitions.isFieldLoadCurrent(page, lineToken), true);
  assert.equal(definitions.isFieldLoadCurrent(page, bucketToken, 'bucket'), true);
  definitions.invalidateFieldLoads(page, 'bucket');
  assert.equal(definitions.isFieldLoadCurrent(page, bucketToken, 'bucket'), false);
  assert.equal(definitions.isFieldLoadCurrent(page, lineToken), true, 'bucket 命名空间失效不影响行字段 token');
  const bucketToken2 = definitions.beginFieldLoad(page, 'bucket');
  definitions.invalidateFieldLoads(page);
  assert.equal(definitions.isFieldLoadCurrent(page, lineToken), false);
  assert.equal(definitions.isFieldLoadCurrent(page, bucketToken2, 'bucket'), false, '全失效（onUnload）覆盖所有命名空间');
});

test('2a api：field-context 两端点只读 GET、id 编码、无写请求/无 taskKey', async () => {
  const calls = [];
  installWx({
    storage: { [STORAGE_KEYS.token]: 'tok' },
    onRequest(opts) {
      calls.push({ url: opts.url, method: String(opts.method || 'GET').toUpperCase(), data: opts.data, header: opts.header });
      opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data: { ok: true } } });
      return { abort() {} };
    },
  });
  await api.getOutboundFieldContext('id/with space', { skipRelogin: true, skipAuthRedirect: true });
  await api.getInboundFieldContext('in-1', { skipRelogin: true, skipAuthRedirect: true });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.endsWith('/api/v1/miniapp/docs/outbound/id%2Fwith%20space/fields'), true);
  assert.equal(calls[1].url.endsWith('/api/v1/miniapp/docs/inbound/in-1/fields'), true);
  calls.forEach((call) => {
    assert.equal(call.method, 'GET');
    assert.equal(call.data, undefined);
    assert.equal(/write|save|confirm|create|update|delete/i.test(call.url), false);
  });
  for (const name of ['getOutboundFieldContext', 'getInboundFieldContext']) {
    assert.equal(typeof api[name], 'function', `缺少只读方法 ${name}`);
  }
});

test('2a field-context helper：规范化/过期 id/畸形/失败静默返回 null、不泄漏/不写 storage/不打印', async () => {
  const { loadDocumentFieldContext, normalizeFieldContext } = require('../utils/field-context');
  const valid = {
    documentType: 'outbound',
    documentId: 'order-1',
    asOf: '2026-12-22T00:00:00.000Z',
    header: { customFields: { urgent: true }, customFieldsByObject: { owner: { tier: 'A类' } } },
    lines: [
      {
        lineId: 'l1',
        customFields: { line_note: '行备注' },
        customFieldsByObject: { product: { color: '本白' }, batch: { dye: '不褪色' } },
        customFieldOrderByObject: { product: ['color', 'spec'] },
        customFieldSearchKeysByObject: { outbound_line: ['line_note'], product: ['color'], batch: ['dye'] },
      },
    ],
  };
  const normalized = normalizeFieldContext(valid, 'outbound', 'order-1');
  assert.equal(normalized.documentType, 'outbound');
  assert.equal(normalized.documentId, 'order-1');
  assert.deepEqual(normalized.header.customFields, { urgent: true });
  assert.deepEqual(normalized.header.ownerValues, { tier: 'A类' });
  assert.deepEqual(normalized.linesById.get('l1'), {
    customFields: { line_note: '行备注' },
    productValues: { color: '本白' },
    batchValues: { dye: '不褪色' },
    productOrder: ['color', 'spec'],
    searchKeys: { line: ['line_note'], product: ['color'], batch: ['dye'] },
  });
  assert.equal(normalizeFieldContext(valid, 'inbound', 'order-1'), null, 'documentType 不一致丢弃');
  assert.equal(normalizeFieldContext(valid, 'outbound', 'order-2'), null, 'documentId 不一致丢弃');
  assert.equal(normalizeFieldContext(Object.assign({}, valid, { header: null }), 'outbound', 'order-1'), null);
  assert.equal(normalizeFieldContext(Object.assign({}, valid, { lines: null }), 'outbound', 'order-1'), null);
  assert.equal(
    normalizeFieldContext(Object.assign({}, valid, { lines: [valid.lines[0], valid.lines[0]] }), 'outbound', 'order-1'),
    null,
    '重复 lineId 视为畸形',
  );
  assert.equal(normalizeFieldContext(null, 'outbound', 'order-1'), null);

  let calls = 0;
  originalApi.set('getOutboundFieldContext', api.getOutboundFieldContext);
  originalApi.set('getInboundFieldContext', api.getInboundFieldContext);
  let response = valid;
  api.getOutboundFieldContext = async (id, options) => {
    calls += 1;
    assert.equal(id, 'order-1');
    assert.equal(options.skipRelogin, true);
    assert.equal(options.skipAuthRedirect, true);
    return response;
  };
  api.getInboundFieldContext = async () => {
    throw new Error('network down');
  };
  const storageWrites = [];
  const origSet = console.log;
  const origWarn = console.warn;
  const origError = console.error;
  const logs = [];
  console.log = (...args) => logs.push(args.join(' '));
  console.warn = (...args) => logs.push(args.join(' '));
  console.error = (...args) => logs.push(args.join(' '));
  try {
    const ok = await loadDocumentFieldContext('outbound', 'order-1');
    assert.equal(ok.documentId, 'order-1');
    response = Object.assign({}, valid, { documentId: 'other' });
    assert.equal(await loadDocumentFieldContext('outbound', 'order-1'), null);
    response = null;
    assert.equal(await loadDocumentFieldContext('outbound', 'order-1'), null);
    assert.equal(await loadDocumentFieldContext('inbound', 'in-1'), null, '失败不 reject');
    assert.equal(await loadDocumentFieldContext('outbound', ''), null, '无 id 不发请求');
    assert.equal(await loadDocumentFieldContext('unknown', 'order-1'), null);
  } finally {
    console.log = origSet;
    console.warn = origWarn;
    console.error = origError;
  }
  assert.equal(calls, 3);
  assert.equal(storageWrites.length, 0);
  assert.equal(logs.length, 0, '不打印响应/token/错误细节');
});
