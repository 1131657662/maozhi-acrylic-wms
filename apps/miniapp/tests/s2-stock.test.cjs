/**
 * P13-WX S2 库存 + 条码资料定向测试（只读）。
 *
 * 覆盖：
 * 1) utils/stock-view.js 纯函数：件重解析/非法校验、批号或等级匹配、已知匹配/已知不匹配/资料不足分类、
 *    两类库存分列不混层、账面核对、商品明细与按标签找货投影；
 * 2) pages/stock：搜索优先 + 实际库存/条码资料双 tab、货主/仓库筛选、空态/清除、两层服务端汇总、
 *    全量快照分页、商品明细、查件重明细、按标签找货（/stock/buckets?hasStock=1&label=…）、资料不足与账面核对、
 *    加载/错/重试/禁用；
 * 3) pages/catalog：兼容路由复用 D5 单码只读（已发布货主候选 + 完整条码精确查询），不碰库存/出库接口；
 * 4) 文案与结构静态检查：无内部词、无模拟扫码/整本目录、保留 loading/空/错/重试/disabled。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { STORAGE_KEYS } = require('../utils/constants');
const stockView = require('../utils/stock-view');

// ---------------------------------------------------------------------------
// 夹具：两层真实形状（aggregate = 仓库×货主×商品；bucket = 仓库×货主×商品×批号×等级×件重）
// ---------------------------------------------------------------------------

const AS_OF = '2026-12-20T06:00:00.000Z';
const OWNERS = [
  { ownerCode: 'S0001', ownerName: '加成新材料有限公司' },
  { ownerCode: 'S0002', ownerName: '甲纶化纤有限公司' },
];

function aggregateRow(key, warehouseCode, warehouseName, ownerCode, ownerName, productCode, productName, productModel, packages, weightGrams) {
  return {
    layer: 'aggregate',
    key,
    warehouseCode,
    warehouseName,
    ownerCode,
    ownerName,
    productCode,
    productName,
    productModel,
    packages,
    weightGrams,
  };
}

function bucketRow(key, warehouseCode, warehouseName, ownerCode, ownerName, productCode, productName, productModel, batchNo, grade, pieceWeightGrams, pieces) {
  return {
    layer: 'bucket',
    key,
    warehouseCode,
    warehouseName,
    ownerCode,
    ownerName,
    productCode,
    productName,
    productModel,
    batchNo,
    grade,
    pieceWeightGrams,
    pieces,
    weightGrams: pieceWeightGrams * pieces,
  };
}

const JC = '加成新材料有限公司';
const JL = '甲纶化纤有限公司';
const H22_NAME = '腈纶短纤（半消光）';
const H22_MODEL = 'H815D 2.2D×51mm';
const B28_NAME = '腈纶短纤（有光）';
const B28_MODEL = 'H815B 2.8D×64mm';
const D17_MODEL = 'H815D 1.7D×38mm';

const AGGREGATE_FIXTURE = [
  aggregateRow('agg-1', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 10, 3200000),
  aggregateRow('agg-2', 'WH2', '二号库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 5, 1600000),
  aggregateRow('agg-3', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815B-28', B28_NAME, B28_MODEL, 60, 19200000),
  aggregateRow('agg-4', 'WH1', '龙山库', 'S0002', JL, 'JL-H815D-22', H22_NAME, H22_MODEL, 10, 3200000),
];

const BUCKET_FIXTURE = [
  bucketRow('b-01', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '一等品', 320000, 6),
  bucketRow('b-02', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '一等品', 320500, 4),
  bucketRow('b-03', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '一等品', 344300, 3),
  bucketRow('b-04', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '优等品', 320000, 2),
  bucketRow('b-05', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260318B', '二等品', 320000, 5),
  bucketRow('b-06', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260318B', '优等品', 320000, 3),
  bucketRow('b-07', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260318B', '一等品', 344300, 2),
  bucketRow('b-08', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, null, null, 320000, 1),
  bucketRow('b-09', 'WH2', '二号库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '一等品', 320000, 4),
  bucketRow('b-10', 'WH2', '二号库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260312A', '优等品', 320000, 2),
  bucketRow('b-11', 'WH2', '二号库', 'S0001', JC, 'ACR-H815D-22', H22_NAME, H22_MODEL, 'JC260318B', '二等品', 320000, 3),
  bucketRow('b-12', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-17', H22_NAME, D17_MODEL, 'JD260208A', '一等品', 300000, 2),
  bucketRow('b-13', 'WH1', '龙山库', 'S0001', JC, 'ACR-H815D-17', H22_NAME, D17_MODEL, 'JD260208B', '合格品', 300500, 1),
];

const CATALOG_BARCODE = {
  ownerCode: 'S0001',
  barcode: '0012AB',
  found: true,
  sourceSpec: 'H815D 2.2 51 300 半消光短纤',
  weightGrams: 300000,
  mappingStatus: 'mapped',
  productName: H22_NAME,
  productModel: H22_MODEL,
  productCode: 'ACR-H815D-22',
  productExternalCode: 'EXT-22',
};

const WAREHOUSES_RESPONSE = {
  asOf: AS_OF,
  aggregate: { packages: 85, weightGrams: 27200000, productCount: 3 },
  buckets: { pieces: 38, weightGrams: 12224000, productCount: 2 },
  warehouses: [
    {
      warehouseCode: 'WH1',
      warehouseName: '龙山库',
      aggregate: { packages: 80, weightGrams: 25600000, productCount: 3 },
      buckets: { pieces: 29, weightGrams: 9344000, productCount: 2 },
    },
    {
      warehouseCode: 'WH2',
      warehouseName: '二号库',
      aggregate: { packages: 5, weightGrams: 1600000, productCount: 1 },
      buckets: { pieces: 9, weightGrams: 2880000, productCount: 1 },
    },
  ],
};

// ---------------------------------------------------------------------------
// 请求路由模拟（按真实只读合同计算筛选/分页/汇总）
// ---------------------------------------------------------------------------

function includesText(value, needle) {
  return String(value === null || value === undefined ? '' : value)
    .toLowerCase()
    .indexOf(String(needle).toLowerCase()) >= 0;
}

function parseQuery(url) {
  const index = url.indexOf('?');
  const query = {};
  if (index < 0) return query;
  url
    .slice(index + 1)
    .split('&')
    .forEach((pair) => {
      if (!pair) return;
      const eq = pair.indexOf('=');
      const key = decodeURIComponent(eq >= 0 ? pair.slice(0, eq) : pair);
      const value = decodeURIComponent(eq >= 0 ? pair.slice(eq + 1) : '');
      query[key] = value;
    });
  return query;
}

function sumBy(rows, field) {
  return rows.reduce((total, row) => total + Number(row[field] || 0), 0);
}

function queryOwners(query) {
  return query.owner ? String(query.owner).split(',').filter(Boolean) : [];
}

function matchWarehouse(row, warehouse) {
  if (!warehouse) return true;
  return includesText(row.warehouseCode, warehouse) || includesText(row.warehouseName, warehouse);
}

function matchProduct(row, product) {
  if (!product) return true;
  return includesText(row.productCode, product) || includesText(row.productName, product);
}

function filterMiniappStock(query) {
  const owners = queryOwners(query);
  const aggregate = AGGREGATE_FIXTURE.filter((row) => {
    if (owners.length && owners.indexOf(row.ownerCode) < 0) return false;
    if (!matchWarehouse(row, query.warehouse)) return false;
    if (!matchProduct(row, query.product)) return false;
    if (query.keyword) {
      const fields = [row.ownerName, row.warehouseName, row.productCode, row.productName, row.productModel];
      if (!fields.some((value) => includesText(value, query.keyword))) return false;
    }
    return true;
  });
  const buckets = BUCKET_FIXTURE.filter((row) => {
    if (owners.length && owners.indexOf(row.ownerCode) < 0) return false;
    if (!matchWarehouse(row, query.warehouse)) return false;
    if (!matchProduct(row, query.product)) return false;
    if (query.keyword) {
      const fields = [row.ownerName, row.warehouseName, row.productCode, row.productName, row.productModel, row.batchNo];
      if (!fields.some((value) => includesText(value, query.keyword))) return false;
    }
    return true;
  });
  return { aggregate, buckets };
}

function stockLayerResponse(query, maxItems) {
  const filtered = filterMiniappStock(query);
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.max(1, Number(query.pageSize) || 20);
  const size = maxItems ? Math.min(pageSize, maxItems) : pageSize;
  const slice = (rows) => rows.slice((page - 1) * size, (page - 1) * size + size);
  return {
    asOf: AS_OF,
    aggregate: {
      items: slice(filtered.aggregate),
      total: filtered.aggregate.length,
      page,
      pageSize,
      summary: {
        packages: sumBy(filtered.aggregate, 'packages'),
        weightGrams: sumBy(filtered.aggregate, 'weightGrams'),
        productCount: new Set(filtered.aggregate.map((row) => row.productCode)).size,
      },
    },
    buckets: {
      items: slice(filtered.buckets),
      total: filtered.buckets.length,
      page,
      pageSize,
      summary: {
        pieces: sumBy(filtered.buckets, 'pieces'),
        weightGrams: sumBy(filtered.buckets, 'weightGrams'),
        productCount: new Set(filtered.buckets.map((row) => row.productCode)).size,
      },
    },
  };
}

function filterStockBuckets(query) {
  const owners = queryOwners(query);
  return BUCKET_FIXTURE.filter((row) => {
    if (owners.length && owners.indexOf(row.ownerCode) < 0) return false;
    if (!matchWarehouse(row, query.warehouse)) return false;
    if (!matchProduct(row, query.product)) return false;
    if (query.label) {
      if (!includesText(row.batchNo, query.label) && !includesText(row.grade, query.label)) return false;
    }
    if (query.pieceWeightGrams !== undefined && Number(row.pieceWeightGrams) !== Number(query.pieceWeightGrams)) {
      return false;
    }
    return true;
  });
}

function stockBucketsResponse(query, maxItems) {
  const matched = query.hasStock === '1' ? filterStockBuckets(query) : BUCKET_FIXTURE.slice();
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.max(1, Number(query.pageSize) || 50);
  const size = maxItems ? Math.min(pageSize, maxItems) : pageSize;
  const items = matched
    .slice((page - 1) * size, (page - 1) * size + size)
    .map((row) => Object.assign({}, row, { id: row.key, batchId: null, lastInboundAt: null }));
  return {
    items,
    total: matched.length,
    page,
    pageSize,
    summary: { pieces: sumBy(matched, 'pieces'), weightGrams: sumBy(matched, 'weightGrams') },
    asOf: AS_OF,
  };
}

function createEnv(options = {}) {
  const calls = [];
  const store = new Map([[STORAGE_KEYS.token, 'fixture-token']]);
  const maxItems = options.maxItems || 0;
  const faults = {
    stock: null,
    snapshot: null,
    label: null,
    owners: null,
    lookup: null,
    warehouses: null,
  };
  const env = { calls, faults, unexpected: [] };

  const replyOk = (opts, data) => opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data } });
  const replyError = (opts, fault) => {
    opts.success({
      statusCode: fault.status || 500,
      data: { code: fault.code || 'INTERNAL_ERROR', message: fault.message || '读取失败' },
    });
  };

  env.request = (opts) => {
    calls.push({ kind: 'request', method: opts.method || 'GET', url: opts.url, data: opts.data });
    const url = opts.url;
    const query = parseQuery(url);

    if (/\/miniapp\/stock\/warehouses(\?|$)/.test(url)) {
      if (faults.warehouses) return replyError(opts, faults.warehouses);
      return replyOk(opts, WAREHOUSES_RESPONSE);
    }
    if (/\/miniapp\/stock(\?|$)/.test(url)) {
      const isSnapshot = Number(query.pageSize) >= stockView.STOCK_VIEW.snapshotPageSize;
      if (isSnapshot && faults.snapshot) return replyError(opts, faults.snapshot);
      if (!isSnapshot && faults.stock) return replyError(opts, faults.stock);
      return replyOk(opts, stockLayerResponse(query, maxItems));
    }
    if (/\/stock\/buckets(\?|$)/.test(url)) {
      if (query.hasStock === '1' && faults.label) return replyError(opts, faults.label);
      return replyOk(opts, stockBucketsResponse(query, maxItems));
    }
    if (/\/miniapp\/catalog-owners(\?|$)/.test(url)) {
      if (faults.owners) return replyError(opts, faults.owners);
      const matched = OWNERS.filter((owner) => !query.keyword || includesText(owner.ownerName, query.keyword));
      const page = Math.max(1, Number(query.page) || 1);
      const pageSize = Math.max(1, Number(query.pageSize) || 50);
      return replyOk(opts, {
        items: matched.slice((page - 1) * pageSize, page * pageSize),
        total: matched.length,
        page,
        pageSize,
      });
    }
    if (/\/miniapp\/catalog-lookup(\?|$)/.test(url)) {
      if (faults.lookup) return replyError(opts, faults.lookup);
      const hit =
        query.barcode === CATALOG_BARCODE.barcode && query.ownerCode === CATALOG_BARCODE.ownerCode;
      return replyOk(
        opts,
        hit
          ? Object.assign({}, CATALOG_BARCODE)
          : {
              found: false,
              barcode: query.barcode || '',
              ownerCode: query.ownerCode || '',
              sourceSpec: null,
              weightGrams: null,
              mappingStatus: null,
              productName: null,
              productModel: null,
              productCode: null,
              productExternalCode: null,
            },
      );
    }
    env.unexpected.push(url);
    return replyError(opts, { status: 599, message: `未模拟的请求：${url}` });
  };

  env.wx = {
    getStorageSync(key) {
      return store.has(key) ? store.get(key) : '';
    },
    setStorageSync(key, value) {
      store.set(key, value);
    },
    removeStorageSync(key) {
      store.delete(key);
    },
    reLaunch(opts) {
      calls.push({ kind: 'reLaunch', opts });
    },
    navigateTo(opts) {
      calls.push({ kind: 'navigateTo', opts });
    },
    switchTab(opts) {
      calls.push({ kind: 'switchTab', opts });
    },
    showToast(opts) {
      calls.push({ kind: 'toast', opts });
    },
    showModal(opts) {
      calls.push({ kind: 'modal', opts });
    },
    stopPullDownRefresh() {
      calls.push({ kind: 'stopPullDownRefresh' });
    },
    getAccountInfoSync() {
      return { miniProgram: { envVersion: 'develop' } };
    },
    request(opts) {
      env.request(opts);
      return { abort() {} };
    },
  };
  global.wx = env.wx;
  return env;
}

function instantiate(pagePath) {
  let captured = null;
  global.Page = (config) => {
    captured = config;
  };
  const full = path.join(__dirname, '..', pagePath + '.js');
  delete require.cache[require.resolve(full)];
  require(full);
  assert.ok(captured, `${pagePath} 未调用 Page()`);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data || {}));
  page.setData = function setData(patch, callback) {
    Object.assign(this.data, patch);
    if (typeof callback === 'function') callback();
  };
  return page;
}

async function flush(rounds = 60) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  for (let i = 0; i < 6; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    for (let j = 0; j < 20; j += 1) await Promise.resolve();
  }
}

function groupByCode(page, code, ownerName) {
  const group = page.data.groups.find(
    (item) => item.productCode === code && (!ownerName || item.ownerName === ownerName),
  );
  assert.ok(group, `未找到商品卡 ${code}`);
  return group;
}

function tap(label) {
  return { currentTarget: { dataset: { tab: label } } };
}

// ---------------------------------------------------------------------------
// 一、纯函数：件重解析与批号/等级匹配
// ---------------------------------------------------------------------------

test('S2-STOCK 纯函数：件重（千克）解析与非法校验', () => {
  assert.equal(stockView.parseWeightKg(''), null);
  assert.equal(stockView.parseWeightKg('   '), null);
  assert.equal(stockView.parseWeightKg('344'), 344000);
  assert.equal(stockView.parseWeightKg('344.3'), 344300);
  assert.equal(stockView.parseWeightKg('344.3 千克'), 344300);
  assert.equal(stockView.parseWeightKg('344.3kg'), 344300);
  assert.equal(stockView.parseWeightKg('３４４．３'), 344300);
  assert.equal(stockView.parseWeightKg('344。3'), 344300);
  assert.equal(stockView.parseWeightKg('0.1'), 100);
  // 非法：多于一位小数、零/负数、非数字、仅单位
  ['1.23', '0', '0.0', '-1', 'abc', '千克', '344.3.1', '.5'].forEach((input) => {
    assert.equal(Number.isNaN(stockView.parseWeightKg(input)), true, `应判非法：${input}`);
  });
  assert.equal(stockView.INVALID_WEIGHT_TEXT, '件重须为正数，精确到 0.1 千克。');
  assert.equal(stockView.filterInvalid({ batch: '', kg: '1.23' }), true);
  assert.equal(stockView.filterInvalid({ batch: 'A', kg: '' }), false);
  assert.equal(stockView.filterActive({ batch: '', kg: '' }), false);
  assert.equal(stockView.filterActive({ batch: 'JC', kg: '' }), true);
  assert.equal(stockView.filterCaption({ batch: 'JC260312A', kg: '344.3' }), 'JC260312A · 344.3 千克');
  assert.equal(stockView.filterCaption({ batch: '', kg: '344' }), '344.0 千克');
  assert.equal(stockView.serverLabelText('ＪＣ２６０３１２Ａ'), 'JC260312A');
  assert.equal(stockView.serverLabelText('  JC260312A  '), 'JC260312A');
});

test('S2-STOCK 纯函数：批号或等级匹配遵循原型三段判定（已知匹配/已知不匹配/资料不足）', () => {
  const both = { batchNo: 'JC260312A', grade: '一等品' };
  const gradeOnly = { batchNo: null, grade: '优等品' };
  const none = { batchNo: null, grade: null };
  // 无条件 → 全部已知匹配
  assert.equal(stockView.bucketBatchState(both, ''), 'yes');
  // 批号/等级任一命中 → 已知匹配（大小写、全角、空格不敏感）
  assert.equal(stockView.bucketBatchState(both, 'jc260312a'), 'yes');
  assert.equal(stockView.bucketBatchState(both, '一等'), 'yes');
  assert.equal(stockView.bucketBatchState(both, 'ＪＣ２６０３１２Ａ'), 'yes');
  assert.equal(stockView.bucketBatchState(both, 'JC 260312'), 'yes');
  // 批号与等级都存在且都不命中 → 已知不匹配
  assert.equal(stockView.bucketBatchState(both, 'JC260318B'), 'no');
  assert.equal(stockView.bucketBatchState(both, '合格品'), 'no');
  // 字段不全：无法断言不匹配 → 资料不足（不能当 0）
  assert.equal(stockView.bucketBatchState(gradeOnly, 'JC260312A'), 'unknown');
  assert.equal(stockView.bucketBatchState(gradeOnly, '优等'), 'yes');
  assert.equal(stockView.bucketBatchState(none, '一等品'), 'unknown');
  // 多词：每个词都要在批号或等级中找到
  assert.equal(stockView.bucketBatchState(both, 'JC260312A 一等品'), 'yes');
  assert.equal(stockView.bucketBatchState(both, 'JC260312A 优等品'), 'no');
});

test('S2-STOCK 纯函数：按件重库存行分类与“资料不足不当 0”', () => {
  const row = { batchNo: 'JC260312A', grade: '一等品', pieceWeightGrams: 344300, pieces: 3 };
  const missing = { batchNo: null, grade: null, pieceWeightGrams: 344300, pieces: 1 };
  const other = { batchNo: 'JC260318B', grade: '二等品', pieceWeightGrams: 320000, pieces: 5 };
  // 无条件
  assert.equal(stockView.classifyBucketRow(row, { batch: '', kg: '' }), 'known');
  // 批号命中
  assert.equal(stockView.classifyBucketRow(row, { batch: 'JC260312A', kg: '' }), 'known');
  // 件重命中
  assert.equal(stockView.classifyBucketRow(row, { batch: '', kg: '344.3' }), 'known');
  // 件重不符 → 已知不匹配（即使该行批号字段缺失、批号条件无法判断）
  assert.equal(stockView.classifyBucketRow(missing, { batch: 'JC260312A', kg: '320.0' }), 'other');
  // 件重相符但批号/等级字段不全 → 资料不足
  assert.equal(stockView.classifyBucketRow(missing, { batch: 'JC260312A', kg: '344.3' }), 'unknown');
  // 批号等级都已知但不符 → 已知不匹配
  assert.equal(stockView.classifyBucketRow(other, { batch: 'JC260312A', kg: '' }), 'other');
  // 仅批号条件，字段齐全且批号相符（件重不参与）→ 已知匹配
  assert.equal(stockView.classifyBucketRow(other, { batch: 'JC260318B', kg: '' }), 'known');
});

// ---------------------------------------------------------------------------
// 二、纯函数：分组、两层分列、详情、标签找货
// ---------------------------------------------------------------------------

test('S2-STOCK 纯函数：商品分组两层分列、不混层相加、汇总取服务端口径', () => {
  const groups = stockView.buildGroups(AGGREGATE_FIXTURE, BUCKET_FIXTURE);
  assert.equal(groups.length, 4);
  const overview = stockView.buildOverview({
    groups,
    complete: true,
    aggregateSummary: { packages: 85, weightGrams: 27200000, productCount: 3 },
    bucketSummary: { pieces: 38, weightGrams: 12224000, productCount: 2 },
    asOf: AS_OF,
  });
  assert.equal(overview.countText, '4 项商品 · 2 个仓库');
  assert.equal(overview.summary.aggregate.packagesText, '85 包');
  assert.equal(overview.summary.aggregate.weightText, '27.2000 吨');
  assert.equal(overview.summary.aggregate.productCountText, '3 个商品');
  assert.equal(overview.summary.buckets.piecesText, '38 件');
  assert.equal(overview.summary.buckets.weightText, '12.2240 吨');
  assert.equal(overview.summary.buckets.productCountText, '2 个商品');
  // 服务端汇总即使与已加载行不一致也原样展示（不以已加载行重算覆盖服务端 summary）
  const partial = stockView.buildOverview({
    groups,
    complete: false,
    aggregateSummary: { packages: 999, weightGrams: 27200000, productCount: 3 },
    bucketSummary: { pieces: 5, weightGrams: 12224000, productCount: 2 },
    asOf: AS_OF,
  });
  assert.equal(partial.countText, '已显示 4 项商品 · 2 个仓库');
  assert.equal(partial.summary.aggregate.packagesText, '999 包');
  assert.equal(partial.summary.buckets.piecesText, '5 件');

  const mixed = overview.groups.find((item) => item.productCode === 'ACR-H815D-22');
  assert.equal(mixed.ownerName, JC);
  assert.equal(mixed.subTitle, 'ACR-H815D-22 · H815D 2.2D×51mm');
  // 包吨层 15 包/4.8000 吨；件重层 35 件/11.3235 吨 —— 各算各的，不出现 15+35 或 4.8+11.3235
  assert.equal(mixed.aggregate.text, '15 包 · 4.8000 吨');
  assert.equal(mixed.buckets.text, '35 件 · 11.3235 吨');
  assert.equal(mixed.scopeText, `${JC} · 2 个仓库`);
  const aggregateOnly = overview.groups.find((item) => item.productCode === 'ACR-H815B-28');
  assert.equal(aggregateOnly.aggregate.text, '60 包 · 19.2000 吨');
  assert.equal(aggregateOnly.buckets, null);
  assert.equal(aggregateOnly.scopeText, `${JC} · 龙山库`);
  const bucketOnly = overview.groups.find((item) => item.productCode === 'ACR-H815D-17');
  assert.equal(bucketOnly.aggregate, null);
  assert.equal(bucketOnly.buckets.text, '3 件 · 0.9005 吨');
  const otherOwner = overview.groups.find((item) => item.productCode === 'JL-H815D-22');
  assert.equal(otherOwner.ownerName, JL);
});

test('S2-STOCK 纯函数：商品明细查件重明细（合法筛选/资料不足/账面核对）', () => {
  const groups = stockView.buildGroups(AGGREGATE_FIXTURE, BUCKET_FIXTURE);
  const mixed = groups.find((group) => group.productCode === 'ACR-H815D-22');
  const all = stockView.buildDetail(mixed, { batch: '', kg: '' }, { expandedKeys: {} });
  assert.equal(all.active, false);
  assert.equal(all.invalid, false);
  assert.equal(all.aggregateLayer.totalText, '15 包 / 4.8000 吨');
  assert.equal(all.aggregateLayer.warehouses.length, 2);
  assert.equal(all.bucketLayer.totalText, '35 件 / 11.3235 吨');
  assert.equal(all.bucketLayer.warehouses.length, 2);
  // 无筛选时展示全部批号组（默认收起）；包含缺批号/等级的行（未登记批号等级）
  const labels = [];
  all.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((group) => {
      labels.push(group.label);
      assert.equal(group.expanded, false);
    });
  });
  assert.ok(labels.includes('JC260312A · 一等品'));
  assert.ok(labels.includes('JC260318B · 二等品'));
  assert.ok(labels.includes('未登记批号等级'));
  assert.equal(all.reconciliation, null);

  // 非法件重：提示文案 + 清空明细结果（不显示任何 0 匹配结论）
  const invalid = stockView.buildDetail(mixed, { batch: '', kg: '1.23' }, { expandedKeys: {} });
  assert.equal(invalid.invalid, true);
  assert.equal(invalid.invalidText, '件重须为正数，精确到 0.1 千克。');
  assert.equal(invalid.validActive, false);
  assert.equal(invalid.reconciliation, null);
  assert.equal(invalid.matchText, '');

  // 件重 344.3：已知匹配 2 组（5 件/1.7215 吨）；其余 30 件已知不匹配；包吨 15 包资料不足待核对
  const weighted = stockView.buildDetail(mixed, { batch: '', kg: '344.3' }, { expandedKeys: {} });
  assert.equal(weighted.validActive, true);
  assert.equal(weighted.matchText, '已知匹配 2 组 · 5 件 / 1.7215 吨；已知不匹配 30 件；按包/吨库存 15 包待核对');
  assert.equal(weighted.reconciliation.knownText, '已知匹配 5 件 / 1.7215 吨');
  assert.equal(weighted.reconciliation.otherText, '已知不匹配 30 件 / 9.6020 吨');
  assert.equal(weighted.reconciliation.unknownText, '资料不足 0 件 / 0.0000 吨');
  assert.equal(weighted.reconciliation.totalText, '按件重合计 35 件 / 11.3235 吨');
  assert.equal(weighted.reconciliation.aggregateText, '账面合计 15 包 / 4.8000 吨');
  assert.equal(weighted.reconciliation.balanced, true);
  assert.equal(weighted.reconciliation.aggregateNote.includes('列为资料不足待核对'), true);
  assert.equal(weighted.aggregateLayer.pendingText.includes('资料不足待核对'), true);
  // 仅展示已知匹配的 344.3 公斤桶；不把不匹配/资料不足当 0 隐藏
  const weightedWeights = [];
  weighted.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((group) => {
      group.weights.forEach((weight) => weightedWeights.push(weight.weightText));
    });
  });
  assert.deepEqual(weightedWeights.sort(), ['344.3 千克', '344.3 千克']);
  assert.ok(weighted.bucketLayer.warehouses[0].otherText.includes('已知不匹配'));

  // 批号 JC260312A：已知匹配 4 组 21 件/6.7949 吨；另有 1 件资料不足（缺批号/等级字段）；13 件已知不匹配
  const byBatch = stockView.buildDetail(mixed, { batch: 'JC260312A', kg: '' }, { expandedKeys: {} });
  assert.equal(byBatch.matchText, '已知匹配 4 组 · 21 件 / 6.7949 吨；已知不匹配 13 件；另有 1 件资料不足；按包/吨库存 15 包待核对');
  assert.equal(byBatch.reconciliation.knownText, '已知匹配 21 件 / 6.7949 吨');
  assert.equal(byBatch.reconciliation.otherText, '已知不匹配 13 件 / 4.2086 吨');
  assert.equal(byBatch.reconciliation.unknownText, '资料不足 1 件 / 0.3200 吨');
  assert.equal(byBatch.reconciliation.balanced, true);

  // 无任何已知匹配：不写“0 匹配”了事，明确另有资料不足
  const noMatch = stockView.buildDetail(mixed, { batch: '不存在的批次', kg: '' }, { expandedKeys: {} });
  assert.equal(noMatch.matchText, '尚无已知匹配；已知不匹配 34 件；另有 1 件资料不足；按包/吨库存 15 包待核对');
  assert.equal(noMatch.reconciliation.knownText, '已知匹配 0 件 / 0.0000 吨');
  assert.equal(noMatch.reconciliation.otherText, '已知不匹配 34 件 / 11.0035 吨');
  assert.equal(noMatch.reconciliation.unknownText, '资料不足 1 件 / 0.3200 吨');

  // 展开态与切换：显式 expandedKeys 生效，未指定的在筛选态默认展开
  const expanded = stockView.buildDetail(
    mixed,
    { batch: 'JC260312A', kg: '' },
    { expandedKeys: { '龙山库|JC260312A|一等品': false } },
  );
  const wh1 = expanded.bucketLayer.warehouses.find((item) => item.name === '龙山库');
  const batchA = wh1.batchGroups.find((group) => group.label === 'JC260312A · 一等品');
  const batchB = wh1.batchGroups.find((group) => group.label === 'JC260312A · 优等品');
  assert.equal(batchA.expanded, false);
  assert.equal(batchB.expanded, true);
  assert.deepEqual(batchA.weights.map((item) => item.weightText), ['320.0 千克', '320.5 千克', '344.3 千克']);
  assert.deepEqual(batchA.weights.map((item) => item.piecesText), ['6 件', '4 件', '3 件']);
  assert.deepEqual(batchB.weights.map((item) => item.weightText), ['320.0 千克']);

  // 仅按包/吨库存的商品：明确没有按件重库存明细，包吨层仍列为资料不足待核对
  const aggregateOnly = groups.find((group) => group.productCode === 'ACR-H815B-28');
  const aggDetail = stockView.buildDetail(aggregateOnly, { batch: 'JC260312A', kg: '' }, { expandedKeys: {} });
  assert.equal(aggDetail.bucketLayer.exists, false);
  assert.equal(aggDetail.aggregateLayer.totalText, '60 包 / 19.2000 吨');
  assert.equal(aggDetail.aggregateLayer.pendingText.includes('资料不足待核对'), true);
  assert.equal(aggDetail.matchText, '尚无已知匹配；按包/吨库存 60 包待核对');
  assert.equal(aggDetail.reconciliation.aggregateText, '账面合计 60 包 / 19.2000 吨');
  assert.equal(aggDetail.noBucketNote, '此商品仅有按包/吨库存汇总，暂无按件重库存明细。');
});

test('S2-STOCK 纯函数：按标签找货（已知匹配来自服务端明细、资料不足分列、账面核对不相加）', () => {
  const groups = stockView.buildGroups(AGGREGATE_FIXTURE, BUCKET_FIXTURE);
  const filter = { batch: 'JC260312A', kg: '' };
  const knownRows = stockView
    .canonicalBucketRow
    .length
    ? filterStockBuckets({ hasStock: '1', label: 'JC260312A' }).map((row) =>
        stockView.canonicalBucketRow(Object.assign({}, row, { id: row.key })),
      )
    : [];
  const result = stockView.buildLabelResult({
    groups,
    filter,
    knownRows,
    bucketSummary: { pieces: 38, weightGrams: 12224000, productCount: 2 },
    aggregateSummary: { packages: 85, weightGrams: 27200000, productCount: 3 },
  });
  assert.equal(result.matchText, '已知匹配 21 件 / 6.7949 吨');
  assert.equal(result.hasHits, true);
  assert.equal(result.hits.length, 1);
  assert.equal(result.hits[0].productName, H22_NAME);
  assert.equal(result.hits[0].subTitle, 'ACR-H815D-22 · H815D 2.2D×51mm');
  assert.equal(result.hits[0].breakdownText, '二号库 6 件 · 龙山库 15 件');
  assert.equal(result.hits[0].knownText, '匹配 21 件 / 6.7949 吨');
  // 资料不足：按件重库存缺失字段 1 件 + 按包/吨库存 85 包（P1 两仓、P2、P4），不是 0
  assert.equal(result.unknownPieces, 1);
  assert.equal(result.aggregatePackages, 85);
  assert.equal(result.unknownTotalText, '资料不足 · 1 件 + 按包/吨库存 85 包待核对');
  assert.equal(result.unresolved.length, 5);
  assert.ok(result.unresolved.some((item) => item.text === '资料不足 1 件 / 0.3200 吨'));
  assert.ok(result.unresolved.some((item) => item.text === '按包/吨库存 60 包 / 19.2000 吨，无件重标签明细'));
  // 账面核对：两类分别列出，不相加（21+16+1=38；包吨 85 包单独列）
  assert.equal(result.reconciliation.knownText, '已知匹配 21 件 / 6.7949 吨');
  assert.equal(result.reconciliation.otherText, '已知不匹配 16 件 / 5.1091 吨');
  assert.equal(result.reconciliation.unknownText, '资料不足 1 件 / 0.3200 吨');
  assert.equal(result.reconciliation.totalText, '按件重合计 38 件 / 12.2240 吨');
  assert.equal(result.reconciliation.aggregateText, '账面合计 85 包 / 27.2000 吨');
  assert.equal(result.reconciliation.balanced, true);
  assert.equal(result.reconciliation.note, '两类库存分别核对、不相加；资料不足不等于零。');
  assert.equal(result.emptyText, '');
  assert.equal(result.caption, 'JC260312A');
  // 已知匹配数以服务端 summary 为准（不重数已加载 items；此处故意给不同 summary 验证优先取服务端口径）
  const serverSummary = stockView.buildLabelResult({
    groups,
    filter,
    knownRows,
    knownSummary: { pieces: 99, weightGrams: 9900000 },
    bucketSummary: { pieces: 38, weightGrams: 12224000, productCount: 2 },
    aggregateSummary: { packages: 85, weightGrams: 27200000, productCount: 3 },
  });
  assert.equal(serverSummary.matchText, '已知匹配 99 件 / 9.9000 吨');
  assert.equal(serverSummary.reconciliation.knownText, '已知匹配 99 件 / 9.9000 吨');
  assert.equal(serverSummary.reconciliation.balanced, false);
  assert.equal(serverSummary.reconciliation.differenceText, '明细与按件重合计有差异，请核对原始记录。');
  assert.equal(serverSummary.hasOther, true);
  assert.equal(result.hasOther, true);

  // 已登记明细无匹配但存在资料不足：不得只显示 0 匹配
  const miss = stockView.buildLabelResult({
    groups,
    filter: { batch: '不存在', kg: '' },
    bucketSummary: { pieces: 38, weightGrams: 12224000, productCount: 2 },
    aggregateSummary: { packages: 85, weightGrams: 27200000, productCount: 3 },
  });
  assert.equal(miss.hasHits, false);
  assert.equal(miss.matchText, '已知匹配 0 件；另有库存资料不足待核对');
  // 批号/等级字段缺失的 1 件按件重库存仍是资料不足（不能判为不匹配）+ 按包/吨库存 85 包
  assert.equal(miss.unknownTotalText, '资料不足 · 1 件 + 按包/吨库存 85 包待核对');
  assert.equal(miss.emptyText, '已登记明细中暂无匹配，另有库存缺少核对资料，需核对实物或原始记录。');
  assert.equal(miss.hits.length, 0);

  // 件重 + 批号组合（批号 JC260312A 且件重 344.3 → 仅该批 344.3 的 3 件；其余归已知不匹配）
  const comboRows = filterStockBuckets({ hasStock: '1', label: 'JC260312A', pieceWeightGrams: 344300 }).map(
    (row) => stockView.canonicalBucketRow(Object.assign({}, row, { id: row.key })),
  );
  const combo = stockView.buildLabelResult({
    groups,
    filter: { batch: 'JC260312A', kg: '344.3' },
    knownRows: comboRows,
    bucketSummary: { pieces: 38, weightGrams: 12224000, productCount: 2 },
    aggregateSummary: { packages: 85, weightGrams: 27200000, productCount: 3 },
  });
  assert.equal(combo.matchText, '已知匹配 3 件 / 1.0329 吨');
  assert.equal(combo.hits[0].breakdownText, '龙山库 3 件');
  assert.equal(combo.otherPieces, 35);
  assert.equal(combo.unknownPieces, 0);
  assert.equal(combo.reconciliation.balanced, true);

  // 仅件重条件：缺批号/等级字段不再算资料不足（件重可直接判定）
  const weightOnly = stockView.buildLabelResult({
    groups,
    filter: { batch: '', kg: '320.0' },
    bucketSummary: { pieces: 38, weightGrams: 12224000, productCount: 2 },
    aggregateSummary: { packages: 85, weightGrams: 27200000, productCount: 3 },
  });
  assert.equal(weightOnly.unknownPieces, 0);
  assert.equal(weightOnly.aggregatePackages, 85);
  assert.ok(weightOnly.knownPieces > 0);
  assert.equal(weightOnly.reconciliation.balanced, true);
});

// ---------------------------------------------------------------------------
// 三、pages/stock：列表/筛选/明细/标签找货/双 tab
// ---------------------------------------------------------------------------

test('S2-STOCK 库存页：搜索优先 + 双层汇总 + 商品卡分组（服务端口径、两层分列）', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  assert.equal(env.unexpected.length, 0);
  assert.equal(page.data.tab, 'inventory');
  assert.equal(page.data.view, 'list');
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  // 首屏：搜索框 + 筛选 + 双 tab 数据都在
  assert.deepEqual(page.data.tabs.map((item) => item.label), ['实际库存', '条码资料']);
  // 两层服务端汇总原样展示（不在前端把包吨与件重相加）
  assert.equal(page.data.overviewAggregatePackagesText, '85 包');
  assert.equal(page.data.overviewAggregateWeightText, '27.2000 吨');
  assert.equal(page.data.overviewAggregateProductCountText, '3 个商品');
  assert.equal(page.data.overviewBucketPiecesText, '38 件');
  assert.equal(page.data.overviewBucketWeightText, '12.2240 吨');
  assert.equal(page.data.overviewBucketProductCountText, '2 个商品');
  assert.equal(page.data.overviewAsOfText.length > 0, true);
  assert.notEqual(page.data.overviewAsOfText, '—');
  // 兼容数据层的旧来源说明也不含内部词（页面不渲染旧来源字段；新界面渲染 stock-view 投影）
  assert.equal(page.data.bucketItems[0].sourceLabel.includes('非影子桶'), false);
  // 商品卡：4 个商品 · 2 个仓库（两层都加载完 → 不带“已显示”）
  assert.equal(page.data.groupCountText, '4 项商品 · 2 个仓库');
  assert.equal(page.data.groups.length, 4);
  const mixed = groupByCode(page, 'ACR-H815D-22');
  assert.equal(mixed.aggregate.text, '15 包 · 4.8000 吨');
  assert.equal(mixed.buckets.text, '35 件 · 11.3235 吨');
  assert.equal(mixed.scopeText, `${JC} · 2 个仓库`);
  assert.equal(mixed.ownerName, JC);
  const aggOnly = groupByCode(page, 'ACR-H815B-28');
  assert.equal(aggOnly.aggregate.text, '60 包 · 19.2000 吨');
  assert.equal(aggOnly.buckets, null);
  // 内部编码不出现在商品卡渲染数据里
  const groupJson = JSON.stringify(page.data.groups);
  assert.equal(groupJson.includes('WH1'), false);
  assert.equal(groupJson.includes('WH2'), false);
  assert.equal(groupJson.includes('S0001'), false);
  assert.equal(groupJson.includes('S0002'), false);
  // 货主 / 仓库候选来自真实返回：2 个货主、2 个仓库
  assert.deepEqual(page.data.ownerNames, ['全部货主', JC, JL]);
  assert.deepEqual(page.data.warehouseNames, ['全部仓库', '龙山库', '二号库']);
  assert.equal(page.data.filterButtonText, '筛选');

  // 搜索：关键字 → 重查两层（同一筛选），只留命中商品
  page.keywordChanged({ detail: 'H815B' });
  assert.equal(page.data.keyword, 'H815B');
  page.searchNow();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815B-28');
  assert.equal(page.data.groupCountText, '1 项商品 · 1 个仓库');
  const searchCall = env.calls.filter((call) => call.kind === 'request').pop();
  assert.match(searchCall.url, /\/miniapp\/stock\?page=1&pageSize=20&(.*)keyword=H815B$/);

  // 搜索不存在 → 空态 + 可清除
  page.keywordChanged({ detail: '不存在的商品' });
  page.searchNow();
  await flush();
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.clearableEmpty, true);
  assert.equal(page.data.error, '');

  // 清除全部条件 → 恢复全量
  page.clearAllFilters();
  await flush();
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.ownerCode, '');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.groupCountText, '4 项商品 · 2 个仓库');
  assert.equal(page.data.clearableEmpty, false);
});

test('S2-STOCK 库存页：货主/仓库筛选与空态清除（owner/warehouse 参数、AND 过滤）', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  // 货主筛选：加成（第 1 个货主选项）→ 3 个商品
  page.ownerChange({ detail: { value: 1 } });
  await flush();
  assert.equal(page.data.ownerCode, 'S0001');
  assert.equal(page.data.ownerDisplayName, JC);
  assert.equal(page.data.filterButtonText, '筛选 1');
  assert.equal(page.data.appliedFilterText, JC);
  assert.equal(page.data.groups.length, 3);
  assert.equal(page.data.groups.some((item) => item.productCode === 'JL-H815D-22'), false);
  let last = env.calls.filter((call) => call.kind === 'request').pop();
  assert.match(last.url, /\/miniapp\/stock\?page=1&pageSize=20&owner=S0001$/);
  // 货主筛选后汇总取服务端同筛选口径：加成 = 75 包 / 24.0000 吨 / 3 商品；件重 38 件 / 12.2240 吨
  assert.equal(page.data.overviewAggregatePackagesText, '75 包');
  assert.equal(page.data.overviewAggregateWeightText, '24.0000 吨');
  assert.equal(page.data.overviewBucketPiecesText, '38 件');

  // 展开筛选并选仓库：二号库（options: 龙山库、二号库 → picker index 2）
  page.toggleFilters();
  assert.equal(page.data.filtersOpen, true);
  page.warehousePicked({ detail: { value: 2 } });
  await flush();
  assert.equal(page.data.warehouse, '二号库');
  assert.equal(page.data.warehouseDisplayName, '二号库');
  assert.equal(page.data.filtersOpen, false);
  assert.equal(page.data.filterButtonText, '筛选 2');
  last = env.calls.filter((call) => call.kind === 'request').pop();
  assert.match(last.url, /owner=S0001&warehouse=%E4%BA%8C%E5%8F%B7%E5%BA%93/);
  // 二号库 + 加成 → 仅 P1：包吨 5 包/1.6000 吨；件重 9 件/2.8800 吨；1 个仓库
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].aggregate.text, '5 包 · 1.6000 吨');
  assert.equal(page.data.groups[0].buckets.text, '9 件 · 2.8800 吨');
  assert.equal(page.data.groups[0].scopeText, `${JC} · 二号库`);
  assert.equal(page.data.groupCountText, '1 项商品 · 1 个仓库');
  assert.equal(page.data.overviewAggregatePackagesText, '5 包');
  assert.equal(page.data.overviewBucketPiecesText, '9 件');

  // 再叠加不存在关键字 → 空态，可清除
  page.keywordChanged({ detail: '没有这个' });
  page.applyFilters();
  await flush();
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.clearableEmpty, true);
  page.clearAllFilters();
  await flush();
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.ownerCode, '');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.keyword, '');
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：加载失败/重试与全量快照分页（加载更多/打开明细自动翻页）', async () => {
  // 1) 首屏失败：显示错误与重试，不展示 0 库存结论
  let env = createEnv();
  env.faults.stock = { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' };
  let page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  assert.equal(page.data.loading, true);
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '库存读取失败');
  assert.equal(page.data.listHasRows, false);
  env.faults.stock = null;
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.groupCountText, '4 项商品 · 2 个仓库');

  // 2) 每页最多 5 行（服务端 total 仍为全量）：首屏“已显示 …”，逐页加载更多后合并
  env = createEnv({ maxItems: 5 });
  page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.hasMore, true);
  assert.equal(page.data.groupCountText.indexOf('已显示 '), 0);
  assert.equal(page.data.aggregateCount, 4);
  assert.equal(page.data.bucketCount, 5);
  assert.equal(page.data.groups.length, 3);
  await page.loadMore();
  await flush();
  assert.equal(page.data.bucketCount, 10);
  assert.equal(page.data.hasMore, true);
  await page.loadMore();
  await flush();
  assert.equal(page.data.bucketCount, 13);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.groupCountText, '4 项商品 · 2 个仓库');
  assert.equal(page.data.groups.length, 4);
  // 两层汇总始终是服务端全量 summary，不随已加载行变化
  assert.equal(page.data.overviewAggregatePackagesText, '85 包');
  assert.equal(page.data.overviewBucketPiecesText, '38 件');

  // 3) 打开商品明细时按 total 翻页拉全量快照（pageSize=100，每页被限 5 行 → 3 页）
  const snapshotCalls = [];
  const before = env.calls.filter((call) => call.kind === 'request').length;
  page.openGroup({ currentTarget: { dataset: { index: page.data.groups.findIndex((g) => g.productCode === 'ACR-H815D-17') } } });
  assert.equal(page.data.view, 'detail');
  assert.equal(page.data.detailLoading, true);
  await flush(120);
  env.calls.filter((call) => call.kind === 'request').slice(before).forEach((call) => {
    if (/pageSize=100/.test(call.url)) snapshotCalls.push(call.url);
  });
  assert.equal(snapshotCalls.length, 3);
  assert.match(snapshotCalls[0], /\/miniapp\/stock\?page=1&pageSize=100/);
  assert.match(snapshotCalls[2], /page=3&pageSize=100/);
  assert.equal(page.data.detailLoading, false);
  assert.equal(page.data.detailError, '');
  assert.equal(page.data.detail.productCode, 'ACR-H815D-17');
  assert.equal(page.data.detail.aggregateLayer, null);
  assert.equal(page.data.detail.bucketLayer.totalText, '3 件 / 0.9005 吨');
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：商品库存明细、查件重明细（非法件重校验）与账面核对', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  // 打开两层并存的商品明细（ACR-H815D-22）
  const index = page.data.groups.findIndex((item) => item.productCode === 'ACR-H815D-22');
  page.openGroup({ currentTarget: { dataset: { index } } });
  await flush(120);
  assert.equal(page.data.view, 'detail');
  assert.equal(page.data.detailLoading, false);
  assert.equal(page.data.detailError, '');
  const detail = page.data.detail;
  assert.equal(detail.productName, H22_NAME);
  assert.equal(detail.subTitle, 'ACR-H815D-22 · H815D 2.2D×51mm');
  assert.equal(detail.scopeText, `${JC} · 2 个仓库合计`);
  assert.equal(detail.aggregateLayer.totalText, '15 包 / 4.8000 吨');
  assert.equal(detail.aggregateLayer.warehouses.length, 2);
  assert.equal(detail.bucketLayer.totalText, '35 件 / 11.3235 吨');
  assert.equal(detail.bucketLayer.warehouses.length, 2);
  // 默认态：全部批号组收起；包吨层与件重层分列，互不相加
  detail.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((group) => assert.equal(group.expanded, false));
  });
  assert.equal(detail.reconciliation, null);
  assert.equal(detail.matchText, '');

  // 切换批号组展开
  const wh1 = detail.bucketLayer.warehouses.find((warehouse) => warehouse.name === '龙山库');
  const targetBatch = wh1.batchGroups.find((group) => group.label === 'JC260312A · 一等品');
  page.toggleBatch({ currentTarget: { dataset: { key: targetBatch.toggleKey } } });
  let reopened = page.data.detail.bucketLayer.warehouses.find((warehouse) => warehouse.name === '龙山库');
  let reopenedBatch = reopened.batchGroups.find((group) => group.label === 'JC260312A · 一等品');
  assert.equal(reopenedBatch.expanded, true);
  assert.deepEqual(reopenedBatch.weights.map((item) => item.weightText), ['320.0 千克', '320.5 千克', '344.3 千克']);
  assert.deepEqual(reopenedBatch.weights.map((item) => item.piecesText), ['6 件', '4 件', '3 件']);

  // 非法件重：1.23 → 行内错误 + 清空明细结果；labelActive 保持但 labelInvalid=true
  page.detailKgChanged({ detail: '1.23' });
  assert.equal(page.data.detail.invalid, true);
  assert.equal(page.data.detail.invalidText, '件重须为正数，精确到 0.1 千克。');
  assert.equal(page.data.detail.reconciliation, null);
  assert.equal(page.data.detail.matchText, '');
  assert.equal(page.data.labelInvalid, true);
  assert.equal(page.data.labelActive, true);

  // 合法件重：344.3 → 已知匹配 2 组 5 件/1.7215 吨；已知不匹配；包吨 15 包资料不足待核对
  page.detailKgChanged({ detail: '344.3' });
  assert.equal(page.data.labelInvalid, false);
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelCaption, '344.3 千克');
  assert.equal(page.data.detail.invalid, false);
  assert.equal(page.data.detail.matchText, '已知匹配 2 组 · 5 件 / 1.7215 吨；已知不匹配 30 件；按包/吨库存 15 包待核对');
  assert.equal(page.data.detail.reconciliation.knownText, '已知匹配 5 件 / 1.7215 吨');
  assert.equal(page.data.detail.reconciliation.otherText, '已知不匹配 30 件 / 9.6020 吨');
  assert.equal(page.data.detail.reconciliation.unknownText, '资料不足 0 件 / 0.0000 吨');
  assert.equal(page.data.detail.reconciliation.aggregateText, '账面合计 15 包 / 4.8000 吨');
  assert.equal(page.data.detail.reconciliation.balanced, true);
  assert.equal(page.data.detail.aggregateLayer.pendingText.includes('资料不足待核对'), true);
  // 只显示已知匹配的 344.3；其余仓库（二号库无 344.3）不展示匹配块
  assert.equal(page.data.detail.bucketLayer.warehouses.length, 1);
  assert.equal(page.data.detail.bucketLayer.warehouses[0].name, '龙山库');
  assert.equal(page.data.detail.bucketLayer.warehouses[0].batchGroups.length, 2);
  assert.equal(page.data.detail.bucketLayer.warehouses[0].otherText, '已知不匹配 21 件 / 6.7220 吨');

  // 账面核对展开/收起
  assert.equal(page.data.detailCheckOpen, false);
  page.toggleDetailCheck();
  assert.equal(page.data.detailCheckOpen, true);
  page.toggleDetailCheck();
  assert.equal(page.data.detailCheckOpen, false);

  // 再填批号 JC260312A（件重 344.3 仍保留）：组合命中该批 3 件，其余归已知不匹配（缺字段行因件重不符）
  page.detailBatchChanged({ detail: 'JC260312A' });
  assert.equal(page.data.detail.matchText, '已知匹配 1 组 · 3 件 / 1.0329 吨；已知不匹配 32 件；按包/吨库存 15 包待核对');
  assert.equal(page.data.detail.reconciliation.otherText, '已知不匹配 32 件 / 10.2906 吨');
  assert.equal(page.data.detail.reconciliation.unknownText, '资料不足 0 件 / 0.0000 吨');
  // 清空批号/件重 → 回到全量批号组
  page.clearLabelFilter();
  assert.equal(page.data.labelActive, false);
  assert.equal(page.data.labelBatch, '');
  assert.equal(page.data.labelKg, '');
  assert.equal(page.data.detail.active, false);
  assert.equal(page.data.detail.reconciliation, null);
  let groupsNow = [];
  page.data.detail.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((group) => groupsNow.push(group.label));
  });
  assert.ok(groupsNow.includes('未登记批号等级'));

  // 返回列表：恢复商品卡（筛选已清空）
  page.closeDetail();
  await flush();
  assert.equal(page.data.view, 'list');
  assert.equal(page.data.detail, null);
  assert.equal(page.data.groups.length, 4);
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：按标签找货（弹层校验、服务端已知匹配、资料不足展开、账面核对、清除）', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  // 打开弹层
  page.openLabelDialog();
  assert.equal(page.data.labelDialogOpen, true);
  assert.equal(page.data.labelDraftBatch, '');
  assert.equal(page.data.labelDraftKg, '');

  // 空提交：要求至少一项
  await page.submitLabelFind();
  assert.equal(page.data.labelDialogOpen, true);
  assert.equal(page.data.labelDialogError, '请填写批号、等级或件重中的一项。');
  assert.equal(page.data.labelActive, false);

  // 非法件重：最多一位小数
  page.labelDraftBatchChanged({ detail: 'JC260312A' });
  page.labelDraftKgChanged({ detail: '1.23' });
  await page.submitLabelFind();
  assert.equal(page.data.labelDialogOpen, true);
  assert.equal(page.data.labelDialogError, '请输入大于零的千克数，最多一位小数。');
  assert.equal(page.data.labelActive, false);

  // 合法提交：批号 JC260312A
  page.labelDraftKgChanged({ detail: '' });
  await page.submitLabelFind();
  await flush(160);
  assert.equal(page.data.labelDialogOpen, false);
  assert.equal(page.data.labelDialogError, '');
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelLoading, false);
  assert.equal(page.data.labelError, '');
  assert.equal(page.data.labelCaption, 'JC260312A');
  const result = page.data.labelResult;
  assert.ok(result);
  assert.equal(result.matchText, '已知匹配 21 件 / 6.7949 吨');
  assert.equal(result.hits.length, 1);
  assert.equal(result.hits[0].breakdownText, '二号库 6 件 · 龙山库 15 件');
  assert.equal(result.unknownTotalText, '资料不足 · 1 件 + 按包/吨库存 85 包待核对');
  assert.equal(result.unresolved.length, 5);
  assert.equal(result.reconciliation.otherText, '已知不匹配 16 件 / 5.1091 吨');
  assert.equal(result.reconciliation.aggregateText, '账面合计 85 包 / 27.2000 吨');
  assert.equal(result.reconciliation.balanced, true);
  // 已知匹配走 /stock/buckets?hasStock=1&label=…（按件重库存层）且按已发布口径只取有库存桶
  const labelCalls = env.calls.filter(
    (call) => call.kind === 'request' && /\/stock\/buckets\?/.test(call.url) && /hasStock=1/.test(call.url),
  );
  assert.equal(labelCalls.length >= 1, true);
  assert.match(labelCalls[0].url, /\/stock\/buckets\?page=1&pageSize=200&hasStock=1&label=JC260312A$/);
  // 结果仍分列为包吨/件重两层，不出现相加后的总吨位
  assert.equal(JSON.stringify(result).includes('39.4240'), false);

  // 资料不足展开/收起 + 账面核对展开/收起
  page.toggleLabelUnknown();
  assert.equal(page.data.labelUnknownOpen, true);
  page.toggleLabelUnknown();
  assert.equal(page.data.labelUnknownOpen, false);
  page.toggleLabelCheck();
  assert.equal(page.data.labelCheckOpen, true);
  page.toggleLabelCheck();
  assert.equal(page.data.labelCheckOpen, false);

  // 从命中卡进入该商品明细：带标签条件进入查件重明细（已知匹配 4 组 21 件；1 件资料不足）
  page.openGroup({ currentTarget: { dataset: { index: result.hits[0].index } } });
  await flush(80);
  assert.equal(page.data.view, 'detail');
  assert.equal(page.data.detail.productCode, 'ACR-H815D-22');
  assert.equal(page.data.detail.matchText, '已知匹配 4 组 · 21 件 / 6.7949 吨；已知不匹配 13 件；另有 1 件资料不足；按包/吨库存 15 包待核对');
  assert.equal(page.data.labelBatch, 'JC260312A');
  // 返回列表：仍保持标签找货结果
  page.closeDetail();
  await flush(80);
  assert.equal(page.data.view, 'list');
  assert.equal(page.data.labelActive, true);
  assert.ok(page.data.labelResult);
  assert.equal(page.data.labelResult.matchText, '已知匹配 21 件 / 6.7949 吨');

  // 改为不存在的标签：已知匹配 0，但资料不足仍明确（不得显示为简单的 0）
  page.openLabelDialog();
  assert.equal(page.data.labelDraftBatch, 'JC260312A');
  page.labelDraftBatchChanged({ detail: '不存在的批号' });
  await page.submitLabelFind();
  await flush(160);
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelResult.hasHits, false);
  assert.equal(page.data.labelResult.matchText, '已知匹配 0 件；另有库存资料不足待核对');
  assert.equal(page.data.labelResult.unknownTotalText, '资料不足 · 1 件 + 按包/吨库存 85 包待核对');
  assert.equal(page.data.labelResult.emptyText, '已登记明细中暂无匹配，另有库存缺少核对资料，需核对实物或原始记录。');

  // 清除条件 → 回到商品卡
  page.clearLabelFilter();
  await flush(20);
  assert.equal(page.data.labelActive, false);
  assert.equal(page.data.labelResult, null);
  assert.equal(page.data.groups.length, 4);

  // 件重 + 批号组合查找
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'JC260312A' });
  page.labelDraftKgChanged({ detail: '344.3' });
  await page.submitLabelFind();
  await flush(160);
  assert.equal(page.data.labelResult.matchText, '已知匹配 3 件 / 1.0329 吨');
  assert.equal(page.data.labelResult.hits[0].breakdownText, '龙山库 3 件');
  assert.equal(page.data.labelResult.reconciliation.otherText, '已知不匹配 35 件 / 11.1911 吨');
  assert.equal(page.data.labelResult.reconciliation.knownText, '已知匹配 3 件 / 1.0329 吨');
  assert.ok(
    env.calls.some(
      (call) =>
        call.kind === 'request' &&
        /\/stock\/buckets\?/.test(call.url) &&
        /page=1&pageSize=200&pieceWeightGrams=344300&hasStock=1&label=JC260312A$/.test(call.url),
    ),
  );
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：标签找货加载失败可重试，不把失败当无匹配', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  env.faults.label = { status: 500, code: 'INTERNAL_ERROR', message: '库存明细读取失败' };
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'JC260312A' });
  await page.submitLabelFind();
  await flush(120);
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelLoading, false);
  assert.equal(page.data.labelError, '库存明细读取失败');
  assert.equal(page.data.labelResult, null);
  env.faults.label = null;
  page.retryLabelSearch();
  await flush(120);
  assert.equal(page.data.labelError, '');
  assert.ok(page.data.labelResult);
  assert.equal(page.data.labelResult.matchText, '已知匹配 21 件 / 6.7949 吨');

  // 快照失败时打开明细：显示错误与重试，不展示 0 库存（换筛选让快照缓存失效，触发真实快照请求）
  env.faults.snapshot = { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' };
  page.clearLabelFilter();
  await flush(20);
  page.keywordChanged({ detail: 'ACR-H815D-22' });
  page.searchNow();
  await flush(60);
  const index = page.data.groups.findIndex((item) => item.productCode === 'ACR-H815D-22');
  page.openGroup({ currentTarget: { dataset: { index } } });
  await flush(60);
  assert.equal(page.data.view, 'detail');
  assert.equal(page.data.detailLoading, false);
  assert.equal(page.data.detailError, '库存读取失败');
  assert.equal(page.data.detail, null);
  env.faults.snapshot = null;
  page.retryDetail();
  await flush(120);
  assert.equal(page.data.detailError, '');
  assert.equal(page.data.detail.productCode, 'ACR-H815D-22');
  assert.equal(page.data.detail.bucketLayer.totalText, '35 件 / 11.3235 吨');
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：实际库存 / 条码资料双 tab，条码资料复用 D5 单码只读', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  // 初始只加载库存接口，不提前请求条码候选
  assert.equal(env.calls.some((call) => call.kind === 'request' && /catalog-owners/.test(call.url)), false);

  // 切到条码资料 tab → 加载已发布目录货主候选（不扫描库存/出库）
  page.switchTab(tap('catalog'));
  assert.equal(page.data.tab, 'catalog');
  await flush();
  assert.equal(page.data.catOwnersLoading, false);
  assert.equal(page.data.catOwnersError, '');
  assert.equal(page.data.catOwnersTotal, 2);
  assert.deepEqual(page.data.catOwnerNames, ['请选择货主', JC, JL]);
  assert.equal(env.calls.some((call) => call.kind === 'request' && /catalog-owners/.test(call.url)), true);
  // 未选货主直接查 → 提示先选货主，不发请求
  await page.catLookup();
  assert.equal(page.data.catError, '请先选择货主，再查询条码资料');
  assert.equal(page.data.catResult, null);

  // 选货主「加成新材料有限公司」→ 输入完整条码 → 精确查询
  page.catOwnerChange({ detail: { value: 1 } });
  assert.equal(page.data.catOwnerDisplayName, JC);
  page.catBarcodeChanged({ detail: '0012AB' });
  await page.catLookup();
  await flush();
  assert.equal(page.data.catError, '');
  assert.equal(page.data.catLoading, false);
  assert.equal(page.data.catResult.found, true);
  assert.equal(page.data.catResult.mapped, true);
  assert.equal(page.data.catResult.ownerName, JC);
  assert.equal(page.data.catResult.barcode, '0012AB');
  assert.equal(page.data.catResult.productLabel, `${H22_NAME} · ${H22_MODEL}`);
  assert.equal(page.data.catResult.weightText, '300.0 千克');
  assert.equal(
    page.data.catResult.remark,
    '当前条码资料，仅作参考；不证明实际库存，也不替代电脑端确认。',
  );
  const lookupCall = env.calls.filter((call) => call.kind === 'request').pop();
  assert.match(lookupCall.url, /\/miniapp\/catalog-lookup\?ownerCode=S0001&barcode=0012AB$/);

  // 未找到：正常结果（不是错误），不证明库存
  page.catBarcodeChanged({ detail: '9999999999999' });
  await page.catLookup();
  await flush();
  assert.equal(page.data.catError, '');
  assert.equal(page.data.catResult.found, false);
  assert.equal(page.data.catResult.statusText, '未找到');
  assert.equal(page.data.catResult.remark, '未匹配到有效商品，不会作为有效出库记录。');

  // 条码资料查询错误 → 展示错误，可重试恢复
  env.faults.lookup = { status: 500, code: 'INTERNAL_ERROR', message: '条码资料读取失败' };
  page.catBarcodeChanged({ detail: '0012AB' });
  await page.catLookup();
  await flush();
  assert.equal(page.data.catError.length > 0, true);
  assert.equal(page.data.catResult, null);
  env.faults.lookup = null;
  await page.catRetry();
  await flush();
  assert.equal(page.data.catError, '');
  assert.equal(page.data.catResult.found, true);

  // 货主候选错误 → 重试；关键词检索
  env.faults.owners = { status: 500, code: 'INTERNAL_ERROR', message: '货主候选读取失败' };
  page.catOwnerKeywordChanged({ detail: '甲纶' });
  await page.catSearchOwners();
  await flush();
  assert.equal(page.data.catOwnersError, '货主候选读取失败');
  env.faults.owners = null;
  await page.catRetryOwners();
  await flush();
  assert.equal(page.data.catOwnersError, '');
  assert.equal(page.data.catOwnersTotal, 1);
  assert.deepEqual(page.data.catOwnerNames, ['请选择货主', JL]);
  assert.equal(page.data.catOwnerDisplayName, '请选择货主');

  // 切回实际库存：保留原库存数据，不再重新请求 catalog 接口
  const before = env.calls.filter((call) => call.kind === 'request').length;
  page.switchTab(tap('inventory'));
  await flush(20);
  assert.equal(page.data.tab, 'inventory');
  assert.equal(page.data.groups.length, 4);
  assert.equal(env.calls.filter((call) => call.kind === 'request').length, before);
  assert.equal(env.unexpected.length, 0);
});

// ---------------------------------------------------------------------------
// 四、pages/catalog 兼容路由
// ---------------------------------------------------------------------------

test('S2-CATALOG 兼容页：已发布目录货主候选 + 完整条码精确查询，不碰库存/出库接口', async () => {
  const env = createEnv();
  const page = instantiate('pages/catalog/index');
  page.onLoad({});
  await flush();
  assert.equal(page.data.tab, 'catalog');
  assert.equal(page.data.ownersLoading, false);
  assert.equal(page.data.ownersError, '');
  assert.equal(page.data.ownersTotal, 2);
  assert.deepEqual(page.data.ownerNames, ['请选择货主', JC, JL]);
  assert.equal(page.data.barcodeMaxLength, 80);
  assert.equal(page.data.loading, false);
  assert.equal(page.data.result, null);
  let urls = env.calls.filter((call) => call.kind === 'request').map((call) => call.url);
  assert.equal(urls.some((url) => /\/stock\/buckets/.test(url)), false);
  assert.equal(urls.some((url) => /\/outbound(\?|$)/.test(url)), false);
  assert.equal(urls.some((url) => /\/miniapp\/stock/.test(url)), false);

  // 选货主 + 条码 → 查询命中
  page.ownerChange({ detail: { value: 1 } });
  assert.equal(page.data.ownerDisplayName, JC);
  page.barcodeChanged({ detail: '0012AB' });
  await page.lookup();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.result.ownerName, JC);
  assert.equal(page.data.result.productLabel, `${H22_NAME} · ${H22_MODEL}`);
  assert.equal(page.data.result.weightText, '300.0 千克');
  assert.equal(
    page.data.result.remark,
    '当前条码资料，仅作参考；不证明实际库存，也不替代电脑端确认。',
  );
  const last = env.calls.filter((call) => call.kind === 'request').pop();
  assert.match(last.url, /\/miniapp\/catalog-lookup\?ownerCode=S0001&barcode=0012AB$/);

  // 未选货主 / 空条码 → 校验提示，不发请求
  const before = env.calls.filter((call) => call.kind === 'request').length;
  page.ownerChange({ detail: { value: 0 } });
  assert.equal(page.data.result, null);
  await page.lookup();
  assert.equal(page.data.error, '请先选择货主，再查询条码资料');
  page.ownerChange({ detail: { value: 1 } });
  page.barcodeChanged({ detail: '   ' });
  await page.lookup();
  assert.equal(page.data.error, '条码不能为空白，请输入完整条码');
  assert.equal(env.calls.filter((call) => call.kind === 'request').length, before);

  // 关键词查货主 + 加载更多（分页用真实 total）
  page.ownerKeywordChanged({ detail: '' });
  await page.searchOwners();
  await flush();
  assert.equal(page.data.owners.length, 2);
  assert.equal(page.data.ownersHasMore, false);
  page.ownerKeywordChanged({ detail: '不存在' });
  await page.searchOwners();
  await flush();
  assert.equal(page.data.ownersTotal, 0);
  assert.equal(page.data.owners.length, 0);
  assert.deepEqual(page.data.ownerNames, ['请选择货主']);
  await page.resetOwnerSearch();
  await flush();
  assert.equal(page.data.owners.length, 2);

  // 查询失败 → 错误展示 + 重试
  page.ownerChange({ detail: { value: 2 } });
  page.barcodeChanged({ detail: '0012AB' });
  env.faults.lookup = { status: 500, code: 'INTERNAL_ERROR', message: '条码资料读取失败' };
  await page.lookup();
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error.length > 0, true);
  assert.equal(page.data.result, null);
  env.faults.lookup = null;
  await page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.result.found, false);
  assert.equal(page.data.result.ownerName, JL);

  // 切到“实际库存”→ 走既有库存 tab（switchTab），不新增路由
  page.switchTab({ currentTarget: { dataset: { tab: 'inventory' } } });
  const switched = env.calls.filter((call) => call.kind === 'switchTab');
  assert.equal(switched.length, 1);
  assert.equal(switched[0].opts.url, '/pages/stock/index');
  assert.equal(env.unexpected.length, 0);
});

// ---------------------------------------------------------------------------
// 五、文案与结构静态检查
// ---------------------------------------------------------------------------

function readPage(rel) {
  return fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
}

test('S2-STOCK 静态检查：用户可见文案无内部词/模拟能力，保留 loading/空/错/重试/禁用', () => {
  const stockWxml = readPage('pages/stock/index.wxml');
  const stockWxss = readPage('pages/stock/index.wxss');
  const stockJs = readPage('pages/stock/index.js');
  const catalogWxml = readPage('pages/catalog/index.wxml');
  const catalogJs = readPage('pages/catalog/index.js');
  const catalogWxss = readPage('pages/catalog/index.wxss');
  const stockViewSource = readPage('utils/stock-view.js');
  const catalogPanelSource = readPage('utils/catalog-panel.js');

  // 用户可见模板与投影文案：零内部实现词 / 旧流程 / 模拟扫码 / 整本目录
  // （stock-view.js 只扫去掉注释后的用户可见字符串部分；注释里说明服务端口径不属于界面文案）
  const stripXmlComments = (source) => source.replace(/<!--[\s\S]*?-->/g, '');
  const stockViewVisible = stockViewSource
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
  const visibleSources = [stripXmlComments(stockWxml), stripXmlComments(catalogWxml), stockViewVisible];
  const forbidden = [
    'stock_buckets',
    'stock_aggregate',
    '影子桶',
    '非影子桶',
    '服务端',
    '分页',
    '幂等',
    'UUID',
    'P13',
    'P12',
    'R6',
    'B9',
    '开发批次',
    '模拟扫码',
    '查下一包',
    '模拟扫一包',
    '整本目录',
    '当前目录资料',
    '回传',
    '计划变更',
    '未装',
  ];
  visibleSources.forEach((source) => {
    forbidden.forEach((word) => {
      assert.equal(source.includes(word), false, `用户可见内容不应包含内部词/旧流程：${word}`);
    });
  });
  // 商品卡/明细不直接渲染内部编码（模板只引用展示字段）
  assert.equal(stockWxml.includes('warehouseCode'), false);
  assert.equal(stockWxml.includes('ownerCode'), false);

  // 实际库存：双 tab/搜索/筛选/空态清除/标签找货/资料不足/账面核对/明细/件重校验
  [
    '实际库存',
    '条码资料',
    '搜货主、仓库、编码、品名或型号',
    '按标签找货',
    '按包/吨',
    '按件重',
    '两类库存分别统计，不相加',
    '清除筛选',
    '清除条件',
    '资料不足',
    '核对账面合计',
    '查件重明细',
    '批号或等级',
    '件重（千克）',
    '单包件重（千克）',
    '返回库存',
    '明细 ›',
    '正在加载库存',
    '重试',
    '加载更多',
  ].forEach((text) => {
    assert.equal(stockWxml.includes(text), true, `库存页缺少预期可见内容：${text}`);
  });
  // 结果分类文案由投影函数生成（同一套文案在明细与标签找货复用）
  ['已知匹配', '已知不匹配', '账面合计', '按件重合计', '两类库存分别核对、不相加；资料不足不等于零。'].forEach((text) => {
    assert.equal(stockViewVisible.includes(text), true, `库存投影缺少预期可见文案：${text}`);
  });

  // 禁用态与加载态保留
  assert.ok(stockWxml.includes('disabled="{{labelLoading}}"'));
  assert.ok(stockWxml.includes('loading="{{labelLoading}}"'));
  assert.ok(stockWxml.includes('disabled="{{catLoading || catOwnersLoading || !catOwners.length}}"'));
  assert.ok(stockWxml.includes('loading="{{catLoading}}"'));
  assert.ok(stockWxml.includes('loading="{{catOwnersLoadingMore}}"'));
  assert.ok(stockWxml.includes('<van-loading'));
  assert.ok(stockWxml.includes('<van-empty'));
  assert.ok(stockWxml.includes('bindtap="retry"'));
  assert.ok(stockWxml.includes('retryDetail'));
  assert.ok(stockWxml.includes('retryLabelSearch'));
  assert.ok(catalogWxml.includes('disabled="{{loading || ownersLoading || !owners.length}}"'));
  assert.ok(catalogWxml.includes('<van-loading'));
  assert.ok(catalogWxml.includes('bindtap="retry"'));
  assert.ok(catalogWxml.includes('bindtap="retryOwners"'));

  // 不恢复模拟扫码/整本目录/型号全量/关联库存：条码资料只有单码输入，无扫码按钮/列表
  [stockWxml, catalogWxml].forEach((source) => {
    assert.equal(source.includes('scanCode'), false);
    assert.equal(source.includes('模拟'), false);
    assert.equal(source.includes('查看该货主的该商品库存'), false);
    assert.equal(source.includes('全部条码'), false);
  });

  // 使用既有主题 token 与 Vant，不引新库/新字体/裸色
  assert.ok(stockWxss.includes('var(--color-'));
  assert.ok(catalogWxss.includes('var(--color-'));
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(stockWxss), false, '库存页样式不应出现裸色值');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(catalogWxss), false, '条码资料页样式不应出现裸色值');
  assert.equal(/@font-face|font-family\s*:/.test(stockWxss + catalogWxss), false);
  // 页面配置：标题中文、下拉刷新保留
  const stockJson = JSON.parse(readPage('pages/stock/index.json'));
  const catalogJson = JSON.parse(readPage('pages/catalog/index.json'));
  assert.equal(stockJson.navigationBarTitleText, '库存');
  assert.equal(catalogJson.navigationBarTitleText, '条码资料');
  assert.equal(stockJson.enablePullDownRefresh, true);
  // 不编辑共享 present/api；仅新增本地视图模块
  assert.equal(stockJs.includes('present.js'), false);
  assert.ok(stockJs.includes("require('../../utils/stock-view')"));
  // 兼容字段仍在（旧测试/外部依赖）
  ['aggregateItems', 'bucketItems', 'aggregateCount', 'bucketCount', 'aggregateTotal', 'bucketTotal', 'hasMore'].forEach((key) => {
    assert.ok(stockJs.includes(`${key}:`), `库存页应保留兼容字段 ${key}`);
  });
  // 只读声明：不出现任何写方法调用
  ['saveWorkList', 'addWorkItem', 'removeWorkItem', 'replaceWorkItem', 'createWorkSession', 'listBucketOptions'].forEach((name) => {
    assert.equal(stockJs.includes(name), false);
    assert.equal(catalogJs.includes(name), false);
  });
  assert.ok(catalogPanelSource.includes('listCatalogOwners'));
  assert.ok(catalogPanelSource.includes('catalogLookup'));
  assert.equal(stockViewSource.includes('wx.'), false, 'stock-view 应为纯函数模块');
});
