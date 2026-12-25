const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { installWx } = require('./helpers.cjs');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
const api = require('../utils/api');
const display = require('../utils/custom-display');
const localSearch = require('../utils/local-search');
const definitions = require('../utils/custom-definitions');
const stockView = require('../utils/stock-view');
const stockSnapshot = require('../utils/stock-snapshot');
const { STORAGE_KEYS } = require('../utils/constants');
const contextSync = require('../utils/context-sync');

const NOTICE = '部分自定义字段尚未完成索引，暂未参与搜索';
const UUID = '123e4567-e89b-42d3-a456-426614174000';
const apiOriginals = new Map();
let contextSyncOriginal = null;
const definitionRequests = [];
let definitionResponder = null;
let defSeq = 0;

afterEach(() => {
  apiOriginals.forEach((fn, key) => {
    api[key] = fn;
  });
  apiOriginals.clear();
  if (contextSyncOriginal) {
    contextSync.bindContextFromList = contextSyncOriginal;
    contextSyncOriginal = null;
  }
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

function stubBindContext() {
  if (!contextSyncOriginal) contextSyncOriginal = contextSync.bindContextFromList;
  contextSync.bindContextFromList = async (orderId, initialList) => ({
    list: initialList,
    frozen: null,
    noActiveTrip: false,
    contextMissing: false,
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
  for (const name of ['stopPullDownRefresh', 'pageScrollTo', 'navigateTo', 'redirectTo', 'navigateBack', 'switchTab', 'reLaunch', 'showToast']) {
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

// ===== helpers：matched rows / searchNotice =====

test('2b normalizeMatchedFieldRows：只保留 label+valueText 最小行，忽略 objectType/fieldKey/raw state，空/重复处理', () => {
  const rows = display.normalizeMatchedFieldRows([
    { objectType: 'outbound_header', fieldKey: 'urgent', label: '是否加急', valueText: '是', state: 'succeeded', reason: 'raw' },
    { objectType: 'owner', fieldKey: 'tier', label: '货主等级', valueText: 'A类' },
    { label: '是否加急', valueText: '是' },
    { label: '  ', valueText: 'x' },
    { label: '空值', valueText: '  ' },
    { label: '零值', valueText: '0' },
    null,
    'bad',
  ]);
  assert.deepEqual(rows, [
    { key: 'm-0', label: '是否加急', valueText: '是' },
    { key: 'm-1', label: '货主等级', valueText: 'A类' },
    { key: 'm-2', label: '零值', valueText: '0' },
  ]);
  const text = JSON.stringify(rows);
  for (const forbidden of ['objectType', 'fieldKey', 'urgent', 'outbound_header', 'succeeded', 'reason', 'state']) {
    assert.equal(text.includes(forbidden), false, `不得泄露 ${forbidden}`);
  }
  assert.deepEqual(display.normalizeMatchedFieldRows(null), []);
  assert.deepEqual(display.normalizeMatchedFieldRows('x'), []);
});

test('2b normalizeSearchNotice：仅固定 message，不保留 code/unindexedFields/state', () => {
  assert.equal(
    display.normalizeSearchNotice({
      code: 'CUSTOM_FIELD_INDEX_INCOMPLETE',
      message: NOTICE,
      unindexedFields: [{ objectType: 'product', label: '隐藏未回填字段', state: 'failed' }],
    }),
    NOTICE,
  );
  assert.equal(display.normalizeSearchNotice(null), '');
  assert.equal(display.normalizeSearchNotice({}), '');
  assert.equal(display.normalizeSearchNotice({ message: '   ' }), '');
  assert.equal(display.normalizeSearchNotice('bad'), '');
});

// ===== local typed search matcher =====

test('2b local-search：typed 匹配与后端同口径（文本小写包含/数字精确/日期日历/布尔真值），不拿展示格式化值替代', () => {
  const dText = { dataType: 'text' };
  const dSelect = { dataType: 'select' };
  const dNumber = { dataType: 'number' };
  const dDate = { dataType: 'date' };
  const dBool = { dataType: 'boolean' };
  assert.equal(localSearch.matchLocalFieldValue(dText, '本白 ABC', ' abc '), true);
  assert.equal(localSearch.matchLocalFieldValue(dSelect, '优等品', '优等'), true);
  assert.equal(localSearch.matchLocalFieldValue(dText, '100%_A!B', '%_a!'), true);
  assert.equal(localSearch.matchLocalFieldValue(dText, '本白', '白本'), false);
  assert.equal(localSearch.matchLocalFieldValue(dText, '100%A', '100%_'), false);
  assert.equal(localSearch.matchLocalFieldValue(dText, '', 'x'), false);
  assert.equal(localSearch.matchLocalFieldValue(dText, '   ', 'x'), false);
  // number：12.50 与 12.5 数值等价；整段数字必须合法；布尔 raw 不按 1/0 当数字
  assert.equal(localSearch.matchLocalFieldValue(dNumber, '12.50', '12.5'), true);
  assert.equal(localSearch.matchLocalFieldValue(dNumber, 12.5, '12.50'), true);
  assert.equal(localSearch.matchLocalFieldValue(dNumber, 0, '0'), true);
  assert.equal(localSearch.matchLocalFieldValue(dNumber, '12.5', '12.5 kg'), false);
  assert.equal(localSearch.matchLocalFieldValue(dNumber, '12.5', '12'), false);
  assert.equal(localSearch.matchLocalFieldValue(dNumber, true, '1'), false);
  assert.equal(localSearch.matchLocalFieldValue(dNumber, 'abc', '1'), false);
  // date：合法公历 YYYY-MM-DD；ISO datetime 按前 10 位；非法日期不匹配
  assert.equal(localSearch.matchLocalFieldValue(dDate, '2026-12-22', '2026-12-22'), true);
  assert.equal(localSearch.matchLocalFieldValue(dDate, '2026-12-22T08:00:00.000Z', '2026-12-22'), true);
  assert.equal(localSearch.matchLocalFieldValue(dDate, '2026-12-22', '2026-02-30'), false);
  assert.equal(localSearch.matchLocalFieldValue(dDate, '2024-02-29', '2024-02-29'), true);
  assert.equal(localSearch.matchLocalFieldValue(dDate, '2025-02-29', '2025-02-29'), false);
  assert.equal(localSearch.matchLocalFieldValue(dDate, '2026-12-22', '2026-12'), false);
  // boolean：true/1/是 与 false/0/否；raw false 有效
  for (const needle of ['true', '1', '是']) assert.equal(localSearch.matchLocalFieldValue(dBool, true, needle), true);
  for (const needle of ['false', '0', '否']) assert.equal(localSearch.matchLocalFieldValue(dBool, false, needle), true);
  assert.equal(localSearch.matchLocalFieldValue(dBool, true, '否'), false);
  assert.equal(localSearch.matchLocalFieldValue(dBool, false, '是'), false);
  assert.equal(localSearch.matchLocalFieldValue(dBool, 'true', '是'), true);
  assert.equal(localSearch.matchLocalFieldValue(dBool, 'false', '否'), true);
  assert.equal(localSearch.matchLocalFieldValue(dBool, 'other', '真'), false);
  assert.equal(localSearch.matchLocalFieldValue({ dataType: 'unknown' }, 'x', 'x'), false);
  assert.equal(localSearch.matchLocalFieldValue(dText, 'abc', ''), false);
  assert.equal(localSearch.matchLocalFieldValue(null, 'abc', 'a'), false);
});

test('2b local-search：对象级白名单/同名 key 隔离/owner header 不参与/缺 keys 或定义回退 false', () => {
  const defs = {
    outbound_line: [
      fieldDef('outbound_line', 'same', '行同名字段', { dataType: 'text' }),
      fieldDef('outbound_line', 'off', '停用字段', { dataType: 'text', active: false }),
    ],
    product: [
      fieldDef('product', 'same', '商品同名字段', { dataType: 'text' }),
      fieldDef('product', 'color', '颜色', { dataType: 'text' }),
    ],
    batch: [fieldDef('batch', 'dye', '染色属性', { dataType: 'text' })],
    owner: [fieldDef('owner', 'owner_tier', '货主等级', { dataType: 'text' })],
  };
  assert.equal(localSearch.matchesLocalObjectSearch(defs, 'outbound_line', { same: '行内值' }, ['same'], '行内'), true);
  assert.equal(localSearch.matchesLocalObjectSearch(defs, 'product', { color: '本白' }, ['color'], '本白'), true);
  assert.equal(localSearch.matchesLocalObjectSearch(defs, 'product', { color: '本白' }, ['same'], '本白'), false, 'product 只看 product keys');
  assert.equal(localSearch.matchesLocalObjectSearch(defs, 'outbound_line', { off: '停用值' }, ['off'], '停用'), false, '停用定义不匹配');
  assert.equal(localSearch.matchesLocalObjectSearch(defs, 'outbound_line', { color: '本白' }, ['color'], '本白'), false, '无定义 key 不匹配');
  assert.equal(localSearch.matchesLocalObjectSearch(defs, 'outbound_line', { same: '行内值' }, [], '行内'), false);
  assert.equal(localSearch.matchesLocalObjectSearch(defs, 'batch', { dye: '不褪色' }, ['dye'], '不褪'), true);

  const context = {
    documentType: 'outbound',
    documentId: 'order-1',
    header: { customFields: { urgent: '加急' }, ownerValues: { owner_tier: '甲类' } },
    linesById: new Map([
      [
        'line-1',
        {
          customFields: { same: '行内值', off: '停用值' },
          productValues: { same: '商品值', color: '本白' },
          batchValues: { dye: '不褪色' },
          productOrder: ['color', 'same'],
          searchKeys: { line: ['same', 'off'], product: ['same', 'color'], batch: ['dye'] },
        },
      ],
      [
        'line-2',
        {
          customFields: { same: '第二行行内' },
          productValues: { same: '第二行商品' },
          batchValues: { dye: '第二行批次' },
          productOrder: [],
          searchKeys: { line: [], product: [], batch: [] },
        },
      ],
    ]),
  };
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '行内'), true);
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '商品值'), true);
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '不褪'), true);
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '甲类'), false, 'owner 不参与行搜索');
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '加急'), false, 'header 不参与行搜索');
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '停用值'), false, '停用定义不命中');
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-2', 'outbound_line', defs, '第二行'), false, '无 whitelist keys 不命中');
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'missing', 'outbound_line', defs, '行内'), false);
  // 同名 key 不同对象隔离：line-1 own 的 same 是「行内值」，product 的 same 是「商品值」，各自只按自己 keys+值匹配
  context.linesById.get('line-1').searchKeys = { line: ['same'], product: [], batch: [] };
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '商品值'), false);
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '行内值'), true);
  context.linesById.get('line-1').searchKeys = { line: [], product: ['same'], batch: [] };
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '行内值'), false);
  assert.equal(localSearch.matchesContextLineLocalSearch(context, 'line-1', 'outbound_line', defs, '商品值'), true);

  const inbound = require('../utils/field-context').normalizeFieldContext(
    {
      documentType: 'inbound',
      documentId: 'receipt-1',
      asOf: '2026-12-22T00:00:00.000Z',
      header: { customFields: {}, customFieldsByObject: {} },
      lines: [
        {
          lineId: 'il1',
          customFields: { same: '入库行进' },
          customFieldsByObject: { product: {}, batch: {} },
          customFieldOrderByObject: { product: [] },
          customFieldSearchKeysByObject: { inbound_line: ['same'], product: [], batch: [] },
        },
      ],
    },
    'inbound',
    'receipt-1',
  );
  assert.deepEqual(inbound.linesById.get('il1').searchKeys, { line: ['same'], product: [], batch: [] });
});

