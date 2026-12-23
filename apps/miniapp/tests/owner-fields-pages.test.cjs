const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { installWx } = require('./helpers.cjs');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const present = require('../utils/present');
const docsView = require('../utils/docs-view');
const opsPresent = require('../utils/ops-present');
const reviewView = require('../utils/review-view');
const stockView = require('../utils/stock-view');
const api = require('../utils/api');
const customDefinitions = require('../utils/custom-definitions');
const contextSync = require('../utils/context-sync');
const { STORAGE_KEYS } = require('../utils/constants');

const UUID = '123e4567-e89b-42d3-a456-426614174000';
const SETTLE = { customerName: '甲纺织厂', vehicleNo: '浙B·31268', ownerName: '来货方甲', warehouseName: '龙山库', tripLabel: '第 1 趟' };

function outboundOrder(lines) {
  return {
    id: 'order-1',
    orderNo: 'CK-20261112-001',
    status: 'open',
    customerName: '甲纺织厂',
    vehicleNo: '浙B·31268',
    ownerName: '来货方甲',
    warehouseName: '龙山库',
    lines,
  };
}

function outboundLine(overrides) {
  return Object.assign(
    {
      id: 'l-1',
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

function inboundReceipt(lines) {
  return {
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
  };
}

function inboundLine(overrides) {
  return Object.assign(
    {
      id: 'il-1',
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

// ===== present：商品编码与业务编码分列、raw 不泄漏 =====

test('1A presentLine：002/003/ACR 原样，UUID/空隐藏；业务编码/元信息/排序语义不变', () => {
  const lines = [
    outboundLine({ id: 'l1', lineNo: 1, productCode: '002', customFields: { businessCode: '0012' } }),
    outboundLine({ id: 'l2', lineNo: 2, productCode: '003' }),
    outboundLine({ id: 'l3', lineNo: 3, productCode: UUID }),
    outboundLine({ id: 'l4', lineNo: 4, productCode: '  ACR-H815B-28  ' }),
    outboundLine({ id: 'l5', lineNo: 5, productCode: null, contractNo: 'HT-1' }),
  ];
  const detail = present.presentDetail(outboundOrder(lines), null);
  const byId = (id) => detail.lines.find((line) => line.id === id);
  assert.equal(byId('l1').goodsCodeText, '002');
  assert.equal(byId('l1').businessCodeText, '0012', '业务编码语义不变');
  assert.equal(byId('l1').metaText, '原单第 1 行 · 合同 HT-1 · 编码 0012', '商品编码不进入 metaText');
  assert.equal(byId('l1').metaText.includes('002'), false);
  assert.equal(byId('l2').goodsCodeText, '003');
  assert.equal(byId('l3').goodsCodeText, '');
  assert.equal(byId('l4').goodsCodeText, 'ACR-H815B-28');
  assert.equal(byId('l5').goodsCodeText, '');
  assert.equal(detail.hasBusinessCodeSort, true, '仅业务编码参与业务编码排序');
  for (const line of detail.lines) {
    assert.equal('productCode' in line, false, 'presentLine 不返回原始 productCode');
    assert.equal('customFields' in line, false, 'presentLine 不返回原始 customFields');
  }
  assert.equal(JSON.stringify(detail).includes(UUID), false);
  const plain = present.presentDetail(outboundOrder([outboundLine({ id: 'x', productCode: '002' })]), null);
  assert.equal(plain.hasBusinessCodeSort, false, '只有商品编码不触发业务编码排序');
});

test('1A businessCodeOf 旧语义保持；catalog 商品编码与外部编码互不替代', () => {
  assert.equal(present.businessCodeOf({ productCode: 'ACR-H815B-28' }), '');
  assert.equal(present.businessCodeOf({ productCode: '002' }), '');
  assert.equal(present.businessCodeOf({ customFields: { businessCode: '0012' } }), '0012');

  const mapped = present.presentCatalogResult(
    {
      found: true,
      barcode: '0012aB',
      mappingStatus: 'mapped',
      productName: '短纤',
      productModel: 'H815B1.7RE38',
      productCode: '003',
      productExternalCode: 'EXT-003',
    },
    '来货方甲',
  );
  assert.equal(mapped.goodsCodeText, '003');
  assert.equal(mapped.externalCodeText, 'EXT-003');
  assert.equal(JSON.stringify(mapped).includes('productCode'), false);

  const uuidMapped = present.presentCatalogResult(
    { found: true, mappingStatus: 'mapped', productName: '短纤', productCode: UUID, productExternalCode: 'EXT-1' },
    '来货方甲',
  );
  assert.equal(uuidMapped.goodsCodeText, '');
  assert.equal(uuidMapped.externalCodeText, 'EXT-1', '外部编码不回退/不混用');
  assert.equal(JSON.stringify(uuidMapped).includes(UUID), false);

  const unmapped = present.presentCatalogResult(
    { found: true, mappingStatus: 'unmapped', productName: '不应显示', productCode: '003' },
    '来货方甲',
  );
  assert.equal(unmapped.goodsCodeText, '', '未映射不显示商品编码');

  const externalOnly = present.presentCatalogResult(
    { found: true, mappingStatus: 'mapped', productName: '短纤', productExternalCode: 'EXT-9' },
    '来货方甲',
  );
  assert.equal(externalOnly.goodsCodeText, '', '外部编码不得冒充商品编码');
  assert.equal(externalOnly.externalCodeText, 'EXT-9');
});

// ===== docs-view：详情行为白名单 + 命中行商品编码 =====

test('1A 出库单详情行白名单：goodsCodeText 展示，raw productCode/customFields 不透传；本地搜索仅净化码', () => {
  const lines = [
    outboundLine({ id: 'l1', lineNo: 1, productCode: '002', customFields: { businessCode: '0012', note: 'CF_LEAK_SENTINEL' } }),
    outboundLine({ id: 'l2', lineNo: 2, productCode: UUID, customFields: { note: 'CF_LEAK_SENTINEL' } }),
    outboundLine({ id: 'l3', lineNo: 3, productCode: 'ACR-H815B-28' }),
  ];
  const detail = docsView.presentOutboundDocDetail(outboundOrder(lines), null);
  const byNo = (no) => detail.lines.find((line) => line.lineNo === no);
  assert.equal(byNo(1).goodsCodeText, '002');
  assert.equal(byNo(2).goodsCodeText, '');
  assert.equal(byNo(3).goodsCodeText, 'ACR-H815B-28');
  assert.equal(byNo(1).metaText, '原单第 1 行 · 按包/吨 · 合同 HT-1 · 编码 0012', 'metaText 不改');
  assert.equal(byNo(1).metaText.includes('002'), false);
  for (const line of detail.lines) {
    assert.equal('productCode' in line, false, '详情行不得透传原始 productCode');
    assert.equal('customFields' in line, false, '详情行不得透传原始 customFields');
    assert.equal('businessCode' in line, false, '仅保留既有 businessCodeText 展示投影');
  }
  const json = JSON.stringify(detail);
  assert.equal(json.includes(UUID), false);
  assert.equal(json.includes('CF_LEAK_SENTINEL'), false);
  assert.equal(byNo(1).searchText.includes('002'), true, '真实商品编码可参与既有本地行搜索');
  assert.equal(byNo(2).searchText.includes(UUID), false, '内部 UUID 不参与本地搜索');
  assert.equal(docsView.filterDocLines(detail.lines, '002').map((line) => line.id).join(), 'l1');
  assert.equal(docsView.filterDocLines(detail.lines, 'acr-h815b-28').map((line) => line.id).join(), 'l3');
  assert.equal(docsView.filterDocLines(detail.lines, UUID).length, 0);
  // 旧搜索维度保持：品名/型号/合同/批号/等级/业务编码仍命中。
  assert.equal(docsView.filterDocLines(detail.lines, '短纤').length, 3);
  assert.equal(docsView.filterDocLines(detail.lines, '0012').length, 1);
  assert.equal(docsView.filterDocLines(detail.lines, 'HT-1').length, 3);
});

test('1A 入库单详情行：goodsCodeText 展示，UUID/空隐藏，无 raw productCode/customFields，本地搜索净化', () => {
  const receipt = inboundReceipt([
    inboundLine({ id: 'il1', lineNo: 1, productCode: '003' }),
    inboundLine({ id: 'il2', lineNo: 2, productCode: UUID, productName: '短纤二' }),
    inboundLine({ id: 'il3', lineNo: 3, productCode: null, productName: '短纤三' }),
    inboundLine({ id: 'il4', lineNo: 4, productCode: '011', productName: '短纤四' }),
  ]);
  const detail = docsView.presentInboundDocDetail(receipt);
  const byNo = (no) => detail.lines.find((line) => line.lineNo === no);
  assert.equal(byNo(1).goodsCodeText, '003');
  assert.equal(byNo(2).goodsCodeText, '');
  assert.equal(byNo(3).goodsCodeText, '');
  assert.equal(byNo(4).goodsCodeText, '011');
  assert.equal(byNo(1).metaText, '按包/吨 · 批号 B1 · 等级 A', 'metaText 不改');
  for (const line of detail.lines) {
    assert.equal('productCode' in line, false);
    assert.equal('customFields' in line, false);
  }
  const json = JSON.stringify(detail);
  assert.equal(json.includes(UUID), false);
  assert.equal(byNo(1).searchText.includes('003'), true);
  assert.equal(byNo(2).searchText.includes(UUID), false);
  assert.equal(docsView.filterDocLines(detail.lines, '003').map((line) => line.id).join(), 'il1');
  assert.equal(docsView.filterDocLines(detail.lines, UUID).length, 0);
  assert.equal(docsView.filterDocLines(detail.lines, '短纤四').map((line) => line.id).join(), 'il4');
});

test('1A 单据清单命中行：商品编码独立投影/高亮，旧 product/meta 分段与无命中行为不变', () => {
  const matchedLines = [
    { lineId: 'l1', lineNo: 1, productName: '短纤', productModel: 'H815B1.7RE64', productCode: '002', contractNo: 'HT-1', batchNo: 'B1', grade: 'A', measureMode: 'package_tonne' },
    { lineId: 'l2', lineNo: 2, productName: '短纤', productModel: 'H815B1.7RE38', productCode: UUID },
    { lineId: 'l3', lineNo: 3, productName: '短纤', productModel: '无码', productCode: '' },
  ];
  const outboundCard = docsView.presentOutboundDocCard(
    { id: 'o1', orderNo: 'CK-1', status: 'open', vehicleNo: '浙B', customerName: '甲', ownerName: '短纤', warehouseName: '库', matchedLines },
    '00',
  );
  const outHit = outboundCard.matches[0];
  assert.equal(outHit.goodsCodeText, '002');
  assert.equal(outHit.hasGoodsCode, true);
  assert.equal(outHit.goodsCodeSegments.map((seg) => seg.text).join(''), '002');
  assert.equal(outHit.goodsCodeSegments.some((seg) => seg.hit && seg.text.includes('00')), true, '关键字命中商品编码片段高亮');
  assert.ok(outHit.goodsCodeSegments.every((seg) => typeof seg.key === 'string'));
  assert.equal(outboundCard.matches[1].goodsCodeText, '');
  assert.equal(outboundCard.matches[1].hasGoodsCode, false);
  assert.deepEqual(outboundCard.matches[1].goodsCodeSegments, []);
  assert.equal(outboundCard.matches[2].hasGoodsCode, false);
  assert.equal(outHit.productSegments.map((seg) => seg.text).join(''), '短纤 · H815B1.7RE64');
  assert.equal(outHit.metaSegments.map((seg) => seg.text).join(''), '合同 HT-1 · 批号 B1 · 等级 A · 按包/吨');
  for (const hit of outboundCard.matches) {
    assert.equal('productCode' in hit, false);
    assert.equal('customFields' in hit, false);
  }
  const outJson = JSON.stringify(outboundCard);
  assert.equal(outJson.includes(UUID), false);
  assert.equal(outJson.includes('productCode'), false);
  const noHit = docsView.presentOutboundDocCard(
    { id: 'o2', orderNo: 'CK-2', status: 'open', vehicleNo: '浙B', customerName: '甲', ownerName: '短纤', warehouseName: '库', matchedLines: [] },
    '00',
  );
  assert.deepEqual(noHit.matches, [], '无命中行不编造命中行/商品编码');

  const inboundCard = docsView.presentInboundDocCard(
    { id: 'r1', receiptNo: 'RK-1', status: 'posted', ownerName: '短纤', warehouseName: '库', matchedLines },
    '003',
  );
  const inHit = inboundCard.matches[0];
  assert.equal(inHit.hasGoodsCode, true);
  assert.equal(inHit.goodsCodeText, '002');
  assert.equal(inHit.goodsCodeSegments.some((seg) => seg.hit), false, '未命中的片段不高亮');
  assert.equal(inboundCard.matches[1].hasGoodsCode, false);
  assert.equal(JSON.stringify(inboundCard).includes(UUID), false);
  assert.equal(JSON.stringify(inboundCard).includes('productCode'), false);
});

// ===== 作业页共享投影 =====

test('1A ops-present：当前行商品编码 order 优先、work-list 兜底；无 raw productCode', () => {
  const order = outboundOrder([outboundLine({ id: 'l1', lineNo: 1, productCode: '011' })]);
  const header = opsPresent.presentOpsHeader(order, 'l1', null, SETTLE);
  assert.equal(header.goodsCodeText, '011');
  assert.equal('productCode' in header, false);
  assert.equal(JSON.stringify(header).includes('productCode'), false);
  assert.equal(header.productName, '短纤', '既有字段保持');

  const uuidHeader = opsPresent.presentOpsHeader(
    outboundOrder([outboundLine({ id: 'u1', lineNo: 1, productCode: UUID })]),
    'u1',
    null,
    SETTLE,
  );
  assert.equal(uuidHeader.goodsCodeText, '');
  assert.equal(JSON.stringify(uuidHeader).includes(UUID), false);

  const workList = {
    lines: [{ id: 'w1', lineNo: 1, productName: '短纤', productModel: 'M', productCode: '014', measureMode: 'package_tonne', plannedPackages: 1, plannedWeightGrams: 100000, batchNo: '', grade: '' }],
  };
  const fallback = opsPresent.presentOpsHeader(null, 'w1', workList, SETTLE);
  assert.equal(fallback.goodsCodeText, '014', 'order 行不可得时由 work-list 行兜底');
  assert.equal('productCode' in fallback, false);

  const both = opsPresent.presentOpsHeader(
    outboundOrder([outboundLine({ id: 'b1', productCode: '011' })]),
    'b1',
    { lines: [{ id: 'b1', lineNo: 1, productName: '短纤', productModel: 'M', productCode: '014', measureMode: 'package_tonne' }] },
    SETTLE,
  );
  assert.equal(both.goodsCodeText, '011', 'order 行优先于 work-list 行');

  const none = opsPresent.presentOpsHeader(null, 'x', { lines: [{ id: 'x', lineNo: 1, productName: '无码', productModel: 'M', measureMode: 'package_tonne' }] }, SETTLE);
  assert.equal(none.goodsCodeText, '', '都无商品编码时不显示');
});

test('1A review-view：行分组输出净化 goodsCodeText，UUID 不进视图 JSON，旧分组/排序不变', () => {
  const raw = {
    lines: [
      { id: 'l1', lineNo: 1, productName: '短纤', productModel: 'H815B1.7RE64', productCode: '002', measureMode: 'package_tonne', plannedPackages: 1, plannedWeightGrams: 100000 },
      { id: 'l2', lineNo: 2, productName: '短纤', productModel: 'H815B1.7RE38', productCode: UUID, measureMode: 'package_tonne', plannedPackages: 1, plannedWeightGrams: 100000 },
    ],
    items: [],
    events: [],
    summary: {},
  };
  const order = { orderNo: 'CK-1', status: 'open', lines: raw.lines };
  const view = present.presentReview(order, raw, '', SETTLE);
  const rv = reviewView.buildReviewView(view, raw, {});
  const l1 = rv.lines.find((line) => line.lineId === 'l1');
  const l2 = rv.lines.find((line) => line.lineId === 'l2');
  assert.equal(l1.goodsCodeText, '002');
  assert.equal(l2.goodsCodeText, '');
  assert.equal(l1.productLabel, '短纤 · H815B1.7RE64', '既有品名展示保持');
  assert.equal(l1.planText, '计划 1 包 / 0.1000 吨', '既有计划展示保持');
  assert.deepEqual(rv.lines.map((line) => line.lineId), ['l1', 'l2'], '既有行顺序保持');
  assert.equal(l1.itemCount, undefined);
  assert.equal(JSON.stringify(rv).includes(UUID), false);
  assert.equal(JSON.stringify(rv).includes('productCode'), false);
});

// ===== 库存可见文案净化（内部 productCode 仍保留供定位/选择） =====

test('1A stock-view：5 处 subTitle 净化内部 UUID，内部 productCode/分组/选择身份不变；非内部显示不变', () => {
  const ownerCode = 'S0001';
  function aggRow(code) {
    return { key: 'a1', warehouseCode: 'WH1', warehouseName: '龙山库', ownerCode, ownerName: '货主甲', productCode: code, productName: '短纤', productModel: '3D', packages: 2, weightGrams: 50000 };
  }
  function bucRow(code, extra) {
    return Object.assign({ key: 'b1', warehouseCode: 'WH1', warehouseName: '龙山库', ownerCode, ownerName: '货主甲', productCode: code, productName: '短纤', productModel: '3D', batchNo: null, grade: null, pieceWeightGrams: 25000, pieces: 2, weightGrams: 50000 }, extra || {});
  }

  const groups = stockView.buildGroups([aggRow(UUID)], [bucRow(UUID)]);
  assert.equal(groups[0].productCode, UUID, '内部编码保留供定位/选择/分组');
  const overview = stockView.buildOverview({
    groups,
    complete: true,
    aggregateSummary: { packages: 2, weightGrams: 50000, productCount: 1 },
    bucketSummary: { pieces: 2, weightGrams: 50000, productCount: 1 },
    asOf: '2026-12-22T00:00:00.000Z',
    warehouseOptions: [],
  });
  assert.equal(overview.groups[0].productCode, UUID);
  assert.equal(overview.groups[0].subTitle, '3D', 'UUID 形态仅隐去编码部分，保留型号');

  const detail = stockView.buildDetail(groups[0], {}, { expandedKeys: {}, labelMatch: null, warehouseOptions: [] });
  assert.equal(detail.productCode, UUID);
  assert.equal(detail.subTitle, '3D');
  const hitResult = stockView.buildLabelResult({ groups, filter: { batch: '', kg: '' }, warehouseOptions: [] });
  assert.equal(hitResult.hits.length, 1);
  assert.equal(hitResult.hits[0].subTitle, '3D', '标签找货已知匹配副标题净化');
  const unresolvedResult = stockView.buildLabelResult({ groups, filter: { batch: 'NO-MATCH', kg: '' }, warehouseOptions: [] });
  assert.ok(unresolvedResult.unresolved.length >= 2, '缺批号/等级的按件重行与按包/吨行进入资料不足');
  for (const item of unresolvedResult.unresolved) {
    assert.equal(item.subTitle, '3D', '资料不足副标题净化');
    assert.equal(item.subTitle.includes(UUID), false);
  }
  assert.equal(JSON.stringify(hitResult).includes(UUID), false);
  assert.equal(JSON.stringify(unresolvedResult).includes(UUID), false);

  const normalGroups = stockView.buildGroups([aggRow('ACR-H815B-28')], [bucRow('ACR-H815B-28', { batchNo: 'B1', grade: 'A' })]);
  const normalOverview = stockView.buildOverview({
    groups: normalGroups,
    complete: true,
    aggregateSummary: { packages: 2, weightGrams: 50000, productCount: 1 },
    bucketSummary: { pieces: 2, weightGrams: 50000, productCount: 1 },
    asOf: '2026-12-22T00:00:00.000Z',
    warehouseOptions: [],
  });
  assert.equal(normalOverview.groups[0].subTitle, 'ACR-H815B-28 · 3D');
  const normalDetail = stockView.buildDetail(normalGroups[0], {}, { expandedKeys: {}, labelMatch: null, warehouseOptions: [] });
  assert.equal(normalDetail.subTitle, 'ACR-H815B-28 · 3D');
  const normalHit = stockView.buildLabelResult({ groups: normalGroups, filter: { batch: 'B1', kg: '' }, warehouseOptions: [] });
  assert.equal(normalHit.hits[0].subTitle, 'ACR-H815B-28 · 3D');
});

// ===== 静态 WXML / WXSS 约束 =====

test('1A WXML：各页只读新增商品编码节点位置正确，无 raw productCode 绑定/新事件', () => {
  const detail = read('pages/detail/index.wxml');
  assert.ok(detail.includes('wx:if="{{item.goodsCodeText}}" class="goods-code"'));
  assert.ok(detail.includes('{{item.goodsCodeText}}'));
  assert.ok(detail.indexOf('item.productModelText') < detail.indexOf('item.goodsCodeText'));
  assert.ok(detail.indexOf('item.goodsCodeText') < detail.indexOf('line-quantities'));

  const outboundDetail = read('pages/outbound-detail/index.wxml');
  assert.ok(outboundDetail.includes('wx:if="{{item.goodsCodeText}}" class="goods-code"'));
  assert.ok(outboundDetail.indexOf('item.modelText') < outboundDetail.indexOf('item.goodsCodeText'));
  assert.ok(outboundDetail.indexOf('item.goodsCodeText') < outboundDetail.indexOf('doc-line-sub'));

  const inboundDetail = read('pages/inbound-detail/index.wxml');
  assert.ok(inboundDetail.includes('wx:if="{{item.goodsCodeText}}" class="goods-code"'));
  assert.ok(inboundDetail.indexOf('item.modelText') < inboundDetail.indexOf('item.goodsCodeText'));
  assert.ok(inboundDetail.indexOf('item.goodsCodeText') < inboundDetail.indexOf('idoc-line-sub'));

  const docs = read('pages/docs/index.wxml');
  assert.ok(docs.includes('wx:if="{{hit.hasGoodsCode}}" class="doc-hit-meta"'));
  assert.ok(docs.includes('wx:for="{{hit.goodsCodeSegments}}"'));
  assert.ok(docs.includes('商品编码 '));
  assert.ok(docs.indexOf('doc-hit-product') < docs.indexOf('hit.hasGoodsCode'));
  assert.ok(docs.indexOf('hit.hasGoodsCode') < docs.indexOf('hit.metaSegments'));

  const review = read('pages/review/index.wxml');
  assert.ok(review.includes('wx:if="{{item.goodsCodeText}}" class="goods-code"'));
  assert.ok(review.indexOf('rv-line-top') < review.indexOf('item.goodsCodeText'));
  assert.ok(review.indexOf('item.goodsCodeText') < review.indexOf('rv-line-figures'));

  const lineRecord = read('pages/line-record/index.wxml');
  assert.ok(lineRecord.includes('wx:if="{{context.goodsCodeText}}" class="goods-code"'));
  assert.ok(lineRecord.indexOf('context.specText') < lineRecord.indexOf('context.goodsCodeText'));

  for (const page of ['scan', 'manual']) {
    const wxml = read(`pages/${page}/index.wxml`);
    assert.ok(wxml.includes('wx:if="{{context.goodsCodeText}}" class="goods-code"'), `${page} 缺商品编码节点`);
    assert.ok(wxml.indexOf('context.specText') < wxml.indexOf('context.goodsCodeText'), `${page} 商品编码位置错误`);
  }
  const bucket = read('pages/bucket/index.wxml');
  assert.ok(bucket.includes('wx:if="{{context.goodsCodeText}}" class="goods-code"'));
  assert.ok(bucket.indexOf('context.planText') < bucket.indexOf('context.goodsCodeText'));
  const bucketHead = bucket.slice(bucket.indexOf('<view class="bucket-head">'), bucket.indexOf('wx:if="{{replaceMode}}"'));
  assert.ok(bucketHead.includes('wx:if="{{context.goodsCodeText}}"'), 'bucket 商品编码应位于表头卡内、计划行之后');

  const catalog = read('pages/catalog/index.wxml');
  assert.ok(catalog.includes('wx:if="{{result.mapped && result.goodsCodeText}}" class="kv-row"'));
  assert.ok(catalog.includes('<text class="kv-label">商品编码</text><text class="kv-value">{{result.goodsCodeText}}</text>'));
  assert.ok(catalog.indexOf('result.productLabel') < catalog.indexOf('result.goodsCodeText'));
  assert.ok(catalog.indexOf('result.goodsCodeText') < catalog.indexOf('商品外部编码'));

  for (const file of [
    'pages/detail/index.wxml',
    'pages/outbound-detail/index.wxml',
    'pages/inbound-detail/index.wxml',
    'pages/docs/index.wxml',
    'pages/review/index.wxml',
    'pages/line-record/index.wxml',
    'pages/scan/index.wxml',
    'pages/manual/index.wxml',
    'pages/bucket/index.wxml',
    'pages/catalog/index.wxml',
  ]) {
    const wxml = read(file);
    assert.equal(wxml.includes('productCode'), false, `${file} 不得出现 productCode 绑定`);
    assert.equal(wxml.includes('customFields'), false, `${file} 不得出现 customFields 绑定`);
  }
  for (const page of ['detail', 'outbound-detail', 'inbound-detail', 'review', 'line-record', 'scan', 'manual', 'bucket']) {
    const wxml = read(`pages/${page}/index.wxml`);
    assert.ok(wxml.includes('<text class="goods-code-label">商品编码</text>'), `${page} 商品编码标签须为「商品编码」`);
    assert.ok(wxml.includes('<text class="goods-code-value">'), `${page} 缺商品编码值节点`);
  }
});

test('1A 不改页：stock 模板/WXSS/JS 与 history/mine/outbound 页面不新增商品编码节点；docs WXSS 不改', () => {
  const stockWxml = read('pages/stock/index.wxml');
  assert.equal(stockWxml.includes('goodsCodeText'), false);
  assert.equal(stockWxml.includes('商品编码'), false, 'stock 条码资料 sheet 行默认不做');
  for (const rel of ['pages/stock/index.wxss', 'pages/stock/index.js', 'pages/docs/index.wxss']) {
    assert.equal(read(rel).includes('goods-code'), false, `${rel} 不改`);
  }
  for (const rel of ['pages/history/index.wxml', 'pages/mine/index.wxml', 'pages/outbound/index.wxml']) {
    const wxml = read(rel);
    assert.equal(wxml.includes('goodsCodeText'), false, `${rel} 不改`);
  }
  // stock-view 内部 productCode 保留（页面 JS 仍依赖），仅展示层 subTitle 净化。
  const stockViewSource = read('utils/stock-view.js');
  assert.ok(stockViewSource.includes('productCode: group.productCode'));
});

test('1A WXSS：新增规则仅 token，outbound-detail/inbound-detail 作用域与分段符合约束', () => {
  const plainPages = ['detail', 'review', 'line-record', 'scan', 'manual', 'bucket'];
  for (const page of plainPages) {
    const wxss = read(`pages/${page}/index.wxss`);
    for (const selector of ['.goods-code', '.goods-code-label', '.goods-code-value']) {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(wxss);
      assert.ok(match, `${page} 缺 ${selector} 规则`);
      const body = match[1];
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(body), false, `${page} ${selector} 裸 hex`);
      assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(body), false, `${page} ${selector} 裸 rgb/hsl`);
      assert.equal(body.includes('!important'), false);
      assert.equal(body.includes('overflow: hidden'), false);
      assert.equal(body.includes('overflow:hidden'), false);
      assert.equal(body.includes('ellipsis'), false);
      assert.equal(body.includes('font-family'), false);
      assert.equal(/font-size:\s*(\d+(?:\.\d+)?)px/.test(body), false, `${page} ${selector} 新规则不使用固定 px 字号`);
    }
  }
  const outboundDetail = read('pages/outbound-detail/index.wxss');
  const outRule = /\.outbound-detail-v2 \.goods-code-value \{([^}]*)\}/.exec(outboundDetail);
  assert.ok(outRule, 'outbound-detail 缺作用域 goods-code-value');
  assert.match(outRule[1], /min-width:\s*0/);
  assert.match(outRule[1], /overflow-wrap:\s*anywhere/);
  assert.match(outRule[1], /word-break:\s*break-word/);
  assert.equal(/\.outer-goods-code/.test(outboundDetail), false);
  const outHeaders = [...outboundDetail.matchAll(/([^{}]+)\{/g)]
    .map((match) => match[1].trim())
    .filter((header) => header.includes('goods-code'));
  assert.deepEqual(outHeaders, [
    '.outbound-detail-v2 .goods-code',
    '.outbound-detail-v2 .goods-code-label',
    '.outbound-detail-v2 .goods-code-value',
  ], 'goods-code 规则必须带 .outbound-detail-v2 前缀');

  const inboundDetail = read('pages/inbound-detail/index.wxss');
  const marker = '/* ===== P13-WX 入库单详情视觉：按日归档 · 单据凭证（仅 .docs-inbound-v2；不改旧基础规则） ===== */';
  const markerAt = inboundDetail.indexOf(marker);
  assert.ok(markerAt > 0);
  const appended = inboundDetail.slice(markerAt);
  const inRule = /\.docs-inbound-v2 \.goods-code-value \{([^}]*)\}/.exec(appended);
  assert.ok(inRule, 'inbound-detail 新段缺 .docs-inbound-v2 .goods-code-value');
  assert.match(inRule[1], /min-width:\s*0/);
  assert.match(inRule[1], /overflow-wrap:\s*anywhere/);
  const before = inboundDetail.slice(0, markerAt);
  assert.equal(before.includes('goods-code'), false, 'inbound 旧段不得含 goods-code');
});

// ===========================================================================
// Phase 1B：动态自定义字段页面行为（只读加载/格式化/降级/生命周期）
// ===========================================================================

const apiOriginals = new Map();
let contextSyncOriginal = null;
let definitionRequests = [];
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
  definitionRequests = [];
  customDefinitions.resetCustomFieldDefinitionCache();
  delete global.wx;
  delete global.Page;
});

function stubApi(overrides) {
  const defaults = {};
  if (!apiOriginals.has('getOutboundFieldContext')) {
    defaults.getOutboundFieldContext = async () => null;
  }
  if (!apiOriginals.has('getInboundFieldContext')) {
    defaults.getInboundFieldContext = async () => null;
  }
  const withDefaults = Object.assign(defaults, overrides);
  Object.keys(withDefaults).forEach((key) => {
    if (!apiOriginals.has(key)) apiOriginals.set(key, api[key]);
    api[key] = withDefaults[key];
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

function stubBindContext() {
  if (!contextSyncOriginal) contextSyncOriginal = contextSync.bindContextFromList;
  contextSync.bindContextFromList = async (orderId, initialList) => ({
    list: initialList,
    frozen: null,
    noActiveTrip: false,
    contextMissing: false,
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
  for (const name of ['stopPullDownRefresh', 'pageScrollTo', 'navigateTo', 'redirectTo', 'navigateBack', 'switchTab']) {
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

async function flushAsync(rounds = 60) {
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
    // R1 按 status=active 过滤，total 为启用定义数；测试替身同样只返回 active 且 objectType 匹配的项。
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

function deferredDefinitions() {
  let resolvePending;
  let rejectPending;
  const promise = new Promise((resolve, reject) => {
    resolvePending = resolve;
    rejectPending = reject;
  });
  return { promise, resolve: resolvePending, reject: rejectPending };
}

const OPS_FIELDS = {
  color: '本白',
  qty: '12.5',
  flag: false,
  zero: 0,
  hidden_key: '不应显示',
  uuid_field: UUID,
};

function opsLine(overrides) {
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
      customFields: Object.assign({}, OPS_FIELDS),
    },
    overrides || {},
  );
}

function opsOrder(overrides) {
  const line = (overrides && overrides.lines && overrides.lines[0]) || opsLine();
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

function opsWorkList(order) {
  return {
    order: { id: order.id, orderNo: order.orderNo, status: order.status, vehicleNo: order.vehicleNo },
    lines: order.lines,
    context: {
      activeTrip: { id: 'trip-1', tripNo: 1, vehicleNo: '浙B·31268', status: 'loading' },
      latestSession: {
        id: 'sess-1',
        attemptNo: 1,
        status: 'open',
        tripId: 'trip-1',
        tripNo: 1,
        tripVehicleNo: '浙B·31268',
      },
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
    summary: {
      itemCount: 0,
      packages: 0,
      weightGrams: 0,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
    confirmed: { matched: false, packages: null, weightGrams: null, lines: [] },
  };
}

function opsDefs() {
  return {
    outbound_line: [
      fieldDef('outbound_line', 'qty', '数量', { dataType: 'number', decimalPlaces: 1, unit: 'kg', sortOrder: 1 }),
      fieldDef('outbound_line', 'color', '色号', { sortOrder: 2 }),
      fieldDef('outbound_line', 'zero', '零值', { dataType: 'number', decimalPlaces: 0, sortOrder: 3 }),
      fieldDef('outbound_line', 'flag', '是否抽检', { dataType: 'boolean', sortOrder: 4 }),
      fieldDef('outbound_line', 'uuid_field', '文本UUID', { sortOrder: 5 }),
      fieldDef('outbound_line', 'hidden_key', '停用字段', { active: false, sortOrder: 0 }),
    ],
  };
}

const EXPECTED_OPS_ROWS = [
  { key: 'qty', label: '数量', valueText: '12.5 kg' },
  { key: 'color', label: '色号', valueText: '本白' },
  { key: 'zero', label: '零值', valueText: '0' },
  { key: 'flag', label: '是否抽检', valueText: '否' },
];

function assertNoDefinitionMetadata(value) {
  const serialized = JSON.stringify(value);
  for (const forbidden of [
    '定义描述敏感元数据',
    '00000000-0000-4000-8000-',
    'updatedAt',
    'searchable',
    'exportable',
    'required',
    'description',
  ]) {
    assert.equal(serialized.includes(forbidden), false, `页面数据/返回不得包含定义元数据 ${forbidden}`);
  }
}

test('1B detail：表头/行动态字段值驱动加载、canonical 格式化、排序与交互保留', async () => {
  installPageWx();
  const l1 = outboundLine({
    id: 'l1',
    lineNo: 1,
    productCode: '002',
    customFields: { color: '本白', qty: '12.5', flag: false, zero: 0, hidden_key: '不应显示', uuid_field: UUID },
  });
  const l2 = outboundLine({ id: 'l2', lineNo: 2, productCode: '003', customFields: {} });
  const order = Object.assign(outboundOrder([l1, l2]), { customFields: { urgent: true, memo: '加急说明', stale: 'x' } });
  stubApi({ getOrder: async () => order, getWorkList: async () => null });
  stubDefinitions(
    defsResponder({
      outbound_header: [
        fieldDef('outbound_header', 'urgent', '是否加急', { dataType: 'boolean', sortOrder: 1 }),
        fieldDef('outbound_header', 'stale', '停用表头', { active: false, sortOrder: 0 }),
      ],
      outbound_line: opsDefs().outbound_line,
    }),
  );
  const page = loadPage('pages/detail/index');
  page.onLoad({ id: 'order-1' });
  await flushAsync();
  assert.deepEqual(
    definitionRequests.map((req) => req.objectType).sort(),
    ['outbound_header', 'outbound_line'],
    '有值才请求对应两类定义',
  );
  assert.equal(definitionRequests.every((req) => req.status === 'active' && req.pageSize === 200), true);
  assert.deepEqual(page.data.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(page.data.order.headerFieldRows, page.data.headerFieldRows);
  assert.deepEqual(page.data.lines[0].fieldRows, EXPECTED_OPS_ROWS);
  assert.deepEqual(page.data.displayLines.find((line) => line.id === 'l1').fieldRows, EXPECTED_OPS_ROWS);
  assert.deepEqual(page.data.lines[1].fieldRows, []);
  assert.equal(page.data.lines[0].goodsCodeText, '002', '与 Phase 1A 商品编码并存');
  page.selectLine({ currentTarget: { dataset: { id: 'l1' } } });
  assert.equal(page.data.selectedLine.id, 'l1');
  assert.deepEqual(page.data.selectedLine.fieldRows, EXPECTED_OPS_ROWS);
  assertNoDefinitionMetadata(page.data);
  // 既有本地搜索/排序/展开重算后字段行保留。
  page.lineQueryChanged({ detail: '短纤' });
  assert.deepEqual(page.data.displayLines.find((line) => line.id === 'l1').fieldRows, EXPECTED_OPS_ROWS);
  page.selectLine({ currentTarget: { dataset: { id: 'l2' } } });
  page.selectLine({ currentTarget: { dataset: { id: 'l1' } } });
  assert.deepEqual(page.data.selectedLine.fieldRows, EXPECTED_OPS_ROWS);
  page.changeLineSort({ currentTarget: { dataset: { value: 'code' } } });
  assert.deepEqual(page.data.displayLines.find((line) => line.id === 'l1').fieldRows, EXPECTED_OPS_ROWS);
  page.toggleOrderMetrics();
  page.lineQueryChanged({ detail: '不存在' });
  assert.deepEqual(page.data.displayLines, []);
  page.resetLineTools();
  assert.equal(page.data.displayLines.length, 2);
});

test('1B detail：无值零定义请求；定义失败/空静默降级；卸载后慢响应丢弃不写 data', async () => {
  installPageWx();
  const plainOrder = outboundOrder([outboundLine({ id: 'l1', customFields: {} })]);
  let definitionCalls = 0;
  stubApi({ getOrder: async () => plainOrder, getWorkList: async () => null });
  stubDefinitions(() => {
    definitionCalls += 1;
    return Promise.resolve({ items: [], total: 0, page: 1, pageSize: 200 });
  });
  let page = loadPage('pages/detail/index');
  page.onLoad({ id: 'order-1' });
  await flushAsync();
  assert.equal(definitionCalls, 0, '记录无 customFields 值 → 零定义请求');
  assert.equal(page.data.lines[0].goodsCodeText, '002');
  assert.deepEqual(page.data.headerFieldRows, []);

  restoreApiAndDefinitions();
  installPageWx();
  const valuedOrder = Object.assign(outboundOrder([outboundLine({ id: 'l1', customFields: {} })]), {
    customFields: { urgent: true },
  });
  stubApi({ getOrder: async () => valuedOrder, getWorkList: async () => null });
  stubDefinitions(() => Promise.reject(new Error('403 forbidden')));
  page = loadPage('pages/detail/index');
  page.onLoad({ id: 'order-1' });
  await flushAsync();
  assert.equal(definitionRequests.length, 1);
  assert.equal(page.data.error, '');
  assert.equal(page.data.order.id, 'order-1');
  assert.equal(page.data.lines[0].goodsCodeText, '002');
  assert.deepEqual(page.data.headerFieldRows, []);
  assert.equal(page.data.lines[0].fieldRows, undefined, '定义失败不新增字段行');

  restoreApiAndDefinitions();
  installPageWx();
  const pending = deferredDefinitions();
  stubApi({ getOrder: async () => valuedOrder, getWorkList: async () => null });
  stubDefinitions(() => pending.promise);
  page = loadPage('pages/detail/index');
  page.onLoad({ id: 'order-1' });
  await flushAsync();
  assert.equal(page.data.headerFieldRows.length, 0);
  page.onUnload();
  pending.resolve({
    items: [fieldDef('outbound_header', 'urgent', '是否加急', { dataType: 'boolean' })],
    total: 1,
    page: 1,
    pageSize: 200,
  });
  await flushAsync();
  assert.deepEqual(page.data.headerFieldRows, [], '卸载后的慢响应不得 setData 字段行');
  assert.equal(page.data.lines[0].fieldRows, undefined);
});

function restoreApiAndDefinitions() {
  apiOriginals.forEach((fn, key) => {
    api[key] = fn;
  });
  apiOriginals.clear();
  definitionResponder = null;
  definitionRequests = [];
  customDefinitions.resetCustomFieldDefinitionCache();
}

test('1B outbound-detail：表头/行字段展示、搜索/折叠/展开保留字段行、失败静默降级', async () => {
  installPageWx();
  const l1 = outboundLine({ id: 'l1', lineNo: 1, customFields: { color: '本白', qty: '12.5', flag: false, zero: 0 } });
  const l2 = outboundLine({ id: 'l2', lineNo: 2, productCode: '003', productName: '腈纶长丝', customFields: {} });
  const order = Object.assign(outboundOrder([l1, l2]), { customFields: { urgent: true } });
  stubApi({ getOrder: async () => order, getWorkList: async () => null });
  stubDefinitions(
    defsResponder({
      outbound_header: [fieldDef('outbound_header', 'urgent', '是否加急', { dataType: 'boolean' })],
      outbound_line: opsDefs().outbound_line,
    }),
  );
  const page = loadPage('pages/outbound-detail/index');
  page.onLoad({ id: 'order-1' });
  await flushAsync();
  assert.deepEqual(definitionRequests.map((r) => r.objectType).sort(), ['outbound_header', 'outbound_line']);
  assert.deepEqual(page.data.detail.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(page.data.detail.lines[0].fieldRows, EXPECTED_OPS_ROWS);
  assert.deepEqual(page.data.detailLines.find((line) => line.id === 'l1').fieldRows, EXPECTED_OPS_ROWS);
  assert.deepEqual(page.data.detailLines.find((line) => line.id === 'l2').fieldRows, []);
  assert.equal(page.data.detailLines.find((line) => line.id === 'l1').goodsCodeText, '002');
  assertNoDefinitionMetadata(page.data);
  // 既有折叠/展开/搜索重算保留 fieldRows。
  const key = page.data.detailLines.find((line) => line.id === 'l1').key;
  page.toggleDetailLine({ currentTarget: { dataset: { key } } });
  assert.equal(page.data.detailLines.find((line) => line.id === 'l1').expanded, true);
  assert.deepEqual(page.data.detailLines.find((line) => line.id === 'l1').fieldRows, EXPECTED_OPS_ROWS);
  page.toggleDetailLine({ currentTarget: { dataset: { key } } });
  assert.equal(page.data.detailLines.find((line) => line.id === 'l1').expanded, false);
  assert.deepEqual(page.data.detailLines.find((line) => line.id === 'l1').fieldRows, EXPECTED_OPS_ROWS);
  page.toggleDetailSearch();
  page.detailQueryChanged({ detail: '短纤' });
  assert.equal(page.data.detailVisibleCount, 1);
  assert.deepEqual(page.data.detailLines[0].fieldRows, EXPECTED_OPS_ROWS);
  page.clearDetailQuery();
  page.toggleDetailDates();
  assert.equal(page.data.detailDatesOpen, true);
  assert.deepEqual(page.data.detailLines.find((line) => line.id === 'l1').fieldRows, EXPECTED_OPS_ROWS);
  // 失败降级：基础详情/商品编码不受影响、无技术错误 UI、不新增字段行键。
  restoreApiAndDefinitions();
  installPageWx();
  stubApi({ getOrder: async () => order, getWorkList: async () => null });
  stubDefinitions(() => Promise.reject(new Error('timeout')));
  const failed = loadPage('pages/outbound-detail/index');
  failed.onLoad({ id: 'order-1' });
  await flushAsync();
  assert.equal(failed.data.detailError, '');
  assert.equal(failed.data.detail.id, 'order-1');
  assert.equal(failed.data.detailLines.find((line) => line.id === 'l1').goodsCodeText, '002');
  assert.equal(failed.data.detail.headerFieldRows, undefined);
  assert.equal(failed.data.detailLines[0].fieldRows, undefined);
});

test('1B inbound-detail：表头/行字段展示、展开与逐包件重状态保留、失败降级', async () => {
  installPageWx();
  const il1 = inboundLine({ id: 'il1', lineNo: 1, customFields: { color: '本白', qty: '12.5', flag: false, zero: 0 } });
  const il2 = inboundLine({ id: 'il2', lineNo: 2, productCode: '011', productModel: 'H815B1.7RE64', customFields: {} });
  const receipt = Object.assign(inboundReceipt([il1, il2]), { customFields: { urgent: true } });
  stubApi({ getInbound: async () => receipt });
  stubDefinitions(
    defsResponder({
      inbound_header: [fieldDef('inbound_header', 'urgent', '是否加急', { dataType: 'boolean' })],
      inbound_line: opsDefs().outbound_line.map((item) => Object.assign({}, item, { objectType: 'inbound_line' })),
    }),
  );
  const page = loadPage('pages/inbound-detail/index');
  page.onLoad({ id: 'receipt-1' });
  await flushAsync();
  assert.deepEqual(definitionRequests.map((r) => r.objectType).sort(), ['inbound_header', 'inbound_line']);
  assert.deepEqual(page.data.receipt.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(page.data.receipt.lines[0].fieldRows, EXPECTED_OPS_ROWS);
  assert.deepEqual(page.data.visibleLines.find((line) => line.id === 'il1').fieldRows, EXPECTED_OPS_ROWS);
  assert.deepEqual(page.data.visibleLines.find((line) => line.id === 'il2').fieldRows, []);
  assert.equal(page.data.visibleLines.find((line) => line.id === 'il1').goodsCodeText, '003');
  assertNoDefinitionMetadata(page.data);
  const lineKey = page.data.visibleLines.find((line) => line.id === 'il1').key;
  page.toggleLine({ currentTarget: { dataset: { key: lineKey } } });
  assert.equal(page.data.visibleLines.find((line) => line.id === 'il1').expanded, true);
  assert.deepEqual(page.data.visibleLines.find((line) => line.id === 'il1').fieldRows, EXPECTED_OPS_ROWS);
  page.toggleSearch();
  page.lineQueryChanged({ detail: 'RE38' });
  assert.equal(page.data.visibleCount, 1);
  assert.deepEqual(page.data.visibleLines[0].fieldRows, EXPECTED_OPS_ROWS);
  page.clearLineQuery();
  // 失败降级
  restoreApiAndDefinitions();
  installPageWx();
  stubApi({ getInbound: async () => receipt });
  stubDefinitions(() => Promise.reject(new Error('500')));
  const failed = loadPage('pages/inbound-detail/index');
  failed.onLoad({ id: 'receipt-1' });
  await flushAsync();
  assert.equal(failed.data.error, '');
  assert.equal(failed.data.receipt.id, 'receipt-1');
  assert.equal(failed.data.visibleLines[0].goodsCodeText, '003');
  assert.equal(failed.data.receipt.headerFieldRows, undefined);
  assert.equal(failed.data.visibleLines[0].fieldRows, undefined);
});

test('1B review：表头/行字段经 buildReviewView 透传，筛选/展开/事件重算后仍保留', async () => {
  installPageWx();
  const order = Object.assign(opsOrder(), { customFields: { urgent: true } });
  const list = opsWorkList(order);
  stubApi({ getOrder: async () => order, getWorkList: async () => list });
  stubBindContext();
  stubDefinitions(
    defsResponder({
      outbound_header: [fieldDef('outbound_header', 'urgent', '是否加急', { dataType: 'boolean' })],
      outbound_line: opsDefs().outbound_line,
    }),
  );
  const page = loadPage('pages/review/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flushAsync();
  assert.deepEqual(definitionRequests.map((r) => r.objectType).sort(), ['outbound_header', 'outbound_line']);
  assert.deepEqual(page.data.rv.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  const line = page.data.rv.lines.find((item) => item.lineId === 'line-1');
  assert.ok(line, '应显示原行分组');
  assert.deepEqual(line.fieldRows, EXPECTED_OPS_ROWS);
  assertNoDefinitionMetadata(page.data.rv);
  page.toggleLine({ currentTarget: { dataset: { key: line.key } } });
  assert.deepEqual(
    page.data.rv.lines.find((item) => item.lineId === 'line-1').fieldRows,
    EXPECTED_OPS_ROWS,
    '展开/收起重算后字段仍在',
  );
  page.selectFilter({ currentTarget: { dataset: { key: 'pending' } } });
  page.selectFilter({ currentTarget: { dataset: { key: 'all' } } });
  assert.deepEqual(page.data.rv.lines.find((item) => item.lineId === 'line-1').fieldRows, EXPECTED_OPS_ROWS);
  page.toggleEvents();
  assert.deepEqual(page.data.rv.lines.find((item) => item.lineId === 'line-1').fieldRows, EXPECTED_OPS_ROWS);
  assert.deepEqual(page.data.rv.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
});

const OPS_PAGE_SPECS = [
  {
    name: 'line-record',
    rel: 'pages/line-record/index',
    rebuild(page) {
      page.applyListView(page.buildView(page._workList));
    },
  },
  {
    name: 'scan',
    rel: 'pages/scan/index',
    rebuild(page) {
      page.applyWorkspaceList(page._list);
    },
  },
  {
    name: 'manual',
    rel: 'pages/manual/index',
    rebuild(page) {
      page.applyWorkspaceList(page._list);
    },
  },
  {
    name: 'bucket',
    rel: 'pages/bucket/index',
    rebuild(page) {
      page.rebuildFromList(page._list);
    },
  },
];

for (const spec of OPS_PAGE_SPECS) {
  test(`1B ${spec.name}：仅当前行 outbound_line 字段，context 重算保留，onUnload 后慢响应丢弃`, async () => {
    installPageWx();
    const order = opsOrder();
    const list = opsWorkList(order);
    const overrides = {
      getOrder: async () => order,
      getWorkList: async () => list,
      listOrders: async () => ({ items: [], total: 0 }),
    };
    if (spec.name === 'bucket') {
      overrides.listBucketOptions = async () => ({
        lines: [
          {
            lineId: 'line-1',
            productName: '腈纶短纤',
            measureMode: 'piece_weight',
            batchNo: null,
            grade: null,
            buckets: [
              { id: 'b-1', batchId: null, batchNo: null, grade: null, pieceWeightGrams: 25000, pieces: 4, weightGrams: 100000 },
            ],
          },
        ],
      });
    }
    stubApi(overrides);
    stubBindContext();
    let resolveDefs;
    stubDefinitions(
      () =>
        new Promise((resolve) => {
          resolveDefs = resolve;
        }),
    );
    const page = loadPage(spec.rel);
    page.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
    await flushAsync();
    assert.ok(page.data.context && page.data.context.goodsCodeText === '002', `${spec.name} 基础上下文先显示`);
    assert.deepEqual(page.data.context.fieldRows, [], `${spec.name} 定义加载中不渲染字段`);
    assert.equal(definitionRequests.length, 1);
    assert.equal(definitionRequests[0].objectType, 'outbound_line', '仅请求当前行动态字段定义');
    const activeLineDefs = opsDefs().outbound_line.filter((item) => item.active === true);
    resolveDefs({ items: activeLineDefs, total: activeLineDefs.length, page: 1, pageSize: 200 });
    await flushAsync();
    assert.deepEqual(page.data.context.fieldRows, EXPECTED_OPS_ROWS);
    assert.ok(page.data.context.productName, '既有上下文内容保持');
    assertNoDefinitionMetadata(page.data.context);
    assert.equal(definitionRequests.some((req) => req.objectType === 'outbound_header'), false);
    // 同一页面 context 重算（操作后刷新）保留字段行。
    definitionResponder = defsResponder(opsDefs());
    spec.rebuild(page);
    await flushAsync();
    assert.deepEqual(page.data.context.fieldRows, EXPECTED_OPS_ROWS, `${spec.name} 重算后字段仍在`);

    // 离页慢响应竞态：新页面实例，定义挂起 → onUnload → 旧响应 resolve 后不得 setData。
    restoreApiAndDefinitions();
    installPageWx();
    stubApi(overrides);
    stubBindContext();
    let staleResolve;
    stubDefinitions(
      () =>
        new Promise((resolve) => {
          staleResolve = resolve;
        }),
    );
    const stalePage = loadPage(spec.rel);
    assert.equal(typeof stalePage.onUnload, 'function', `${spec.name} 需新增 onUnload 生命周期`);
    stalePage.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
    await flushAsync();
    assert.equal(stalePage.data.context.fieldRows.length, 0);
    stalePage.onUnload();
    const staleDefs = opsDefs().outbound_line.filter((item) => item.active === true);
    staleResolve({ items: staleDefs, total: staleDefs.length, page: 1, pageSize: 200 });
    await flushAsync();
    assert.deepEqual(stalePage.data.context.fieldRows, [], `${spec.name} 离页后慢响应不得写入字段行`);
  });
}

test('1B outbound 列表：仅表头 outbound_header 常规字段，卡片/分组透传，展开与加载更多保留', async () => {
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
    customFields: { urgent: true, memo: '加急说明', stale: 'x' },
    lines: [],
  };
  const orderB = Object.assign({}, orderA, {
    id: 'o2',
    orderNo: 'OUT-002',
    vehicleNo: '浙C·99999',
    customerName: '乙纺织厂',
    customFields: {},
    lines: [],
  });
  const orderC = Object.assign({}, orderA, { id: 'o3', orderNo: 'OUT-003', customerName: '丙纺织厂', vehicleNo: '浙D·11111', customFields: { urgent: false, zero: 0, memo: '第二页说明' }, lines: [] });
  let listCalls = 0;
  stubApi({
    listOrders: async (params) => {
      if (params && params.pageSize === 50) {
        return { items: [orderA], total: 1, page: 1, pageSize: 50 };
      }
      listCalls += 1;
      if (params && params.page === 1) {
        return {
          items: [orderA, orderB],
          total: 3,
          page: 1,
          pageSize: 10,
          counts: { all: 3, pending: 3, working: 0, confirmed: 0, other: 0 },
        };
      }
      return { items: [orderC], total: 3, page: 2, pageSize: 10, counts: { all: 3, pending: 3, working: 0, confirmed: 0, other: 0 } };
    },
    getWorkList: async () => null,
  });
  stubDefinitions(
    defsResponder({
      outbound_header: [
        fieldDef('outbound_header', 'urgent', '是否加急', { dataType: 'boolean', sortOrder: 1 }),
        fieldDef('outbound_header', 'memo', '加急说明', { sortOrder: 2 }),
        fieldDef('outbound_header', 'zero', '零值', { dataType: 'number', decimalPlaces: 0, sortOrder: 3 }),
        fieldDef('outbound_header', 'stale', '停用', { active: false, sortOrder: 0 }),
      ],
    }),
  );
  const page = loadPage('pages/outbound/index');
  page.onLoad();
  page.onShow();
  await flushAsync();
  assert.equal(definitionRequests.length >= 1, true);
  assert.equal(definitionRequests.every((req) => req.objectType === 'outbound_header'), true, '发货列表仅表头字段，不请求行字段');
  const cardA = page.data.cards.find((card) => card.id === 'o1');
  assert.deepEqual(cardA.customFieldRows, [
    { key: 'urgent', label: '是否加急', valueText: '是' },
    { key: 'memo', label: '加急说明', valueText: '加急说明' },
  ]);
  const cardB = page.data.cards.find((card) => card.id === 'o2');
  assert.equal(cardB.customFieldRows, undefined, '空值订单不新增字段节点/字段数组');
  const groupOrderA = page.data.vehicleGroups
    .flatMap((group) => group.receivers.flatMap((receiver) => receiver.orders))
    .find((order) => order.id === 'o1');
  assert.deepEqual(groupOrderA.customFieldRows, cardA.customFieldRows);
  assertNoDefinitionMetadata(page.data);
  page.toggleQuantities({ currentTarget: { dataset: { id: 'o1' } } });
  assert.equal(page.data.cards.find((card) => card.id === 'o1').expanded, true);
  assert.deepEqual(page.data.cards.find((card) => card.id === 'o1').customFieldRows, cardA.customFieldRows);
  page.loadMore();
  await flushAsync();
  assert.equal(listCalls, 2);
  const cardC = page.data.cards.find((card) => card.id === 'o3');
  assert.ok(cardC, '第二页卡片应加载');
  assert.deepEqual(cardC.customFieldRows, [
    { key: 'urgent', label: '是否加急', valueText: '否' },
    { key: 'memo', label: '加急说明', valueText: '第二页说明' },
    { key: 'zero', label: '零值', valueText: '0' },
  ]);
  assert.equal(
    page.data.cards.find((card) => card.id === 'o1').expanded,
    true,
    '加载更多保留既有展开状态',
  );
  // 全空值：零定义请求且不伪造字段。
  restoreApiAndDefinitions();
  installPageWx();
  let emptyListCalls = 0;
  stubApi({
    listOrders: async () => {
      emptyListCalls += 1;
      return { items: [orderB], total: 1, page: 1, pageSize: 10, counts: { all: 1, pending: 1, working: 0, confirmed: 0, other: 0 } };
    },
    getWorkList: async () => null,
  });
  stubDefinitions(() => {
    throw new Error('不应请求定义');
  });
  const emptyPage = loadPage('pages/outbound/index');
  emptyPage.onLoad();
  emptyPage.onShow();
  await flushAsync();
  assert.equal(emptyListCalls >= 1, true);
  assert.equal(definitionRequests.length, 0, '无表头字段值时不请求定义');
  assert.equal(emptyPage.data.cards[0].customFieldRows, undefined);
});

test('1B WXML/WXSS/JS 静态约束：节点位置/绑定/仅只读；docs/stock/catalog 不请求定义', () => {
  const expectations = [
    ['pages/detail/index', ['headerFieldRows', 'item.fieldRows', 'headerOwnerFieldRows', 'item.productFieldRows', 'item.batchFieldRows'], 5, 2],
    ['pages/outbound-detail/index', ['detail.headerFieldRows', 'item.fieldRows', 'detail.headerOwnerFieldRows', 'item.productFieldRows', 'item.batchFieldRows'], 5, 2],
    ['pages/inbound-detail/index', ['receipt.headerFieldRows', 'item.fieldRows', 'receipt.headerOwnerFieldRows', 'item.productFieldRows', 'item.batchFieldRows'], 5, 2],
    ['pages/review/index', ['rv.headerFieldRows', 'rv.headerOwnerFieldRows', 'item.fieldRows', 'item.productFieldRows', 'item.batchFieldRows'], 5, 2],
    ['pages/line-record/index', ['context.fieldRows', 'context.productFieldRows', 'context.batchFieldRows', 'context.ownerFieldRows'], 4, 1],
    ['pages/scan/index', ['context.fieldRows', 'context.productFieldRows', 'context.batchFieldRows', 'context.ownerFieldRows'], 4, 1],
    ['pages/manual/index', ['context.fieldRows', 'context.productFieldRows', 'context.batchFieldRows', 'context.ownerFieldRows'], 4, 1],
    ['pages/bucket/index', ['context.fieldRows', 'context.productFieldRows', 'context.ownerFieldRows', 'group.productFieldRows', 'group.batchFieldRows', 'group.ownerFieldRows'], 6, 1],
  ];
  for (const [base, bindings, blockCount, ownTitleCount] of expectations) {
    const wxml = read(base + '.wxml');
    const js = read(base + '.js');
    assert.equal((wxml.match(/class="cf-block"/g) || []).length, blockCount, `${base} cf-block 数量/位置`);
    assert.equal((wxml.match(/<text class="cf-title">自定义字段<\/text>/g) || []).length, ownTitleCount);
    for (const binding of bindings) assert.ok(wxml.includes(`{{${binding}}}`), `${base} 缺绑定 ${binding}`);
    assert.ok(wxml.includes('wx:for-item="row" wx:key="key"'), `${base} 字段行 wx:for/wx:key`);
    assert.ok(wxml.includes('{{row.label}}：'), `${base} 展示定义 label`);
    assert.ok(wxml.includes('{{row.valueText}}'), `${base} 展示格式化值`);
    assert.equal(wxml.includes('{{row.fieldKey}}'), false, `${base} 不得渲染 fieldKey`);
    const newLines = wxml
      .split('\n')
      .filter((line) => line.includes('cf-') || line.includes('fieldRows') || line.includes('customFieldRows'));
    for (const line of newLines) {
      assert.equal(/bind(?:tap|:click)?=/.test(line), false, `${base} 新增字段不得绑定事件`);
    }
    const cfValueLines = wxml
      .split('\n')
      .filter((line) => line.includes('cf-label') || line.includes('cf-value') || line.includes('cf-row'));
    for (const line of cfValueLines) {
      assert.equal(line.includes('row.key'), false, `${base} 自定义字段行不得渲染 wx:key`);
    }
    assert.ok(js.includes('loadActiveDefinitions'), `${base} 经 helper 读取定义`);
    assert.equal(js.includes('api.listCustomFieldDefinitions('), false, `${base} 页面 JS 不直接调用定义 API`);
  }
  for (const page of ['line-record', 'scan', 'manual', 'bucket']) {
    const base = `pages/${page}/index`;
    const wxml = read(base + '.wxml');
    const js = read(base + '.js');
    assert.equal(wxml.includes('headerFieldRows'), false, `${page} 不显示表头字段`);
    assert.equal(wxml.includes('outbound_header'), false);
    assert.equal(js.includes('outbound_header'), false, `${page} 不请求表头定义`);
    assert.ok(js.includes('onUnload()'), `${page} 需新增 onUnload 生命周期`);
    assert.ok(js.includes('invalidateFieldLoads(this)'), `${page} context/离页需失效 token`);
    assert.ok(js.includes('isFieldLoadCurrent(this, token)'), `${page} 回调需 token 校验`);
    assert.equal(js.includes('gate.begin'), false);
  }
  assert.ok(read('pages/review/index.js').includes('headerFieldRows'));
  assert.ok(read('pages/review/index.js').includes('lineFieldRowsById'));

  const outboundWxml = read('pages/outbound/index.wxml');
  assert.ok(outboundWxml.includes('wx:if="{{item.customFieldRows.length}}" class="order-cf-list"'));
  assert.ok(outboundWxml.includes('{{row.label}}：'));
  assert.ok(outboundWxml.includes('{{row.valueText}}'));
  for (const line of outboundWxml.split('\n').filter((line) => line.includes('order-cf-'))) {
    assert.equal(line.includes('row.key'), false, 'outbound 字段行不得渲染 wx:key');
  }
  assert.equal(outboundWxml.includes('headerFieldRows'), false, 'outbound 仅表头常态字段，不显示行字段');
  assert.equal(outboundWxml.includes('item.fieldRows'), false);
  assert.equal(read('pages/outbound/index.js').includes('outbound_line'), false, 'outbound 不请求行定义');

  for (const base of ['pages/docs/index', 'pages/stock/index']) {
    const js = read(base + '.js');
    const wxml = read(base + '.wxml');
    assert.ok(js.includes('loadActiveDefinitions'), `${base}.js Phase 2a 经 helper 读取定义`);
    assert.equal(js.includes('listCustomFieldDefinitions'), false, `${base}.js 不直接调用定义 API`);
    assert.match(wxml, /FieldRows/, `${base}.wxml Phase 2a 显示动态字段`);
  }
  assert.ok(read('pages/catalog/index.wxml').includes('productFieldRows'));
  assert.ok(read('pages/catalog/index.wxml').includes('ownerFieldRows'));
  assert.ok(read('utils/catalog-panel.js').includes('loadActiveDefinitions'));

  // WXSS：所有新 cf 规则 token-only；outbound-detail/inbound-detail 作用域与分段；outbound 轻量列表样式。
  const plainCssPages = ['detail', 'review', 'line-record', 'scan', 'manual', 'bucket'];
  for (const page of plainCssPages) {
    const wxss = read(`pages/${page}/index.wxss`);
    for (const selector of ['.cf-block', '.cf-title', '.cf-row', '.cf-label', '.cf-value']) {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(wxss);
      assert.ok(match, `${page} 缺 ${selector} 规则`);
      const body = match[1];
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(body), false, `${page} ${selector} 裸 hex`);
      assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(body), false, `${page} ${selector} 裸 rgb/hsl`);
      assert.equal(/!important|overflow:\s*hidden|overflow:hidden|ellipsis|font-family/.test(body), false, `${page} ${selector} 禁用写法`);
      assert.equal(/font-size:\s*\d/.test(body), false, `${page} ${selector} 字号仅 token`);
    }
    const cfValue = /\.cf-value\s*\{([^}]*)\}/.exec(wxss)[1];
    assert.match(cfValue, /white-space:\s*pre-wrap/, `${page} 长文保留换行`);
    assert.match(cfValue, /overflow-wrap:\s*anywhere/);
    assert.match(cfValue, /word-break:\s*break-word/);
  }
  const outboundDetailCss = read('pages/outbound-detail/index.wxss');
  for (const selector of ['.cf-block', '.cf-title', '.cf-row', '.cf-label', '.cf-value']) {
    assert.ok(outboundDetailCss.includes(`.outbound-detail-v2 ${selector} {`), `outbound-detail ${selector} 须带作用域`);
  }
  const outboundDetailHeaders = [...outboundDetailCss.matchAll(/([^{}]+)\{/g)]
    .map((match) => match[1].trim())
    .filter((header) => header.includes('.cf-'));
  assert.equal(outboundDetailHeaders.length, 5);
  assert.equal(outboundDetailHeaders.every((header) => header.startsWith('.outbound-detail-v2 .cf-')), true);
  const inboundCss = read('pages/inbound-detail/index.wxss');
  const marker = '/* ===== P13-WX 入库单详情视觉：按日归档 · 单据凭证（仅 .docs-inbound-v2；不改旧基础规则） ===== */';
  const markerAt = inboundCss.indexOf(marker);
  const before = inboundCss.slice(0, markerAt);
  const after = inboundCss.slice(markerAt);
  assert.equal(before.includes('.cf-block'), false, 'inbound 旧段不得含动态字段样式');
  for (const selector of ['.cf-block', '.cf-title', '.cf-row', '.cf-label', '.cf-value']) {
    assert.ok(after.includes(`.docs-inbound-v2 ${selector} {`), `inbound-detail ${selector} 须在 marker 后带作用域`);
  }
  const inboundCfHeaders = [...after.matchAll(/([^{}]+)\{/g)]
    .map((match) => match[1].trim())
    .filter((header) => header.includes('.cf-'));
  assert.equal(inboundCfHeaders.length, 5);
  assert.equal(inboundCfHeaders.every((header) => header.startsWith('.docs-inbound-v2 .cf-')), true);
  const outboundCss = read('pages/outbound/index.wxss');
  for (const selector of ['.order-cf-list', '.order-cf-row', '.order-cf-label', '.order-cf-value']) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(outboundCss);
    assert.ok(match, `outbound 缺 ${selector} 规则`);
    const body = match[1];
    assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(body), false);
    assert.equal(/\brgba?\s*\(|\bhsla?\s*\(/.test(body), false);
    assert.equal(/!important|overflow:\s*hidden|ellipsis|font-family/.test(body), false);
  }
  assert.equal((outboundCss.match(/@media \(max-width: 340px\)/g) || []).length, 1, 'outbound 既有 320 唯一媒体查询保持');
  assert.match(outboundCss, /\n\}\s*$/, 'outbound 文件仍以既有窄屏媒体块结尾');
});

test('1B WXML 落点：表头/行块位于规格指定位置，不改既有区块顺序', () => {
  const detail = read('pages/detail/index.wxml');
  assert.ok(detail.indexOf('detail-doc-row') < detail.indexOf('headerFieldRows'));
  assert.ok(detail.indexOf('headerFieldRows') < detail.indexOf('detail-more-toggle'));
  assert.ok(detail.indexOf('line-actions') < detail.indexOf('item.fieldRows'));
  assert.ok(detail.indexOf('item.fieldRows') < detail.indexOf('line-pending-tip'));
  assert.ok(detail.indexOf('item.goodsCodeText') < detail.indexOf('line-quantities'));

  const outboundDetail = read('pages/outbound-detail/index.wxml');
  assert.ok(outboundDetail.indexOf('detail.headerFieldRows') < outboundDetail.indexOf('doc-reference'));
  assert.ok(outboundDetail.indexOf('doc-line-body') < outboundDetail.indexOf('item.fieldRows'));
  assert.ok(outboundDetail.indexOf('item.goodsCodeText') < outboundDetail.indexOf('doc-line-sub'));

  const inboundDetail = read('pages/inbound-detail/index.wxml');
  assert.ok(inboundDetail.indexOf('idoc-reference-body') < inboundDetail.indexOf('receipt.headerFieldRows'));
  assert.ok(inboundDetail.indexOf('receipt.headerFieldRows') < inboundDetail.indexOf('idoc-lines-head'));
  assert.ok(inboundDetail.indexOf('idoc-line-body') < inboundDetail.indexOf('item.fieldRows'));
  assert.ok(inboundDetail.indexOf('item.goodsCodeText') < inboundDetail.indexOf('idoc-line-sub'));

  const review = read('pages/review/index.wxml');
  assert.ok(review.indexOf('rv-head-meta') < review.indexOf('rv.headerFieldRows'));
  assert.ok(review.indexOf('rv.headerFieldRows') < review.indexOf('rv-summary'));
  assert.ok(review.indexOf('item.fieldRows') < review.indexOf('rv-items'));

  for (const page of ['line-record', 'scan', 'manual', 'bucket']) {
    const wxml = read(`pages/${page}/index.wxml`);
    assert.ok(wxml.indexOf('context.goodsCodeText') < wxml.indexOf('context.fieldRows'), `${page} 字段块在商品编码后`);
  }
  const bucket = read('pages/bucket/index.wxml');
  assert.ok(bucket.indexOf('context.planText') < bucket.indexOf('context.fieldRows'));
  assert.ok(bucket.indexOf('context.fieldRows') < bucket.indexOf('正在换包：先核对原记录'));

  const outbound = read('pages/outbound/index.wxml');
  assert.ok(outbound.indexOf('order-plan-row') < outbound.indexOf('order-cf-list'));
  assert.ok(outbound.indexOf('order-cf-list') < outbound.indexOf('order-own-aux'));
});

// ===========================================================================
// Phase 2a 缺口补齐：review / line-record / scan / manual / bucket 行上下文关联字段
// ===========================================================================

function gapDefs() {
  return {
    outbound_header: [
      fieldDef('outbound_header', 'urgent', '是否加急', { dataType: 'boolean', sortOrder: 1 }),
    ],
    outbound_line: opsDefs().outbound_line,
    owner: [
      fieldDef('owner', 'owner_tier', '货主等级', { sortOrder: 1 }),
      fieldDef('owner', 'owner_region', '区域', { sortOrder: 2 }),
      fieldDef('owner', 'owner_hidden', '停用货主字段', { active: false, sortOrder: 0 }),
    ],
    product: [
      fieldDef('product', 'color', '颜色', { sortOrder: 5 }),
      fieldDef('product', 'spec', '规格', { sortOrder: 1 }),
      fieldDef('product', 'secret', '隐藏商品字段', { active: false, sortOrder: 0 }),
      fieldDef('product', 'uuid_only', '外部标识', { sortOrder: 2 }),
    ],
    batch: [fieldDef('batch', 'dye', '染色属性', { sortOrder: 1 })],
  };
}

function gapContext(documentId) {
  return {
    documentType: 'outbound',
    documentId: documentId || 'order-1',
    asOf: '2026-12-22T00:00:00.000Z',
    header: {
      customFields: { urgent: false, header_hidden: '不应显示' },
      customFieldsByObject: {
        owner: { owner_tier: 'A类', owner_region: '华东', owner_hidden: '不应显示' },
      },
    },
    lines: [
      {
        lineId: 'line-1',
        customFields: {
          qty: '12.5',
          color: '本白',
          zero: 0,
          flag: false,
          uuid_field: UUID,
          hidden_key: '不应显示',
        },
        customFieldsByObject: {
          product: { color: '本白', spec: '1.2d', secret: '不应显示', uuid_only: UUID },
          batch: { dye: '行关联批次' },
        },
        customFieldOrderByObject: { product: ['color', 'uuid_only', 'secret', 'spec'] },
        customFieldSearchKeysByObject: {
          outbound_line: ['qty'],
          product: ['color'],
          batch: ['dye'],
        },
      },
      {
        lineId: 'line-2',
        customFields: { qty: '7.0', color: '浅灰', zero: 0, flag: true },
        customFieldsByObject: {
          product: { color: '浅灰', spec: '2.0d' },
          batch: { dye: '第二行批次' },
        },
        customFieldOrderByObject: { product: ['spec', 'color'] },
        customFieldSearchKeysByObject: {
          outbound_line: ['qty'],
          product: ['spec'],
          batch: ['dye'],
        },
      },
      {
        lineId: 'stray-line',
        customFields: { qty: '99.0', color: '其他行' },
        customFieldsByObject: {
          product: { color: '其他行商品色', spec: '9.9d' },
          batch: { dye: '其他行批次' },
        },
        customFieldOrderByObject: { product: ['color', 'spec'] },
        customFieldSearchKeysByObject: {
          outbound_line: ['qty'],
          product: ['color'],
          batch: ['dye'],
        },
      },
    ],
  };
}

const GAP_PRODUCT_ROWS = [
  { key: 'color', label: '颜色', valueText: '本白' },
  { key: 'spec', label: '规格', valueText: '1.2d' },
];
const GAP_OWNER_ROWS = [
  { key: 'owner_tier', label: '货主等级', valueText: 'A类' },
  { key: 'owner_region', label: '区域', valueText: '华东' },
];

function bucketOptionsFixture() {
  return {
    lines: [
      {
        lineId: 'line-1',
        productName: '腈纶短纤',
        measureMode: 'piece_weight',
        batchNo: null,
        grade: null,
        buckets: [
          {
            id: 'b-1',
            batchId: 'batch-real',
            batchNo: 'REAL',
            grade: 'A',
            batchNoText: 'REAL',
            gradeText: 'A',
            pieceWeightGrams: 25000,
            pieces: 4,
            weightGrams: 100000,
            selectable: true,
            customFieldsByObject: {
              product: { color: '候选色', spec: '9.9d' },
              batch: { dye: '候选实际批次' },
              owner: { owner_tier: 'B类', owner_region: '西南' },
            },
            customFieldOrderByObject: { product: ['color', 'spec'] },
            customFieldSearchKeysByObject: { product: ['color'], batch: ['dye'] },
          },
        ],
      },
    ],
  };
}

function gapOpsOverrides(spec) {
  const overrides = {
    getOrder: async () => opsOrder(),
    getWorkList: async () => opsWorkList(opsOrder()),
    listOrders: async () => ({ items: [], total: 0 }),
    getOutboundFieldContext: async (id, options) => {
      assert.equal(id, 'order-1');
      assert.equal(options.skipRelogin, true);
      assert.equal(options.skipAuthRedirect, true);
      return gapContext('order-1');
    },
  };
  if (spec.name === 'bucket') overrides.listBucketOptions = async () => bucketOptionsFixture();
  return overrides;
}

for (const spec of OPS_PAGE_SPECS) {
  test(`2a ${spec.name}：当前行 own/product/batch/owner 经 field-context 展示；不串其他行；重算保留；行上下文与候选批次不混`, async () => {
    installPageWx();
    stubApi(gapOpsOverrides(spec));
    stubBindContext();
    stubDefinitions(defsResponder(gapDefs()));
    const page = loadPage(spec.rel);
    page.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
    await flushAsync();
    assert.equal(page.data.context.goodsCodeText, '002', '1A 商品编码保留');
    assert.deepEqual(page.data.context.fieldRows, EXPECTED_OPS_ROWS);
    assert.deepEqual(page.data.context.productFieldRows, GAP_PRODUCT_ROWS);
    assert.deepEqual(page.data.context.ownerFieldRows, GAP_OWNER_ROWS);
    if (spec.name === 'bucket') {
      assert.equal(page.data.context.batchFieldRows, undefined, 'bucket 行上下文只显示 own/product/owner，不显示计划/行批次字段');
      assert.equal(page.data.groups.length, 1);
      const group = page.data.groups[0];
      assert.deepEqual(group.batchFieldRows, [{ key: 'dye', label: '染色属性', valueText: '候选实际批次' }]);
      assert.deepEqual(group.productFieldRows, [
        { key: 'color', label: '颜色', valueText: '候选色' },
        { key: 'spec', label: '规格', valueText: '9.9d' },
      ]);
      assert.deepEqual(group.ownerFieldRows, [
        { key: 'owner_tier', label: '货主等级', valueText: 'B类' },
        { key: 'owner_region', label: '区域', valueText: '西南' },
      ]);
      assert.equal(group.batchFieldRows[0].valueText.includes('行关联批次'), false, '候选 batch 不取行/计划批次值');
      assert.equal(page.data.context.productFieldRows[0].valueText, '本白', '行上下文不取候选商品值');
      assert.equal(page.data.context.ownerFieldRows[0].valueText, 'A类', '行上下文不取候选 owner 值');
      assert.equal(group.rows.length, 1);
      assert.equal(group.rows[0].bucketKey, 'batch-real|A|25000', '候选身份/key 不变');
      assert.equal(group.rows[0].availablePieces, 4, '候选可用件数不变');
      assert.equal(group.rows[0].selectable, true, '可选性不变');
      assert.equal(group.rows[0].selectedPieces, 0);
      assert.equal(page.data.selectedKey, '', '选择状态不变');
    } else {
      assert.deepEqual(page.data.context.batchFieldRows, [{ key: 'dye', label: '染色属性', valueText: '行关联批次' }]);
      const text = JSON.stringify(page.data.context);
      assert.equal(text.includes('第二行批次'), false, '不串其他行 batch');
      assert.equal(text.includes('其他行'), false, '不串无关行 own 值');
      assert.equal(text.includes('其他行批次'), false, '不串无关行 batch');
      assert.equal(text.includes(UUID), false, 'UUID 不显示');
      assert.equal(text.includes('不应显示'), false, '停用/隐藏字段不显示');
      assert.equal(text.includes('行关联批次'), true);
    }
    assertNoDefinitionMetadata(page.data.context);
    assert.equal(page.data.context.fieldRows.some((row) => row.valueText === '99.0 kg'), false);

    // context 重算（操作后刷新）保留字段行；定义/字段缓存不被清空。
    definitionResponder = defsResponder(gapDefs());
    spec.rebuild(page);
    await flushAsync();
    assert.deepEqual(page.data.context.fieldRows, EXPECTED_OPS_ROWS, `${spec.name} 重算后 own 字段仍在`);
    assert.deepEqual(page.data.context.productFieldRows, GAP_PRODUCT_ROWS, `${spec.name} 重算后 product 字段仍在`);
    assert.deepEqual(page.data.context.ownerFieldRows, GAP_OWNER_ROWS, `${spec.name} 重算后 owner 字段仍在`);
    if (spec.name === 'bucket') {
      assert.equal(page.data.context.batchFieldRows, undefined);
      assert.deepEqual(page.data.groups[0].batchFieldRows, [{ key: 'dye', label: '染色属性', valueText: '候选实际批次' }]);
    } else {
      assert.deepEqual(page.data.context.batchFieldRows, [{ key: 'dye', label: '染色属性', valueText: '行关联批次' }]);
    }
    // 关联上下文随后失败：下一次重建回退 1B 自身字段，不能残留上次 product/batch/owner 行。
    api.getOutboundFieldContext = async () => {
      throw new Error('404');
    };
    spec.rebuild(page);
    await flushAsync();
    assert.deepEqual(page.data.context.fieldRows, EXPECTED_OPS_ROWS, `${spec.name} 关联失败仍保留 own 行`);
    assert.equal(page.data.context.productFieldRows, undefined, `${spec.name} 失败后不残留 product 行`);
    assert.equal(page.data.context.batchFieldRows, undefined, `${spec.name} 失败后不残留 batch 行`);
    assert.equal(page.data.context.ownerFieldRows, undefined, `${spec.name} 失败后不残留 owner 行`);
  });

  test(`2a ${spec.name}：field-context 404/失败/过期 documentId 静默降级保留 1B 自身字段；离页慢响应丢弃`, async () => {
    for (const scenario of ['throw', 'stale']) {
      installPageWx();
      const overrides = Object.assign(gapOpsOverrides(spec), {
        getOutboundFieldContext: async () => {
          if (scenario === 'throw') throw new Error('404');
          return gapContext('old-order');
        },
      });
      stubApi(overrides);
      stubBindContext();
      stubDefinitions(defsResponder({ outbound_line: opsDefs().outbound_line }));
      const page = loadPage(spec.rel);
      page.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
      await flushAsync();
      assert.equal(page.data.context.goodsCodeText, '002');
      assert.deepEqual(page.data.context.fieldRows, EXPECTED_OPS_ROWS, `${spec.name}/${scenario} 保留 1B 自身行`);
      assert.equal(page.data.context.productFieldRows, undefined);
      assert.equal(page.data.context.batchFieldRows, undefined);
      assert.equal(page.data.context.ownerFieldRows, undefined);
      assert.equal((page.data.context.error || '').includes('404'), false);
    }
    // 离页竞态：field-context 未返回即离开，迟到响应不得写 rows/触发定义加载。
    installPageWx();
    let resolveContext;
    stubApi(
      Object.assign(gapOpsOverrides(spec), {
        getOutboundFieldContext: () =>
          new Promise((resolve) => {
            resolveContext = resolve;
          }),
      }),
    );
    stubBindContext();
    stubDefinitions(defsResponder({ outbound_line: opsDefs().outbound_line }));
    const stalePage = loadPage(spec.rel);
    stalePage.onLoad({ orderId: 'order-1', lineId: 'line-1', from: 'detail' });
    await flushAsync();
    const defsBeforeLeave = definitionRequests.length;
    stalePage.onUnload();
    resolveContext(gapContext('order-1'));
    await flushAsync();
    assert.deepEqual(stalePage.data.context.fieldRows, [], `${spec.name} 离页后迟到 context 不写 own`);
    assert.equal(stalePage.data.context.productFieldRows, undefined);
    assert.equal(stalePage.data.context.batchFieldRows, undefined);
    assert.equal(stalePage.data.context.ownerFieldRows, undefined);
    assert.equal(definitionRequests.length, defsBeforeLeave, `${spec.name} 离页后迟到 context 不再请求定义`);
  });
}

test('2a review：header 自身+owner、各原行 own/product/batch 按 lineId 展示，不跨行/跨单/跨趟；筛选/展开/事件重算保留', async () => {
  installPageWx();
  const line1 = opsLine();
  const line2 = opsLine({
    id: 'line-2',
    lineNo: 2,
    productName: '腈纶长丝',
    customFields: { qty: '7.0', color: '浅灰', zero: 0, flag: true },
  });
  const order = Object.assign(opsOrder({ lines: [line1, line2] }), {
    customFields: { urgent: true, fallback_header: '旧表头' },
  });
  const list = opsWorkList(order);
  const context = gapContext('order-1');
  context.header.customFields.urgent = true;
  stubApi({
    getOrder: async () => order,
    getWorkList: async () => list,
    getOutboundFieldContext: async () => context,
  });
  stubBindContext();
  stubDefinitions(defsResponder(gapDefs()));
  const page = loadPage('pages/review/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flushAsync();
  assert.deepEqual(page.data.rv.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
  assert.deepEqual(page.data.rv.headerOwnerFieldRows, GAP_OWNER_ROWS);
  const rvLine1 = page.data.rv.lines.find((line) => line.lineId === 'line-1');
  const rvLine2 = page.data.rv.lines.find((line) => line.lineId === 'line-2');
  assert.ok(rvLine1 && rvLine2, '仅展示当前单真实原行');
  assert.equal(page.data.rv.lines.some((line) => line.lineId === 'stray-line'), false, '不造其他单/行分组');
  assert.deepEqual(rvLine1.fieldRows, EXPECTED_OPS_ROWS);
  assert.deepEqual(rvLine1.productFieldRows, GAP_PRODUCT_ROWS);
  assert.deepEqual(rvLine1.batchFieldRows, [{ key: 'dye', label: '染色属性', valueText: '行关联批次' }]);
  assert.deepEqual(rvLine2.fieldRows, [
    { key: 'qty', label: '数量', valueText: '7.0 kg' },
    { key: 'color', label: '色号', valueText: '浅灰' },
    { key: 'zero', label: '零值', valueText: '0' },
    { key: 'flag', label: '是否抽检', valueText: '是' },
  ]);
  assert.deepEqual(rvLine2.productFieldRows, [
    { key: 'spec', label: '规格', valueText: '2.0d' },
    { key: 'color', label: '颜色', valueText: '浅灰' },
  ]);
  assert.deepEqual(rvLine2.batchFieldRows, [{ key: 'dye', label: '染色属性', valueText: '第二行批次' }]);
  assert.equal(JSON.stringify(rvLine1).includes('第二行批次'), false, '行一不串行二批次');
  assert.equal(JSON.stringify(rvLine2).includes('行关联批次'), false, '行二不串行一批次');
  assert.equal(JSON.stringify(rvLine1).includes('其他行'), false, '不串 stray-line');
  assert.equal(JSON.stringify(page.data.rv).includes(UUID), false);
  assert.equal(JSON.stringify(page.data.rv).includes('不应显示'), false);
  assertNoDefinitionMetadata(page.data.rv);
  assert.equal(rvLine1.goodsCodeText, '002', '1A 商品编码保留');
  // 展开/收起、筛选、事件展开重算后保留；不混行。
  page.toggleLine({ currentTarget: { dataset: { key: rvLine2.key } } });
  assert.deepEqual(page.data.rv.lines.find((line) => line.lineId === 'line-2').batchFieldRows, rvLine2.batchFieldRows);
  page.selectFilter({ currentTarget: { dataset: { key: 'pending' } } });
  page.selectFilter({ currentTarget: { dataset: { key: 'all' } } });
  page.toggleEvents();
  assert.deepEqual(page.data.rv.headerOwnerFieldRows, GAP_OWNER_ROWS);
  assert.deepEqual(page.data.rv.lines.find((line) => line.lineId === 'line-1').productFieldRows, GAP_PRODUCT_ROWS);
  assert.deepEqual(page.data.rv.lines.find((line) => line.lineId === 'line-2').productFieldRows, rvLine2.productFieldRows);
  assert.deepEqual(page.data.rv.lines.find((line) => line.lineId === 'line-1').batchFieldRows, rvLine1.batchFieldRows);
});

test('2a review：field-context 失败/过期 documentId 静默回退 1B；离页迟到 context 不写 rv', async () => {
  for (const scenario of ['throw', 'stale']) {
    installPageWx();
    const line1 = opsLine();
    const line2 = opsLine({ id: 'line-2', lineNo: 2, customFields: { qty: '7.0', color: '浅灰', zero: 0, flag: true } });
    const order = Object.assign(opsOrder({ lines: [line1, line2] }), { customFields: { urgent: true } });
    const list = opsWorkList(order);
    stubApi({
      getOrder: async () => order,
      getWorkList: async () => list,
      getOutboundFieldContext: async () => {
        if (scenario === 'throw') throw new Error('404');
        return gapContext('old-order');
      },
    });
    stubBindContext();
    stubDefinitions(defsResponder({ outbound_header: gapDefs().outbound_header, outbound_line: opsDefs().outbound_line }));
    const page = loadPage('pages/review/index');
    page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
    await flushAsync();
    assert.deepEqual(page.data.rv.headerFieldRows, [{ key: 'urgent', label: '是否加急', valueText: '是' }]);
    assert.equal(page.data.rv.headerOwnerFieldRows, undefined);
    const rvLine1 = page.data.rv.lines.find((line) => line.lineId === 'line-1');
    const rvLine2 = page.data.rv.lines.find((line) => line.lineId === 'line-2');
    assert.deepEqual(rvLine1.fieldRows, EXPECTED_OPS_ROWS, `${scenario} 保留 1B 行一`);
    assert.equal(rvLine2.fieldRows.length, 4, `${scenario} 保留 1B 行二`);
    assert.equal(rvLine1.productFieldRows, undefined);
    assert.equal(rvLine1.batchFieldRows, undefined);
    assert.equal(rvLine2.productFieldRows, undefined);
  }
  // 离页竞态
  installPageWx();
  const order = Object.assign(opsOrder({ lines: [opsLine()] }), { customFields: { urgent: true } });
  let resolveContext;
  stubApi({
    getOrder: async () => order,
    getWorkList: async () => opsWorkList(order),
    getOutboundFieldContext: () =>
      new Promise((resolve) => {
        resolveContext = resolve;
      }),
  });
  stubBindContext();
  stubDefinitions(defsResponder({ outbound_header: gapDefs().outbound_header, outbound_line: opsDefs().outbound_line }));
  const page = loadPage('pages/review/index');
  page.onLoad({ orderId: 'order-1', lineId: 'line-1' });
  await flushAsync();
  page.onUnload();
  resolveContext(gapContext('order-1'));
  await flushAsync();
  assert.equal(page.data.rv.headerOwnerFieldRows, undefined);
  const line = page.data.rv.lines.find((item) => item.lineId === 'line-1');
  assert.deepEqual(line.fieldRows, EXPECTED_OPS_ROWS, '离页后仍保留 1B 必填自身字段或已有状态');
  assert.equal(line.productFieldRows, undefined);
  assert.equal(line.batchFieldRows, undefined);
});

test('F-02 发货详情本地行搜索：净化 goodsCodeText 002/003/大小写可命中，UUID/raw productCode 不命中，旧固定字段/多词/行数保持', async () => {
  installPageWx();
  const l1 = outboundLine({
    id: 'l1',
    lineNo: 1,
    productName: '短纤甲',
    productModel: 'H815B1.7RE64',
    productCode: '002',
    contractNo: 'HT-1',
    customFields: { businessCode: 'BIZ-002' },
  });
  const l2 = outboundLine({
    id: 'l2',
    lineNo: 2,
    productName: '长丝乙',
    productModel: 'H815B1.7RE38',
    productCode: '003',
    contractNo: 'HT-2',
    customFields: { businessCode: 'BIZ-003' },
  });
  const l3 = outboundLine({
    id: 'l3',
    lineNo: 3,
    productName: '特种丙',
    productModel: 'M-UUID',
    productCode: UUID,
    contractNo: 'HT-3',
    customFields: {},
  });
  const l4 = outboundLine({
    id: 'l4',
    lineNo: 4,
    productName: '涤纶丁',
    productModel: 'M-ACR',
    productCode: '  ACR-H815B-28  ',
    contractNo: 'HT-4',
    customFields: {},
  });
  const order = outboundOrder([l1, l2, l3, l4]);
  stubApi({ getOrder: async () => order, getWorkList: async () => null });
  stubDefinitions(defsResponder({ outbound_line: [] }));
  const page = loadPage('pages/detail/index');
  page.onLoad({ id: 'order-1' });
  await flushAsync();
  assert.equal(page.data.error, '');
  assert.deepEqual(page.data.lines.map((line) => line.goodsCodeText), ['002', '003', '', 'ACR-H815B-28']);
  assert.equal(JSON.stringify(page.data.lines).includes(UUID), false, '内部 UUID 不出现在展示行');
  assert.equal('productCode' in page.data.lines[0], false, '页面行不暴露 raw productCode');
  const displayIds = () => page.data.displayLines.map((line) => line.id);

  // 用户看到的净化商品编码可被本地行搜索命中（前导零保留、trim/大小写一致）
  page.lineQueryChanged({ detail: '002' });
  assert.deepEqual(displayIds(), ['l1']);
  assert.equal(page.data.lineCountText, '1 / 4 行');
  page.lineQueryChanged({ detail: '003' });
  assert.deepEqual(displayIds(), ['l2']);
  assert.equal(page.data.lineCountText, '1 / 4 行');
  page.lineQueryChanged({ detail: ' 002 ' });
  assert.deepEqual(displayIds(), ['l1'], '搜索词 trim 后仍命中');
  page.lineQueryChanged({ detail: 'acr-h815b-28' });
  assert.deepEqual(displayIds(), ['l4'], '净化后的真实码大小写不敏感');
  assert.equal(page.data.lineCountText, '1 / 4 行');

  // 内部 UUID/raw productCode 不参与搜索：空 goodsCodeText + raw 仅存在行身份，不进入 haystack
  for (const needle of [UUID, UUID.slice(0, 8), '11111111']) {
    page.lineQueryChanged({ detail: needle });
    assert.deepEqual(displayIds(), [], `UUID/raw productCode 不命中：${needle}`);
    assert.equal(page.data.lineCountText, '0 / 4 行');
    assert.equal(JSON.stringify(page.data.displayLines).includes(UUID), false);
  }

  // 旧固定字段搜索语义保留：品名、型号、合同、业务编码、多词 AND
  for (const [needle, expected] of [
    ['长丝乙', ['l2']],
    ['H815B1.7RE38', ['l2']],
    ['HT-3', ['l3']],
    ['BIZ-003', ['l2']],
    ['短纤甲 002', ['l1']],
  ]) {
    page.lineQueryChanged({ detail: needle });
    assert.deepEqual(displayIds(), expected, `固定字段/多词查询 ${needle}`);
  }
  page.lineQueryChanged({ detail: '不存在' });
  assert.deepEqual(displayIds(), []);
  assert.equal(page.data.lineCountText, '0 / 4 行');
  page.clearLineQuery();
  assert.deepEqual(displayIds(), ['l1', 'l2', 'l3', 'l4']);
  assert.equal(page.data.lineCountText, '共 4 行');

  // 静态守卫：matchesLineQuery haystack 仅加入净化 goodsCodeText，不引入 raw productCode
  const js = read('pages/detail/index.js');
  const start = js.indexOf('function matchesLineQuery');
  const end = js.indexOf('function matchesLineFilter');
  assert.ok(start > 0 && end > start);
  const fn = js.slice(start, end);
  assert.ok(fn.includes('line.goodsCodeText'), '详情行搜索 haystack 必须包含净化 goodsCodeText');
  assert.equal(fn.includes('productCode'), false, '详情行搜索不得使用 raw productCode');
});
