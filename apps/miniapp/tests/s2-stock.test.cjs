/**
 * P13-WX S2 / S2FS 库存 + 条码资料定向测试（只读）。
 *
 * 覆盖：
 * 1) utils/stock-view.js 纯函数：件重解析/非法校验、批号或等级匹配、已知匹配/已知不匹配/资料不足分类、
 *    两类库存分列不混层、账面核对、商品明细与按标签找货投影、完整快照才可投影；
 * 2) utils/stock-snapshot.js 纯函数：单请求一致快照参数、complete/snapshotVersion/上限/行=total=summary 校验、
 *    标签匹配块校验与明确拒绝；
 * 3) pages/stock：统一 GET /miniapp/stock/snapshot 单请求（列表/明细窄查询/按标签找货），
 *    请求数不随原分页数增长；不出现多快照混拼；超限/不完整/失败/校验不通过不显示 0/完整/错误余额，可刷新/缩小范围；
 *    双击变更夹具下标签已知匹配/资料不足/账面核对来自同一快照且刷新可解释；
 *    搜索优先 + 双 tab、货主/仓库筛选、空态/清除、双层汇总、商品明细、查件重明细、加载/错/重试/禁用；
 * 4) pages/catalog：兼容路由复用 D5 单码只读（已发布货主候选 + 完整条码精确查询），不碰库存/出库接口；
 * 5) 文案与结构静态检查：无内部词、无模拟扫码/整本目录、保留 loading/空/错/重试/disabled、无旧串行扫描调用。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const { STORAGE_KEYS } = require('../utils/constants');
const stockView = require('../utils/stock-view');
const stockSnapshot = require('../utils/stock-snapshot');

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
// S2FS-R1 合成仓库夹具：仓库名互为子串（一号库/十一号库）与同名不同 code（W03/W04）
// ---------------------------------------------------------------------------

const R1_PRODUCT_CODE = 'ACR-WH-TEST';
const R1_PRODUCT_NAME = '腈纶短纤（仓库范围）';

const R1_SUB_AGGREGATE = [
  aggregateRow('r1-agg-w01', 'W01', '一号库', 'S0001', JC, R1_PRODUCT_CODE, R1_PRODUCT_NAME, H22_MODEL, 5, 1600000),
  aggregateRow('r1-agg-w02', 'W02', '十一号库', 'S0001', JC, R1_PRODUCT_CODE, R1_PRODUCT_NAME, H22_MODEL, 7, 2240000),
];

const R1_SUB_BUCKETS = [
  bucketRow('r1-b-w01', 'W01', '一号库', 'S0001', JC, R1_PRODUCT_CODE, R1_PRODUCT_NAME, H22_MODEL, 'MM-01', '一等品', 300000, 5),
  bucketRow('r1-b-w02', 'W02', '十一号库', 'S0001', JC, R1_PRODUCT_CODE, R1_PRODUCT_NAME, H22_MODEL, 'MM-01', '一等品', 300000, 7),
];

const R1_SUB_WAREHOUSES_RESPONSE = {
  asOf: AS_OF,
  aggregate: { packages: 12, weightGrams: 3840000, productCount: 1 },
  buckets: { pieces: 12, weightGrams: 3600000, productCount: 1 },
  warehouses: [
    {
      warehouseCode: 'W01',
      warehouseName: '一号库',
      aggregate: { packages: 5, weightGrams: 1600000, productCount: 1 },
      buckets: { pieces: 5, weightGrams: 1500000, productCount: 1 },
    },
    {
      warehouseCode: 'W02',
      warehouseName: '十一号库',
      aggregate: { packages: 7, weightGrams: 2240000, productCount: 1 },
      buckets: { pieces: 7, weightGrams: 2100000, productCount: 1 },
    },
  ],
};

const R1_SAME_AGGREGATE = [
  aggregateRow('r1-agg-w03', 'W03', '一号库', 'S0001', JC, R1_PRODUCT_CODE, R1_PRODUCT_NAME, H22_MODEL, 3, 960000),
  aggregateRow('r1-agg-w04', 'W04', '一号库', 'S0001', JC, R1_PRODUCT_CODE, R1_PRODUCT_NAME, H22_MODEL, 4, 1280000),
];

const R1_SAME_BUCKETS = [
  bucketRow('r1-b-w03', 'W03', '一号库', 'S0001', JC, R1_PRODUCT_CODE, R1_PRODUCT_NAME, H22_MODEL, 'MM-01', '一等品', 300000, 3),
  bucketRow('r1-b-w04', 'W04', '一号库', 'S0001', JC, R1_PRODUCT_CODE, R1_PRODUCT_NAME, H22_MODEL, 'MM-01', '一等品', 300000, 4),
];

const R1_SAME_WAREHOUSES_RESPONSE = {
  asOf: AS_OF,
  aggregate: { packages: 7, weightGrams: 2240000, productCount: 1 },
  buckets: { pieces: 7, weightGrams: 2100000, productCount: 1 },
  warehouses: [
    {
      warehouseCode: 'W03',
      warehouseName: '一号库',
      aggregate: { packages: 3, weightGrams: 960000, productCount: 1 },
      buckets: { pieces: 3, weightGrams: 900000, productCount: 1 },
    },
    {
      warehouseCode: 'W04',
      warehouseName: '一号库',
      aggregate: { packages: 4, weightGrams: 1280000, productCount: 1 },
      buckets: { pieces: 4, weightGrams: 1200000, productCount: 1 },
    },
  ],
};

// ---------------------------------------------------------------------------
// S2FS-R2 合成标签夹具：MM-01 2 件、JC-01 3 件、JC-03 7 件（合计 12 件，JC-03 跨仓）
// ---------------------------------------------------------------------------

const R2_PRODUCT_CODE = 'ACR-MM-TEST';
const R2_PRODUCT_NAME = '腈纶短纤（标签匹配）';

const R2_BUCKETS = [
  bucketRow('r2-mm01', 'WH1', '龙山库', 'S0001', JC, R2_PRODUCT_CODE, R2_PRODUCT_NAME, H22_MODEL, 'MM-01', '一等品', 300000, 2),
  bucketRow('r2-jc01', 'WH1', '龙山库', 'S0001', JC, R2_PRODUCT_CODE, R2_PRODUCT_NAME, H22_MODEL, 'JC-01', '二等品', 320000, 3),
  bucketRow('r2-jc03', 'WH2', '二号库', 'S0001', JC, R2_PRODUCT_CODE, R2_PRODUCT_NAME, H22_MODEL, 'JC-03', '优等品', 344300, 7),
];

const R2_MISSING_BUCKETS = [
  bucketRow('r2m-mm', 'WH1', '龙山库', 'S0001', JC, 'ACR-MM-MISS', '腈纶短纤（缺字段）', H22_MODEL, 'MM-01', '一等品', 300000, 2),
  bucketRow('r2m-jc', 'WH1', '龙山库', 'S0001', JC, 'ACR-MM-MISS', '腈纶短纤（缺字段）', H22_MODEL, 'JC-01', '一等品', 300000, 3),
  bucketRow('r2m-missing', 'WH1', '龙山库', 'S0001', JC, 'ACR-MM-MISS', '腈纶短纤（缺字段）', H22_MODEL, null, null, 300000, 1),
];

// ---------------------------------------------------------------------------
// 一致快照模拟服务（按 fs-readmodel 契约：单请求、同快照两层行/汇总 + labelMatch + snapshotVersion）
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

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function versionOf(payload) {
  return `sha256:${crypto.createHash('sha256').update(stableStringify(payload), 'utf8').digest('hex')}`;
}

function sumBy(rows, field) {
  return rows.reduce((total, row) => total + Number(row[field] || 0), 0);
}

function aggregateSummary(rows) {
  return {
    packages: sumBy(rows, 'packages'),
    weightGrams: sumBy(rows, 'weightGrams'),
    productCount: new Set(rows.map((row) => row.productCode)).size,
  };
}

function bucketSummary(rows) {
  return {
    pieces: sumBy(rows, 'pieces'),
    weightGrams: sumBy(rows, 'weightGrams'),
    productCount: new Set(rows.map((row) => row.productCode)).size,
  };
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

function rowInScope(row, query, isBucket) {
  const owners = queryOwners(query);
  if (owners.length && owners.indexOf(row.ownerCode) < 0) return false;
  if (query.ownerCode && row.ownerCode !== query.ownerCode) return false;
  if (query.warehouseCode && row.warehouseCode !== query.warehouseCode) return false;
  if (query.productCode && row.productCode !== query.productCode) return false;
  if (!matchWarehouse(row, query.warehouse)) return false;
  if (!matchProduct(row, query.product)) return false;
  if (query.keyword) {
    const fields = [row.ownerName, row.warehouseName, row.productCode, row.productName, row.productModel];
    if (isBucket) fields.push(row.batchNo);
    if (!fields.some((value) => includesText(value, query.keyword))) return false;
  }
  return true;
}

function createEnv(options = {}) {
  const calls = [];
  const store = new Map([[STORAGE_KEYS.token, 'fixture-token']]);
  const state = {
    asOf: options.asOf || AS_OF,
    aggregate: JSON.parse(JSON.stringify(options.aggregate || AGGREGATE_FIXTURE)),
    buckets: JSON.parse(JSON.stringify(options.buckets || BUCKET_FIXTURE)),
  };
  const limits = Object.assign(
    { aggregateRows: 200, bucketRows: 200, labelRows: 200 },
    options.limits || {},
  );
  const warehousesResponse = options.warehousesResponse || WAREHOUSES_RESPONSE;
  const faults = {
    snapshot: null,
    owners: null,
    warehouses: null,
    lookup: null,
  };
  const env = {
    calls,
    faults,
    limits,
    state,
    unexpected: [],
    snapshotCalls: [],
    ownerDirectoryCalls: [],
    snapshotResponses: [],
    lastSnapshotResponse: null,
    lastSnapshotVersion: '',
    tamper: null,
    forceIncomplete: false,
  };

  const replyOk = (opts, data) => opts.success({ statusCode: 200, data: { code: 'OK', message: 'OK', data } });
  const replyError = (opts, fault) => {
    opts.success({
      statusCode: fault.status || 500,
      data: { code: fault.code || 'INTERNAL_ERROR', message: fault.message || '读取失败' },
    });
  };

  env.snapshot = (rawQuery) => {
    const query = rawQuery || {};
    const aggregateRows = state.aggregate.filter((row) => rowInScope(row, query, false));
    const bucketRows = state.buckets.filter((row) => rowInScope(row, query, true));
    const labelText = query.label ? String(query.label) : '';
    const hasWeight = query.pieceWeightGrams !== undefined && query.pieceWeightGrams !== '';
    const labelRequested = Boolean(labelText) || hasWeight;
    let matched = [];
    if (labelRequested) {
      matched = bucketRows.filter((row) => {
        if (labelText && !(includesText(row.batchNo, labelText) || includesText(row.grade, labelText))) return false;
        if (hasWeight && Number(row.pieceWeightGrams) !== Number(query.pieceWeightGrams)) return false;
        return true;
      });
    }
    const aggregateComplete = aggregateRows.length <= limits.aggregateRows;
    const bucketComplete = bucketRows.length <= limits.bucketRows;
    const labelComplete = !labelRequested || matched.length <= limits.labelRows;
    let complete = aggregateComplete && bucketComplete && labelComplete;
    if (env.forceIncomplete) complete = false;
    const payload = {
      complete,
      limits: Object.assign({}, limits),
      aggregate: {
        items: complete ? aggregateRows : [],
        total: aggregateRows.length,
        complete: aggregateComplete,
        summary: aggregateSummary(aggregateRows),
      },
      buckets: {
        items: complete ? bucketRows : [],
        total: bucketRows.length,
        complete: bucketComplete,
        summary: bucketSummary(bucketRows),
      },
      labelMatch: labelRequested
        ? {
            label: labelText || null,
            pieceWeightGrams: hasWeight ? Number(query.pieceWeightGrams) : null,
            items: complete ? matched : [],
            total: matched.length,
            complete: labelComplete,
            summary: bucketSummary(matched),
          }
        : null,
    };
    if (typeof env.tamper === 'function') env.tamper(payload);
    const result = Object.assign(
      { asOf: state.asOf, snapshotVersion: versionOf(payload) },
      payload,
    );
    env.lastSnapshotResponse = result;
    env.lastSnapshotVersion = result.snapshotVersion;
    env.snapshotResponses.push(result);
    return result;
  };

  env.mutate = (updater) => {
    updater(state);
  };

  env.request = (opts) => {
    calls.push({ kind: 'request', method: opts.method || 'GET', url: opts.url, data: opts.data });
    const url = opts.url;
    const query = parseQuery(url);

    if (/\/miniapp\/stock\/snapshot(\?|$)/.test(url)) {
      env.snapshotCalls.push(url);
      if (faults.snapshot) return replyError(opts, faults.snapshot);
      return replyOk(opts, env.snapshot(query));
    }
    if (/\/miniapp\/stock\/warehouses(\?|$)/.test(url)) {
      if (faults.warehouses) return replyError(opts, faults.warehouses);
      return replyOk(opts, warehousesResponse);
    }
    if (/\/miniapp\/stock(\?|$)/.test(url)) {
      env.unexpected.push(url);
      return replyError(opts, { status: 599, message: `不应再调用旧的库存分页接口：${url}` });
    }
    if (/\/stock\/buckets(\?|$)/.test(url)) {
      if (query.hasStock || query.label || query.pieceWeightGrams !== undefined) {
        env.unexpected.push(url);
        return replyError(opts, { status: 599, message: `不应再调用旧的标签/件重查询：${url}` });
      }
      env.ownerDirectoryCalls.push(url);
      if (faults.owners) return replyError(opts, faults.owners);
      const page = Math.max(1, Number(query.page) || 1);
      const pageSize = Math.max(1, Number(query.pageSize) || 20);
      const allRows = state.buckets.map((row) => Object.assign({}, row, { id: row.key, batchId: null, lastInboundAt: null }));
      return replyOk(opts, {
        items: allRows.slice((page - 1) * pageSize, page * pageSize),
        total: allRows.length,
        page,
        pageSize,
        summary: bucketSummary(state.buckets),
        asOf: state.asOf,
      });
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
      const hit = query.barcode === CATALOG_BARCODE.barcode && query.ownerCode === CATALOG_BARCODE.ownerCode;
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

function snapshotUrlCalls(env) {
  return env.calls.filter((call) => call.kind === 'request' && /\/miniapp\/stock\/snapshot(\?|$)/.test(call.url)).map((call) => call.url);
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

/** 模拟用户点击商品卡：库存列表只做一次 wx.navigateTo，并取出明细原生页的 onLoad options。 */
function detailOptionsFromList(listPage, env, eventOrIndex) {
  const event =
    typeof eventOrIndex === 'number'
      ? { currentTarget: { dataset: { index: eventOrIndex } } }
      : eventOrIndex || { currentTarget: { dataset: { index: 0 } } };
  const before = env.calls.filter((call) => call.kind === 'navigateTo').length;
  listPage.openGroup(event);
  const navs = env.calls.filter((call) => call.kind === 'navigateTo');
  assert.equal(navs.length, before + 1, 'openGroup 应仅导航一次到商品库存明细页');
  const url = navs[navs.length - 1].opts.url;
  assert.match(url, /^\/pages\/stock-detail\/index(\?|$)/, '应导航到独立原生明细页');
  const rawQuery = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
  const options = {};
  rawQuery
    .split('&')
    .filter(Boolean)
    .forEach((pair) => {
      const at = pair.indexOf('=');
      const key = at >= 0 ? pair.slice(0, at) : pair;
      const value = at >= 0 ? pair.slice(at + 1) : '';
      options[decodeURIComponent(key)] = value;
    });
  return { url, options };
}

/** 点击商品卡并实例化独立明细页（onLoad 自行窄查询快照 + 仓库候选）。 */
function openDetailPage(listPage, env, eventOrIndex) {
  const { url, options } = detailOptionsFromList(listPage, env, eventOrIndex);
  const detailPage = instantiate('pages/stock-detail/index');
  detailPage.onLoad(options);
  return { detailPage, url, options };
}