test('2b local-search：bucket 候选 product/actual batch 分离按对象 keys，owner 不参与，缺 keys 回退 false', () => {
  const defs = {
    product: [
      fieldDef('product', 'color', '颜色', { dataType: 'text' }),
      fieldDef('product', 'same', '商品同名', { dataType: 'text' }),
    ],
    batch: [
      fieldDef('batch', 'dye', '染色属性', { dataType: 'text' }),
      fieldDef('batch', 'same', '批次同名', { dataType: 'text' }),
    ],
    owner: [fieldDef('owner', 'owner_tier', '货主等级', { dataType: 'text' })],
  };
  const candidate = {
    customFieldsByObject: {
      product: { color: '候选色', same: '商品值' },
      batch: { dye: '实际批一', same: '批次值' },
      owner: { owner_tier: '甲类' },
    },
    customFieldSearchKeysByObject: { product: ['color', 'same'], batch: ['dye', 'same'] },
  };
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(candidate, defs, '候选色'), true);
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(candidate, defs, '实际批一'), true);
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(candidate, defs, '商品值'), true);
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(candidate, defs, '批次值'), true);
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(candidate, defs, '甲类'), false, 'owner 不参与候选过滤');
  // 同名 key 隔离：product keys 只有 color；batch keys 只有 dye
  const isolated = {
    customFieldsByObject: {
      product: { color: '候选色', dye: '商品对象里的 dye 值' },
      batch: { color: '批次对象里的 color 值', dye: '实际批二' },
    },
    customFieldSearchKeysByObject: { product: ['color'], batch: ['dye'] },
  };
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(isolated, defs, '商品对象里的'), false);
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(isolated, defs, '批次对象里的'), false);
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(isolated, defs, '候选色'), true);
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(isolated, defs, '实际批二'), true);
  assert.equal(
    localSearch.matchesBucketCandidateLocalSearch(
      { customFieldsByObject: { product: { color: '候选色' } } },
      defs,
      '候选色',
    ),
    false,
    '缺 searchKeys 回退固定搜索',
  );
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(candidate, {}, '候选色'), false);
  assert.equal(localSearch.matchesBucketCandidateLocalSearch(null, defs, '候选色'), false);
});

// ===== docs 页面 =====

