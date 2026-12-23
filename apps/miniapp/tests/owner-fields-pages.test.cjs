const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');

const present = require('../utils/present');
const docsView = require('../utils/docs-view');
const opsPresent = require('../utils/ops-present');
const reviewView = require('../utils/review-view');
const stockView = require('../utils/stock-view');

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