/** 模拟系统导航返回：明细页卸载，库存列表 onShow 重新读取一致快照（保留筛选）。 */
function backToStockList(detailPage, listPage) {
  detailPage.onUnload();
  listPage.onShow();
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

/** 断言页面不显示零、不显示部分/完整余额、不残留旧结果。 */
function assertNoInventoryShown(page) {
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.snapshotReady, false);
  assert.equal(page.data.snapshotVersion, '');
  assert.equal(page.data.groupCountText, '—');
  assert.equal(page.data.overviewAggregatePackagesText, '—');
  assert.equal(page.data.overviewAggregateWeightText, '—');
  assert.equal(page.data.overviewAggregateProductCountText, '—');
  assert.equal(page.data.overviewBucketPiecesText, '—');
  assert.equal(page.data.overviewBucketWeightText, '—');
  assert.equal(page.data.overviewBucketProductCountText, '—');
  assert.equal(page.data.overviewAsOfText, '—');
  assert.equal(page.data.aggregateSummaryPackagesText, '—');
  assert.equal(page.data.bucketSummaryPiecesText, '—');
  assert.equal(page.data.labelResult, null);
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

test('S2-STOCK 纯函数：批号或等级匹配与服务端谓词严格同口径（不删 mm/dtex、不拆词、缺字段资料不足）', () => {
  const both = { batchNo: 'JC260312A', grade: '一等品' };
  const gradeOnly = { batchNo: null, grade: '优等品' };
  const none = { batchNo: null, grade: null };
  assert.equal(stockView.bucketBatchState(both, ''), 'yes');
  assert.equal(stockView.bucketBatchState(both, 'jc260312a'), 'yes');
  assert.equal(stockView.bucketBatchState(both, '一等'), 'yes');
  assert.equal(stockView.bucketBatchState(both, 'ＪＣ２６０３１２Ａ'), 'yes');
  // 服务端按整串忽略大小写包含（不按空白拆词、不做 ×/x 归一）。
  assert.equal(stockView.bucketBatchState(both, 'JC 260312'), 'no');
  assert.equal(stockView.bucketBatchState(both, 'JC260318B'), 'no');
  assert.equal(stockView.bucketBatchState(both, '合格品'), 'no');
  assert.equal(stockView.bucketBatchState(gradeOnly, 'JC260312A'), 'unknown');
  assert.equal(stockView.bucketBatchState(gradeOnly, '优等'), 'yes');
  assert.equal(stockView.bucketBatchState(gradeOnly, '一等品'), 'unknown');
  assert.equal(stockView.bucketBatchState(none, '一等品'), 'unknown');
  assert.equal(stockView.bucketBatchState(both, 'JC260312A 一等品'), 'no');
  assert.equal(stockView.bucketBatchState(both, 'JC260312A 优等品'), 'no');

  // 回归 R2：旧 normalizeToken 删除 mm/dtex/空白后把 MM-01 与 JC-01 都归一到 -01，或把 MM/dtex 归一为空后全匹配。
  const mm = { batchNo: 'MM-01', grade: '一等品' };
  const jc = { batchNo: 'JC-01', grade: '一等品' };
  assert.equal(stockView.bucketBatchState(mm, 'MM-01'), 'yes');
  assert.equal(stockView.bucketBatchState(mm, 'mm-01'), 'yes');
  assert.equal(stockView.bucketBatchState(mm, 'ＭＭ－０１'), 'yes');
  assert.equal(stockView.bucketBatchState(mm, 'MM'), 'yes');
  assert.equal(stockView.bucketBatchState(jc, 'MM-01'), 'no');
  assert.equal(stockView.bucketBatchState(jc, 'MM'), 'no');
  assert.equal(stockView.bucketBatchState(mm, 'MM-01dtex'), 'no');
  assert.equal(stockView.bucketBatchState(mm, 'dtex'), 'no');
  assert.equal(stockView.normalizeToken('MM-01dtex'), 'mm-01dtex');
  assert.equal(stockView.normalizeToken('MM-01dtex').includes('mm'), true);
  assert.equal(stockView.matchesWords('MM-01', ['JC-01']), false);
  assert.equal(stockView.matchesWords('dtex', ['MM-01', 'JC-01']), false);
  assert.equal(stockView.matchesWords('MM', ['MM-01']), true);
  // 服务端 contains 对 ! % _ 做字面转义；本地回退按字面包含，不把通配符当家。
  assert.equal(stockView.matchesWords('100%', ['100%纯']), true);
  assert.equal(stockView.matchesWords('100%', ['1000']), false);
  assert.equal(stockView.matchesWords('A_B', ['A_B']), true);
  assert.equal(stockView.matchesWords('A_B', ['AXB']), false);
  assert.equal(stockView.labelMatchApplies({ batch: '', kg: '' }, { items: [], label: null, pieceWeightGrams: null }), false);
  const unit = { batchNo: 'Dtex-100', grade: '优等品' };
  assert.equal(stockView.bucketBatchState(unit, 'dtex-100'), 'yes');
  assert.equal(stockView.bucketBatchState(unit, 'ＤＴＥＸ－１００'), 'yes');
  assert.equal(stockView.bucketBatchState(unit, 'dtex100'), 'no');
});

test('S2-STOCK 纯函数：按件重库存行分类与“资料不足不当 0”', () => {
  const row = { batchNo: 'JC260312A', grade: '一等品', pieceWeightGrams: 344300, pieces: 3 };
  const missing = { batchNo: null, grade: null, pieceWeightGrams: 344300, pieces: 1 };
  const other = { batchNo: 'JC260318B', grade: '二等品', pieceWeightGrams: 320000, pieces: 5 };
  assert.equal(stockView.classifyBucketRow(row, { batch: '', kg: '' }), 'known');
  assert.equal(stockView.classifyBucketRow(row, { batch: 'JC260312A', kg: '' }), 'known');
  assert.equal(stockView.classifyBucketRow(row, { batch: '', kg: '344.3' }), 'known');
  assert.equal(stockView.classifyBucketRow(missing, { batch: 'JC260312A', kg: '320.0' }), 'other');
  assert.equal(stockView.classifyBucketRow(missing, { batch: 'JC260312A', kg: '344.3' }), 'unknown');
  assert.equal(stockView.classifyBucketRow(other, { batch: 'JC260312A', kg: '' }), 'other');
  assert.equal(stockView.classifyBucketRow(other, { batch: 'JC260318B', kg: '' }), 'known');
  // 回归 R2：MM-01 不再命中 JC-01；dtex/MM 等不再被删成空后全匹配。
  const mmRow = { batchNo: 'MM-01', grade: '一等品', pieceWeightGrams: 300000, pieces: 2 };
  const jcRow = { batchNo: 'JC-01', grade: '一等品', pieceWeightGrams: 300000, pieces: 3 };
  assert.equal(stockView.classifyBucketRow(jcRow, { batch: 'MM-01', kg: '' }), 'other');
  assert.equal(stockView.classifyBucketRow(mmRow, { batch: 'MM', kg: '' }), 'known');
  assert.equal(stockView.classifyBucketRow(jcRow, { batch: 'MM', kg: '' }), 'other');
  assert.equal(stockView.classifyBucketRow(mmRow, { batch: 'dtex', kg: '' }), 'other');
  assert.equal(stockView.classifyBucketRow(mmRow, { batch: 'MM-01dtex', kg: '' }), 'other');
  assert.equal(stockView.filterInvalid({ batch: '', kg: '1.23' }), true);
  assert.equal(stockView.filterInvalidText({ batch: '', kg: '1.23' }), stockView.INVALID_WEIGHT_TEXT);
  assert.equal(stockView.filterInvalid({ batch: 'MM-01', kg: '' }), false);
  assert.equal(stockView.INVALID_LABEL_TEXT.length > 0, true);
});

// ---------------------------------------------------------------------------
// 二、纯函数：一致快照校验与请求参数
// ---------------------------------------------------------------------------

test('S2-STOCK 快照校验：完整通过；超限/缺版本/部分行/汇总不一致/标签不一致全部拒绝', () => {
  const env = createEnv();
  const valid = env.snapshot({});
  const ok = stockSnapshot.validateSnapshot(valid);
  assert.equal(ok.ok, true);
  assert.equal(ok.labelProblem, null);
  assert.equal(ok.snapshot.snapshotVersion, valid.snapshotVersion);
  assert.match(ok.snapshot.snapshotVersion, /^sha256:[0-9a-f]{64}$/);
  assert.equal(ok.snapshot.aggregate.items.length, 4);
  assert.equal(ok.snapshot.buckets.items.length, 13);

  // 顶层 complete=false（超限）：拒绝，明确为 incomplete。
  const over = stockSnapshot.validateSnapshot(Object.assign({}, valid, { complete: false }));
  assert.equal(over.ok, false);
  assert.equal(over.kind, 'incomplete');

  // 缺 snapshotVersion / 非法版本 → invalid。
  assert.equal(stockSnapshot.validateSnapshot(Object.assign({}, valid, { snapshotVersion: '' })).ok, false);
  assert.equal(stockSnapshot.validateSnapshot(Object.assign({}, valid, { snapshotVersion: 'v1' })).kind, 'invalid');

  // 汇总与行不一致（错误余额）→ invalid。
  const wrongSummary = JSON.parse(JSON.stringify(valid));
  wrongSummary.aggregate.summary.packages += 1;
  const badAgg = stockSnapshot.validateSnapshot(wrongSummary);
  assert.equal(badAgg.ok, false);
  assert.equal(badAgg.kind, 'invalid');
  const wrongBucket = JSON.parse(JSON.stringify(valid));
  wrongBucket.buckets.summary.weightGrams += 100;
  assert.equal(stockSnapshot.validateSnapshot(wrongBucket).kind, 'invalid');

  // 有 total 但行被截断 → 不完整拒绝；行多于 total → 不一致拒绝。
  const partial = JSON.parse(JSON.stringify(valid));
  partial.aggregate.items = partial.aggregate.items.slice(0, 2);
  const partialCheck = stockSnapshot.validateSnapshot(partial);
  assert.equal(partialCheck.ok, false);
  assert.equal(partialCheck.kind, 'incomplete');
  const extra = JSON.parse(JSON.stringify(valid));
  extra.buckets.total -= 1;
  assert.equal(stockSnapshot.validateSnapshot(extra).kind, 'invalid');

  // 层 complete=false 而顶层谎称为 true → 拒绝。
  const layerLie = JSON.parse(JSON.stringify(valid));
  layerLie.buckets.complete = false;
  assert.equal(stockSnapshot.validateSnapshot(layerLie).kind, 'incomplete');

  // 单层 total 超 limits → 拒绝（即使 complete=true）。
  const tooMany = JSON.parse(JSON.stringify(valid));
  tooMany.buckets.complete = true;
  tooMany.limits.bucketRows = 5;
  assert.equal(stockSnapshot.validateSnapshot(tooMany).kind, 'incomplete');

  // 标签匹配块：超限/不一致单独拒绝（基础两层仍完整）；不返回部分已知匹配。
  const labelValid = env.snapshot({ label: 'JC260312A' });
  const labelOk = stockSnapshot.validateSnapshot(labelValid);
  assert.equal(labelOk.ok, true);
  assert.equal(labelOk.labelProblem, null);
  assert.equal(labelOk.snapshot.labelMatch.total, 6);
  assert.equal(labelOk.snapshot.labelMatch.summary.pieces, 21);
  const labelBad = JSON.parse(JSON.stringify(labelValid));
  labelBad.labelMatch.summary.pieces = 99;
  const labelBadCheck = stockSnapshot.validateSnapshot(labelBad);
  assert.equal(labelBadCheck.ok, true);
  assert.equal(labelBadCheck.labelProblem.kind, 'invalid');
  assert.equal(labelBadCheck.labelProblem.message, stockSnapshot.SNAPSHOT_TEXT.labelInvalidText);
  assert.equal(labelBadCheck.snapshot.labelMatch, null, '不一致的标签匹配不得透传给页面');
  const labelPartial = JSON.parse(JSON.stringify(labelValid));
  labelPartial.labelMatch.complete = false;
  labelPartial.labelMatch.items = [];
  const labelPartialCheck = stockSnapshot.validateSnapshot(labelPartial);
  assert.equal(labelPartialCheck.labelProblem.kind, 'incomplete');
  assert.equal(labelPartialCheck.labelProblem.message, stockSnapshot.SNAPSHOT_TEXT.labelBlockedText);

  // 标签匹配判定：回显 label/pieceWeightGrams 与当前条件一致即由服务端同快照结果主导（含多词、仅件重）。
  const weightValid = env.snapshot({ pieceWeightGrams: 344300 });
  const multiValid = env.snapshot({ label: 'JC260312A 一等品' });
  assert.equal(stockSnapshot.useServerLabelMatch({ batch: 'JC260312A', kg: '' }, labelValid.labelMatch), true);
  assert.equal(stockSnapshot.useServerLabelMatch({ batch: 'jc260312a', kg: '' }, labelValid.labelMatch), true);
  assert.equal(stockSnapshot.useServerLabelMatch({ batch: '', kg: '344.3' }, weightValid.labelMatch), true);
  assert.equal(stockSnapshot.useServerLabelMatch({ batch: '', kg: '344.3' }, labelValid.labelMatch), false);
  assert.equal(stockSnapshot.useServerLabelMatch({ batch: 'JC260312A 一等品', kg: '' }, multiValid.labelMatch), true);
  assert.equal(stockSnapshot.useServerLabelMatch({ batch: 'JC260312A', kg: '' }, multiValid.labelMatch), false);
  assert.equal(stockSnapshot.useServerLabelMatch({ batch: 'JC260312A', kg: '' }, null), false);

  // 请求参数：去掉空值；仅合法正整数克；明细窄查询参数透传。
  assert.deepEqual(
    stockSnapshot.buildSnapshotQuery({
      owner: 'S0001',
      warehouse: '',
      product: ' ACR ',
      keyword: '',
      ownerCode: 'S0001',
      productCode: 'ACR-H815D-22',
      label: ' JC ',
      pieceWeightGrams: 344300,
    }),
    { owner: 'S0001', product: 'ACR', ownerCode: 'S0001', productCode: 'ACR-H815D-22', label: 'JC', pieceWeightGrams: 344300 },
  );
  assert.deepEqual(stockSnapshot.buildSnapshotQuery({ pieceWeightGrams: 0, label: '   ' }), {});
});

test('S2-STOCK 纯函数：商品分组两层分列、不混层相加、汇总取服务端口径；不完整不投影', () => {
  const groups = stockView.buildGroups(AGGREGATE_FIXTURE, BUCKET_FIXTURE);
  assert.equal(groups.length, 4);
  const overview = stockView.buildOverview({
    groups,
    complete: true,
    aggregateSummary: { packages: 85, weightGrams: 27200000, productCount: 3 },
    bucketSummary: { pieces: 38, weightGrams: 12224000, productCount: 2 },
    asOf: AS_OF,
  });
  assert.equal(overview.blocked, false);
  assert.equal(overview.countText, '4 项商品 · 2 个仓库');
  assert.equal(overview.summary.aggregate.packagesText, '85 包');
  assert.equal(overview.summary.aggregate.weightText, '27.2000 吨');
  assert.equal(overview.summary.aggregate.productCountText, '3 个商品');
  assert.equal(overview.summary.buckets.piecesText, '38 件');
  assert.equal(overview.summary.buckets.weightText, '12.2240 吨');
  assert.equal(overview.summary.buckets.productCountText, '2 个商品');

  // 不完整/超限绝不投影部分行、“已显示”式结论或 0 余额。
  const partial = stockView.buildOverview({
    groups,
    complete: false,
    aggregateSummary: { packages: 999, weightGrams: 27200000, productCount: 3 },
    bucketSummary: { pieces: 5, weightGrams: 12224000, productCount: 2 },
    asOf: AS_OF,
  });
  assert.equal(partial.blocked, true);
  assert.deepEqual(partial.groups, []);
  assert.equal(partial.countText, '');
  assert.equal(partial.summary.aggregate.packagesText, '—');
  assert.equal(partial.summary.buckets.piecesText, '—');
  assert.equal(JSON.stringify(partial).includes('已显示'), false);
  assert.equal(JSON.stringify(partial).includes('0 包'), false);
  assert.equal(JSON.stringify(partial).includes('0 件'), false);

  const mixed = overview.groups.find((item) => item.productCode === 'ACR-H815D-22');
  assert.equal(mixed.ownerName, JC);
  assert.equal(mixed.subTitle, 'ACR-H815D-22 · H815D 2.2D×51mm');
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

  const invalid = stockView.buildDetail(mixed, { batch: '', kg: '1.23' }, { expandedKeys: {} });
  assert.equal(invalid.invalid, true);
  assert.equal(invalid.invalidText, '件重须为正数，精确到 0.1 千克。');
  assert.equal(invalid.validActive, false);
  assert.equal(invalid.reconciliation, null);
  assert.equal(invalid.matchText, '');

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
  const weightedWeights = [];
  weighted.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((group) => {
      group.weights.forEach((weight) => weightedWeights.push(weight.weightText));
    });
  });
  assert.deepEqual(weightedWeights.sort(), ['344.3 千克', '344.3 千克']);
  assert.ok(weighted.bucketLayer.warehouses[0].otherText.includes('已知不匹配'));

  const byBatch = stockView.buildDetail(mixed, { batch: 'JC260312A', kg: '' }, { expandedKeys: {} });
  assert.equal(byBatch.matchText, '已知匹配 4 组 · 21 件 / 6.7949 吨；已知不匹配 13 件；另有 1 件资料不足；按包/吨库存 15 包待核对');
  assert.equal(byBatch.reconciliation.knownText, '已知匹配 21 件 / 6.7949 吨');
  assert.equal(byBatch.reconciliation.otherText, '已知不匹配 13 件 / 4.2086 吨');
  assert.equal(byBatch.reconciliation.unknownText, '资料不足 1 件 / 0.3200 吨');
  assert.equal(byBatch.reconciliation.balanced, true);

  const noMatch = stockView.buildDetail(mixed, { batch: '不存在的批次', kg: '' }, { expandedKeys: {} });
  assert.equal(noMatch.matchText, '尚无已知匹配；已知不匹配 34 件；另有 1 件资料不足；按包/吨库存 15 包待核对');
  assert.equal(noMatch.reconciliation.knownText, '已知匹配 0 件 / 0.0000 吨');
  assert.equal(noMatch.reconciliation.otherText, '已知不匹配 34 件 / 11.0035 吨');
  assert.equal(noMatch.reconciliation.unknownText, '资料不足 1 件 / 0.3200 吨');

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

  const aggregateOnly = groups.find((group) => group.productCode === 'ACR-H815B-28');
  const aggDetail = stockView.buildDetail(aggregateOnly, { batch: 'JC260312A', kg: '' }, { expandedKeys: {} });
  assert.equal(aggDetail.bucketLayer.exists, false);
  assert.equal(aggDetail.aggregateLayer.totalText, '60 包 / 19.2000 吨');
  assert.equal(aggDetail.aggregateLayer.pendingText.includes('资料不足待核对'), true);
  assert.equal(aggDetail.matchText, '尚无已知匹配；按包/吨库存 60 包待核对');
  assert.equal(aggDetail.reconciliation.aggregateText, '账面合计 60 包 / 19.2000 吨');
  assert.equal(aggDetail.noBucketNote, '此商品仅有按包/吨库存汇总，暂无按件重库存明细。');
});