function docsLine(overrides) {
  return Object.assign(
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
      customFields: {},
      customFieldsByObject: {},
      customFieldOrderByObject: { product: [] },
      matchedFields: [],
    },
    overrides || {},
  );
}

function docsOutboundItem(overrides) {
  return Object.assign(
    {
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
      customFields: {},
      customFieldsByObject: {},
      matchedHeaderFields: [],
      matchedLines: [],
    },
    overrides || {},
  );
}

test('2b docs：matchedHeaderFields/matchedFields 显示 label+valueText 最小行；notice 显示/清理/无结果保留；表头-only 不造行', async () => {
  const env = installPageWx();
  const headerHit = [
    { objectType: 'outbound_header', fieldKey: 'urgent', label: '是否加急', valueText: '是', state: 'succeeded' },
    { objectType: 'owner', fieldKey: 'owner_tier', label: '货主等级', valueText: 'A类' },
  ];
  const lineHit = [
    { objectType: 'outbound_line', fieldKey: 'line_note', label: '行备注', valueText: '加急说明' },
    { objectType: 'product', fieldKey: 'color', label: '颜色', valueText: '本白' },
  ];
  let mode = 'full';
  const notice = {
    code: 'CUSTOM_FIELD_INDEX_INCOMPLETE',
    message: NOTICE,
    unindexedFields: [{ objectType: 'product', label: '隐藏未回填字段', state: 'failed' }],
  };
  stubApi({
    listDocOrders: async (params) => {
      if (mode === 'empty') {
        return { items: [], total: 0, page: 1, pageSize: 10, facets: { owners: [], warehouses: [], statuses: [] }, searchNotice: notice };
      }
      if (mode === 'headerOnly') {
        return {
          items: [docsOutboundItem({ matchedHeaderFields: headerHit, matchedLines: [] })],
          total: 1,
          page: 1,
          pageSize: 10,
          facets: { owners: [], warehouses: [], statuses: [] },
          searchNotice: notice,
        };
      }
      if (mode === 'plain') {
        return {
          items: [docsOutboundItem({ matchedHeaderFields: [], matchedLines: [docsLine({ matchedFields: [] })] })],
          total: 1,
          page: 1,
          pageSize: 10,
          facets: { owners: [], warehouses: [], statuses: [] },
        };
      }
      return {
        items: [docsOutboundItem({ matchedHeaderFields: headerHit, matchedLines: [docsLine({ matchedFields: lineHit })] })],
        total: 1,
        page: 1,
        pageSize: 10,
        facets: { owners: [], warehouses: [], statuses: [] },
        searchNotice: notice,
      };
    },
  });
  const page = loadPage('pages/docs/index');
  page.data.searchText = '加急';
  page.onShow();
  await flush();
  assert.equal(page.data.searchNotice, NOTICE);
  assert.equal(page.data.cards.length, 1);
  const card = page.data.cards[0];
  assert.deepEqual(card.matchedHeaderRows, [
    { key: 'm-0', label: '是否加急', valueText: '是' },
    { key: 'm-1', label: '货主等级', valueText: 'A类' },
  ]);
  assert.equal(card.matches.length, 1);
  assert.deepEqual(card.matches[0].matchedFieldRows, [
    { key: 'm-0', label: '行备注', valueText: '加急说明' },
    { key: 'm-1', label: '颜色', valueText: '本白' },
  ]);
  const cardText = JSON.stringify(page.data.cards);
  for (const forbidden of ['fieldKey', 'objectType', 'outbound_header', 'outbound_line', 'succeeded', 'line_note', 'unindexedFields', '隐藏未回填字段', 'failed', 'code']) {
    assert.equal(cardText.includes(forbidden), false, `cards 不得含 ${forbidden}`);
  }
  assert.equal(JSON.stringify(page.data).includes('隐藏未回填字段'), false, 'notice 不泄 unindexedFields');
  assert.equal(JSON.stringify(page.data).includes('"unindexedFields"'), false);

  // 表头-only：有 matchedHeaderFields，无 matchedLines → 不造命中行
  mode = 'headerOnly';
  page.searchChanged({ detail: '加急' });
  page.searchNow();
  await flush();
  assert.equal(page.data.cards.length, 1);
  assert.deepEqual(page.data.cards[0].matchedHeaderRows.length, 2);
  assert.deepEqual(page.data.cards[0].matches, [], '表头-only 命中不造行');
  assert.equal(page.data.searchNotice, NOTICE);
  assert.equal(env.calls.filter((c) => c.kind === 'toast').length, 0, 'notice 不弹 toast');

  // 无结果仍保留 notice
  mode = 'empty';
  page.searchChanged({ detail: '没有这个' });
  page.searchNow();
  await flush();
  assert.equal(page.data.cards.length, 0);
  assert.equal(page.data.itemCount, 0);
  assert.equal(page.data.searchNotice, NOTICE, '无结果仍显示 searchNotice');
  assert.equal(page.data.error, '');
  assert.equal(env.calls.filter((c) => c.kind === 'toast').length, 0);

  // 下一次结果无 notice/无命中：不能残留旧查询的 notice/命中
  mode = 'plain';
  page.searchChanged({ detail: '回到全部' });
  page.searchNow();
  await flush();
  assert.equal(page.data.searchNotice, '');
  assert.equal(page.data.cards[0].matchedHeaderRows, undefined);
  assert.equal(page.data.cards[0].matches[0].matchedFieldRows, undefined);

  // WXML 位置/结构：notice 在搜索与已应用条件之后、结果计数之前；不渲染 raw unindexedFields；无固定新增文案要求的字段仅绑定
  const wxml = read('pages/docs/index.wxml');
  assert.ok(wxml.indexOf('doc-chips') < wxml.indexOf('wx:if="{{searchNotice}}"'));
  assert.ok(wxml.indexOf('wx:if="{{searchNotice}}"') < wxml.indexOf('doc-result-line'));
  assert.ok(wxml.indexOf('wx:if="{{searchNotice}}"') < wxml.indexOf('wx:elif="{{!loading && itemCount === 0}}"'), 'notice 在空态分支之前，无结果仍显示');
  assert.ok(wxml.includes('{{searchNotice}}'));
  assert.equal(wxml.includes('unindexedFields'), false);
  assert.equal((wxml.match(/matchedHeaderRows/g) || []).length >= 2, true);
  assert.equal((wxml.match(/matchedFieldRows/g) || []).length >= 2, true);
  assert.equal(wxml.includes('{{row.fieldKey}}'), false);
  assert.equal(wxml.includes('{{row.objectType}}'), false);
});