test('S2-STOCK 纯函数：按标签找货（同快照已知匹配、资料不足分列、账面核对不重不漏不相加）', () => {
  const groups = stockView.buildGroups(AGGREGATE_FIXTURE, BUCKET_FIXTURE);
  const filter = { batch: 'JC260312A', kg: '' };
  const knownRows = BUCKET_FIXTURE.filter(
    (row) =>
      (includesText(row.batchNo, 'JC260312A') || includesText(row.grade, 'JC260312A')) &&
      true,
  ).map((row) => stockView.canonicalBucketRow(row));
  const result = stockView.buildLabelResult({
    groups,
    filter,
    knownRows,
    knownSummary: bucketSummary(knownRows),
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
  assert.equal(result.unknownPieces, 1);
  assert.equal(result.aggregatePackages, 85);
  assert.equal(result.unknownTotalText, '资料不足 · 1 件 + 按包/吨库存 85 包待核对');
  assert.equal(result.unresolved.length, 5);
  assert.ok(result.unresolved.some((item) => item.text === '资料不足 1 件 / 0.3200 吨'));
  assert.ok(result.unresolved.some((item) => item.text === '按包/吨库存 60 包 / 19.2000 吨，无件重标签明细'));
  assert.equal(result.knownPieces + result.otherPieces + result.unknownPieces, 38);
  assert.equal(result.knownWeightGrams + result.otherWeightGrams + result.unknownWeightGrams, 12224000);
  assert.equal(result.reconciliation.knownText, '已知匹配 21 件 / 6.7949 吨');
  assert.equal(result.reconciliation.otherText, '已知不匹配 16 件 / 5.1091 吨');
  assert.equal(result.reconciliation.unknownText, '资料不足 1 件 / 0.3200 吨');
  assert.equal(result.reconciliation.totalText, '按件重合计 38 件 / 12.2240 吨');
  assert.equal(result.reconciliation.aggregateText, '账面合计 85 包 / 27.2000 吨');
  assert.equal(result.reconciliation.balanced, true);
  assert.equal(result.reconciliation.note, '两类库存分别核对、不相加；资料不足不等于零。');
  assert.equal(result.emptyText, '');
  assert.equal(result.caption, 'JC260312A');

  // 服务端 summary 与已知行同一快照：故意给不同 summary 验证优先取快照汇总并能识别差异，不静默标平衡。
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

  const miss = stockView.buildLabelResult({
    groups,
    filter: { batch: '不存在', kg: '' },
    bucketSummary: { pieces: 38, weightGrams: 12224000, productCount: 2 },
    aggregateSummary: { packages: 85, weightGrams: 27200000, productCount: 3 },
  });
  assert.equal(miss.hasHits, false);
  assert.equal(miss.matchText, '已知匹配 0 件；另有库存资料不足待核对');
  assert.equal(miss.unknownTotalText, '资料不足 · 1 件 + 按包/吨库存 85 包待核对');
  assert.equal(miss.emptyText, '已登记明细中暂无匹配，另有库存缺少核对资料，需核对实物或原始记录。');
  assert.equal(miss.hits.length, 0);

  const comboRows = BUCKET_FIXTURE.filter(
    (row) =>
      (includesText(row.batchNo, 'JC260312A') || includesText(row.grade, 'JC260312A')) &&
      Number(row.pieceWeightGrams) === 344300,
  ).map((row) => stockView.canonicalBucketRow(row));
  const combo = stockView.buildLabelResult({
    groups,
    filter: { batch: 'JC260312A', kg: '344.3' },
    knownRows: comboRows,
    knownSummary: bucketSummary(comboRows),
    bucketSummary: { pieces: 38, weightGrams: 12224000, productCount: 2 },
    aggregateSummary: { packages: 85, weightGrams: 27200000, productCount: 3 },
  });
  assert.equal(combo.matchText, '已知匹配 3 件 / 1.0329 吨');
  assert.equal(combo.hits[0].breakdownText, '龙山库 3 件');
  assert.equal(combo.otherPieces, 35);
  assert.equal(combo.unknownPieces, 0);
  assert.equal(combo.reconciliation.balanced, true);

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

test('S2-STOCK 纯函数：buildDetail 以服务端同快照 labelMatch 主导（MM-01 不含 JC-01；MM 不全 12；本地回退严格等价）', () => {
  const groups = stockView.buildGroups([], R2_BUCKETS);
  assert.equal(groups.length, 1);
  const group = groups[0];
  const labelMatchOf = (label, items) => ({
    label,
    pieceWeightGrams: null,
    items,
    total: items.length,
    complete: true,
    summary: bucketSummary(items),
  });
  const mm01Items = [R2_BUCKETS[0]];

  // MM-01：服务端 labelMatch 只含 MM-01，已知 2 件、不含 JC-01 的 3 件；三分类闭合。
  const served = stockView.buildDetail(
    group,
    { batch: 'MM-01', kg: '' },
    { expandedKeys: {}, labelMatch: labelMatchOf('MM-01', mm01Items) },
  );
  assert.equal(served.matchText, '已知匹配 1 组 · 2 件 / 0.6000 吨；已知不匹配 10 件');
  assert.equal(served.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(served.reconciliation.otherText, '已知不匹配 10 件 / 3.3701 吨');
  assert.equal(served.reconciliation.unknownText, '资料不足 0 件 / 0.0000 吨');
  assert.equal(served.reconciliation.totalText, '按件重合计 12 件 / 3.9701 吨');
  assert.equal(served.reconciliation.balanced, true);
  const onlyBatchLabels = [];
  served.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((item) => onlyBatchLabels.push(item.label));
  });
  assert.deepEqual(onlyBatchLabels, ['MM-01 · 一等品']);

  // 本地回退（无 labelMatch 或条件与回显不一致）必须与服务端谓词严格等价。
  const local = stockView.buildDetail(group, { batch: 'MM-01', kg: '' }, { expandedKeys: {} });
  assert.deepEqual(local.reconciliation, served.reconciliation);
  assert.equal(local.matchText, served.matchText);

  // MM：只匹配批号/等级包含 mm 的行（MM-01 2 件），不得把 12 件全判已知。
  const mm = stockView.buildDetail(
    group,
    { batch: 'MM', kg: '' },
    { expandedKeys: {}, labelMatch: labelMatchOf('MM', mm01Items) },
  );
  assert.equal(mm.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(mm.reconciliation.otherText, '已知不匹配 10 件 / 3.3701 吨');
  assert.equal(mm.reconciliation.balanced, true);

  // 旧 labelMatch 对上不上当前条件时不得沿用（更不能当全部已知）：改为 JC-01 后按本地等价规则命中 3 件。
  const mismatch = stockView.buildDetail(
    group,
    { batch: 'JC-01', kg: '' },
    { expandedKeys: {}, labelMatch: labelMatchOf('MM', mm01Items) },
  );
  assert.equal(mismatch.reconciliation.knownText, '已知匹配 3 件 / 0.9600 吨');
  assert.equal(mismatch.reconciliation.otherText, '已知不匹配 9 件 / 3.0101 吨');
  assert.equal(mismatch.reconciliation.balanced, true);

  // 单位后缀 / dtex / 多词整串：本地回退不删 mm/dtex、不拆词，归一化空或长查询不匹配任何行。
  ['MM-01dtex', 'dtex', 'MM-01 一等品'].forEach((query) => {
    const result = stockView.buildDetail(group, { batch: query, kg: '' }, { expandedKeys: {} });
    assert.equal(result.reconciliation.knownText, '已知匹配 0 件 / 0.0000 吨', query);
    assert.equal(result.reconciliation.otherText, '已知不匹配 12 件 / 3.9701 吨', query);
    assert.equal(result.reconciliation.balanced, true, query);
  });
  const fullWidth = stockView.buildDetail(group, { batch: 'ｍｍ－０１', kg: '' }, { expandedKeys: {} });
  assert.equal(fullWidth.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(fullWidth.reconciliation.balanced, true);
});

test('S2P-1 纯函数：同名不同 code 仓库在列表 scope/仓库数、明细 scope、聚合行、件重块与标签结果显示 名称（code）；非同名仓保持原名', () => {
  const sameOptions = [
    { code: 'W03', name: '一号库', label: '一号库（W03）' },
    { code: 'W04', name: '一号库', label: '一号库（W04）' },
  ];
  const sameGroups = stockView.buildGroups(R1_SAME_AGGREGATE, R1_SAME_BUCKETS);

  // 列表：同名异码按两个仓库计数；多仓卡仍显示“2 个仓库”，不拼接具体仓名。
  const sameOverview = stockView.buildOverview({
    groups: sameGroups,
    complete: true,
    aggregateSummary: { packages: 7, weightGrams: 2240000, productCount: 1 },
    bucketSummary: { pieces: 7, weightGrams: 2100000, productCount: 1 },
    asOf: AS_OF,
    warehouseOptions: sameOptions,
  });
  assert.equal(sameOverview.countText, '1 项商品 · 2 个仓库');
  assert.equal(sameOverview.groups[0].warehouseCount, 2);
  assert.equal(sameOverview.groups[0].scopeText, `${JC} · 2 个仓库`);
  // 无候选时也能从同一快照两层行识别同名异码。
  const autoOverview = stockView.buildOverview({
    groups: sameGroups,
    complete: true,
    aggregateSummary: { packages: 7, weightGrams: 2240000, productCount: 1 },
    bucketSummary: { pieces: 7, weightGrams: 2100000, productCount: 1 },
    asOf: AS_OF,
  });
  assert.equal(autoOverview.countText, '1 项商品 · 2 个仓库');

  // 明细（未限定仓）：头 scope 为多仓；聚合行与件重块按 code 分行并显示 名称（code）。
  const bothDetail = stockView.buildDetail(
    sameGroups[0],
    { batch: '', kg: '' },
    { expandedKeys: {}, warehouseOptions: sameOptions },
  );
  assert.equal(bothDetail.scopeText, `${JC} · 2 个仓库合计`);
  assert.equal(bothDetail.aggregateLayer.totalText, '7 包 / 2.2400 吨');
  assert.equal(bothDetail.bucketLayer.totalText, '7 件 / 2.1000 吨');
  assert.deepEqual(
    bothDetail.aggregateLayer.warehouses.map((item) => [item.name, item.text]),
    [
      ['一号库（W03）', '3 包 / 0.9600 吨'],
      ['一号库（W04）', '4 包 / 1.2800 吨'],
    ],
  );
  assert.deepEqual(
    bothDetail.bucketLayer.warehouses.map((item) => [item.name, item.totalText]),
    [
      ['一号库（W03）', '3 件 / 0.9000 吨'],
      ['一号库（W04）', '4 件 / 1.2000 吨'],
    ],
  );
  assert.equal(bothDetail.bucketLayer.warehouses[0].batchGroups[0].piecesText, '3 件');
  assert.equal(bothDetail.bucketLayer.warehouses[1].batchGroups[0].piecesText, '4 件');
  assert.notEqual(
    bothDetail.bucketLayer.warehouses[0].batchGroups[0].toggleKey,
    bothDetail.bucketLayer.warehouses[1].batchGroups[0].toggleKey,
  );

  // 精确选 W04 后只返回 W04 行：仍借助候选映射在明细头、聚合行、件重块显示 一号库（W04）。
  const w04Group = stockView.buildGroups(
    R1_SAME_AGGREGATE.filter((row) => row.warehouseCode === 'W04'),
    R1_SAME_BUCKETS.filter((row) => row.warehouseCode === 'W04'),
  )[0];
  const w04Detail = stockView.buildDetail(
    w04Group,
    { batch: '', kg: '' },
    { expandedKeys: {}, warehouseOptions: sameOptions },
  );
  assert.equal(w04Detail.scopeText, `${JC} · 一号库（W04）`);
  assert.deepEqual(w04Detail.aggregateLayer.warehouses.map((item) => item.name), ['一号库（W04）']);
  assert.deepEqual(w04Detail.bucketLayer.warehouses.map((item) => item.name), ['一号库（W04）']);
  assert.equal(w04Detail.bucketLayer.totalText, '4 件 / 1.2000 吨');

  // 非同名仓保持原名，不追加 code。
  const subOptions = [
    { code: 'W01', name: '一号库', label: '一号库' },
    { code: 'W02', name: '十一号库', label: '十一号库' },
  ];
  const subGroups = stockView.buildGroups(R1_SUB_AGGREGATE, R1_SUB_BUCKETS);
  const subOverview = stockView.buildOverview({
    groups: subGroups,
    complete: true,
    aggregateSummary: { packages: 12, weightGrams: 3840000, productCount: 1 },
    bucketSummary: { pieces: 12, weightGrams: 3600000, productCount: 1 },
    asOf: AS_OF,
    warehouseOptions: subOptions,
  });
  assert.equal(subOverview.groups[0].scopeText, `${JC} · 2 个仓库`);
  const w01Group = stockView.buildGroups(
    R1_SUB_AGGREGATE.filter((row) => row.warehouseCode === 'W01'),
    R1_SUB_BUCKETS.filter((row) => row.warehouseCode === 'W01'),
  )[0];
  const w01Detail = stockView.buildDetail(
    w01Group,
    { batch: '', kg: '' },
    { expandedKeys: {}, warehouseOptions: subOptions },
  );
  assert.equal(w01Detail.scopeText, `${JC} · 一号库`);
  assert.deepEqual(w01Detail.aggregateLayer.warehouses.map((item) => item.name), ['一号库']);
  assert.deepEqual(w01Detail.bucketLayer.warehouses.map((item) => item.name), ['一号库']);

  // 标签结果：同一次命中的分仓明细按 code 分行显示；只命中 W04 时显示 一号库（W04）。
  const bothHit = stockView.buildLabelResult({
    groups: sameGroups,
    filter: { batch: 'MM-01', kg: '' },
    warehouseOptions: sameOptions,
  });
  assert.equal(bothHit.hits.length, 1);
  assert.equal(bothHit.hits[0].breakdownText, '一号库（W03） 3 件 · 一号库（W04） 4 件');
  assert.equal(bothHit.knownPieces, 7);
  assert.equal(bothHit.reconciliation.balanced, true);
  const w04Hit = stockView.buildLabelResult({
    groups: [w04Group],
    filter: { batch: 'MM-01', kg: '' },
    warehouseOptions: sameOptions,
  });
  assert.equal(w04Hit.hits[0].breakdownText, '一号库（W04） 4 件');
  assert.equal(w04Hit.knownPieces, 4);

  // 资料不足（按包/吨聚合行与缺批号等级的件重行）同样按仓库身份拆分并显示 名称（code）。
  const aggregateOnly = stockView.buildLabelResult({
    groups: stockView.buildGroups(R1_SAME_AGGREGATE, []),
    filter: { batch: 'MM-01', kg: '' },
    warehouseOptions: sameOptions,
  });
  assert.deepEqual(
    aggregateOnly.unresolved.map((item) => [item.kind, item.scopeLine]),
    [
      ['aggregate', `${JC} · 一号库（W03）`],
      ['aggregate', `${JC} · 一号库（W04）`],
    ],
  );
  const missingBatch = R1_SAME_BUCKETS.map((row) => Object.assign({}, row, { batchNo: null, grade: null }));
  const bucketUnknown = stockView.buildLabelResult({
    groups: stockView.buildGroups([], missingBatch),
    filter: { batch: 'MM-01', kg: '' },
    warehouseOptions: sameOptions,
  });
  assert.deepEqual(
    bucketUnknown.unresolved.map((item) => [item.kind, item.scopeLine]),
    [
      ['bucket', `${JC} · 一号库（W03）`],
      ['bucket', `${JC} · 一号库（W04）`],
    ],
  );
});

// ---------------------------------------------------------------------------
// 三、pages/stock：列表 / 明细窄查询 / 按标签找货 / 超限失败状态 / 并发变更
// ---------------------------------------------------------------------------

test('S2-STOCK 库存页：搜索优先 + 双层汇总 + 商品卡分组（单请求一致快照、服务端口径、两层分列）', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  assert.equal(env.unexpected.length, 0);
  assert.equal(page.data.tab, 'inventory');
  assert.equal('view' in page.data, false, '库存列表不再维护页内明细视图状态');
  assert.equal('detail' in page.data, false, '库存列表不再承载页内明细数据');
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  // 首屏库存数据只发一次一致快照请求，不带分页参数、不调旧接口。
  assert.equal(snapshotUrlCalls(env).length, 1);
  assert.match(snapshotUrlCalls(env)[0], /\/miniapp\/stock\/snapshot$/);
  assert.equal(snapshotUrlCalls(env)[0].includes('page='), false);
  assert.equal(
    env.calls.filter((call) => call.kind === 'request').length,
    1,
    '常规首屏只发 1 次一致快照请求（不预拉旧库存分页/标签接口）',
  );
  assert.equal(env.ownerDirectoryCalls.length, 0);
  assert.match(page.data.snapshotVersion, /^sha256:[0-9a-f]{64}$/);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(env.calls.some((call) => call.kind === 'request' && /\/miniapp\/stock\?/.test(call.url)), false);

  assert.deepEqual(page.data.tabs.map((item) => item.label), ['实际库存', '条码资料']);
  assert.equal(page.data.overviewAggregatePackagesText, '85 包');
  assert.equal(page.data.overviewAggregateWeightText, '27.2000 吨');
  assert.equal(page.data.overviewAggregateProductCountText, '3 个商品');
  assert.equal(page.data.overviewBucketPiecesText, '38 件');
  assert.equal(page.data.overviewBucketWeightText, '12.2240 吨');
  assert.equal(page.data.overviewBucketProductCountText, '2 个商品');
  assert.equal(page.data.overviewAsOfText.length > 0, true);
  assert.notEqual(page.data.overviewAsOfText, '—');
  assert.equal(page.data.bucketItems[0].sourceLabel.includes('非影子桶'), false);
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
  const groupJson = JSON.stringify(page.data.groups);
  assert.equal(groupJson.includes('WH1'), false);
  assert.equal(groupJson.includes('WH2'), false);
  assert.equal(groupJson.includes('S0001'), false);
  assert.equal(groupJson.includes('S0002'), false);
  assert.deepEqual(page.data.ownerNames, ['全部货主', JC, JL]);
  assert.deepEqual(page.data.warehouseNames, ['全部仓库', '龙山库', '二号库']);
  assert.equal(page.data.filterButtonText, '筛选');

  // 搜索：关键字 → 新筛选单请求一致快照，只留命中商品。
  page.keywordChanged({ detail: 'H815B' });
  assert.equal(page.data.keyword, 'H815B');
  page.searchNow();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].productCode, 'ACR-H815B-28');
  assert.equal(page.data.groupCountText, '1 项商品 · 1 个仓库');
  let snapshots = snapshotUrlCalls(env);
  assert.equal(snapshots.length, 2);
  assert.match(snapshots[1], /\/miniapp\/stock\/snapshot\?keyword=H815B$/);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);

  page.keywordChanged({ detail: '不存在的商品' });
  page.searchNow();
  await flush();
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.clearableEmpty, true);
  assert.equal(page.data.error, '');
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.groupCountText, '0 项商品 · 0 个仓库');

  page.clearAllFilters();
  await flush();
  assert.equal(page.data.keyword, '');
  assert.equal(page.data.ownerCode, '');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.groupCountText, '4 项商品 · 2 个仓库');
  assert.equal(page.data.clearableEmpty, false);
  assert.equal(snapshotUrlCalls(env).length, 4);
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：货主/仓库筛选与空态清除（同筛选单请求、AND 过滤）', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  page.ownerChange({ detail: { value: 1 } });
  await flush();
  assert.equal(page.data.ownerCode, 'S0001');
  assert.equal(page.data.ownerDisplayName, JC);
  assert.equal(page.data.filterButtonText, '筛选 1');
  assert.equal(page.data.appliedFilterText, JC);
  assert.equal(page.data.groups.length, 3);
  assert.equal(page.data.groups.some((item) => item.productCode === 'JL-H815D-22'), false);
  let last = snapshotUrlCalls(env).pop();
  assert.match(last, /\/miniapp\/stock\/snapshot\?owner=S0001$/);
  assert.equal(page.data.overviewAggregatePackagesText, '75 包');
  assert.equal(page.data.overviewAggregateWeightText, '24.0000 吨');
  assert.equal(page.data.overviewBucketPiecesText, '38 件');

  page.toggleFilters();
  assert.equal(page.data.filtersOpen, true);
  page.warehousePicked({ detail: { value: 2 } });
  await flush();
  assert.equal(page.data.warehouseCode, 'WH2');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.warehouseDisplayName, '二号库');
  assert.equal(page.data.appliedFilterText, `${JC} · 二号库`);
  assert.equal(page.data.filterLabel, '更多筛选（2）');
  assert.equal(page.hasActiveConditions(), true);
  assert.ok(page.scopeKey().includes('"WH2"'));
  assert.equal(page.data.filtersOpen, false);
  assert.equal(page.data.filterButtonText, '筛选 2');
  last = snapshotUrlCalls(env).pop();
  assert.match(last, /owner=S0001&warehouseCode=WH2/);
  assert.equal(last.includes('warehouse='), false, 'picker 精确选择只传 warehouseCode，不再传仓库名称');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].aggregate.text, '5 包 · 1.6000 吨');
  assert.equal(page.data.groups[0].buckets.text, '9 件 · 2.8800 吨');
  assert.equal(page.data.groups[0].scopeText, `${JC} · 二号库`);
  assert.equal(page.data.groupCountText, '1 项商品 · 1 个仓库');
  assert.equal(page.data.overviewAggregatePackagesText, '5 包');
  assert.equal(page.data.overviewBucketPiecesText, '9 件');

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
  assert.equal(page.data.warehouseCode, '');
  assert.equal(page.data.keyword, '');
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：失败/校验不通过不显示零或完整余额，重试恢复；超限明确拒绝并可缩小范围', async () => {
  // 1) 首屏网络/业务失败：错误 + 重试，不展示 0/旧数据。
  let env = createEnv();
  env.faults.snapshot = { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' };
  let page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  assert.equal(page.data.loading, true);
  await flush();
  assert.equal(page.data.loading, false);
  assert.equal(page.data.error, '库存读取失败');
  assert.equal(page.data.snapshotBlocked, false);
  assertNoInventoryShown(page);
  env.faults.snapshot = null;
  page.retry();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.groupCountText, '4 项商品 · 2 个仓库');
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.equal(snapshotUrlCalls(env).length, 2);

  // 2) 行与汇总不一致（错误余额）：校验不通过，明确拒绝展示，不显示零/部分/完整。
  env.tamper = (payload) => {
    payload.aggregate.summary.packages += 1;
  };
  page.searchNow();
  await flush();
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.snapshotBlocked, true);
  assert.equal(page.data.snapshotBlockedKind, 'invalid');
  assert.equal(page.data.snapshotBlockedTitle, stockSnapshot.SNAPSHOT_TEXT.invalidTitle);
  assert.equal(page.data.snapshotBlockedText, stockSnapshot.SNAPSHOT_TEXT.invalidText);
  assertNoInventoryShown(page);
  // 刷新重试仍失败保持拒绝；去掉篡改后恢复完整快照。
  env.tamper = null;
  page.retry();
  await flush();
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.groups.length, 4);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);

  // 3) 被截断的部分行（total>items 却声称 complete）：按不完整拒绝。
  env.tamper = (payload) => {
    payload.buckets.items = payload.buckets.items.slice(0, 3);
  };
  page.retry();
  await flush();
  assert.equal(page.data.snapshotBlocked, true);
  assert.equal(page.data.snapshotBlockedKind, 'incomplete');
  assert.equal(page.data.snapshotBlockedTitle, stockSnapshot.SNAPSHOT_TEXT.blockedTitle);
  assertNoInventoryShown(page);
  env.tamper = null;
  page.retry();
  await flush();
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.groups.length, 4);

  // 4) 超上限：范围桶层 205 行 > 200 → complete=false、items=[]，页面拒绝并提示缩小范围；选货主后恢复。
  env = createEnv();
  for (let i = 0; i < 192; i += 1) {
    env.state.buckets.push(
      bucketRow(`bulk-${i}`, 'WH2', '二号库', 'S0002', JL, 'JL-H815D-22', H22_NAME, H22_MODEL, 'JL-BATCH', '优等品', 320000, 1),
    );
  }
  page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.equal(env.snapshot({}).complete, false);
  assert.equal(env.snapshot({}).buckets.items.length, 0);
  assert.equal(page.data.error, '');
  assert.equal(page.data.loading, false);
  assert.equal(page.data.snapshotBlocked, true);
  assert.equal(page.data.snapshotBlockedKind, 'incomplete');
  assert.equal(page.data.snapshotBlockedTitle, stockSnapshot.SNAPSHOT_TEXT.blockedTitle);
  assert.equal(page.data.snapshotBlockedText.includes('缩小范围'), true);
  assert.equal(page.data.snapshotBlockedText.includes('刷新'), true);
  assertNoInventoryShown(page);
  const beforeShrink = snapshotUrlCalls(env).length;
  // 缩小范围：选择货主「加成新材料有限公司」→ 3 包吨行 + 13 桶行，完整快照可展示。
  page.ownerChange({ detail: { value: 1 } });
  await flush();
  assert.equal(snapshotUrlCalls(env).length, beforeShrink + 1);
  assert.match(snapshotUrlCalls(env).pop(), /\/miniapp\/stock\/snapshot\?owner=S0001$/);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.groups.length, 3);
  assert.equal(page.data.overviewAggregatePackagesText, '75 包');
  assert.equal(page.data.overviewBucketPiecesText, '38 件');
  assert.equal(page.data.groupCountText, '3 项商品 · 2 个仓库');
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存列表 → 独立明细页：导航只带查询上下文，明细页按该货主/商品/当前筛选窄查询 1 次，查件重明细不重复请求；系统返回后列表重载', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  const listCalls = snapshotUrlCalls(env).length;
  assert.equal(listCalls, 1);
  const index = page.data.groups.findIndex((item) => item.productCode === 'ACR-H815D-22');
  const { detailPage, url } = openDetailPage(page, env, index);
  assert.match(url, /^\/pages\/stock-detail\/index\?/);
  assert.ok(url.includes('ownerCode=S0001'));
  assert.ok(url.includes('productCode=ACR-H815D-22'));
  // 库存列表自身不切视图、不承载明细数据；明细由独立页 onLoad 自行发起窄查询。
  assert.equal(page.data.groups.length, 4);
  assert.equal('detail' in page.data, false);
  assert.equal('detailLoading' in page.data, false);
  await flush(120);
  const detailCalls = snapshotUrlCalls(env).slice(listCalls);
  assert.equal(detailCalls.length, 1);
  assert.match(detailCalls[0], /\/miniapp\/stock\/snapshot\?ownerCode=S0001&productCode=ACR-H815D-22$/);
  assert.equal(detailCalls[0].includes('keyword='), false, '明细只按该货主/商品与当前筛选窄查询');
  assert.equal(detailPage.data.detailLoading, false);
  assert.equal(detailPage.data.detailError, '');
  const detail = detailPage.data.detail;
  assert.equal(detail.productName, H22_NAME);
  assert.equal(detail.subTitle, 'ACR-H815D-22 · H815D 2.2D×51mm');
  assert.equal(detail.scopeText, `${JC} · 2 个仓库合计`);
  assert.equal(detail.aggregateLayer.totalText, '15 包 / 4.8000 吨');
  assert.equal(detail.aggregateLayer.warehouses.length, 2);
  assert.equal(detail.bucketLayer.totalText, '35 件 / 11.3235 吨');
  assert.equal(detail.bucketLayer.warehouses.length, 2);
  detail.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((group) => assert.equal(group.expanded, false));
  });
  assert.equal(detail.reconciliation, null);
  assert.equal(detail.matchText, '');

  const wh1 = detail.bucketLayer.warehouses.find((warehouse) => warehouse.name === '龙山库');
  const targetBatch = wh1.batchGroups.find((group) => group.label === 'JC260312A · 一等品');
  detailPage.toggleBatch({ currentTarget: { dataset: { key: targetBatch.toggleKey } } });
  let reopened = detailPage.data.detail.bucketLayer.warehouses.find((warehouse) => warehouse.name === '龙山库');
  let reopenedBatch = reopened.batchGroups.find((group) => group.label === 'JC260312A · 一等品');
  assert.equal(reopenedBatch.expanded, true);
  assert.deepEqual(reopenedBatch.weights.map((item) => item.weightText), ['320.0 千克', '320.5 千克', '344.3 千克']);
  assert.deepEqual(reopenedBatch.weights.map((item) => item.piecesText), ['6 件', '4 件', '3 件']);

  // 明细内即时筛选完全基于同一份窄查询快照，不再发请求。
  detailPage.detailKgChanged({ detail: '1.23' });
  assert.equal(detailPage.data.detail.invalid, true);
  assert.equal(detailPage.data.detail.invalidText, '件重须为正数，精确到 0.1 千克。');
  assert.equal(detailPage.data.detail.reconciliation, null);
  assert.equal(detailPage.data.detail.matchText, '');
  assert.equal(detailPage.data.labelInvalid, true);
  assert.equal(detailPage.data.labelActive, true);

  detailPage.detailKgChanged({ detail: '344.3' });
  assert.equal(detailPage.data.labelInvalid, false);
  assert.equal(detailPage.data.labelActive, true);
  assert.equal(detailPage.data.labelCaption, '344.3 千克');
  assert.equal(detailPage.data.detail.invalid, false);
  assert.equal(detailPage.data.detail.matchText, '已知匹配 2 组 · 5 件 / 1.7215 吨；已知不匹配 30 件；按包/吨库存 15 包待核对');
  assert.equal(detailPage.data.detail.reconciliation.knownText, '已知匹配 5 件 / 1.7215 吨');
  assert.equal(detailPage.data.detail.reconciliation.otherText, '已知不匹配 30 件 / 9.6020 吨');
  assert.equal(detailPage.data.detail.reconciliation.unknownText, '资料不足 0 件 / 0.0000 吨');
  assert.equal(detailPage.data.detail.reconciliation.aggregateText, '账面合计 15 包 / 4.8000 吨');
  assert.equal(detailPage.data.detail.reconciliation.balanced, true);
  assert.equal(detailPage.data.detail.aggregateLayer.pendingText.includes('资料不足待核对'), true);
  assert.equal(detailPage.data.detail.bucketLayer.warehouses.length, 1);
  assert.equal(detailPage.data.detail.bucketLayer.warehouses[0].name, '龙山库');
  assert.equal(detailPage.data.detail.bucketLayer.warehouses[0].batchGroups.length, 2);
  assert.equal(detailPage.data.detail.bucketLayer.warehouses[0].otherText, '已知不匹配 21 件 / 6.7220 吨');
  assert.equal(snapshotUrlCalls(env).length, listCalls + 1);

  assert.equal(detailPage.data.detailCheckOpen, false);
  detailPage.toggleDetailCheck();
  assert.equal(detailPage.data.detailCheckOpen, true);
  detailPage.toggleDetailCheck();
  assert.equal(detailPage.data.detailCheckOpen, false);

  detailPage.detailBatchChanged({ detail: 'JC260312A' });
  assert.equal(detailPage.data.detail.matchText, '已知匹配 1 组 · 3 件 / 1.0329 吨；已知不匹配 32 件；按包/吨库存 15 包待核对');
  assert.equal(detailPage.data.detail.reconciliation.otherText, '已知不匹配 32 件 / 10.2906 吨');
  assert.equal(detailPage.data.detail.reconciliation.unknownText, '资料不足 0 件 / 0.0000 吨');
  detailPage.clearLabelFilter();
  assert.equal(detailPage.data.labelActive, false);
  assert.equal(detailPage.data.labelBatch, '');
  assert.equal(detailPage.data.labelKg, '');
  assert.equal(detailPage.data.detail.active, false);
  assert.equal(detailPage.data.detail.reconciliation, null);
  let groupsNow = [];
  detailPage.data.detail.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((group) => groupsNow.push(group.label));
  });
  assert.ok(groupsNow.includes('未登记批号等级'));
  assert.equal(snapshotUrlCalls(env).length, listCalls + 1);

  // 系统导航返回：明细页卸载，库存列表 onShow 重新读取一致快照（单请求、当前无筛选）。
  backToStockList(detailPage, page);
  await flush(120);
  assert.equal(page.data.groups.length, 4);
  assert.equal(snapshotUrlCalls(env).length, listCalls + 2);
  assert.match(snapshotUrlCalls(env).pop(), /\/miniapp\/stock\/snapshot$/);

  // 当前仓库筛选中打开明细：窄查询同时带同一精确 warehouseCode（不再带名称）。
  page.warehousePicked({ detail: { value: 2 } });
  await flush();
  assert.equal(page.data.groups.length, 1);
  const narrowed = snapshotUrlCalls(env).length;
  const second = openDetailPage(page, env, 0);
  await flush(120);
  const narrowCalls = snapshotUrlCalls(env).slice(narrowed);
  assert.equal(narrowCalls.length, 1);
  assert.match(narrowCalls[0], /warehouseCode=WH2/);
  assert.equal(narrowCalls[0].includes('warehouse='), false, '明细窄查询沿用精确 warehouseCode，不带名称');
  assert.match(narrowCalls[0], /ownerCode=S0001/);
  assert.match(narrowCalls[0], /productCode=ACR-H815D-22/);
  assert.equal(second.detailPage.data.detail.scopeText, `${JC} · 二号库`);
  assert.equal(second.detailPage.data.detail.aggregateLayer.totalText, '5 包 / 1.6000 吨');
  assert.equal(second.detailPage.data.detail.bucketLayer.totalText, '9 件 / 2.8800 吨');
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 独立明细页：窄查询失败/超限明确拒绝并可重试，不显示 0 或部分明细；错误态仅重试', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  const index = page.data.groups.findIndex((item) => item.productCode === 'ACR-H815D-22');
  // 1) 明细请求失败：错误 + 重试，detail 为空（不显示 0）。
  env.faults.snapshot = { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' };
  const { detailPage } = openDetailPage(page, env, index);
  await flush(80);
  assert.equal(detailPage.data.detailLoading, false);
  assert.equal(detailPage.data.detailError, '库存读取失败');
  assert.equal(detailPage.data.detail, null);
  assert.equal(page.data.groups.length, 4, '明细失败不影响库存列表自身状态');
  env.faults.snapshot = null;
  detailPage.retryDetail();
  await flush(120);
  assert.equal(detailPage.data.detailError, '');
  assert.equal(detailPage.data.detail.productCode, 'ACR-H815D-22');
  assert.equal(detailPage.data.detail.bucketLayer.totalText, '35 件 / 11.3235 吨');

  // 2) 两次请求之间库存增长超上限：重试明细 → complete=false，明确拒绝并提示按仓库缩小范围。
  const before = snapshotUrlCalls(env).length;
  for (let i = 0; i < 195; i += 1) {
    env.state.buckets.push(
      bucketRow(
        `grow-${i}`,
        'WH1',
        '龙山库',
        'S0001',
        JC,
        'ACR-H815D-22',
        H22_NAME,
        H22_MODEL,
        `GROW-${i % 7}`,
        '一等品',
        320000,
        1,
      ),
    );
  }
  detailPage.retryDetail();
  await flush(120);
  assert.equal(snapshotUrlCalls(env).length, before + 1);
  const grown = env.lastSnapshotResponse;
  assert.equal(grown.complete, false);
  assert.equal(grown.buckets.items.length, 0);
  assert.equal(detailPage.data.detailLoading, false);
  assert.equal(detailPage.data.detail, null);
  assert.equal(detailPage.data.detailError, stockSnapshot.SNAPSHOT_TEXT.detailBlockedText);
  assert.equal(detailPage.data.detailError.includes('较多'), true);
  assert.equal(detailPage.data.detailError.includes('缩小范围'), true);
  assert.equal(JSON.stringify(detailPage.data.detailError).includes('0 件'), false);

  // 3) 缩小范围（恢复可完整返回的当前范围）后重试成功：仅该商品，不含新时点部分行。
  env.mutate((state) => {
    state.buckets = state.buckets.filter((row) => !String(row.key).startsWith('grow-'));
  });
  detailPage.retryDetail();
  await flush(120);
  assert.equal(detailPage.data.detailError, '');
  assert.equal(detailPage.data.detail.bucketLayer.totalText, '35 件 / 11.3235 吨');
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：按标签找货单请求同快照 labelMatch（已知匹配/资料不足/账面核对一致、无额外旧查询）', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  const initialCalls = snapshotUrlCalls(env).length;
  assert.equal(initialCalls, 1);

  page.openLabelDialog();
  assert.equal(page.data.labelDialogOpen, true);
  assert.equal(page.data.labelDraftBatch, '');
  assert.equal(page.data.labelDraftKg, '');

  await page.submitLabelFind();
  assert.equal(page.data.labelDialogOpen, true);
  assert.equal(page.data.labelDialogError, '请填写批号、等级或件重中的一项。');
  assert.equal(page.data.labelActive, false);

  page.labelDraftBatchChanged({ detail: 'JC260312A' });
  page.labelDraftKgChanged({ detail: '1.23' });
  await page.submitLabelFind();
  assert.equal(page.data.labelDialogOpen, true);
  assert.equal(page.data.labelDialogError, '请输入大于零的千克数，最多一位小数。');
  assert.equal(page.data.labelActive, false);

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
  assert.equal(result.reconciliation.totalText, '按件重合计 38 件 / 12.2240 吨');
  assert.equal(result.reconciliation.aggregateText, '账面合计 85 包 / 27.2000 吨');
  assert.equal(result.reconciliation.balanced, true);
  // 单请求：列表快照 + 标签查找共 2 次一致快照请求；无 /stock/buckets 标签/件重查询。
  const afterLabel = snapshotUrlCalls(env);
  assert.equal(afterLabel.length, initialCalls + 1);
  assert.match(afterLabel[afterLabel.length - 1], /\/miniapp\/stock\/snapshot\?label=JC260312A$/);
  assert.equal(afterLabel[afterLabel.length - 1].includes('hasStock'), false);
  assert.equal(afterLabel[afterLabel.length - 1].includes('page='), false);
  assert.equal(env.unexpected.length, 0);
  // 已知匹配与账面来自同一快照响应：服务端 labelMatch 汇总 = 页面已知匹配；三分类合计=同快照桶层合计。
  const served = env.lastSnapshotResponse;
  assert.equal(result.knownPieces, served.labelMatch.summary.pieces);
  assert.equal(result.knownWeightGrams, served.labelMatch.summary.weightGrams);
  assert.equal(result.knownPieces + result.otherPieces + result.unknownPieces, served.buckets.summary.pieces);
  assert.equal(
    result.knownWeightGrams + result.otherWeightGrams + result.unknownWeightGrams,
    served.buckets.summary.weightGrams,
  );
  assert.equal(page.data.snapshotVersion, served.snapshotVersion);
  assert.equal(JSON.stringify(result).includes('39.4240'), false);

  page.toggleLabelUnknown();
  assert.equal(page.data.labelUnknownOpen, true);
  page.toggleLabelUnknown();
  assert.equal(page.data.labelUnknownOpen, false);
  page.toggleLabelCheck();
  assert.equal(page.data.labelCheckOpen, true);
  page.toggleLabelCheck();
  assert.equal(page.data.labelCheckOpen, false);

  // 从命中卡进入该商品明细：窄查询携带原 label 条件，服务端同快照 labelMatch 主导，结论与列表一致。
  const beforeHit = snapshotUrlCalls(env).length;
  const hitOpen = openDetailPage(page, env, result.hits[0].index);
  const hitDetail = hitOpen.detailPage;
  await flush(80);
  assert.equal(snapshotUrlCalls(env).length, beforeHit + 1);
  const hitUrl = snapshotUrlCalls(env)[beforeHit];
  assert.match(hitUrl, /ownerCode=S0001/);
  assert.match(hitUrl, /productCode=ACR-H815D-22/);
  assert.match(hitUrl, /label=JC260312A/, '明细窄查询必须携带原 label 条件，由服务端同快照返回 labelMatch');
  assert.equal(hitDetail.data.detail.productCode, 'ACR-H815D-22');
  assert.equal(hitDetail.data.detail.matchText, '已知匹配 4 组 · 21 件 / 6.7949 吨；已知不匹配 13 件；另有 1 件资料不足；按包/吨库存 15 包待核对');
  assert.equal(hitDetail.data.detail.reconciliation.balanced, true);
  const detailServed = env.lastSnapshotResponse;
  assert.equal(detailServed.labelMatch.label, 'JC260312A');
  assert.equal(detailServed.labelMatch.summary.pieces, 21);
  assert.equal(hitDetail.data.detail.reconciliation.knownText.includes('21 件'), true);
  assert.equal(hitDetail.data.labelBatch, 'JC260312A');
  assert.equal(hitOpen.options.labelBatch, 'JC260312A', '导航 URL 携带当时原始标签条件');
  // 系统返回列表：onShow 重新读取当前标签的一致快照（仍为 1 次），保持标签结果。
  backToStockList(hitDetail, page);
  await flush(120);
  assert.equal(page.data.labelActive, true);
  assert.ok(page.data.labelResult);
  assert.equal(page.data.labelResult.matchText, '已知匹配 21 件 / 6.7949 吨');

  // 不存在的标签：服务端已知 0，资料不足仍明确（不得当无库存/0 件了事）。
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
  assert.equal(page.data.labelResult.reconciliation.balanced, true);

  // 清除条件 → 回到商品卡（复用同一快照行，无需再请求）。
  const beforeClear = snapshotUrlCalls(env).length;
  page.clearLabelFilter();
  await flush(20);
  assert.equal(page.data.labelActive, false);
  assert.equal(page.data.labelResult, null);
  assert.equal(page.data.groups.length, 4);
  assert.equal(snapshotUrlCalls(env).length, beforeClear);

  // 件重 + 批号组合查找：一次快照请求带 label 与 pieceWeightGrams。
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'JC260312A' });
  page.labelDraftKgChanged({ detail: '344.3' });
  await page.submitLabelFind();
  await flush(160);
  assert.equal(page.data.labelResult.matchText, '已知匹配 3 件 / 1.0329 吨');
  assert.equal(page.data.labelResult.hits[0].breakdownText, '龙山库 3 件');
  assert.equal(page.data.labelResult.reconciliation.otherText, '已知不匹配 35 件 / 11.1911 吨');
  assert.equal(page.data.labelResult.reconciliation.knownText, '已知匹配 3 件 / 1.0329 吨');
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  const comboCall = snapshotUrlCalls(env)[snapshotUrlCalls(env).length - 1];
  assert.match(comboCall, /\/miniapp\/stock\/snapshot\?label=JC260312A&pieceWeightGrams=344300$/);

  // 多词输入：取消旧“多词回退本地分词”特例，列表与明细都采用服务端同快照 labelMatch（整串 LIKE），不得多算已知。
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'JC260312A 一等品' });
  page.labelDraftKgChanged({ detail: '' });
  await page.submitLabelFind();
  await flush(160);
  const multi = page.data.labelResult;
  assert.equal(env.lastSnapshotResponse.labelMatch.total, 0);
  assert.equal(multi.knownPieces, 0);
  assert.equal(multi.hasHits, false);
  assert.equal(multi.hits.length, 0);
  assert.equal(multi.otherPieces, 37);
  assert.equal(multi.unknownPieces, 1);
  assert.equal(multi.reconciliation.balanced, true);
  assert.equal(multi.knownPieces + multi.otherPieces + multi.unknownPieces, 38);
  assert.equal(multi.reconciliation.totalText, '按件重合计 38 件 / 12.2240 吨');
  assert.equal(multi.matchText, '已知匹配 0 件；另有库存资料不足待核对');
  assert.match(snapshotUrlCalls(env)[snapshotUrlCalls(env).length - 1], /label=JC260312A%20%E4%B8%80%E7%AD%89%E5%93%81/);
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：标签找货失败/匹配超限可重试且不显示 0/部分匹配；同快照失败不混拼', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  // 1) 标签快照请求失败：显示错误可重试，不把失败当无匹配/零库存。
  env.faults.snapshot = { status: 500, code: 'INTERNAL_ERROR', message: '库存读取失败' };
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'JC260312A' });
  await page.submitLabelFind();
  await flush(120);
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelLoading, false);
  assert.equal(page.data.labelError, '库存读取失败');
  assert.equal(page.data.error, '');
  assertNoInventoryShown(page);
  env.faults.snapshot = null;
  page.retryLabelSearch();
  await flush(120);
  assert.equal(page.data.labelError, '');
  assert.ok(page.data.labelResult);
  assert.equal(page.data.labelResult.matchText, '已知匹配 21 件 / 6.7949 吨');
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);

  // 2) 匹配行超上限（labelRows=2）：服务端顶层 complete=false、items=[]，前端明确拒绝，不显示部分命中/0。
  env.limits.labelRows = 2;
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'JC' });
  page.labelDraftKgChanged({ detail: '' });
  await page.submitLabelFind();
  await flush(120);
  assert.equal(env.lastSnapshotResponse.complete, false);
  assert.equal(env.lastSnapshotResponse.labelMatch.items.length, 0);
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelLoading, false);
  assert.equal(page.data.labelResult, null);
  assert.equal(page.data.labelError, stockSnapshot.SNAPSHOT_TEXT.labelBlockedText);
  assertNoInventoryShown(page);
  assert.equal(JSON.stringify(page.data).includes('已知匹配 0 件'), false);
  // 恢复上限后重试：同一标签完整返回，三分类闭合。
  env.limits.labelRows = 200;
  page.retryLabelSearch();
  await flush(120);
  assert.equal(page.data.labelError, '');
  assert.ok(page.data.labelResult);
  assert.equal(page.data.labelResult.hasHits, true);
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  assert.equal(page.data.labelResult.knownPieces + page.data.labelResult.otherPieces + page.data.labelResult.unknownPieces, 38);
  assert.equal(page.data.snapshotVersion, env.lastSnapshotVersion);
  assert.equal(env.unexpected.length, 0);
});

test('S2-STOCK 库存页：并发变更夹具——不混合两个时点；明细/标签/刷新结果均可解释为完整单快照', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  const v1 = page.data.snapshotVersion;
  assert.match(v1, /^sha256:[0-9a-f]{64}$/);
  assert.equal(groupByCode(page, 'ACR-H815D-22').buckets.text, '35 件 · 11.3235 吨');
  assert.equal(groupByCode(page, 'ACR-H815D-22').aggregate.text, '15 包 · 4.8000 吨');

  // 第一次标签查询（时点 1）：已知匹配 21 件，三分类闭合到 38 件 / 12.2240 吨。
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'JC260312A' });
  await page.submitLabelFind();
  await flush(120);
  const labelV1 = page.data.snapshotVersion;
  assert.notEqual(labelV1, v1, '带 labelMatch 的完整快照版本覆盖回应内容');
  assert.equal(page.data.labelResult.matchText, '已知匹配 21 件 / 6.7949 吨');
  assert.equal(page.data.labelResult.reconciliation.totalText, '按件重合计 38 件 / 12.2240 吨');
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  const servedV1 = env.lastSnapshotResponse;
  assert.equal(servedV1.complete, true);
  assert.equal(servedV1.labelMatch.summary.pieces, page.data.labelResult.knownPieces);

  // 模拟页面停留期间 Web 端确认出库：b-01 6 件→2 件（-4 件/-1.2800 吨）、agg-1 10 包→8 包（-2 包/-0.6400 吨）。
  env.mutate((state) => {
    const bucket = state.buckets.find((row) => row.key === 'b-01');
    bucket.pieces = 2;
    bucket.weightGrams = 2 * bucket.pieceWeightGrams;
    const aggregate = state.aggregate.find((row) => row.key === 'agg-1');
    aggregate.packages = 8;
    aggregate.weightGrams -= 640000;
  });

  // 打开命中商品明细：一次窄查询拿到时点 2 完整商品快照（过去 7 件/1.2800 吨），绝不与旧汇总拼接。
  const beforeDetail = snapshotUrlCalls(env).length;
  const openedV2 = openDetailPage(page, env, page.data.labelResult.hits[0].index);
  const detailPageV2 = openedV2.detailPage;
  await flush(120);
  assert.equal(snapshotUrlCalls(env).length, beforeDetail + 1);
  const servedV2 = env.lastSnapshotResponse;
  const v2 = servedV2.snapshotVersion;
  assert.notEqual(v2, v1);
  assert.equal(servedV2.complete, true);
  assert.equal(servedV2.buckets.total, 11, '明细窄查询仅含该商品行，行/汇总同一快照');
  assert.equal(servedV2.buckets.summary.pieces, 31);
  assert.equal(servedV2.buckets.summary.weightGrams, 10043500);
  assert.equal(servedV2.aggregate.summary.packages, 13);
  assert.equal(servedV2.aggregate.summary.weightGrams, 4160000);
  const detail = detailPageV2.data.detail;
  assert.equal(detail.aggregateLayer.totalText, '13 包 / 4.1600 吨');
  assert.equal(detail.bucketLayer.totalText, '31 件 / 10.0435 吨');
  assert.equal(detail.matchText, '已知匹配 4 组 · 17 件 / 5.5149 吨；已知不匹配 13 件；另有 1 件资料不足；按包/吨库存 13 包待核对');
  assert.equal(detail.reconciliation.knownText, '已知匹配 17 件 / 5.5149 吨');
  assert.equal(detail.reconciliation.otherText, '已知不匹配 13 件 / 4.2086 吨');
  assert.equal(detail.reconciliation.unknownText, '资料不足 1 件 / 0.3200 吨');
  assert.equal(detail.reconciliation.totalText, '按件重合计 31 件 / 10.0435 吨');
  assert.equal(detail.reconciliation.aggregateText, '账面合计 13 包 / 4.1600 吨');
  assert.equal(detail.reconciliation.balanced, true);
  // 明细绝不能仍带时点 1 的 35 件/21 件已知匹配或混合余额。
  assert.equal(detail.matchText.includes('21 件'), false);
  assert.equal(detail.bucketLayer.totalText.includes('35 件'), false);

  // 返回列表：重新请求一致快照（标签条件仍在），列表标签结果刷新为时点 2 并保持闭合。
  const beforeClose = snapshotUrlCalls(env).length;
  backToStockList(detailPageV2, page);
  await flush(120);
  assert.equal(snapshotUrlCalls(env).length, beforeClose + 1);
  assert.equal(page.data.labelActive, true);
  const labelV2 = page.data.snapshotVersion;
  assert.equal(labelV2, env.lastSnapshotVersion);
  assert.notEqual(labelV2, labelV1);
  const resultV2 = page.data.labelResult;
  assert.ok(resultV2);
  assert.equal(resultV2.matchText, '已知匹配 17 件 / 5.5149 吨');
  assert.equal(resultV2.reconciliation.knownText, '已知匹配 17 件 / 5.5149 吨');
  assert.equal(resultV2.reconciliation.otherText, '已知不匹配 16 件 / 5.1091 吨');
  assert.equal(resultV2.reconciliation.unknownText, '资料不足 1 件 / 0.3200 吨');
  assert.equal(resultV2.reconciliation.totalText, '按件重合计 34 件 / 10.9440 吨');
  assert.equal(resultV2.reconciliation.aggregateText, '账面合计 83 包 / 26.5600 吨');
  assert.equal(resultV2.reconciliation.balanced, true);
  assert.equal(resultV2.knownPieces + resultV2.otherPieces + resultV2.unknownPieces, 34);
  assert.equal(resultV2.hits[0].knownText, '匹配 17 件 / 5.5149 吨');
  assert.equal(resultV2.hits[0].breakdownText, '二号库 6 件 · 龙山库 11 件');
  assert.equal(env.lastSnapshotResponse.labelMatch.summary.pieces, 17);

  // 清除标签 → 展示同一时点 2 的列表快照（不额外请求）；包吨/件重两层分别为 83 包/34 件，不相加。
  const beforeClear = snapshotUrlCalls(env).length;
  page.clearLabelFilter();
  await flush(20);
  assert.equal(snapshotUrlCalls(env).length, beforeClear);
  assert.equal(page.data.snapshotVersion, labelV2);
  assert.equal(page.data.groupCountText, '4 项商品 · 2 个仓库');
  const changed = groupByCode(page, 'ACR-H815D-22');
  assert.equal(changed.aggregate.text, '13 包 · 4.1600 吨');
  assert.equal(changed.buckets.text, '31 件 · 10.0435 吨');
  assert.equal(page.data.overviewAggregatePackagesText, '83 包');
  assert.equal(page.data.overviewAggregateWeightText, '26.5600 吨');
  assert.equal(page.data.overviewBucketPiecesText, '34 件');
  assert.equal(page.data.overviewBucketWeightText, '10.9440 吨');

  // 刷新（下拉）→ 单请求获得时点 2 的完整快照；版本稳定（同一数据重复请求版本一致）。
  page.onPullDownRefresh();
  await flush(120);
  const refreshedVersion = page.data.snapshotVersion;
  assert.equal(refreshedVersion, env.lastSnapshotVersion);
  assert.equal(refreshedVersion, env.snapshot({}).snapshotVersion, '同一数据（同一筛选条件）重复请求版本稳定');
  assert.notEqual(refreshedVersion, labelV2, '不带标签条件的完整响应版本覆盖自身内容');
  assert.equal(page.data.groups.length, 4);
  assert.equal(groupByCode(page, 'ACR-H815D-22').buckets.text, '31 件 · 10.0435 吨');
  assert.equal(page.data.overviewBucketPiecesText, '34 件');
  assert.equal(env.unexpected.length, 0);
  // 本轮全程每份展示只来自一个响应；响应数不随旧分页上限增长。
  assert.equal(env.snapshotResponses.every((item) => item.complete === true), true);
  assert.equal(snapshotUrlCalls(env).length, 5, '列表1 + 标签1 + 明细1 + 关闭后列表1 + 下拉刷新1');
});