test('2b docs：入库也消费 matchedHeaderFields/matchedFields 并只显示 label+valueText，notice 独立当前结果', async () => {
  installPageWx();
  const notice = { code: 'CUSTOM_FIELD_INDEX_INCOMPLETE', message: NOTICE, unindexedFields: [{ label: '隐藏入库字段', state: 'pending' }] };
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
    customFields: {},
    customFieldsByObject: {},
    matchedHeaderFields: [{ objectType: 'inbound_header', fieldKey: 'urgent', label: '是否加急', valueText: '是' }],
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
        customFields: {},
        customFieldsByObject: {},
        customFieldOrderByObject: { product: [] },
        matchedFields: [{ objectType: 'batch', fieldKey: 'dye', label: '染色属性', valueText: '入库批值' }],
      },
    ],
  };
  stubApi({
    listDocInbounds: async () => ({
      items: [inboundItem],
      total: 1,
      page: 1,
      pageSize: 10,
      facets: { owners: [], warehouses: [], statuses: [] },
      searchNotice: notice,
    }),
  });
  const page = loadPage('pages/docs/index');
  page.onShow();
  await flush();
  page.selectMode({ currentTarget: { dataset: { value: 'inbound' } } });
  await flush();
  assert.equal(page.data.mode, 'inbound');
  assert.equal(page.data.searchNotice, NOTICE);
  assert.deepEqual(page.data.cards[0].matchedHeaderRows, [{ key: 'm-0', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(page.data.cards[0].matches[0].matchedFieldRows, [{ key: 'm-0', label: '染色属性', valueText: '入库批值' }]);
  const dataText = JSON.stringify(page.data.cards);
  assert.equal(dataText.includes('inbound_header'), false);
  assert.equal(dataText.includes('fieldKey'), false);
  assert.equal(JSON.stringify(page.data).includes('隐藏入库字段'), false);
});

// ===== outbound 列表 =====

test('2b outbound：matchedHeaderFields 显示表头命中最小行，notice 当前结果/清理；keyword 旧行为不制造 notice', async () => {
  installPageWx();
  const order = {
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
    customFieldsByObject: {},
    matchedHeaderFields: [
      { objectType: 'outbound_header', fieldKey: 'urgent', label: '是否加急', valueText: '是' },
      { objectType: 'owner', fieldKey: 'owner_tier', label: '货主等级', valueText: 'A类' },
    ],
    lines: [],
  };
  const notice = { code: 'CUSTOM_FIELD_INDEX_INCOMPLETE', message: NOTICE, unindexedFields: [{ label: '隐藏表头字段', state: 'running' }] };
  let responseMode = 'hit';
  const calls = [];
  stubApi({
    listOrders: async (params) => {
      calls.push(params);
      if (responseMode === 'hit') {
        return { items: [order], total: 1, page: 1, pageSize: 10, counts: { all: 1, pending: 1, working: 0, confirmed: 0, other: 0 }, searchNotice: notice };
      }
      return { items: [{ ...order, matchedHeaderFields: [] }], total: 1, page: 1, pageSize: 10, counts: { all: 1, pending: 1, working: 0, confirmed: 0, other: 0 } };
    },
    getWorkList: async () => null,
  });
  stubDefinitions(
    defsResponder({
      outbound_header: [fieldDef('outbound_header', 'urgent', '是否加急', { dataType: 'boolean', sortOrder: 1 })],
    }),
  );
  const page = loadPage('pages/outbound/index');
  page.onLoad();
  page.onShow();
  await flush();
  const listCalls = calls.filter((params) => params && params.pageSize === 10);
  assert.equal(listCalls[0].search, '');
  assert.equal(page.data.searchNotice, NOTICE);
  const card = page.data.cards.find((item) => item.id === 'o1');
  assert.deepEqual(card.matchedHeaderRows, [
    { key: 'm-0', label: '是否加急', valueText: '是' },
    { key: 'm-1', label: '货主等级', valueText: 'A类' },
  ]);
  assert.deepEqual(card.customFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }], '2a 常态字段保留');
  const groupOrder = page.data.vehicleGroups
    .flatMap((group) => group.receivers.flatMap((receiver) => receiver.orders))
    .find((item) => item.id === 'o1');
  assert.deepEqual(groupOrder.matchedHeaderRows, card.matchedHeaderRows, '分组卡透传命中行');
  const dataText = JSON.stringify(page.data.cards);
  for (const forbidden of ['fieldKey', 'objectType', 'outbound_header', 'owner_tier', 'running', '隐藏表头字段']) {
    assert.equal(dataText.includes(forbidden), false, `cards 不得含 ${forbidden}`);
  }
  assert.equal(JSON.stringify(page.data).includes('隐藏表头字段'), false);

  // 旧 keyword 数据存在但 search 为空、响应无 notice：不制造 notice；新响应清除旧命中
  responseMode = 'plain';
  page.setData({ keyword: 'CK-001', searchText: '' });
  page.searchNow();
  await flush();
  assert.equal(listCalls[listCalls.length - 1].search, '');
  assert.equal(page.data.searchNotice, '');
  assert.equal(page.data.cards[0].matchedHeaderRows, undefined, '新结果不残留旧 matchedHeaderRows');
  assert.deepEqual(page.data.cards[0].customFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);

  // WXML 固定位置：搜索区下方、结果计数（list-head）上方；无固定新命中/notice 文案绑定机器字段
  const wxml = read('pages/outbound/index.wxml');
  const searchAt = wxml.indexOf('outbound-search');
  const noticeAt = wxml.indexOf('wx:if="{{searchNotice}}"');
  const stageAt = wxml.indexOf('class="stage-rail"');
  const listHeadAt = wxml.indexOf('class="list-head"');
  assert.ok(searchAt > 0 && noticeAt > searchAt && noticeAt < stageAt && noticeAt < listHeadAt);
  assert.ok(wxml.includes('item.matchedHeaderRows.length'));
  assert.ok(wxml.includes('{{row.label}}'));
  assert.ok(wxml.includes('{{row.valueText}}'));
  assert.equal(wxml.includes('{{row.fieldKey}}'), false);
  assert.equal(wxml.includes('unindexedFields'), false);
});

// ===== stock：matchedFields + notice + snapshot =====

function stockAgg(overrides) {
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
      customFields: {},
      customFieldsByObject: {},
      display: { viewFields: [] },
      matchedFields: [],
    },
    overrides || {},
  );
}

function stockBucket(overrides) {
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
      customFields: {},
      customFieldsByObject: {},
      display: { viewFields: [] },
      matchedFields: [],
    },
    overrides || {},
  );
}

function stockSnapshotPayload(overrides) {
  return Object.assign(
    {
      asOf: '2026-12-22T00:00:00.000Z',
      snapshotVersion: 'sha256:' + 'a'.repeat(64),
      complete: true,
      limits: { aggregateRows: 2000, bucketRows: 6000, labelRows: 2000 },
      aggregate: {
        complete: true,
        items: [stockAgg()],
        total: 1,
        summary: { packages: 5, weightGrams: 1000000, productCount: 1 },
      },
      buckets: {
        complete: true,
        items: [stockBucket()],
        total: 1,
        summary: { pieces: 2, weightGrams: 600, productCount: 1 },
      },
      labelMatch: null,
    },
    overrides || {},
  );
}