test('S2-STOCK 库存页：请求数不随原分页数增长（旧 100 行/页需多页的规模仍是单请求）', async () => {
  // 接近上限：包吨 120 行 + 件重 180 行（旧实现需 2 页包吨×100 + 2 页桶×100，标签还可能再加页）。
  const aggregate = [];
  for (let i = 0; i < 120; i += 1) {
    aggregate.push(
      aggregateRow(`agg-${i}`, 'WH1', '龙山库', 'S0001', JC, `ACR-AGG-${String(i).padStart(3, '0')}`, H22_NAME, H22_MODEL, 2, 640000),
    );
  }
  const buckets = [];
  for (let i = 0; i < 180; i += 1) {
    buckets.push(
      bucketRow(
        `bkt-${i}`,
        i % 2 === 0 ? 'WH1' : 'WH2',
        i % 2 === 0 ? '龙山库' : '二号库',
        'S0001',
        JC,
        `ACR-BKT-${String(i).padStart(3, '0')}`,
        H22_NAME,
        H22_MODEL,
        i < 90 ? 'BATCH-K' : 'BATCH-M',
        '一等品',
        i < 90 ? 320000 : 344300,
        1,
      ),
    );
  }
  const env = createEnv({ aggregate, buckets });
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush(120);
  assert.equal(env.unexpected.length, 0);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.aggregateCount, 120);
  assert.equal(page.data.bucketCount, 180);
  assert.equal(page.data.groups.length, 300);
  assert.equal(page.data.overviewAggregatePackagesText, '240 包');
  assert.equal(page.data.overviewBucketPiecesText, '180 件');
  assert.equal(snapshotUrlCalls(env).length, 1, '列表一次请求，不随旧 100 行分页翻页');
  assert.equal(snapshotUrlCalls(env)[0].includes('page='), false);
  assert.equal(page.data.hasMore, false);
  assert.equal(page.data.loadingMore, false);
  const served = env.lastSnapshotResponse;
  assert.equal(served.limits.aggregateRows, 200);
  assert.equal(served.limits.bucketRows, 200);
  assert.equal(served.limits.labelRows, 200);

  // 标签找货同规模 90 行已知匹配：仍是单请求，不发 40 页旧桶查询。
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'BATCH-K' });
  await page.submitLabelFind();
  await flush(120);
  assert.equal(page.data.labelError, '');
  assert.equal(page.data.labelResult.hasHits, true);
  assert.equal(page.data.labelResult.knownPieces, 90);
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  assert.equal(page.data.labelResult.reconciliation.totalText, '按件重合计 180 件 / 59.7870 吨');
  assert.equal(snapshotUrlCalls(env).length, 2, '列表 1 + 标签 1，共 2 次请求（与行数/旧分页无关）');

  // 打开明细（按货主+商品窄查询）：一次请求只取该商品行（1 行），不读整个筛选范围。
  const beforeDetail = snapshotUrlCalls(env).length;
  const openedNarrow = openDetailPage(page, env, page.data.labelResult.hits[0].index);
  const narrowDetail = openedNarrow.detailPage;
  await flush(120);
  const narrow = snapshotUrlCalls(env).slice(beforeDetail);
  assert.equal(narrow.length, 1);
  assert.match(narrow[0], /ownerCode=S0001/);
  assert.match(narrow[0], /productCode=ACR-BKT-/);
  assert.equal(env.lastSnapshotResponse.buckets.total, 1, '明细仅返回该商品行，不读 180 行全范围');
  assert.equal(env.lastSnapshotResponse.aggregate.items.length, 0);
  assert.equal(narrowDetail.data.detail.bucketLayer.totalText, '1 件 / 0.3200 吨');
  assert.equal(narrowDetail.data.detailError, '');
  assert.equal(env.unexpected.length, 0);
});

test('S2FS-R1 库存页：仓库名子串（一号库/十一号库）picker 精确 warehouseCode 贯穿列表/汇总/明细/标签/刷新；自由文本兼容；无匹配空态', async () => {
  const env = createEnv({
    aggregate: R1_SUB_AGGREGATE,
    buckets: R1_SUB_BUCKETS,
    warehousesResponse: R1_SUB_WAREHOUSES_RESPONSE,
  });
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.equal(env.unexpected.length, 0);
  assert.deepEqual(
    page.data.warehouseOptions.map((option) => [option.code, option.name]),
    [
      ['W01', '一号库'],
      ['W02', '十一号库'],
    ],
  );
  assert.deepEqual(page.data.warehouseNames, ['全部仓库', '一号库', '十一号库']);
  assert.equal(page.data.overviewBucketPiecesText, '12 件');

  // picker 选“一号库”（W01）：只传 warehouseCode，不再以名称做子串匹配。
  assert.equal(page.data.warehouseNames.indexOf('一号库'), 1);
  page.toggleFilters();
  page.warehousePicked({ detail: { value: 1 } });
  await flush();
  assert.equal(env.unexpected.length, 0);
  assert.equal(page.data.warehouseCode, 'W01');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.warehouseIndex, 1);
  assert.equal(page.data.warehouseDisplayName, '一号库');
  assert.equal(page.data.filtersOpen, false);
  assert.equal(page.data.filterButtonText, '筛选 1');
  assert.equal(page.data.filterLabel, '更多筛选（1）');
  assert.equal(page.data.activeFilterCount, 1);
  assert.equal(page.data.appliedFilterText, '一号库');
  assert.equal(page.hasActiveConditions(), true);
  assert.equal(page.data.clearableEmpty, true);
  const exactListUrl = snapshotUrlCalls(env).pop();
  assert.match(exactListUrl, /warehouseCode=W01/);
  assert.equal(exactListUrl.includes('warehouse='), false);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groupCountText, '1 项商品 · 1 个仓库');
  assert.equal(page.data.groups[0].scopeText, `${JC} · 一号库`);
  assert.equal(page.data.groups[0].aggregate.text, '5 包 · 1.6000 吨');
  assert.equal(page.data.groups[0].buckets.text, '5 件 · 1.5000 吨');
  assert.equal(page.data.overviewAggregatePackagesText, '5 包');
  assert.equal(page.data.overviewAggregateWeightText, '1.6000 吨');
  assert.equal(page.data.overviewBucketPiecesText, '5 件');
  assert.equal(page.data.overviewBucketWeightText, '1.5000 吨');
  assert.equal(page.data.overviewAggregateProductCountText, '1 个商品');
  assert.equal(page.data.overviewBucketProductCountText, '1 个商品');
  assert.equal(env.lastSnapshotResponse.aggregate.items.every((row) => row.warehouseCode === 'W01'), true);
  assert.equal(env.lastSnapshotResponse.buckets.items.every((row) => row.warehouseCode === 'W01'), true);
  assert.equal(JSON.stringify(page.data.groups).includes('十一号库'), false);

  // 明细窄查询带同一精确 code；两层/明细只来自 W01。
  const beforeDetail = snapshotUrlCalls(env).length;
  const openedW01 = openDetailPage(page, env, 0);
  const w01Detail = openedW01.detailPage;
  assert.match(openedW01.url, /warehouseCode=W01/);
  assert.match(openedW01.url, /ownerCode=S0001/);
  assert.match(openedW01.url, /productCode=ACR-WH-TEST/);
  assert.equal(openedW01.options.warehouseCode, 'W01', '打开明细时携带当前精确仓库筛选');
  await flush(120);
  assert.equal(snapshotUrlCalls(env).length, beforeDetail + 1);
  const detailUrl = snapshotUrlCalls(env).pop();
  assert.match(detailUrl, /ownerCode=S0001/);
  assert.match(detailUrl, /warehouseCode=W01/);
  assert.match(detailUrl, /productCode=ACR-WH-TEST/);
  assert.equal(detailUrl.includes('warehouse='), false);
  assert.equal(detailUrl.includes('label='), false, '当前未设置标签条件');
  assert.equal(w01Detail.data.detailError, '');
  assert.equal(w01Detail.data.detail.scopeText, `${JC} · 一号库`);
  assert.equal(w01Detail.data.detail.aggregateLayer.totalText, '5 包 / 1.6000 吨');
  assert.equal(w01Detail.data.detail.bucketLayer.totalText, '5 件 / 1.5000 吨');
  assert.equal(w01Detail.data.detail.bucketLayer.warehouses.length, 1);
  assert.equal(w01Detail.data.detail.bucketLayer.warehouses[0].name, '一号库');
  assert.equal(w01Detail.data.detail.bucketLayer.warehouses[0].totalText, '5 件 / 1.5000 吨');
  assert.equal(env.lastSnapshotResponse.aggregate.items.every((row) => row.warehouseCode === 'W01'), true);
  assert.equal(env.lastSnapshotResponse.buckets.items.every((row) => row.warehouseCode === 'W01'), true);
  assert.equal(JSON.stringify(w01Detail.data.detail).includes('十一号库'), false);

  // 返回列表刷新仍带同一精确 code。
  backToStockList(w01Detail, page);
  await flush(120);
  let refreshedUrl = snapshotUrlCalls(env).pop();
  assert.match(refreshedUrl, /warehouseCode=W01/);
  assert.equal(refreshedUrl.includes('warehouse='), false);
  assert.equal(page.data.warehouseCode, 'W01');
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.overviewBucketPiecesText, '5 件');

  // 按标签找货：列表与明细都带 warehouseCode=W01 + label=MM-01，仅 W01 的 5 件为已知匹配。
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'MM-01' });
  await page.submitLabelFind();
  await flush(160);
  const labelUrl = snapshotUrlCalls(env).pop();
  assert.match(labelUrl, /warehouseCode=W01/);
  assert.match(labelUrl, /label=MM-01/);
  assert.equal(labelUrl.includes('warehouse='), false);
  assert.equal(page.data.labelResult.knownPieces, 5);
  assert.equal(page.data.labelResult.hits.length, 1);
  assert.equal(page.data.labelResult.hits[0].breakdownText, '一号库 5 件');
  assert.equal(page.data.labelResult.hits[0].knownText, '匹配 5 件 / 1.5000 吨');
  assert.equal(
    page.data.labelResult.knownPieces + page.data.labelResult.otherPieces + page.data.labelResult.unknownPieces,
    5,
  );
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  assert.equal(env.lastSnapshotResponse.labelMatch.items.every((row) => row.warehouseCode === 'W01'), true);

  const openedLabelW01 = openDetailPage(page, env, page.data.labelResult.hits[0].index);
  const labelW01Detail = openedLabelW01.detailPage;
  assert.equal(openedLabelW01.options.labelBatch, 'MM-01', '导航携带当前原始标签条件');
  await flush(120);
  const labelDetailUrl = snapshotUrlCalls(env).pop();
  assert.match(labelDetailUrl, /warehouseCode=W01/);
  assert.match(labelDetailUrl, /label=MM-01/);
  assert.equal(labelDetailUrl.includes('warehouse='), false);
  assert.equal(env.lastSnapshotResponse.labelMatch.items.every((row) => row.warehouseCode === 'W01'), true);
  assert.equal(labelW01Detail.data.detail.matchText, '已知匹配 1 组 · 5 件 / 1.5000 吨；按包/吨库存 5 包待核对');
  assert.equal(labelW01Detail.data.detail.reconciliation.knownText, '已知匹配 5 件 / 1.5000 吨');
  assert.equal(labelW01Detail.data.detail.reconciliation.balanced, true);
  assert.equal(labelW01Detail.data.detail.bucketLayer.totalText, '5 件 / 1.5000 吨');
  assert.equal(JSON.stringify(labelW01Detail.data.detail).includes('十一号库'), false);

  // 返回列表刷新仍带精确 code + label，结果仍只 5 件。
  backToStockList(labelW01Detail, page);
  await flush(160);
  const backUrl = snapshotUrlCalls(env).pop();
  assert.match(backUrl, /warehouseCode=W01/);
  assert.match(backUrl, /label=MM-01/);
  assert.equal(backUrl.includes('warehouse='), false);
  assert.equal(page.data.labelResult.knownPieces, 5);
  assert.equal(page.data.labelResult.hits[0].breakdownText, '一号库 5 件');

  // 下拉刷新仍带同一精确 code + label。
  page.onPullDownRefresh();
  await flush(160);
  refreshedUrl = snapshotUrlCalls(env).pop();
  assert.match(refreshedUrl, /warehouseCode=W01/);
  assert.match(refreshedUrl, /label=MM-01/);
  assert.equal(refreshedUrl.includes('warehouse='), false);
  assert.equal(page.data.labelResult.knownPieces, 5);

  // 旧自由文本 warehouse 兼容：substring 语义同时命中一号库与十一号库（12 件），且不发送 warehouseCode。
  page.resetFilters();
  await flush(120);
  assert.equal(page.data.warehouseCode, '');
  assert.equal(page.data.warehouse, '');
  page.warehouseChanged({ detail: '一号库' });
  assert.equal(page.data.warehouse, '一号库');
  assert.equal(page.data.warehouseCode, '');
  assert.equal(page.data.warehouseIndex, 0);
  assert.equal(page.data.warehouseDisplayName, '一号库');
  assert.equal(page.data.appliedFilterText, '一号库');
  assert.equal(page.data.filterLabel, '更多筛选（1）');
  page.applyFilters();
  await flush(120);
  const legacyUrl = snapshotUrlCalls(env).pop();
  assert.match(legacyUrl, /warehouse=%E4%B8%80%E5%8F%B7%E5%BA%93/);
  assert.equal(legacyUrl.includes('warehouseCode='), false);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].buckets.text, '12 件 · 3.6000 吨');
  assert.equal(page.data.overviewBucketPiecesText, '12 件');

  // 再选具体仓 W02：清空模糊文本，只显示 W02 的 7 件。
  page.toggleFilters();
  page.warehousePicked({ detail: { value: 2 } });
  await flush(120);
  assert.equal(page.data.warehouseCode, 'W02');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.warehouseDisplayName, '十一号库');
  assert.equal(page.data.groups[0].buckets.text, '7 件 · 2.1000 吨');
  assert.equal(page.data.overviewBucketPiecesText, '7 件');
  assert.equal(env.lastSnapshotResponse.buckets.items.every((row) => row.warehouseCode === 'W02'), true);

  // 当前精确范围无库存：明确空态、保留选择的 code，不退回全仓（W01 的 5 件不得出现）。
  env.mutate((state) => {
    state.aggregate = state.aggregate.filter((row) => row.warehouseCode !== 'W02');
    state.buckets = state.buckets.filter((row) => row.warehouseCode !== 'W02');
  });
  page.onPullDownRefresh();
  await flush(120);
  const emptyUrl = snapshotUrlCalls(env).pop();
  assert.match(emptyUrl, /warehouseCode=W02/);
  assert.equal(emptyUrl.includes('warehouse='), false);
  assert.equal(page.data.warehouseCode, 'W02');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.warehouseDisplayName, '十一号库');
  assert.equal(page.data.error, '');
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.groups.length, 0);
  assert.equal(page.data.listHasRows, false);
  assert.equal(page.data.groupCountText, '0 项商品 · 0 个仓库');
  assert.equal(page.data.overviewBucketPiecesText, '0 件');
  assert.equal(page.data.overviewAggregatePackagesText, '0 包');
  assert.equal(page.data.clearableEmpty, true);
  assert.equal(page.data.appliedFilterText, '十一号库');
  assert.equal(page.data.aggregateItems.length, 0);
  assert.equal(page.data.bucketItems.length, 0);

  // 全程只读：只发 GET 快照请求，无写链/旧接口/非预期请求。
  assert.equal(env.unexpected.length, 0);
  const requests = env.calls.filter((call) => call.kind === 'request');
  assert.equal(requests.every((call) => !call.method || call.method === 'GET'), true);
  assert.equal(
    requests.every((call) => /\/miniapp\/stock\/(snapshot|warehouses)(\?|$)/.test(call.url)),
    true,
    '只读：快照与明细页仓库候选，无其它请求',
  );
});

test('S2FS-R1 库存页：同名不同 code 的 picker 用名称+code 可辨；选中/明细/标签/刷新全程精确且不丢已有 code', async () => {
  const env = createEnv({
    aggregate: R1_SAME_AGGREGATE,
    buckets: R1_SAME_BUCKETS,
    warehousesResponse: R1_SAME_WAREHOUSES_RESPONSE,
  });
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.equal(env.unexpected.length, 0);
  assert.deepEqual(
    page.data.warehouseOptions.map((option) => [option.code, option.name, option.label]),
    [
      ['W03', '一号库', '一号库（W03）'],
      ['W04', '一号库', '一号库（W04）'],
    ],
  );
  assert.deepEqual(page.data.warehouseNames, ['全部仓库', '一号库（W03）', '一号库（W04）']);
  assert.equal(page.data.overviewBucketPiecesText, '7 件');
  assert.equal(page.data.groupCountText, '1 项商品 · 2 个仓库');
  assert.equal(page.data.groups[0].scopeText, `${JC} · 2 个仓库`);

  page.toggleFilters();
  const w04Index = page.data.warehouseNames.indexOf('一号库（W04）');
  assert.equal(w04Index, 2);
  page.warehousePicked({ detail: { value: w04Index } });
  await flush();
  assert.equal(env.unexpected.length, 0);
  assert.equal(page.data.warehouseCode, 'W04');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.warehouseIndex, 2);
  assert.equal(page.data.warehouseDisplayName, '一号库（W04）');
  assert.equal(page.data.appliedFilterText, '一号库（W04）');
  assert.equal(page.data.filterLabel, '更多筛选（1）');
  assert.equal(page.data.filterButtonText, '筛选 1');
  assert.ok(page.scopeKey().includes('"W04"'));
  let exactUrl = snapshotUrlCalls(env).pop();
  assert.match(exactUrl, /warehouseCode=W04/);
  assert.equal(exactUrl.includes('warehouse='), false);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].scopeText, `${JC} · 一号库（W04）`);
  assert.equal(page.data.groups[0].aggregate.text, '4 包 · 1.2800 吨');
  assert.equal(page.data.groups[0].buckets.text, '4 件 · 1.2000 吨');
  assert.equal(page.data.overviewAggregatePackagesText, '4 包');
  assert.equal(page.data.overviewBucketPiecesText, '4 件');
  assert.equal(env.lastSnapshotResponse.aggregate.items.every((row) => row.warehouseCode === 'W04'), true);
  assert.equal(env.lastSnapshotResponse.buckets.items.every((row) => row.warehouseCode === 'W04'), true);

  // 明细只来自 W04（4 件），不是同名 W03 的 3 件。
  const openedW04 = openDetailPage(page, env, 0);
  const w04Detail = openedW04.detailPage;
  assert.equal(openedW04.options.warehouseCode, 'W04');
  await flush(120);
  const detailUrl = snapshotUrlCalls(env).pop();
  assert.match(detailUrl, /warehouseCode=W04/);
  assert.equal(detailUrl.includes('warehouse='), false);
  assert.match(detailUrl, /ownerCode=S0001/);
  assert.match(detailUrl, /productCode=ACR-WH-TEST/);
  assert.equal(w04Detail.data.detailError, '');
  assert.equal(w04Detail.data.detail.scopeText, `${JC} · 一号库（W04）`);
  assert.equal(w04Detail.data.detail.aggregateLayer.totalText, '4 包 / 1.2800 吨');
  assert.equal(w04Detail.data.detail.bucketLayer.totalText, '4 件 / 1.2000 吨');
  assert.equal(w04Detail.data.detail.bucketLayer.warehouses.length, 1);
  assert.equal(w04Detail.data.detail.aggregateLayer.warehouses[0].name, '一号库（W04）');
  assert.equal(w04Detail.data.detail.bucketLayer.warehouses[0].name, '一号库（W04）');
  assert.equal(w04Detail.data.detail.bucketLayer.warehouses[0].batchGroups.length, 1);
  assert.equal(w04Detail.data.detail.bucketLayer.warehouses[0].batchGroups[0].label, 'MM-01 · 一等品');
  assert.deepEqual(
    w04Detail.data.detail.bucketLayer.warehouses[0].batchGroups[0].weights.map((weight) => weight.piecesText),
    ['4 件'],
  );
  assert.equal(env.lastSnapshotResponse.buckets.items.every((row) => row.warehouseCode === 'W04'), true);

  // 返回列表刷新后不丢已有 W03 候选（即使当前快照只返回 W04 行），picker 仍可辨两个同名仓。
  backToStockList(w04Detail, page);
  await flush(120);
  exactUrl = snapshotUrlCalls(env).pop();
  assert.match(exactUrl, /warehouseCode=W04/);
  assert.equal(exactUrl.includes('warehouse='), false);
  assert.deepEqual(page.data.warehouseOptions.map((option) => option.code).sort(), ['W03', 'W04']);
  assert.deepEqual(page.data.warehouseNames, ['全部仓库', '一号库（W03）', '一号库（W04）']);
  assert.equal(page.data.warehouseIndex, 2);
  assert.equal(page.data.warehouseDisplayName, '一号库（W04）');
  assert.equal(page.data.groups[0].buckets.text, '4 件 · 1.2000 吨');

  // 按标签找货：精确 code 与标签同时生效，已知只 4 件。
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'MM-01' });
  await page.submitLabelFind();
  await flush(160);
  const labelUrl = snapshotUrlCalls(env).pop();
  assert.match(labelUrl, /warehouseCode=W04/);
  assert.match(labelUrl, /label=MM-01/);
  assert.equal(labelUrl.includes('warehouse='), false);
  assert.equal(page.data.labelResult.knownPieces, 4);
  assert.equal(page.data.labelResult.hits[0].breakdownText, '一号库（W04） 4 件');
  assert.equal(page.data.labelResult.reconciliation.knownText, '已知匹配 4 件 / 1.2000 吨');
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  assert.equal(env.lastSnapshotResponse.labelMatch.items.every((row) => row.warehouseCode === 'W04'), true);

  const openedLabelW04 = openDetailPage(page, env, page.data.labelResult.hits[0].index);
  const labelW04Detail = openedLabelW04.detailPage;
  assert.equal(openedLabelW04.options.labelBatch, 'MM-01');
  await flush(120);
  const labelDetailUrl = snapshotUrlCalls(env).pop();
  assert.match(labelDetailUrl, /warehouseCode=W04/);
  assert.match(labelDetailUrl, /label=MM-01/);
  assert.equal(labelDetailUrl.includes('warehouse='), false);
  assert.equal(labelW04Detail.data.detail.matchText, '已知匹配 1 组 · 4 件 / 1.2000 吨；按包/吨库存 4 包待核对');
  assert.equal(labelW04Detail.data.detail.reconciliation.knownText, '已知匹配 4 件 / 1.2000 吨');
  assert.equal(labelW04Detail.data.detail.reconciliation.balanced, true);
  assert.equal(labelW04Detail.data.detail.bucketLayer.totalText, '4 件 / 1.2000 吨');

  backToStockList(labelW04Detail, page);
  await flush(160);
  const backUrl = snapshotUrlCalls(env).pop();
  assert.match(backUrl, /warehouseCode=W04/);
  assert.match(backUrl, /label=MM-01/);
  assert.equal(backUrl.includes('warehouse='), false);
  assert.equal(page.data.labelResult.knownPieces, 4);
  assert.deepEqual(page.data.warehouseNames, ['全部仓库', '一号库（W03）', '一号库（W04）']);
  assert.equal(page.data.warehouseDisplayName, '一号库（W04）');

  page.onPullDownRefresh();
  await flush(160);
  const refreshUrl = snapshotUrlCalls(env).pop();
  assert.match(refreshUrl, /warehouseCode=W04/);
  assert.match(refreshUrl, /label=MM-01/);
  assert.equal(refreshUrl.includes('warehouse='), false);
  assert.equal(page.data.labelResult.knownPieces, 4);
  assert.deepEqual(page.data.warehouseOptions.map((option) => option.code).sort(), ['W03', 'W04']);

  // 重置后回到全部 7 件，但同名候选及其 code 仍保留可辨。
  page.resetFilters();
  await flush(120);
  assert.equal(page.data.warehouseCode, '');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.warehouseDisplayName, '全部仓库');
  assert.equal(page.data.overviewBucketPiecesText, '7 件');
  assert.equal(page.data.groupCountText, '1 项商品 · 2 个仓库');
  assert.equal(page.data.groups[0].scopeText, `${JC} · 2 个仓库`);
  assert.deepEqual(page.data.warehouseNames, ['全部仓库', '一号库（W03）', '一号库（W04）']);
  assert.equal(env.unexpected.length, 0);
  const requests = env.calls.filter((call) => call.kind === 'request');
  assert.equal(requests.every((call) => !call.method || call.method === 'GET'), true);
  assert.equal(
    requests.every((call) => /\/miniapp\/stock\/(snapshot|warehouses)(\?|$)/.test(call.url)),
    true,
    '只读：快照与明细页仓库候选，无其它请求',
  );
});

test('S2FS-R1 库存页：超限拒绝后 prefetchWarehouses 保留 warehouseCode/显示名，同名可辨并可精确缩小恢复', async () => {
  const env = createEnv({
    aggregate: R1_SAME_AGGREGATE,
    buckets: R1_SAME_BUCKETS,
    warehousesResponse: R1_SAME_WAREHOUSES_RESPONSE,
    limits: { bucketRows: 1 },
  });
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush(120);
  assert.equal(page.data.snapshotBlocked, true);
  assert.equal(page.data.snapshotBlockedKind, 'incomplete');
  assert.equal(
    env.calls.some((call) => call.kind === 'request' && /\/miniapp\/stock\/warehouses(\?|$)/.test(call.url)),
    true,
    '超限拒绝后应补拉仓库候选',
  );
  assert.equal(snapshotUrlCalls(env)[0].includes('warehouseCode='), false);
  // 候选来自 /miniapp/stock/warehouses：保留 code/名称，同名不同 code 用名称+code 可辨。
  assert.deepEqual(
    page.data.warehouseOptions.map((option) => [option.code, option.name, option.label]),
    [
      ['W03', '一号库', '一号库（W03）'],
      ['W04', '一号库', '一号库（W04）'],
    ],
  );
  assert.deepEqual(page.data.warehouseNames, ['全部仓库', '一号库（W03）', '一号库（W04）']);

  // 选 W04 → 精确 code 缩小到 1 行（≤上限），完整展示 4 件/4 包。
  page.warehousePicked({ detail: { value: 2 } });
  await flush(120);
  const url = snapshotUrlCalls(env).pop();
  assert.match(url, /warehouseCode=W04/);
  assert.equal(url.includes('warehouse='), false);
  assert.equal(page.data.warehouseCode, 'W04');
  assert.equal(page.data.warehouse, '');
  assert.equal(page.data.warehouseDisplayName, '一号库（W04）');
  assert.equal(page.data.appliedFilterText, '一号库（W04）');
  assert.equal(page.data.snapshotBlocked, false);
  assert.equal(page.data.snapshotReady, true);
  assert.equal(page.data.snapshotComplete, true);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].scopeText, `${JC} · 一号库（W04）`);
  assert.equal(page.data.groups[0].aggregate.text, '4 包 · 1.2800 吨');
  assert.equal(page.data.groups[0].buckets.text, '4 件 · 1.2000 吨');
  assert.equal(page.data.overviewBucketPiecesText, '4 件');
  assert.equal(env.unexpected.length, 0);
});

test('S2P-1 库存页：同名不同 code 未筛选时列表/明细头/聚合行/件重块/标签结果均按 名称（code）可辨，数据与精确范围不变', async () => {
  const env = createEnv({
    aggregate: R1_SAME_AGGREGATE,
    buckets: R1_SAME_BUCKETS,
    warehousesResponse: R1_SAME_WAREHOUSES_RESPONSE,
  });
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.equal(env.unexpected.length, 0);
  assert.equal(page.data.groupCountText, '1 项商品 · 2 个仓库');
  assert.equal(page.data.groups[0].scopeText, `${JC} · 2 个仓库`);
  assert.equal(page.data.groups[0].aggregate.text, '7 包 · 2.2400 吨');
  assert.equal(page.data.groups[0].buckets.text, '7 件 · 2.1000 吨');

  // 全量标签：一次命中的分仓明细按 名称（code）显示，合计仍为 7 件。
  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'MM-01' });
  await page.submitLabelFind();
  await flush(160);
  assert.equal(page.data.labelResult.knownPieces, 7);
  assert.equal(page.data.labelResult.hits.length, 1);
  assert.equal(page.data.labelResult.hits[0].breakdownText, '一号库（W03） 3 件 · 一号库（W04） 4 件');
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  const labelCall = snapshotUrlCalls(env).pop();
  assert.match(labelCall, /label=MM-01/);
  assert.equal(labelCall.includes('warehouseCode='), false);
  assert.equal(labelCall.includes('warehouse='), false);

  // 从标签命中卡进入明细（未限定仓）：聚合行与件重块按 code 分立，标题显示 名称（code）。
  const openedSameName = openDetailPage(page, env, page.data.labelResult.hits[0].index);
  const sameNameDetail = openedSameName.detailPage;
  assert.equal(openedSameName.options.labelBatch, 'MM-01');
  await flush(120);
  const detailCall = snapshotUrlCalls(env).pop();
  assert.match(detailCall, /ownerCode=S0001/);
  assert.match(detailCall, /productCode=ACR-WH-TEST/);
  assert.equal(detailCall.includes('warehouseCode='), false);
  assert.equal(sameNameDetail.data.detailError, '');
  assert.equal(sameNameDetail.data.detail.scopeText, `${JC} · 2 个仓库合计`);
  assert.deepEqual(
    sameNameDetail.data.detail.aggregateLayer.warehouses.map((item) => [item.name, item.text]),
    [
      ['一号库（W03）', '3 包 / 0.9600 吨'],
      ['一号库（W04）', '4 包 / 1.2800 吨'],
    ],
  );
  assert.deepEqual(
    sameNameDetail.data.detail.bucketLayer.warehouses.map((item) => [item.name, item.totalText]),
    [
      ['一号库（W03）', '3 件 / 0.9000 吨'],
      ['一号库（W04）', '4 件 / 1.2000 吨'],
    ],
  );
  assert.equal(sameNameDetail.data.detail.bucketLayer.totalText, '7 件 / 2.1000 吨');
  assert.equal(sameNameDetail.data.detail.matchText, '已知匹配 2 组 · 7 件 / 2.1000 吨；按包/吨库存 7 包待核对');
  assert.equal(sameNameDetail.data.detail.reconciliation.knownText, '已知匹配 7 件 / 2.1000 吨');
  assert.equal(sameNameDetail.data.detail.reconciliation.balanced, true);

  // 两组批号的展开键不同：切换 W03 不影响 W04。
  const wBlocks = sameNameDetail.data.detail.bucketLayer.warehouses;
  const w03Key = wBlocks[0].batchGroups[0].toggleKey;
  const w04Key = wBlocks[1].batchGroups[0].toggleKey;
  assert.notEqual(w03Key, w04Key);
  assert.equal(wBlocks[0].batchGroups[0].expanded, true);
  sameNameDetail.toggleBatch({ currentTarget: { dataset: { key: w03Key } } });
  assert.equal(sameNameDetail.data.detail.bucketLayer.warehouses[0].batchGroups[0].expanded, false);
  assert.equal(sameNameDetail.data.detail.bucketLayer.warehouses[1].batchGroups[0].expanded, true);

  // 返回列表刷新：标签结果、仓库数与卡底 scope 仍一致，全程仅 GET 快照。
  backToStockList(sameNameDetail, page);
  await flush(160);
  const backCall = snapshotUrlCalls(env).pop();
  assert.match(backCall, /label=MM-01/);
  assert.equal(backCall.includes('warehouseCode='), false);
  assert.equal(page.data.labelResult.knownPieces, 7);
  assert.equal(page.data.labelResult.hits[0].breakdownText, '一号库（W03） 3 件 · 一号库（W04） 4 件');
  assert.equal(page.data.groupCountText, '1 项商品 · 2 个仓库');
  assert.equal(page.data.groups[0].scopeText, `${JC} · 2 个仓库`);
  assert.equal(env.unexpected.length, 0);
  const requests = env.calls.filter((call) => call.kind === 'request');
  assert.equal(requests.every((call) => !call.method || call.method === 'GET'), true);
  assert.equal(
    requests.every((call) => /\/miniapp\/stock\/(snapshot|warehouses)(\?|$)/.test(call.url)),
    true,
    '只读：快照与明细页仓库候选，无其它请求',
  );
});