test('2b stock-view/snapshot：行 matchedFields 只在对应行/命中卡/明细头/批次块展示 label+valueText；不改 2a 字段/不丢命中行', () => {
  const matched = [
    { objectType: 'product', fieldKey: 'color', label: '颜色', valueText: '本白', state: 'succeeded' },
    { objectType: 'product', fieldKey: 'spec', label: '规格', valueText: '1.2d' },
  ];
  const agg = stockAgg({ matchedFields: matched });
  const bucket = stockBucket({
    matchedFields: [{ objectType: 'product', fieldKey: 'color', label: '颜色', valueText: '本白' }],
  });
  const payload = stockSnapshotPayload({
    aggregate: { complete: true, items: [agg], total: 1, summary: { packages: 5, weightGrams: 1000000, productCount: 1 } },
    buckets: { complete: true, items: [bucket], total: 1, summary: { pieces: 2, weightGrams: 600, productCount: 1 } },
    searchNotice: { code: 'CUSTOM_FIELD_INDEX_INCOMPLETE', message: NOTICE, unindexedFields: [{ label: '隐藏商品字段', state: 'failed' }] },
  });
  const checked = stockSnapshot.validateSnapshot(payload);
  assert.equal(checked.ok, true);
  assert.deepEqual(checked.snapshot.aggregate.items[0].matchedFields, matched, 'snapshot 校验保留 matchedFields（不按固定列删除命中行）');
  const groups = stockView.buildGroups(checked.snapshot.aggregate.items, checked.snapshot.buckets.items);
  const overview = stockView.buildOverview({
    groups,
    complete: true,
    aggregateSummary: payload.aggregate.summary,
    bucketSummary: payload.buckets.summary,
    asOf: payload.asOf,
    warehouseOptions: [],
    definitions: {},
  });
  assert.deepEqual(overview.groups[0].matchedFieldRows, [
    { key: 'm-0', label: '颜色', valueText: '本白' },
    { key: 'm-1', label: '规格', valueText: '1.2d' },
  ]);
  assert.equal(overview.groups[0].productFieldRows, undefined, '不因命中自动扩充 viewFields/customFields 展示');
  const detail = stockView.buildDetail(groups[0], { batch: '', kg: '' }, { expandedKeys: {}, definitions: {}, warehouseOptions: [] });
  assert.deepEqual(detail.matchedFieldRows, overview.groups[0].matchedFieldRows);
  const batch = detail.bucketLayer.warehouses[0].batchGroups[0];
  assert.deepEqual(batch.matchedFieldRows, [{ key: 'm-0', label: '颜色', valueText: '本白' }]);
  const labels = stockView.buildLabelResult({
    groups,
    filter: { batch: 'B1', kg: '' },
    knownRows: [bucket],
    knownSummary: { pieces: 2, weightGrams: 600 },
    bucketSummary: payload.buckets.summary,
    aggregateSummary: payload.aggregate.summary,
    warehouseOptions: [],
    definitions: {},
  });
  assert.deepEqual(labels.hits[0].matchedFieldRows, [{ key: 'm-0', label: '颜色', valueText: '本白' }]);
  const text = JSON.stringify([overview, detail, labels]);
  for (const forbidden of ['fieldKey', 'objectType', 'succeeded', 'product"', 'state']) {
    assert.equal(text.includes(forbidden), false, `输出不得含 ${forbidden}`);
  }
  // 旧无 matchedFields 快照：不新增字段行
  const plainAgg = stockAgg();
  const plainGroups = stockView.buildGroups([plainAgg], []);
  const plainOverview = stockView.buildOverview({
    groups: plainGroups,
    complete: true,
    aggregateSummary: { packages: 5, weightGrams: 1000000, productCount: 1 },
    bucketSummary: { pieces: 0, weightGrams: 0, productCount: 0 },
    asOf: payload.asOf,
    warehouseOptions: [],
    definitions: {},
  });
  assert.equal(plainOverview.groups[0].matchedFieldRows, undefined);
});

test('2b stock 页面：snapshot 根 searchNotice 固定提示按当前查询显示/清理，matchedFieldRows 随当前快照且旧命中不残留', async () => {
  installPageWx();
  const matched = [{ objectType: 'product', fieldKey: 'color', label: '颜色', valueText: '本白' }];
  const notice = { code: 'CUSTOM_FIELD_INDEX_INCOMPLETE', message: NOTICE, unindexedFields: [{ label: '隐藏商品字段', state: 'pending' }] };
  let snapshot = stockSnapshotPayload({
    aggregate: {
      complete: true,
      items: [stockAgg({ matchedFields: matched })],
      total: 1,
      summary: { packages: 5, weightGrams: 1000000, productCount: 1 },
    },
    buckets: {
      complete: true,
      items: [stockBucket({ matchedFields: matched })],
      total: 1,
      summary: { pieces: 2, weightGrams: 600, productCount: 1 },
    },
    searchNotice: notice,
  });
  let snapshotCalls = 0;
  stubApi({
    getMiniappStockSnapshot: async () => {
      snapshotCalls += 1;
      return JSON.parse(JSON.stringify(snapshot));
    },
  });
  const page = loadPage('pages/stock/index');
  page.onLoad();
  page.setData({ keyword: '本白', appliedKeyword: '本白', keywordDraftDirty: false });
  await page.load();
  await flush();
  assert.equal(snapshotCalls, 1);
  assert.equal(page.data.searchNotice, NOTICE);
  assert.equal(page.data.groups.length, 1);
  assert.deepEqual(page.data.groups[0].matchedFieldRows, [{ key: 'm-0', label: '颜色', valueText: '本白' }]);
  assert.equal(JSON.stringify(page.data).includes('隐藏商品字段'), false, '页面不保留 raw unindexedFields');
  assert.equal(page.data.error, '');
  // 下一次查询无 notice、无 matchedFields：清空旧命中与旧提示
  snapshot = stockSnapshotPayload({
    snapshotVersion: 'sha256:' + 'b'.repeat(64),
    aggregate: {
      complete: true,
      items: [stockAgg()],
      total: 1,
      summary: { packages: 5, weightGrams: 1000000, productCount: 1 },
    },
    buckets: {
      complete: true,
      items: [stockBucket()],
      total: 1,
      summary: { pieces: 2, weightGrams: 600, productCount: 1 },
    },
  });
  page.setData({ keyword: '不存在', appliedKeyword: '不存在' });
  await page.load();
  await flush();
  assert.equal(snapshotCalls, 2);
  assert.equal(page.data.searchNotice, '');
  assert.equal(page.data.groups[0].matchedFieldRows, undefined);
  // 清空条件后再次查询无 notice：无额外节点（空串）
  page.setData({ keyword: '', appliedKeyword: '' });
  await page.load();
  await flush();
  assert.equal(page.data.searchNotice, '');
  // WXML 位置：stock-tools（搜索/已应用条件）之后、result head/overview 之前；无结果/空态不隐藏
  const wxml = read('pages/stock/index.wxml');
  const toolsAt = wxml.indexOf('class="stock-tools"');
  const noticeAt = wxml.indexOf('wx:if="{{searchNotice}}"');
  const overviewAt = wxml.indexOf('wx:if="{{snapshotReady}}"');
  const listHeadAt = wxml.indexOf('<!-- 结果头');
  assert.ok(toolsAt > 0 && noticeAt > toolsAt && noticeAt < overviewAt && noticeAt < listHeadAt);
  assert.ok(wxml.includes('item.matchedFieldRows.length'));
  assert.equal(wxml.includes('batch.matchedFieldRows.length'), false, '批次命中字段块已迁独立明细页');
  // 明细命中字段块已迁独立原生页（pages/stock-detail）；列表本身不再保留 detail 绑定。
  const detailWxml = read('pages/stock-detail/index.wxml');
  assert.ok(detailWxml.includes('detail.matchedFieldRows.length'));
  assert.ok(detailWxml.includes('batch.matchedFieldRows.length'));
  assert.equal(wxml.includes('detail.matchedFieldRows.length'), false);
  assert.equal(wxml.includes('unindexedFields'), false);
  assert.equal(wxml.includes('{{row.fieldKey}}'), false);
  assert.equal(detailWxml.includes('{{row.fieldKey}}'), false);
});