test('S2FS-R2 库存页：MM-01/MM 列表与明细同服务端同快照 labelMatch（不误含 JC-01、不全 12），覆盖后缀/大小写/全角/多词/件重/跨仓/刷新', async () => {
  const env = createEnv({ aggregate: [], buckets: R2_BUCKETS });
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.equal(env.unexpected.length, 0);
  assert.equal(page.data.groups.length, 1);
  assert.equal(page.data.groups[0].buckets.text, '12 件 · 3.9701 吨');
  assert.equal(page.data.groupCountText, '1 项商品 · 2 个仓库');

  const searchLabel = async (batch, kg = '') => {
    page.openLabelDialog();
    page.labelDraftBatchChanged({ detail: batch });
    page.labelDraftKgChanged({ detail: kg });
    await page.submitLabelFind();
    await flush(160);
  };

  // MM-01：列表已知 2（MM-01），不含 JC-01 的 3 件；其他 10 件为已知不匹配。
  await searchLabel('MM-01');
  let url = snapshotUrlCalls(env).pop();
  assert.match(url, /label=MM-01/);
  let result = page.data.labelResult;
  assert.equal(result.knownPieces, 2);
  assert.equal(result.knownWeightGrams, 600000);
  assert.equal(result.otherPieces, 10);
  assert.equal(result.unknownPieces, 0);
  assert.equal(result.hits.length, 1);
  assert.equal(result.hits[0].breakdownText, '龙山库 2 件');
  assert.equal(result.matchText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(result.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(result.reconciliation.otherText, '已知不匹配 10 件 / 3.3701 吨');
  assert.equal(result.reconciliation.totalText, '按件重合计 12 件 / 3.9701 吨');
  assert.equal(result.reconciliation.balanced, true);
  let served = env.lastSnapshotResponse;
  assert.equal(served.labelMatch.items.length, 1);
  assert.equal(served.labelMatch.items[0].batchNo, 'MM-01');
  assert.equal(served.buckets.summary.pieces, 12);

  // 列表命中 → 点击商品 → 明细：窄查询携带 label=MM-01，服务端返回同快照 labelMatch，已知仍只 2 件。
  let before = snapshotUrlCalls(env).length;
  const openedMm01 = openDetailPage(page, env, result.hits[0].index);
  const mm01Detail = openedMm01.detailPage;
  assert.equal(openedMm01.options.labelBatch, 'MM-01');
  await flush(120);
  assert.equal(snapshotUrlCalls(env).length, before + 1);
  const detailUrl = snapshotUrlCalls(env).pop();
  assert.match(detailUrl, /ownerCode=S0001/);
  assert.match(detailUrl, /productCode=ACR-MM-TEST/);
  assert.match(detailUrl, /label=MM-01/);
  assert.equal(detailUrl.includes('pieceWeightGrams='), false);
  served = env.lastSnapshotResponse;
  assert.equal(served.labelMatch.label, 'MM-01');
  assert.equal(served.labelMatch.items.length, 1);
  assert.equal(served.labelMatch.items[0].batchNo, 'MM-01');
  assert.equal(served.buckets.summary.pieces, 12);
  assert.equal(mm01Detail.data.detail.matchText, '已知匹配 1 组 · 2 件 / 0.6000 吨；已知不匹配 10 件');
  assert.equal(mm01Detail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.otherText, '已知不匹配 10 件 / 3.3701 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.unknownText, '资料不足 0 件 / 0.0000 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.totalText, '按件重合计 12 件 / 3.9701 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.balanced, true);
  const detailBatchLabels = [];
  mm01Detail.data.detail.bucketLayer.warehouses.forEach((warehouse) => {
    warehouse.batchGroups.forEach((item) => detailBatchLabels.push(item.label));
  });
  assert.deepEqual(detailBatchLabels, ['MM-01 · 一等品']);
  assert.equal(mm01Detail.data.detail.bucketLayer.totalText, '12 件 / 3.9701 吨');

  // 明细内编辑筛选（即时、不重新请求）：本地回退严格等价服务端——不删 mm/dtex、不拆词、空归一不全匹配。
  mm01Detail.detailKgChanged({ detail: '' });
  mm01Detail.detailBatchChanged({ detail: 'MM' });
  assert.equal(mm01Detail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.otherText, '已知不匹配 10 件 / 3.3701 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.balanced, true);
  mm01Detail.detailBatchChanged({ detail: 'JC-01' });
  assert.equal(mm01Detail.data.detail.reconciliation.knownText, '已知匹配 3 件 / 0.9600 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.otherText, '已知不匹配 9 件 / 3.0101 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.balanced, true);
  mm01Detail.detailBatchChanged({ detail: 'MM-01dtex' });
  assert.equal(mm01Detail.data.detail.reconciliation.knownText, '已知匹配 0 件 / 0.0000 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.otherText, '已知不匹配 12 件 / 3.9701 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.balanced, true);
  mm01Detail.detailBatchChanged({ detail: 'dtex' });
  assert.equal(mm01Detail.data.detail.reconciliation.knownText, '已知匹配 0 件 / 0.0000 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.otherText, '已知不匹配 12 件 / 3.9701 吨');
  assert.equal(mm01Detail.data.detail.matchText, '尚无已知匹配；已知不匹配 12 件');
  mm01Detail.detailBatchChanged({ detail: 'MM-01 一等品' });
  assert.equal(mm01Detail.data.detail.reconciliation.knownText, '已知匹配 0 件 / 0.0000 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.otherText, '已知不匹配 12 件 / 3.9701 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.balanced, true);
  mm01Detail.detailBatchChanged({ detail: 'mm-01' });
  assert.equal(mm01Detail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  mm01Detail.detailBatchChanged({ detail: 'ＭＭ－０１' });
  assert.equal(mm01Detail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(mm01Detail.data.detail.reconciliation.balanced, true);
  assert.equal(snapshotUrlCalls(env).length, before + 1, '明细内即时筛选沿用已加载窄快照，不额外请求');

  // 系统返回列表（列表自身仍保存 MM-01 → 服务端归一为 label=MM-01）：onShow 重新查询，仍只 2 件已知。
  backToStockList(mm01Detail, page);
  await flush(160);
  url = snapshotUrlCalls(env).pop();
  assert.match(url, /label=MM-01/);
  assert.equal(page.data.labelResult.knownPieces, 2);
  assert.equal(page.data.labelResult.reconciliation.otherText, '已知不匹配 10 件 / 3.3701 吨');

  // MM：列表与明细均只 MM 匹配 2 件，绝不把 12 件全判已知。
  await searchLabel('MM');
  result = page.data.labelResult;
  assert.equal(result.knownPieces, 2);
  assert.equal(result.otherPieces, 10);
  assert.equal(result.unknownPieces, 0);
  assert.equal(result.reconciliation.balanced, true);
  assert.equal(result.hits[0].breakdownText, '龙山库 2 件');
  served = env.lastSnapshotResponse;
  assert.equal(served.labelMatch.items.length, 1);
  assert.equal(served.labelMatch.items[0].batchNo, 'MM-01');
  before = snapshotUrlCalls(env).length;
  const openedMm = openDetailPage(page, env, result.hits[0].index);
  const mmDetail = openedMm.detailPage;
  await flush(120);
  const mmDetailUrl = snapshotUrlCalls(env).pop();
  assert.match(mmDetailUrl, /label=MM/);
  assert.equal(env.lastSnapshotResponse.labelMatch.summary.pieces, 2);
  assert.equal(mmDetail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(mmDetail.data.detail.reconciliation.otherText, '已知不匹配 10 件 / 3.3701 吨');
  assert.equal(mmDetail.data.detail.reconciliation.balanced, true);
  assert.equal(mmDetail.data.detail.matchText, '已知匹配 1 组 · 2 件 / 0.6000 吨；已知不匹配 10 件');
  assert.equal(snapshotUrlCalls(env).length, before + 1);
  backToStockList(mmDetail, page);
  await flush(160);

  // 大小写 / 全角：服务端回显归一后的 label，两处结果一致。
  await searchLabel('mm-01');
  assert.equal(page.data.labelResult.knownPieces, 2);
  assert.match(snapshotUrlCalls(env).pop(), /label=mm-01/);
  await searchLabel('ＭＭ－０１');
  assert.equal(page.data.labelResult.knownPieces, 2);
  assert.match(snapshotUrlCalls(env).pop(), /label=MM-01/);
  assert.equal(env.lastSnapshotResponse.labelMatch.items[0].batchNo, 'MM-01');

  // 单位后缀：MM-01dtex 旧实现归一到 -01 会误含 JC-01（5 件）；现在 0 已知、其余已知不匹配。
  await searchLabel('MM-01dtex');
  assert.equal(page.data.labelResult.knownPieces, 0);
  assert.equal(page.data.labelResult.otherPieces, 12);
  assert.equal(page.data.labelResult.unknownPieces, 0);
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  assert.equal(page.data.labelResult.hits.length, 0);
  // 'dtex' 旧实现删成空会全 12 已知；现在 0 已知。
  await searchLabel('dtex');
  assert.equal(page.data.labelResult.knownPieces, 0);
  assert.equal(page.data.labelResult.otherPieces, 12);
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  assert.equal(page.data.labelResult.matchText, '已知匹配 0 件');
  // 多词整串 LIKE：不按前端分词，列表不得把多词本地命中当已知。
  await searchLabel('MM-01 一等品');
  assert.equal(env.lastSnapshotResponse.labelMatch.total, 0);
  assert.equal(page.data.labelResult.knownPieces, 0);
  assert.equal(page.data.labelResult.otherPieces, 12);
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  assert.match(snapshotUrlCalls(env).pop(), /label=MM-01%20%E4%B8%80%E7%AD%89%E5%93%81/);

  // 等级字段同样参与服务端 labelMatch（批号或等级）。
  await searchLabel('一等');
  assert.equal(page.data.labelResult.knownPieces, 2);
  assert.equal(page.data.labelResult.hits[0].breakdownText, '龙山库 2 件');
  await searchLabel('优等');
  assert.equal(page.data.labelResult.knownPieces, 7);
  assert.equal(page.data.labelResult.hits[0].breakdownText, '二号库 7 件');
  assert.equal(page.data.labelResult.reconciliation.otherText, '已知不匹配 5 件 / 1.5600 吨');
  assert.equal(page.data.labelResult.reconciliation.balanced, true);

  // 件重条件：原 label + pieceWeightGrams 同时进列表与明细窄查询。
  await searchLabel('MM-01', '300');
  result = page.data.labelResult;
  assert.equal(result.knownPieces, 2);
  assert.match(snapshotUrlCalls(env).pop(), /label=MM-01&pieceWeightGrams=300000/);
  before = snapshotUrlCalls(env).length;
  const openedWeight = openDetailPage(page, env, result.hits[0].index);
  const weightDetail = openedWeight.detailPage;
  assert.equal(openedWeight.options.labelBatch, 'MM-01');
  assert.equal(openedWeight.options.labelKg, '300');
  await flush(120);
  const weightDetailUrl = snapshotUrlCalls(env).pop();
  assert.match(weightDetailUrl, /label=MM-01/);
  assert.match(weightDetailUrl, /pieceWeightGrams=300000/);
  assert.equal(env.lastSnapshotResponse.labelMatch.pieceWeightGrams, 300000);
  assert.equal(weightDetail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(weightDetail.data.detail.reconciliation.otherText, '已知不匹配 10 件 / 3.3701 吨');
  assert.equal(weightDetail.data.detail.reconciliation.balanced, true);
  weightDetail.detailKgChanged({ detail: '300.5' });
  assert.equal(weightDetail.data.detail.reconciliation.knownText, '已知匹配 0 件 / 0.0000 吨');
  assert.equal(weightDetail.data.detail.reconciliation.otherText, '已知不匹配 12 件 / 3.9701 吨');
  assert.equal(weightDetail.data.detail.reconciliation.balanced, true);
  weightDetail.detailKgChanged({ detail: '300.0' });
  assert.equal(weightDetail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(weightDetail.data.detail.reconciliation.balanced, true);
  assert.equal(snapshotUrlCalls(env).length, before + 1);
  backToStockList(weightDetail, page);
  await flush(160);

  // 同商品跨仓 + 精确仓库：选 WH1 后 label MM 的列表/明细只含龙山库（MM-01 2 + JC-01 3），已知仍 2。
  page.clearLabelFilter();
  await flush(20);
  const wh1Index = page.data.warehouseOptions.findIndex((option) => option.code === 'WH1') + 1;
  assert.equal(wh1Index, 1);
  page.warehousePicked({ detail: { value: wh1Index } });
  await flush(120);
  assert.equal(page.data.warehouseCode, 'WH1');
  assert.equal(page.data.overviewBucketPiecesText, '5 件');
  await searchLabel('MM');
  assert.equal(page.data.labelResult.knownPieces, 2);
  assert.equal(page.data.labelResult.otherPieces, 3);
  assert.equal(page.data.labelResult.unknownPieces, 0);
  assert.equal(page.data.labelResult.hits[0].breakdownText, '龙山库 2 件');
  assert.equal(page.data.labelResult.reconciliation.balanced, true);
  const crossListUrl = snapshotUrlCalls(env).pop();
  assert.match(crossListUrl, /warehouseCode=WH1/);
  assert.match(crossListUrl, /label=MM/);
  const openedCross = openDetailPage(page, env, page.data.labelResult.hits[0].index);
  const crossDetail = openedCross.detailPage;
  assert.equal(openedCross.options.warehouseCode, 'WH1', '导航携带当前精确仓库筛选');
  assert.equal(openedCross.options.labelBatch, 'MM', '导航携带当前标签条件');
  await flush(120);
  const crossDetailUrl = snapshotUrlCalls(env).pop();
  assert.match(crossDetailUrl, /warehouseCode=WH1/);
  assert.match(crossDetailUrl, /label=MM/);
  assert.equal(env.lastSnapshotResponse.buckets.items.every((row) => row.warehouseCode === 'WH1'), true);
  assert.equal(env.lastSnapshotResponse.labelMatch.items.every((row) => row.warehouseCode === 'WH1'), true);
  assert.equal(crossDetail.data.detail.bucketLayer.totalText, '5 件 / 1.5600 吨');
  assert.equal(crossDetail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(crossDetail.data.detail.reconciliation.otherText, '已知不匹配 3 件 / 0.9600 吨');
  assert.equal(crossDetail.data.detail.reconciliation.balanced, true);

  // 明细页内下拉刷新：留在明细原生页并重新请求同一精确范围（warehouseCode+label），结果仍一致。
  const beforePull = snapshotUrlCalls(env).length;
  crossDetail.onPullDownRefresh();
  await flush(160);
  assert.equal(snapshotUrlCalls(env).length, beforePull + 1, '明细下拉刷新仅重查明细快照一次');
  const pullUrl = snapshotUrlCalls(env).pop();
  assert.match(pullUrl, /warehouseCode=WH1/);
  assert.match(pullUrl, /label=MM/);
  assert.equal(crossDetail.data.detailError, '');
  assert.equal(crossDetail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(crossDetail.data.detail.reconciliation.balanced, true);
  assert.equal(crossDetail.data.detail.bucketLayer.totalText, '5 件 / 1.5600 吨');
  assert.equal(
    env.calls.some((call) => call.kind === 'stopPullDownRefresh'),
    true,
    '明细页下拉刷新完成后停止刷新动画',
  );

  // 系统返回列表：onShow 重新读取同一精确范围一致快照，保留仓库与标签筛选。
  const beforeBack = snapshotUrlCalls(env).length;
  backToStockList(crossDetail, page);
  await flush(160);
  assert.equal(snapshotUrlCalls(env).length, beforeBack + 1);
  const backUrl = snapshotUrlCalls(env).pop();
  assert.match(backUrl, /warehouseCode=WH1/);
  assert.match(backUrl, /label=MM/);
  assert.equal(page.data.warehouseCode, 'WH1');
  assert.equal(page.data.labelResult.knownPieces, 2);
  assert.equal(page.data.labelResult.reconciliation.balanced, true);

  // 只读零写：R2 全程只发出 GET 快照请求，没有任何写链调用。
  assert.equal(env.unexpected.length, 0);
  const requests = env.calls.filter((call) => call.kind === 'request');
  assert.equal(requests.every((call) => !call.method || call.method === 'GET'), true);
  assert.equal(
    requests.every((call) => /\/miniapp\/stock\/(snapshot|warehouses)(\?|$)/.test(call.url)),
    true,
    '只读：快照与明细页仓库候选，无其它请求',
  );
});

test('S2FS-R2 库存页：缺字段资料不足在列表与明细同口径（已知 2 / 已知不匹配 3 / 资料不足 1，闭合）', async () => {
  const env = createEnv({ aggregate: [], buckets: R2_MISSING_BUCKETS });
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.equal(env.unexpected.length, 0);
  assert.equal(page.data.groups[0].buckets.text, '6 件 · 1.8000 吨');

  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'MM' });
  await page.submitLabelFind();
  await flush(160);
  const result = page.data.labelResult;
  assert.equal(result.knownPieces, 2);
  assert.equal(result.otherPieces, 3);
  assert.equal(result.unknownPieces, 1);
  assert.equal(result.knownPieces + result.otherPieces + result.unknownPieces, 6);
  assert.equal(result.hasUnknown, true);
  assert.equal(result.unknownTotalText, '资料不足 · 1 件待核对');
  assert.equal(result.unresolved.length, 1);
  assert.equal(result.unresolved[0].text, '资料不足 1 件 / 0.3000 吨');
  assert.equal(result.hits[0].breakdownText, '龙山库 2 件');
  assert.equal(result.reconciliation.balanced, true);

  // 点击命中进明细：服务端同快照 labelMatch 主导；缺字段行仍是资料不足（不被当作已匹配或不匹配）。
  const openedMissing = openDetailPage(page, env, result.hits[0].index);
  const missingDetail = openedMissing.detailPage;
  await flush(120);
  assert.match(snapshotUrlCalls(env).pop(), /label=MM/);
  assert.equal(env.lastSnapshotResponse.labelMatch.items.length, 1);
  assert.equal(env.lastSnapshotResponse.labelMatch.items[0].key, 'r2m-mm');
  assert.equal(missingDetail.data.detail.matchText, '已知匹配 1 组 · 2 件 / 0.6000 吨；已知不匹配 3 件；另有 1 件资料不足');
  assert.equal(missingDetail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.otherText, '已知不匹配 3 件 / 0.9000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.unknownText, '资料不足 1 件 / 0.3000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.totalText, '按件重合计 6 件 / 1.8000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.balanced, true);
  const wh = missingDetail.data.detail.bucketLayer.warehouses[0];
  assert.equal(wh.unknownText.includes('1 件'), true);
  assert.equal(wh.otherText, '已知不匹配 3 件 / 0.9000 吨');

  // 明细内编辑为 JC-01：本地等价回退，MM-01 转为不匹配，缺字段仍资料不足，三分类闭合。
  missingDetail.detailBatchChanged({ detail: 'JC-01' });
  assert.equal(missingDetail.data.detail.reconciliation.knownText, '已知匹配 3 件 / 0.9000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.otherText, '已知不匹配 2 件 / 0.6000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.unknownText, '资料不足 1 件 / 0.3000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.balanced, true);
  missingDetail.detailBatchChanged({ detail: '不存在' });
  assert.equal(missingDetail.data.detail.reconciliation.knownText, '已知匹配 0 件 / 0.0000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.otherText, '已知不匹配 5 件 / 1.5000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.unknownText, '资料不足 1 件 / 0.3000 吨');
  assert.equal(missingDetail.data.detail.reconciliation.balanced, true);

  assert.equal(env.unexpected.length, 0);
  const requests = env.calls.filter((call) => call.kind === 'request');
  assert.equal(requests.every((call) => !call.method || call.method === 'GET'), true);
});

test('S2FS-R2 库存页：列表/明细 labelProblem（不一致/超限）明确拒绝，不把缺失 labelMatch 当全部已知，可重试恢复', async () => {
  const env = createEnv({ aggregate: [], buckets: R2_BUCKETS });
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();

  page.openLabelDialog();
  page.labelDraftBatchChanged({ detail: 'MM' });
  await page.submitLabelFind();
  await flush(160);
  assert.equal(page.data.labelResult.knownPieces, 2);
  assert.equal(page.data.labelError, '');

  // 1) 列表 labelMatch 与行汇总不一致（labelProblem invalid）：明确拒绝，不展示任何已知匹配数。
  env.tamper = (payload) => {
    if (payload.labelMatch) payload.labelMatch.summary.pieces += 1;
  };
  page.retryLabelSearch();
  await flush(160);
  assert.equal(page.data.labelActive, true);
  assert.equal(page.data.labelLoading, false);
  assert.equal(page.data.labelResult, null);
  assert.equal(page.data.labelError, stockSnapshot.SNAPSHOT_TEXT.labelInvalidText);
  assertNoInventoryShown(page);
  assert.equal(JSON.stringify(page.data).includes('已知匹配 0 件'), false);

  // 2) 列表 labelMatch 超限/不完整（顶层仍 complete=true）：同样明确拒绝。
  env.tamper = (payload) => {
    if (payload.labelMatch) {
      payload.labelMatch.complete = false;
      payload.labelMatch.items = [];
    }
  };
  page.retryLabelSearch();
  await flush(160);
  assert.equal(page.data.labelResult, null);
  assert.equal(page.data.labelError, stockSnapshot.SNAPSHOT_TEXT.labelBlockedText);
  assertNoInventoryShown(page);

  // 去掉篡改 → 重试恢复为同一完整快照的 2 件已知匹配。
  env.tamper = null;
  page.retryLabelSearch();
  await flush(160);
  assert.equal(page.data.labelError, '');
  assert.equal(page.data.labelResult.knownPieces, 2);
  assert.equal(page.data.labelResult.reconciliation.balanced, true);

  // 3) 明细 labelMatch 不一致（labelProblem invalid）：明细明确拒绝（detailError），不把缺 labelMatch 当全部已知。
  env.tamper = (payload) => {
    if (payload.labelMatch) payload.labelMatch.summary.pieces += 1;
  };
  const beforeDetail = snapshotUrlCalls(env).length;
  const openedBadLabel = openDetailPage(page, env, page.data.labelResult.hits[0].index);
  const badLabelDetail = openedBadLabel.detailPage;
  await flush(120);
  assert.equal(snapshotUrlCalls(env).length, beforeDetail + 1);
  const failedDetailUrl = snapshotUrlCalls(env).pop();
  assert.match(failedDetailUrl, /label=MM/);
  assert.equal(badLabelDetail.data.detailLoading, false);
  assert.equal(badLabelDetail.data.detail, null);
  assert.equal(badLabelDetail.data.detailError, stockSnapshot.SNAPSHOT_TEXT.labelInvalidText);
  assert.equal(JSON.stringify(badLabelDetail.data.detail || {}).includes('12 件'), false);

  // 4) 明细 labelMatch 不完整/超限：同样明确拒绝。
  env.tamper = (payload) => {
    if (payload.labelMatch) {
      payload.labelMatch.complete = false;
      payload.labelMatch.items = [];
    }
  };
  badLabelDetail.retryDetail();
  await flush(120);
  assert.equal(badLabelDetail.data.detailLoading, false);
  assert.equal(badLabelDetail.data.detail, null);
  assert.equal(badLabelDetail.data.detailError, stockSnapshot.SNAPSHOT_TEXT.labelBlockedText);

  // 去掉篡改 → 重试明细恢复：服务端 labelMatch 主导，已知仍只 2 件，三分类闭合。
  env.tamper = null;
  badLabelDetail.retryDetail();
  await flush(120);
  assert.equal(badLabelDetail.data.detailError, '');
  assert.equal(badLabelDetail.data.detailLoading, false);
  assert.ok(badLabelDetail.data.detail);
  assert.equal(badLabelDetail.data.detail.reconciliation.knownText, '已知匹配 2 件 / 0.6000 吨');
  assert.equal(badLabelDetail.data.detail.reconciliation.otherText, '已知不匹配 10 件 / 3.3701 吨');
  assert.equal(badLabelDetail.data.detail.reconciliation.balanced, true);
  assert.equal(env.unexpected.length, 0);
  const requests = env.calls.filter((call) => call.kind === 'request');
  assert.equal(requests.every((call) => !call.method || call.method === 'GET'), true);
});

test('S2-STOCK 库存页：实际库存 / 条码资料双 tab，条码资料复用 D5 单码只读', async () => {
  const env = createEnv();
  const page = instantiate('pages/stock/index');
  page.onLoad({});
  page.onShow();
  await flush();
  assert.equal(env.calls.some((call) => call.kind === 'request' && /catalog-owners/.test(call.url)), false);

  page.switchTab(tap('catalog'));
  assert.equal(page.data.tab, 'catalog');
  await flush();
  assert.equal(page.data.catOwnersLoading, false);
  assert.equal(page.data.catOwnersError, '');
  assert.equal(page.data.catOwnersTotal, 2);
  assert.deepEqual(page.data.catOwnerNames, ['请选择货主', JC, JL]);
  assert.equal(env.calls.some((call) => call.kind === 'request' && /catalog-owners/.test(call.url)), true);
  await page.catLookup();
  assert.equal(page.data.catError, '请先选择货主，再查询条码资料');
  assert.equal(page.data.catResult, null);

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

  page.catBarcodeChanged({ detail: '9999999999999' });
  await page.catLookup();
  await flush();
  assert.equal(page.data.catError, '');
  assert.equal(page.data.catResult.found, false);
  assert.equal(page.data.catResult.statusText, '未找到');
  assert.equal(page.data.catResult.remark, '未匹配到有效商品，不会作为有效出库记录。');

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

test('S2-STOCK 静态检查：用户可见文案无内部词/模拟能力，保留 loading/空/错/重试/禁用，无旧串行扫描', () => {
  const stockWxml = readPage('pages/stock/index.wxml');
  const stockWxss = readPage('pages/stock/index.wxss');
  const stockJs = readPage('pages/stock/index.js');
  const detailWxml = readPage('pages/stock-detail/index.wxml');
  const detailWxss = readPage('pages/stock-detail/index.wxss');
  const detailJs = readPage('pages/stock-detail/index.js');
  const detailJson = JSON.parse(readPage('pages/stock-detail/index.json'));
  const catalogWxml = readPage('pages/catalog/index.wxml');
  const catalogJs = readPage('pages/catalog/index.js');
  const catalogWxss = readPage('pages/catalog/index.wxss');
  const stockViewSource = readPage('utils/stock-view.js');
  const stockSnapshotSource = readPage('utils/stock-snapshot.js');
  const catalogPanelSource = readPage('utils/catalog-panel.js');

  const stripXmlComments = (source) => source.replace(/<!--[\s\S]*?-->/g, '');
  const stripJsComments = (source) =>
    source
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
  const stockViewVisible = stripJsComments(stockViewSource);
  const stockSnapshotVisible = stripJsComments(stockSnapshotSource);
  const visibleSources = [
    stripXmlComments(stockWxml),
    stripXmlComments(detailWxml),
    stripXmlComments(catalogWxml),
    stockViewVisible,
    stockSnapshotVisible,
  ];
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
    '快照',
  ];
  visibleSources.forEach((source) => {
    forbidden.forEach((word) => {
      assert.equal(source.includes(word), false, `用户可见内容不应包含内部词/旧流程：${word}`);
    });
  });
  assert.equal(stockWxml.includes('warehouseCode'), false);
  assert.equal(stockWxml.includes('ownerCode'), false);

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
    '核对账面合计',
    '批号或等级',
    '单包件重（千克）',
    '明细 ›',
    '正在加载库存',
    '重试',
    '已显示全部',
    '刷新重试',
    '缩小范围',
  ].forEach((text) => {
    assert.equal(stockWxml.includes(text), true, `库存页缺少预期可见内容：${text}`);
  });
  // 库存列表不再包含页内明细或自定义返回导航；明细内容只在独立原生页。
  ['返回库存', '‹ 返回库存', 'detail-head', 'detail-back', 'detail-title', 'closeDetail', 'retryDetail', 'loadDetail', 'toggleDetailCheck', '查件重明细', '正在加载库存明细', "view === 'detail'"].forEach(
    (needle) => {
      assert.equal(stockWxml.includes(needle), false, `库存列表不得残留页内明细/自定义返回导航：${needle}`);
      assert.equal(stockJs.includes(needle), false, `库存页 JS 不得残留页内明细方法/分支：${needle}`);
    },
  );
  [
    '正在加载库存明细',
    '查件重明细',
    '核对账面合计',
    '按包/吨库存',
    '按件重库存',
    '批号或等级',
    '件重（千克）',
    '资料不足',
    '重试',
    '库存仅查看，不在此调整；扣减以电脑端确认发货为准。',
  ].forEach((text) => {
    assert.equal(detailWxml.includes(text), true, `独立明细页缺少预期可见内容：${text}`);
  });
  ['返回库存', '‹', 'detail-head"', 'detail-back', 'detail-title', 'closeDetail', 'detail-head ', 'custom-tab-bar'].forEach(
    (needle) => {
      assert.equal(detailWxml.includes(needle), false, `独立明细页不得自绘返回/导航：${needle}`);
      assert.equal(detailJs.includes(needle), false, `独立明细页 JS 不得残留自定义返回：${needle}`);
    },
  );
  assert.equal(detailWxml.includes('<view class="page stock-page stock-subviews">'), true, '明细页复用库存子视图作用域');
  assert.ok(detailWxss.includes('@import "../stock/index.wxss";'), '明细页样式复用库存页同一套 token 规则');
  assert.equal(detailJson.navigationBarTitleText, '库存明细');
  assert.equal(detailJson.enablePullDownRefresh, true);
  assert.equal(detailJson.navigationStyle, undefined, '系统原生导航栏（默认样式）');
  assert.equal(detailJson.usingComponents, undefined, '全局已注册 Vant，明细页不自定义导航组件');
  const appConfig = JSON.parse(readPage('app.json'));
  assert.ok(appConfig.pages.includes('pages/stock-detail/index'));
  assert.equal(appConfig.tabBar.list.some((item) => item.pagePath === 'pages/stock-detail/index'), false);
  assert.equal(appConfig.window.navigationStyle === undefined || appConfig.window.navigationStyle === 'default', true);
  ['已知匹配', '已知不匹配', '账面合计', '按件重合计', '两类库存分别核对、不相加；资料不足不等于零。'].forEach((text) => {
    assert.equal(stockViewVisible.includes(text), true, `库存投影缺少预期可见文案：${text}`);
  });

  // 超限/失败/校验不通过状态：模板只在完整快照时显示汇总；拒绝态有明确说明与刷新/缩小范围入口。
  assert.ok(stockWxml.includes('wx:if="{{snapshotReady}}" class="overview card"'));
  assert.ok(stockWxml.includes('wx:elif="{{snapshotBlocked}}"'));
  assert.ok(stockWxml.includes('{{snapshotBlockedTitle}}'));
  assert.ok(stockWxml.includes('{{snapshotBlockedText}}'));
  // S2FS-D-01：拒绝态与错误卡动作统一用本页原生 view 按钮（.btn-outline/.btn-primary），不再用会溢出的 Vant 内层按钮；
  // 三个拒绝态动作纵向堆叠（320 不一行均分三枚），两动作卡 flex 等分且 min-width:0，390/320 不溢出、不重叠。
  assert.ok(stockWxml.includes('<view class="state-actions">'));
  assert.ok(stockWxml.includes('class="btn-outline state-action-btn" bindtap="resetFilters">清除筛选'));
  assert.ok(stockWxml.includes('class="btn-outline state-action-btn" bindtap="openFilterPanel">缩小范围'));
  assert.ok(stockWxml.includes('class="btn-primary state-action-btn" bindtap="retry">刷新重试'));
  assert.ok(stockWxml.includes('class="btn-outline btn-block" bindtap="clearLabelFilter">清除条件'));
  assert.ok(stockWxml.includes('class="btn-outline btn-grow" bindtap="clearLabelFilter">清除条件'));
  assert.ok(stockWxml.includes('class="btn-primary btn-grow" bindtap="retryLabelSearch">重试'));
  const blockedBlock = stockWxml.slice(
    stockWxml.indexOf('wx:elif="{{snapshotBlocked}}"'),
    stockWxml.indexOf('<view wx:elif="{{labelActive && labelInvalid}}"'),
  );
  assert.ok(blockedBlock.length > 0);
  assert.equal(blockedBlock.includes('<van-button'), false, '拒绝态动作不得再用 Vant 内层按钮');
  const labelErrorBlock = stockWxml.slice(
    stockWxml.indexOf('wx:elif="{{labelActive && labelError}}"'),
    stockWxml.indexOf('<block wx:elif="{{labelActive && labelResult}}">'),
  );
  assert.ok(labelErrorBlock.length > 0);
  assert.equal(labelErrorBlock.includes('<van-button'), false, '标签错误卡动作改用原生 view 按钮');
  const detailErrorBlock = detailWxml.slice(
    detailWxml.indexOf('wx:elif="{{detailError}}"'),
    detailWxml.indexOf('<block wx:elif="{{detail}}">'),
  );
  assert.ok(detailErrorBlock.length > 0);
  assert.equal(detailErrorBlock.includes('<van-button'), false, '明细错误卡动作改用原生 view 按钮');
  assert.ok(detailErrorBlock.includes('class="btn-primary btn-grow" bindtap="retryDetail">重试'), '明细错误态保留重试');
  assert.equal(detailErrorBlock.includes('closeDetail'), false, '明细错误态不得再有返回库存按钮（系统导航返回）');
  assert.equal(detailErrorBlock.includes('返回库存'), false, '明细错误态不得再出现返回库存文字');
  // 拒绝态按钮仍具备可点 handler（页面方法存在）。
  ['resetFilters', 'openFilterPanel', 'retry', 'clearLabelFilter', 'retryLabelSearch'].forEach(
    (handler) => {
      assert.ok(stockWxml.includes(`bindtap="${handler}"`), `拒绝/错误态缺可点处理：${handler}`);
      assert.ok(stockJs.includes(`${handler}(`), `库存页缺处理方法：${handler}`);
    },
  );
  ['retryDetail', 'toggleDetailCheck', 'toggleBatch', 'detailBatchChanged', 'detailKgChanged'].forEach((handler) => {
    assert.ok(
      detailWxml.includes(`bindtap="${handler}"`) || detailWxml.includes(`bind:change="${handler}"`),
      `明细页缺少可点/输入处理绑定：${handler}`,
    );
    assert.ok(detailJs.includes(`${handler}(`), `明细页缺少处理方法：${handler}`);
  });
  assert.ok(detailWxml.includes('bindtap="clearLabelFilter"'));
  assert.ok(detailJs.includes('clearLabelFilter('));
  assert.equal(stockWxml.includes('bindtap="loadMore"'), false, '不再提供逐页追加的加载更多入口');
  assert.equal(stockWxml.includes('加载更多…'), false);
  assert.equal(stockWxml.includes('hasMore && listHasRows'), false);
  assert.ok(stockWxml.includes('已显示全部 {{groups.length}} 项商品'));
  assert.equal(stockWxml.includes('已显示 {{groups.length}}'), false);

  // 禁用态与加载态保留
  assert.ok(stockWxml.includes('disabled="{{labelLoading}}"'));
  assert.ok(stockWxml.includes('loading="{{labelLoading}}"'));
  assert.ok(stockWxml.includes('disabled="{{catLoading || catOwnersLoading || !catOwners.length}}"'));
  assert.ok(stockWxml.includes('loading="{{catLoading}}"'));
  assert.ok(stockWxml.includes('loading="{{catOwnersLoadingMore}}"'));
  assert.ok(stockWxml.includes('<van-loading'));
  assert.ok(stockWxml.includes('<van-empty'));
  assert.ok(stockWxml.includes('bindtap="retry"'));
  assert.ok(stockWxml.includes('retryLabelSearch'));
  assert.ok(detailWxml.includes('retryDetail'));
  assert.ok(detailWxml.includes('<van-loading'));
  assert.ok(catalogWxml.includes('disabled="{{loading || ownersLoading || !owners.length}}"'));
  assert.ok(catalogWxml.includes('<van-loading'));
  assert.ok(catalogWxml.includes('bindtap="retry"'));
  assert.ok(catalogWxml.includes('bindtap="retryOwners"'));

  [stockWxml, catalogWxml].forEach((source) => {
    assert.equal(source.includes('scanCode'), false);
    assert.equal(source.includes('模拟'), false);
    assert.equal(source.includes('查看该货主的该商品库存'), false);
    assert.equal(source.includes('全部条码'), false);
  });

  assert.ok(stockWxss.includes('var(--color-'));
  assert.ok(catalogWxss.includes('var(--color-'));
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(stockWxss), false, '库存页样式不应出现裸色值');
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(catalogWxss), false, '条码资料页样式不应出现裸色值');
  assert.equal(/@font-face|font-family\s*:/.test(stockWxss + catalogWxss), false);
  assert.ok(stockWxss.includes('.state-actions {'));
  assert.ok(stockWxss.includes('flex-direction: column;'));
  assert.ok(stockWxss.includes('gap: var(--space-4);'));
  assert.ok(stockWxss.includes('.state-action-btn {'));
  assert.ok(stockWxss.includes('width: 100%;'));
  assert.ok(stockWxss.includes('min-height: var(--control-height);'));
  assert.ok(stockWxss.includes('.state-card-actions .btn-grow {'));
  assert.ok(stockWxss.includes('flex: 1 1 0;'));
  assert.ok(stockWxss.includes('min-width: 0;'));
  assert.equal(stockWxss.includes('.state-actions .btn-grow'), false, '旧均分三枚的溢出样式已移除');
  assert.ok(stockWxss.includes('min-height: var(--touch-target)'));
  // S2FS 触控补漏（t9）：错误态重试链接真实可点区 ≥44×44（min-width 走 --touch-target 44px token）。
  const inlineErrorActionRule = (source) => {
    const match = /\.inline-error-action\s*\{([^}]*)\}/.exec(source);
    return match ? match[1] : '';
  };
  [stockWxss, catalogWxss].forEach((source, index) => {
    const rule = inlineErrorActionRule(source);
    assert.ok(rule.length > 0, `页面 ${index === 0 ? 'stock' : 'catalog'} 缺少 .inline-error-action 规则`);
    assert.ok(rule.includes('min-width: var(--touch-target)'), '错误态重试链接最小宽须为 44px token');
    assert.ok(rule.includes('min-height: 44px'), '错误态重试链接最小高保持 44px');
    assert.ok(rule.includes('justify-content: center'), '宽度补足后重试文字居中，避免视觉位移');
  });
  const stockRetryMarkup = stockWxml.slice(
    stockWxml.indexOf('class="inline-error"'),
    stockWxml.indexOf('</view>', stockWxml.indexOf('class="inline-error"')),
  );
  assert.ok(stockRetryMarkup.includes('class="inline-error-action" bindtap="retry"'));
  assert.ok(catalogWxml.includes('class="inline-error-action" bindtap="retry"'));
  assert.ok(catalogWxml.includes('class="inline-error-action" bindtap="retryOwners"'));
  const stockJson = JSON.parse(readPage('pages/stock/index.json'));
  const catalogJson = JSON.parse(readPage('pages/catalog/index.json'));
  assert.equal(stockJson.navigationBarTitleText, '库存');
  assert.equal(catalogJson.navigationBarTitleText, '条码资料');
  assert.equal(stockJson.enablePullDownRefresh, true);

  // 一致快照单请求：页面只引用 stock-snapshot/stock-view；彻底移除多页 ensureSnapshot / fetchKnownRows / 旧接口调用。
  assert.ok(stockJs.includes("require('../../utils/stock-snapshot')"));
  assert.ok(stockJs.includes("require('../../utils/stock-view')"));
  assert.ok(stockJs.includes('getMiniappStockSnapshot'));
  assert.ok(stockJs.includes("'stock-snapshot'"));
  assert.ok(stockJs.includes("'stock-label'"));
  assert.ok(stockJs.includes('buildStockDetailUrl'));
  const stockOpenBody = stockJs.slice(stockJs.indexOf('openGroup(event) {'), stockJs.indexOf('syncLabelMeta() {'));
  assert.ok(stockOpenBody.includes('wx.navigateTo({'));
  assert.ok(stockOpenBody.includes('url,'));
  assert.equal(/setData|loadDetail|requestSnapshot/.test(stockOpenBody), false, '库存列表 openGroup 仅导航，不改列表状态/不发请求');
  assert.ok(detailJs.includes('getMiniappStockSnapshot'));
  assert.ok(detailJs.includes("'stock-detail'"));
  assert.ok(detailJs.includes('getMiniappStockWarehouses'));
  assert.ok(detailJs.includes('validateSnapshot'));
  assert.ok(detailJs.includes('buildDetailDisplay'));
  [
    'ensureSnapshot',
    'fetchKnownRows',
    'listMiniappStock',
    'maxSnapshotPages',
    'maxLabelPages',
    'snapshotPageSize',
    'labelPageSize',
    'hasStock',
    'listStockBuckets({ page: 1, pageSize: 200, hasStock',
  ].forEach((needle) => {
    assert.equal(stockJs.includes(needle), false, `库存页不应再包含旧串行/跨端点逻辑：${needle}`);
  });
  assert.equal(stockViewSource.includes('maxSnapshotPages'), false);
  assert.equal(stockViewSource.includes('maxLabelPages'), false);
  assert.equal(stockViewSource.includes('snapshotPageSize'), false);
  assert.equal(stockViewSource.includes('labelPageSize'), false);
  // 列表/标签与独立明细页各自只有一个快照请求入口：getMiniappStockSnapshot（plus detail 自行读取仓库候选）。
  assert.equal((stockJs.match(/api\.getMiniappStockSnapshot\(/g) || []).length, 1);
  assert.equal((detailJs.match(/api\.getMiniappStockSnapshot\(/g) || []).length, 1);
  assert.equal((detailJs.match(/api\.getMiniappStockWarehouses\(/g) || []).length, 1);
  assert.equal(stockViewSource.includes('wx.'), false, 'stock-view 应为纯函数模块');
  assert.equal(stockSnapshotSource.includes('wx.'), false, 'stock-snapshot 应为纯函数模块');
  assert.equal(/XMLHttpRequest|fetch\(|require\(['"]\.\.\/utils\/api/.test(stockSnapshotSource), false);

  ['aggregateItems', 'bucketItems', 'aggregateCount', 'bucketCount', 'aggregateTotal', 'bucketTotal', 'hasMore'].forEach((key) => {
    assert.ok(stockJs.includes(`${key}:`), `库存页应保留兼容字段 ${key}`);
  });
  ['saveWorkList', 'addWorkItem', 'removeWorkItem', 'replaceWorkItem', 'createWorkSession', 'listBucketOptions'].forEach((name) => {
    assert.equal(stockJs.includes(name), false);
    assert.equal(catalogJs.includes(name), false);
  });
  assert.ok(catalogPanelSource.includes('listCatalogOwners'));
  assert.ok(catalogPanelSource.includes('catalogLookup'));
});

test('S2P-2/S2P-3 静态检查：320 空态窄屏压缩保留真实文案与清除入口；filter-trigger 与文字链触控 ≥44px', () => {
  const stockWxml = readPage('pages/stock/index.wxml');
  const stockWxss = readPage('pages/stock/index.wxss');
  const appWxss = readPage('app.wxss');
  const cssRule = (source, selector) => {
    const start = source.indexOf(`${selector} {`);
    if (start < 0) return '';
    const end = source.indexOf('}', start);
    return end < 0 ? '' : source.slice(start, end + 1);
  };

  // S2P-3：stock filter-trigger（默认「筛选」）真实命中盒补到 44×44；applied-line「清除」沿用全局
  // .btn-link 的 44px 高，并在库存页内补足 44px 最小宽（文字本来就居中，视觉仅两侧各 +1px）。
  assert.ok(appWxss.includes('--touch-target: 44px;'));
  const filterTrigger = cssRule(stockWxss, '.filter-trigger');
  assert.ok(filterTrigger.length > 0);
  assert.match(filterTrigger, /box-sizing:\s*border-box;/);
  assert.match(filterTrigger, /min-width:\s*var\(--touch-target\);/);
  assert.match(filterTrigger, /min-height:\s*var\(--touch-target\);/);
  assert.match(filterTrigger, /justify-content:\s*center;/);
  const stockLink = cssRule(stockWxss, '.stock-page .btn-link');
  assert.ok(stockLink.length > 0);
  assert.match(stockLink, /box-sizing:\s*border-box;/);
  assert.match(stockLink, /min-width:\s*var\(--touch-target\);/);
  const globalLink = cssRule(appWxss, '.btn-link');
  assert.match(globalLink, /min-height:\s*var\(--touch-target\);/);
  assert.ok(stockWxml.includes('<text class="btn-link" bindtap="resetFilters">清除</text>'));
  assert.ok(
    stockWxml.includes(
      '<view class="filter-trigger {{activeFilterCount > 0 ? \'is-applied\' : \'\'}}" bindtap="toggleFilters">',
    ),
  );

  // S2P-2：320 有效空态首开可见「清除筛选」：仅窄屏（≤340px）压缩 van-empty 留白/插图/底部槽，
  // 390 不命中媒体查询保持原样；真实空态文案、clearableEmpty 条件与 clearAllFilters 清除逻辑不变。
  assert.ok(stockWxml.includes('<van-empty description="没有符合条件的库存" />'));
  assert.ok(
    stockWxml.includes(
      '<view wx:if="{{clearableEmpty}}" class="btn-link empty-reset" bindtap="clearAllFilters">清除筛选</view>',
    ),
  );
  assert.ok(stockWxml.includes('wx:if="{{!listHasRows && !loading}}" class="empty-wrap"'));
  const narrow = /@media \(max-width: 340px\)\s*\{([\s\S]*?)\n\}/.exec(stockWxss);
  assert.ok(narrow, '缺少 320 窄屏空态压缩媒体查询');
  assert.equal((stockWxss.match(/@media \(max-width: 340px\)/g) || []).length, 1);
  assert.equal(
    (stockWxss.match(/\.empty-wrap \.van-empty__image\s*\{/g) || []).length,
    1,
    '空态压缩仅作用于窄屏，390 不回归',
  );
  const narrowCss = narrow[1];
  assert.match(narrowCss, /\.empty-wrap\s*\{[\s\S]*?padding-top:\s*var\(--space-2\);/);
  assert.match(narrowCss, /\.empty-wrap \.van-empty\s*\{[\s\S]*?padding:\s*var\(--space-2\) 0;/);
  assert.match(narrowCss, /\.empty-wrap \.van-empty__image\s*\{[\s\S]*?width:\s*40px;[\s\S]*?height:\s*40px;/);
  assert.match(narrowCss, /\.empty-wrap \.van-empty__description\s*\{[\s\S]*?margin-top:\s*var\(--space-1\);/);
  assert.match(narrowCss, /\.empty-wrap \.van-empty__bottom\s*\{[\s\S]*?margin-top:\s*0;/);
  assert.match(narrowCss, /\.empty-reset\s*\{[\s\S]*?margin-top:\s*0;/);
  // 回归（3a948aff 实测）：320 自定义设备可见窗高 windowHeight=446（非全屏 568），空态卡顶 t=305.5；
  // 旧窄屏预算 wrap=159.6 → 清除按钮 bottom=465.1 超出 19.1px 被底部截断。
  // 现预算：wrap 4+(4+40+2+14*1.4+4)+44=117.6 → 按钮 bottom=423.1 ≤430，距可见窗底 22.9px 余量。
  const compactWrapHeight = 4 + (4 + 40 + 2 + 14 * 1.4 + 4) + 44;
  const compactActionBottom = 305.5 + compactWrapHeight;
  assert.ok(compactActionBottom <= 430, `320 首开清除按钮 bottom=${compactActionBottom} 需 ≤430`);
  assert.ok(446 - compactActionBottom >= 16, '320 可见窗底须保留 ≥16px 余量');
  // 390 不命中媒体查询：默认空态 wrap 334px（t 305.5 → bottom 639.5），仍完整位于其 windowHeight=671 内。
  assert.ok(305.5 + 334 <= 671);
  // 空态压缩只是高度收紧：不加固定层/内滚，保持页面自然流式布局。
  assert.equal(stockWxml.includes('<scroll-view'), false);
  assert.equal(narrowCss.includes('position: fixed'), false);
});