// ===== 详情行内搜索（detail / outbound-detail / inbound-detail） =====

function inboundLine(overrides) {
  return Object.assign(
    {
      id: 'l1',
      lineNo: 1,
      productName: '短纤甲',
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

function localSearchDefs() {
  const lineDefs = (objectType) => [
    fieldDef(objectType, 'same', '行同名字段', { dataType: 'text', sortOrder: 1 }),
    fieldDef(objectType, 'qty', '数量', { dataType: 'number', unit: 'kg', decimalPlaces: 1, sortOrder: 2 }),
    fieldDef(objectType, 'flag', '是否抽检', { dataType: 'boolean', sortOrder: 3 }),
    fieldDef(objectType, 'when', '日期', { dataType: 'date', sortOrder: 4 }),
    fieldDef(objectType, 'off', '停用字段', { dataType: 'text', active: false, sortOrder: 0 }),
  ];
  return {
    outbound_header: [fieldDef('outbound_header', 'urgent', '是否加急', { dataType: 'text', sortOrder: 1 })],
    inbound_header: [fieldDef('inbound_header', 'urgent', '是否加急', { dataType: 'text', sortOrder: 1 })],
    outbound_line: lineDefs('outbound_line'),
    inbound_line: lineDefs('inbound_line'),
    product: [
      fieldDef('product', 'color', '颜色', { dataType: 'text', sortOrder: 2 }),
      fieldDef('product', 'same', '商品同名字段', { dataType: 'text', sortOrder: 1 }),
    ],
    batch: [fieldDef('batch', 'dye', '染色属性', { dataType: 'text', sortOrder: 1 })],
    owner: [fieldDef('owner', 'owner_tier', '货主等级', { dataType: 'text', sortOrder: 1 })],
  };
}

function localSearchContext(kind, documentId) {
  const ownType = kind === 'inbound' ? 'inbound_line' : 'outbound_line';
  return {
    documentType: kind,
    documentId,
    asOf: '2026-12-22T00:00:00.000Z',
    header: {
      customFields: { urgent: 'header-only' },
      customFieldsByObject: { owner: { owner_tier: '甲类' } },
    },
    lines: [
      {
        lineId: 'l1',
        customFields: { same: '行内值', qty: '12.5', flag: false, when: '2026-12-22', off: '停用值', uuid_field: UUID },
        customFieldsByObject: {
          product: { same: '商品值', color: '本白' },
          batch: { dye: '不褪色' },
        },
        customFieldOrderByObject: { product: ['color', 'same'] },
        customFieldSearchKeysByObject: {
          [ownType]: ['same', 'qty', 'flag', 'when', 'off'],
          product: ['color', 'same'],
          batch: ['dye'],
        },
      },
      {
        lineId: 'l2',
        customFields: { same: '行二行内' },
        customFieldsByObject: {
          product: { color: '浅灰', same: '第二行商品同名字段值' },
          batch: { dye: '第二行批次' },
        },
        customFieldOrderByObject: { product: ['color'] },
        customFieldSearchKeysByObject: { [ownType]: ['same'], product: ['color'], batch: ['dye'] },
      },
      {
        lineId: 'l3',
        customFields: { same: '第三行行内' },
        customFieldsByObject: { product: { color: '隐藏色' }, batch: { dye: '第三行批次' } },
        customFieldOrderByObject: { product: [] },
        customFieldSearchKeysByObject: { [ownType]: [], product: [], batch: [] },
      },
    ],
  };
}

function detailOrderForSearch() {
  return outboundOrder([
    outboundLine({ id: 'l1', lineNo: 1, productName: '短纤甲', productModel: 'M-A', productCode: '002' }),
    outboundLine({ id: 'l2', lineNo: 2, productName: '长丝乙', productModel: 'M-B', productCode: '003' }),
    outboundLine({ id: 'l3', lineNo: 3, productName: '特种丙', productModel: 'M-C', productCode: '004' }),
  ]);
}

function searchResultIds(page, kind) {
  if (kind === 'detail') return (page.data.displayLines || []).map((line) => line.id);
  if (kind === 'outbound-detail') return (page.data.detailLines || []).map((line) => line.id);
  return (page.data.visibleLines || []).map((line) => line.id);
}

function setDetailQuery(page, kind, value) {
  if (kind === 'detail') page.lineQueryChanged({ detail: value });
  else if (kind === 'outbound-detail') page.detailQueryChanged({ detail: { value } });
  else page.lineQueryChanged({ detail: { value } });
}

function clearDetailQueryFor(page, kind) {
  if (kind === 'outbound-detail') page.clearDetailQuery();
  else page.clearLineQuery();
}

const DETAIL_LOCAL_CASES = [
  { kind: 'detail', rel: 'pages/detail/index', ownType: 'outbound_line' },
  { kind: 'outbound-detail', rel: 'pages/outbound-detail/index', ownType: 'outbound_line' },
  { kind: 'inbound-detail', rel: 'pages/inbound-detail/index', ownType: 'inbound_line' },
];

for (const spec of DETAIL_LOCAL_CASES) {
  test(`2b ${spec.kind} 行内搜索：当前行 own+product+batch 按 searchKeys/typed 值匹配；owner/header/停用/隐藏/跨对象不命中；固定搜索保留`, async () => {
    installPageWx();
    const context = localSearchContext(spec.kind === 'inbound-detail' ? 'inbound' : 'outbound', spec.kind === 'inbound-detail' ? 'receipt-1' : 'order-1');
    const order = detailOrderForSearch();
    const receipt = inboundReceipt([
      inboundLine({ id: 'l1', lineNo: 1, productName: '短纤甲', productModel: 'M-A', productCode: '003' }),
      inboundLine({ id: 'l2', lineNo: 2, productName: '长丝乙', productModel: 'M-B', productCode: '004' }),
      inboundLine({ id: 'l3', lineNo: 3, productName: '特种丙', productModel: 'M-C', productCode: '005' }),
    ]);
    const overrides =
      spec.kind === 'inbound-detail'
        ? { getInbound: async () => receipt, getInboundFieldContext: async () => context }
        : {
            getOrder: async () => order,
            getWorkList: async () => null,
            getOutboundFieldContext: async () => context,
          };
    stubApi(overrides);
    stubDefinitions(defsResponder(localSearchDefs()));
    const page = loadPage(spec.rel);
    page.onLoad(
      spec.kind === 'inbound-detail'
        ? { id: 'receipt-1' }
        : { id: 'order-1' },
    );
    await flush();
    assert.equal(page.data.error || page.data.detailError || '', '');
    assert.deepEqual(searchResultIds(page, spec.kind), ['l1', 'l2', 'l3'], '初始全部行');

    // 命中行自身/商品/批次
    for (const [needle, expected] of [
      ['行内值', ['l1']],
      ['商品值', ['l1']],
      ['不褪色', ['l1']],
      ['本白', ['l1']],
      ['浅灰', ['l2']],
      ['行二行内', ['l2']],
      ['第二行批次', ['l2']],
    ]) {
      setDetailQuery(page, spec.kind, needle);
      assert.deepEqual(searchResultIds(page, spec.kind), expected, `自定义字段查询 ${needle}`);
    }
    // typed 匹配：数字/日期/布尔；不用展示格式化值；非法 typed 值不命中
    for (const [needle, expected] of [
      ['12.5', ['l1']],
      ['12.50', ['l1']],
      ['12.5 kg', []],
      ['否', ['l1']],
      ['false', ['l1']],
      ['是', []],
      ['2026-12-22', ['l1']],
      ['2026-02-30', []],
    ]) {
      setDetailQuery(page, spec.kind, needle);
      assert.deepEqual(searchResultIds(page, spec.kind), expected, `typed 查询 ${needle}`);
    }
    // 未在 searchKeys 的对象/值不命中：同名商品 key 不在 product keys；无 keys 行；owner/header；停用定义
    for (const needle of ['第二行商品同名字段值', '第三行行内', '第三行批次', '甲类', 'header-only', '停用值']) {
      setDetailQuery(page, spec.kind, needle);
      assert.deepEqual(searchResultIds(page, spec.kind), [], `不应命中 ${needle}`);
    }
    // 固定字段搜索保留；清空恢复；不新增 searchNotice/raw 文案
    setDetailQuery(page, spec.kind, '长丝');
    assert.deepEqual(searchResultIds(page, spec.kind), ['l2'], '固定字段搜索保留');
    clearDetailQueryFor(page, spec.kind);
    assert.deepEqual(searchResultIds(page, spec.kind), ['l1', 'l2', 'l3'], '清空恢复全部行');
    const wxml = read(`${spec.rel.replace('/index', '')}/index.wxml`);
    assert.equal(wxml.includes('searchNotice'), false, `${spec.kind} 本地搜索不显示 searchNotice`);
    assert.ok(wxml.includes('goodsCodeText'), `${spec.kind} 保留 1A 商品编码展示`);

    // 刷新后 field-context 失败：不保留旧 context 字段值，退化为固定字段搜索
    if (spec.kind === 'inbound-detail') {
      api.getInboundFieldContext = async () => {
        throw new Error('404');
      };
    } else {
      api.getOutboundFieldContext = async () => {
        throw new Error('404');
      };
    }
    page.onPullDownRefresh();
    await flush();
    clearDetailQueryFor(page, spec.kind);
    setDetailQuery(page, spec.kind, '本白');
    assert.deepEqual(searchResultIds(page, spec.kind), [], '旧 context 商品字段值不得复活');
    setDetailQuery(page, spec.kind, '行内值');
    assert.deepEqual(searchResultIds(page, spec.kind), [], '旧 context 行字段值不得复活');
    setDetailQuery(page, spec.kind, '长丝');
    assert.deepEqual(searchResultIds(page, spec.kind), ['l2'], '字段缺失/失败仍可用旧固定字段搜索');
    assert.equal(page.data.error || page.data.detailError || '', '');
    clearDetailQueryFor(page, spec.kind);
  });
}

test('2b 详情本地搜索：field-context 失败时固定搜索仍可用；searchNotices 不出现、不写数据', async () => {
  installPageWx();
  const order = detailOrderForSearch();
  stubApi({
    getOrder: async () => order,
    getWorkList: async () => null,
    getOutboundFieldContext: async () => {
      throw new Error('404');
    },
  });
  stubDefinitions(defsResponder({ outbound_line: localSearchDefs().outbound_line }));
  const page = loadPage('pages/detail/index');
  page.onLoad({ id: 'order-1' });
  await flush();
  page.lineQueryChanged({ detail: '本白' });
  assert.deepEqual(page.data.displayLines, [], '无 context 时自定义字段值不命中');
  page.lineQueryChanged({ detail: '长丝' });
  assert.deepEqual(page.data.displayLines.map((line) => line.id), ['l2'], '固定字段搜索可用');
  assert.equal(JSON.stringify(page.data).includes('searchNotice'), false);
});

// ===== bucket 候选本地过滤 =====

function bucketOpsLine(overrides) {
  return Object.assign(
    {
      id: 'line-1',
      lineNo: 1,
      productCode: '002',
      productName: '腈纶短纤',
      productModel: '3D',
      contractNo: 'ZX-01',
      measureMode: 'piece_weight',
      batchId: null,
      batchNo: null,
      grade: null,
      plannedPackages: 4,
      plannedWeightGrams: 1000000,
      actualPackages: 0,
      actualWeightGrams: 0,
      customFields: {},
    },
    overrides || {},
  );
}

function bucketOpsOrder(overrides) {
  const line = (overrides && overrides.lines && overrides.lines[0]) || bucketOpsLine();
  return Object.assign(
    {
      id: 'order-1',
      orderNo: 'OUT-001',
      status: 'open',
      customerName: '收货方甲',
      customerCode: 'C001',
      vehicleNo: '浙B·31268',
      ownerCode: 'S0001',
      ownerName: '来货方甲',
      warehouseCode: 'WH1',
      warehouseName: '龙山库',
      plannedPackages: 4,
      plannedWeightGrams: 1000000,
      lines: [line],
    },
    overrides || {},
  );
}

function bucketOpsWorkList(order) {
  return {
    order: { id: order.id, orderNo: order.orderNo, status: order.status, vehicleNo: order.vehicleNo },
    lines: order.lines,
    context: {
      activeTrip: { id: 'trip-1', tripNo: 1, vehicleNo: '浙B·31268', status: 'loading' },
      latestSession: { id: 'sess-1', attemptNo: 1, status: 'open', tripId: 'trip-1', tripNo: 1, tripVehicleNo: '浙B·31268' },
    },
    session: {
      id: 'sess-1',
      attemptNo: 1,
      status: 'open',
      tripId: 'trip-1',
      tripNo: 1,
      tripVehicleNo: '浙B·31268',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
    items: [],
    events: [],
    summary: { itemCount: 0, packages: 0, weightGrams: 0, pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 } },
    confirmed: { matched: false, packages: null, weightGrams: null, lines: [] },
  };
}

function bucketSearchDefs() {
  return {
    product: [
      fieldDef('product', 'color', '颜色', { dataType: 'text', sortOrder: 1 }),
      fieldDef('product', 'dye', '商品dye', { dataType: 'text', sortOrder: 2 }),
    ],
    batch: [fieldDef('batch', 'dye', '批次染色', { dataType: 'text', sortOrder: 1 })],
    owner: [fieldDef('owner', 'owner_tier', '货主等级', { dataType: 'text', sortOrder: 1 })],
  };
}

function bucketSearchOptions(values) {
  const first = (values && values.first) || { batchId: 'batch-1', batchNo: 'REAL-1', dye: '实际批一' };
  const second = (values && values.second) || { batchId: 'batch-2', batchNo: 'REAL-2', dye: '实际批二' };
  const make = (id, info, pieces) => ({
    id,
    batchId: info.batchId,
    batchNo: info.batchNo,
    grade: 'A',
    batchNoText: info.batchNo,
    gradeText: 'A',
    pieceWeightGrams: 25000,
    pieces,
    weightGrams: 25000 * pieces,
    selectable: true,
    customFieldsByObject: {
      product: { color: '候选色', dye: '商品对象dye值' },
      batch: { dye: info.dye },
      owner: { owner_tier: '甲类' },
    },
    customFieldOrderByObject: { product: ['color'] },
    customFieldSearchKeysByObject: { product: ['color'], batch: ['dye'] },
  });
  return {
    lines: [
      {
        lineId: 'line-1',
        productName: '腈纶短纤',
        measureMode: 'piece_weight',
        batchNo: null,
        grade: null,
        buckets: [make('b-1', first, 4), make('b-2', second, 3)],
      },
    ],
  };
}

test('2b bucket 本地过滤：当前候选 product color + 实际候选 batch dye 按对象 keys，owner/其他对象不命中；不改变选择/候选字段；无新请求', async () => {
  installPageWx();
  const order = bucketOpsOrder();
  const list = bucketOpsWorkList(order);
  let optionsCalls = 0;
  let options = bucketSearchOptions();
  stubApi({
    getOrder: async () => order,
    getWorkList: async () => list,
    listOrders: async () => ({ items: [], total: 0 }),
    listBucketOptions: async () => {
      optionsCalls += 1;
      return JSON.parse(JSON.stringify(options));
    },
    getOutboundFieldContext: async () => null,
  });
  stubBindContext();
  stubDefinitions(defsResponder(bucketSearchDefs()));
  const page = loadPage('pages/bucket/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
  await flush();
  assert.equal(page.data.groups.length, 2);
  const beforeGroups = JSON.parse(JSON.stringify(page.data.groups));
  assert.equal(optionsCalls, 1);
  // 选一批次作为已选项，过滤不得改变它
  page.setData({ replaceMode: true });
  page.selectBucket({ currentTarget: { dataset: { key: 'b-1' } } });
  assert.equal(page.data.selectedKey, 'b-1');

  page.searchChanged({ detail: '候选色' });
  assert.deepEqual(page.data.groups.map((g) => g.batchId).sort(), ['batch-1', 'batch-2'], 'product color 命中当前候选');
  page.searchChanged({ detail: '实际批一' });
  assert.deepEqual(page.data.groups.map((g) => g.batchId), ['batch-1'], '只命中实际批一的候选 batch');
  page.searchChanged({ detail: '实际批二' });
  assert.deepEqual(page.data.groups.map((g) => g.batchId), ['batch-2'], '只命中实际批二的候选 batch');
  for (const needle of ['商品对象dye值', '甲类', '第二行批次']) {
    page.searchChanged({ detail: needle });
    assert.deepEqual(page.data.groups, [], `不应命中 ${needle}`);
  }
  assert.equal(page.data.selectedKey, 'b-1', '过滤/清除不改变已选 key');
  assert.equal(page.data.selectedBucket.key, 'b-1');
  assert.equal(page.data.selectedQuantity, 1);
  assert.equal(optionsCalls, 1, '本地过滤不触发额外 bucket-options 请求');
  assert.equal(page.data.buckets.length, 2);
  assert.deepEqual(
    page.data.buckets.map((row) => ({ key: row.key, availablePieces: row.availablePieces, selectable: row.selectable })),
    [
      { key: 'b-1', availablePieces: 4, selectable: true },
      { key: 'b-2', availablePieces: 3, selectable: true },
    ],
    '过滤不改变候选可用件数/selectable/key',
  );
  page.clearSearch();
  assert.equal(page.data.groups.length, 2, '清空恢复全部候选');
  assert.deepEqual(
    page.data.groups.map((g) => g.rows.map((r) => ({ key: r.key, availablePieces: r.availablePieces, selectable: r.selectable }))),
    beforeGroups.map((g) => g.rows.map((r) => ({ key: r.key, availablePieces: r.availablePieces, selectable: r.selectable }))),
    '候选身份/可选数量未变',
  );
  assert.equal(page.data.selectedKey, 'b-1');
  assert.equal(page.data.selectedBucket.key, 'b-1');

  // 刷新返回新候选（不同 batch 值）：旧关键词不残留旧响应匹配；清空后显示新候选
  options = bucketSearchOptions({
    first: { batchId: 'batch-new-1', batchNo: 'NEW-1', dye: '新批一' },
    second: { batchId: 'batch-new-2', batchNo: 'NEW-2', dye: '新批二' },
  });
  page.searchChanged({ detail: '实际批一' });
  assert.deepEqual(page.data.groups.map((g) => g.batchId), ['batch-1']);
  page.refreshOptions();
  await flush();
  assert.equal(optionsCalls, 2);
  assert.deepEqual(page.data.groups, [], '新候选响应不保留旧 batch 值匹配');
  page.searchChanged({ detail: '新批二' });
  assert.deepEqual(page.data.groups.map((g) => g.batchId), ['batch-new-2'], '新响应当前候选可本地匹配');
  page.clearSearch();
  assert.equal(page.data.groups.length, 2);
});

test('2b bucket 本地过滤：定义缺失/加载失败时退化为既有固定字段搜索；不访问旧定义/旧候选值', async () => {
  installPageWx();
  const order = bucketOpsOrder();
  const list = bucketOpsWorkList(order);
  stubApi({
    getOrder: async () => order,
    getWorkList: async () => list,
    listOrders: async () => ({ items: [], total: 0 }),
    listBucketOptions: async () => bucketSearchOptions(),
    getOutboundFieldContext: async () => null,
  });
  stubBindContext();
  stubDefinitions(() => Promise.reject(new Error('503')));
  const page = loadPage('pages/bucket/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
  await flush();
  assert.equal(page.data.groups.length, 2);
  page.searchChanged({ detail: '实际批一' });
  assert.deepEqual(page.data.groups, [], '定义缺失时自定义字段不命中');
  page.searchChanged({ detail: 'REAL-1' });
  assert.deepEqual(page.data.groups.map((g) => g.batchId), ['batch-1'], '固定批号搜索保留');
  page.clearSearch();
  assert.equal(page.data.groups.length, 2);
});
