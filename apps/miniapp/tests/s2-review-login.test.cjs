const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { installWx, okResponse, queueResponder, requests } = require('./helpers.cjs');
const pending = require('../utils/pending-action');
const { STORAGE_KEYS } = require('../utils/constants');
const { presentReview } = require('../utils/present');
const { formatKg, formatTonnesText } = require('../utils/format');
const { businessCopy, errorDisplayText, ERROR_FALLBACK, readableBusinessText, buildReviewView } = require('../utils/review-view');
const { createAppError, errorText: appErrorText } = require('../utils/errors');
const { createServer, flush, setupPage } = require('./r4-harness.cjs');
const devAccess = require('../utils/dev-access');
const workClient = require('../utils/work-client');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

afterEach(() => {
  pending.clearPendingAction();
  delete global.wx;
  delete global.Page;
});

const FORBIDDEN_INTERNAL = [
  '作业次',
  '作业项',
  '作业清单',
  '服务端',
  '原待确认请求',
  '作业身份',
  '请求编号',
  '原文',
  '幂等',
  '写入',
  '记录标识',
  '新造记录标识',
  '正文',
  'UUID',
  '作业趟次',
  '待确认请求',
  '作业请求',
  '作业版本',
  '同作业',
];

function internalHits(text) {
  return FORBIDDEN_INTERNAL.filter((word) => String(text || '').includes(word));
}

function makeRawWorkList() {
  return {
    session: {
      id: 'sess-1',
      attemptNo: 1,
      status: 'open',
      tripId: 'trip-1',
      tripNo: 2,
      tripVehicleNo: '浙B·31268',
      createdAt: '2026-12-19T09:00:00.000Z',
      updatedAt: '2026-12-19T10:05:00.000Z',
    },
    order: {
      id: 'order-1',
      orderNo: 'CK1205-019',
      status: 'open',
      ownerName: '中新',
      warehouseName: '龙山库',
      customerName: '甲纺织厂',
      vehicleNo: '浙B·31268',
    },
    lines: [
      {
        id: 'line-1',
        lineNo: 1,
        productName: '半光 S611',
        productModel: '6.67 × 102',
        measureMode: 'piece_weight',
        contractNo: 'ZX-01',
        plannedPackages: 15,
        plannedWeightGrams: 3200000,
      },
      {
        id: 'line-2',
        lineNo: 2,
        productName: '半消光 FL',
        productModel: '6.67 dtex × 102 mm',
        measureMode: 'package_tonne',
        plannedPackages: 4,
        plannedWeightGrams: 1386000,
      },
      {
        id: 'line-3',
        lineNo: 3,
        productName: '半消光 FL',
        productModel: '6.67 dtex × 51 mm',
        measureMode: 'piece_weight',
        plannedPackages: 8,
        plannedWeightGrams: 2768400,
      },
    ],
    items: [
      {
        id: 'item-select',
        sessionId: 'sess-1',
        orderId: 'order-1',
        lineId: 'line-1',
        lineNo: 1,
        productName: '半光 S611',
        productModel: '6.67 × 102',
        batchId: 'batch-1',
        batchNo: 'B1',
        grade: 'A',
        barcode: null,
        unitWeightGrams: 25000,
        pieceCount: 2,
        weightGrams: 50000,
        source: 'miniapp',
        entryMethod: 'select',
        status: 'active',
        recordedBy: 'operator1',
        recordedAt: '2026-12-19T10:00:00.000Z',
        clientKey: 'client-1',
      },
      {
        id: 'item-scan',
        sessionId: 'sess-1',
        orderId: 'order-1',
        lineId: 'line-1',
        lineNo: 1,
        productName: '半光 S611',
        productModel: '6.67 × 102',
        barcode: '0012aB',
        unitWeightGrams: 25300,
        pieceCount: 1,
        weightGrams: 25300,
        source: 'miniapp',
        entryMethod: 'scan',
        status: 'active',
        recordedBy: 'operator2',
        recordedAt: '2026-12-19T10:01:00.000Z',
        clientKey: 'client-2',
      },
      {
        id: 'item-pending',
        sessionId: 'sess-1',
        orderId: 'order-1',
        lineId: 'line-2',
        lineNo: 2,
        productName: '半消光 FL',
        productModel: '6.67 dtex × 102 mm',
        barcode: '0099zZ',
        unitWeightGrams: 25300,
        pieceCount: 1,
        weightGrams: 25300,
        source: 'miniapp',
        entryMethod: 'manual',
        status: 'active',
        reviewStatus: 'pending',
        reviewReasons: ['line_changed'],
        recordedBy: 'operator1',
        recordedAt: '2026-12-19T10:02:00.000Z',
        clientKey: 'client-3',
      },
      {
        id: 'item-replaced',
        sessionId: 'sess-1',
        orderId: 'order-1',
        lineId: 'line-1',
        lineNo: 1,
        productName: '半光 S611',
        productModel: '6.67 × 102',
        barcode: 'OLD-01',
        unitWeightGrams: 25300,
        pieceCount: 1,
        weightGrams: 25300,
        source: 'pda',
        entryMethod: 'manual',
        status: 'replaced',
        replacesItemId: null,
        replacedByItemId: 'item-scan',
        revokeReason: '换包原因',
        recordedBy: 'operator1',
        recordedAt: '2026-12-19T09:58:00.000Z',
        endedAt: '2026-12-19T09:59:00.000Z',
        clientKey: 'client-4',
      },
      {
        id: 'item-revoked',
        sessionId: 'sess-1',
        orderId: 'order-1',
        lineId: 'line-3',
        lineNo: 3,
        productName: '半消光 FL',
        productModel: '6.67 dtex × 51 mm',
        barcode: '0088mM',
        unitWeightGrams: 25300,
        pieceCount: 1,
        weightGrams: 25300,
        source: 'miniapp',
        entryMethod: 'scan',
        status: 'revoked',
        revokeReason: '重复扫码',
        recordedBy: 'operator1',
        recordedAt: '2026-12-19T09:55:00.000Z',
        endedAt: '2026-12-19T09:56:00.000Z',
        clientKey: 'client-5',
      },
    ],
    events: [
      {
        id: 'ev-1',
        action: 'session.created',
        actor: 'operator1',
        channel: 'miniapp',
        detail: { attemptNo: 1, tripNo: 2 },
        createdAt: '2026-12-19T09:00:00.000Z',
      },
      {
        id: 'ev-2',
        action: 'item.added',
        actor: 'operator1',
        channel: 'miniapp',
        detail: { lineNo: 2, lineId: 'line-2', entryMethod: 'manual', barcode: '0099zZ', pieceCount: 1 },
        createdAt: '2026-12-19T10:02:00.000Z',
      },
      {
        id: 'ev-3',
        action: 'item.revoked',
        actor: 'operator1',
        channel: 'miniapp',
        detail: { lineNo: 3, reason: '重复扫码' },
        createdAt: '2026-12-19T09:56:00.000Z',
      },
      {
        id: 'ev-4',
        action: 'item.replaced',
        actor: 'operator1',
        channel: 'miniapp',
        detail: { lineNo: 1, barcode: 'OLD-01', reason: '换包原因' },
        createdAt: '2026-12-19T09:59:00.000Z',
      },
      {
        id: 'ev-5',
        action: 'list.saved',
        actor: 'operator2',
        channel: 'pda',
        detail: { operations: 2 },
        createdAt: '2026-12-19T10:05:00.000Z',
      },
    ],
    summary: {
      itemCount: 3,
      packages: 3,
      weightGrams: 75300,
      pendingReview: { itemCount: 1, packages: 1, weightGrams: 25300 },
    },
    confirmed: { matched: false, packages: null, weightGrams: null, lines: [] },
    context: {
      activeTrip: { id: 'trip-1', tripNo: 2, vehicleNo: '浙B·31268', status: 'loading' },
      latestSession: {
        id: 'sess-1',
        attemptNo: 1,
        status: 'open',
        tripId: 'trip-1',
        tripNo: 2,
        tripVehicleNo: '浙B·31268',
      },
    },
  };
}

function makeReviewView(selectedLineId) {
  const raw = makeRawWorkList();
  const order = {
    id: 'order-1',
    orderNo: 'CK1205-019',
    status: 'open',
    ownerName: '中新',
    warehouseName: '龙山库',
    customerName: '甲纺织厂',
    vehicleNo: '浙B·31268',
    plannedPackages: 27,
    plannedWeightGrams: 7354400,
    lines: raw.lines,
  };
  const view = presentReview(order, raw, selectedLineId || '', {
    customerName: '甲纺织厂',
    vehicleNo: '浙B·31268',
    ownerName: '中新',
    warehouseName: '龙山库',
    tripLabel: '第 2 趟',
  });
  return { raw, order, view };
}

test('S2 review-view：紧凑摘要/待核对优先/按原行折叠与筛选/原行计划与已记/有效/待核对/历史项', () => {
  const { raw, view } = makeReviewView();
  const rv = buildReviewView(view, raw, { filter: 'all', selectedLineId: 'line-3' });
  assert.ok(rv);
  assert.equal(rv.registeredDisplay, '3 件 / 0.0753 吨');
  assert.equal(rv.pendingSummary, '1 项 · 1 件 / 0.0253 吨');
  assert.equal(rv.planDisplay, '27 包 / 7.3544 吨');
  assert.equal(rv.actualDisplay, '待确认');
  assert.equal(rv.unconfirmedDisplay, '待确认');
  assert.equal(rv.estimateText, '暂无可验证估算');
  assert.equal(rv.validCountTotal, 2);
  assert.equal(rv.pendingCountTotal, 1);
  assert.equal(rv.historyCountTotal, 2);
  assert.equal(rv.hasPendingTotal, true);
  assert.equal(rv.totalLineCount, 3);
  assert.equal(rv.visibleLineCount, 3);
  assert.equal(rv.statusPillTone, 'neutral');

  // 筛选计数：全部 3 行、待核对 1 行、已有撤回/替换 2 行；待核对优先排在最前。
  assert.deepEqual(
    rv.filters.map((item) => ({ key: item.key, count: item.count, active: item.active })),
    [
      { key: 'all', count: 3, active: true },
      { key: 'pending', count: 1, active: false },
      { key: 'history', count: 2, active: false },
    ],
  );
  assert.deepEqual(rv.lines.map((line) => line.lineNo), [2, 1, 3]);

  const pendingLine = rv.lines[0];
  assert.equal(pendingLine.key, 'line:line-2');
  assert.equal(pendingLine.statusLabel, '待核对');
  assert.equal(pendingLine.statusTone, 'warning');
  assert.equal(pendingLine.expanded, true, '待核对行默认展开，优先呈现异常');
  assert.equal(pendingLine.planText, '计划 4 包 / 1.3860 吨');
  assert.equal(pendingLine.registeredText, '已记 0 包 / 0.0000 吨');
  assert.equal(pendingLine.lineMetaText, '按包/吨');
  assert.equal(pendingLine.validCount, 0);
  assert.equal(pendingLine.pendingCount, 1);
  assert.equal(pendingLine.historyCount, 0);
  const pendingItem = pendingLine.pendingItems[0];
  assert.equal(pendingItem.headline, '条码 0099zZ');
  assert.equal(pendingItem.headlineMono, true);
  assert.equal(pendingItem.quantityText, '1 包', '按包/吨行的条码项使用“包”，不硬编码为件');
  assert.equal(pendingItem.weightText, formatTonnesText(25300));
  assert.equal(pendingItem.statusLabel, '待核对');
  assert.equal(pendingItem.statusPillTone, 'warning');
  assert.deepEqual(pendingItem.reasonList, ['订单计划行或商品已变更，待核对']);
  assert.ok(pendingItem.metaText.includes('操作人 operator1'));
  assert.equal(pendingItem.replaceLabel, '换包 · 新条码');

  const line1 = rv.lines[1];
  assert.equal(line1.statusLabel, '已登记');
  assert.equal(line1.statusTone, 'success');
  assert.equal(line1.expanded, false);
  assert.equal(line1.planText, '计划 15 件 / 3.2000 吨');
  assert.equal(line1.registeredText, '已记 3 件 / 0.0753 吨');
  assert.equal(line1.lineMetaText, '按件重 · 合同 ZX-01');
  assert.equal(line1.validCount, 2);
  assert.equal(line1.pendingCount, 0);
  assert.equal(line1.historyCount, 1);
  const selectItem = line1.validItems[0];
  assert.equal(selectItem.headline, `批号 B1 · 等级 A · 件重 ${formatKg(25000)}`);
  assert.equal(selectItem.quantityText, '2 件');
  assert.equal(selectItem.weightText, formatTonnesText(50000));
  assert.equal(selectItem.replaceLabel, '换包 · 改选件重');
  assert.ok(selectItem.metaText.includes('操作人 operator1'));
  assert.ok(selectItem.metaText.includes('小程序'));
  assert.equal(selectItem.statusPillTone, 'success');
  const scanItem = line1.validItems[1];
  assert.equal(scanItem.headline, '条码 0012aB');
  assert.equal(scanItem.headlineMono, true);
  assert.equal(scanItem.quantityText, '1 件');
  assert.ok(scanItem.metaText.includes('操作人 operator2'));
  const replacedItem = line1.historyItems[0];
  assert.equal(replacedItem.statusLabel, '已被替换');
  assert.equal(replacedItem.statusPillTone, 'neutral');
  assert.equal(replacedItem.quantityText, '1 件');
  assert.ok(replacedItem.historyNotes.some((note) => note.includes('已换包为新记录：第 1 行 · 0012aB · 1 件')));
  assert.ok(replacedItem.historyNotes.some((note) => note.includes('原因：换包原因')));
  assert.ok(replacedItem.historyNotes.some((note) => note.includes('结束时间：')));

  const line3 = rv.lines[2];
  assert.equal(line3.isSelectedLine, true, '入参原行在折叠视图中被标记并默认展开');
  assert.equal(line3.expanded, true);
  assert.equal(line3.statusLabel, '尚未登记');
  assert.equal(line3.statusTone, 'neutral');
  assert.equal(line3.planText, '计划 8 件 / 2.7684 吨');
  assert.equal(line3.registeredText, '已记 0 件 / 0.0000 吨');
  assert.equal(line3.lineMetaText, '按件重');
  const revoked = line3.historyItems[0];
  assert.equal(revoked.statusLabel, '已撤回');
  assert.equal(revoked.quantityText, '1 件');
  assert.ok(revoked.historyNotes.some((note) => note.includes('原因：重复扫码')));
  assert.ok(revoked.historyNotes.some((note) => note.includes('结束时间：')));

  // 筛选：待核对只保留待核对行；已撤回/替换只保留含历史项的行。
  const onlyPending = buildReviewView(view, raw, { filter: 'pending' });
  assert.deepEqual(onlyPending.lines.map((line) => line.lineNo), [2]);
  assert.equal(onlyPending.visibleLineCount, 1);
  assert.equal(onlyPending.totalLineCount, 3);
  assert.equal(onlyPending.filters.find((item) => item.key === 'pending').active, true);
  const onlyHistory = buildReviewView(view, raw, { filter: 'history' });
  assert.deepEqual(onlyHistory.lines.map((line) => line.lineNo), [1, 3]);

  // 用户折叠/展开覆盖默认状态：待核对行可手动收起；历史行可手动展开。
  const overridden = buildReviewView(view, raw, {
    filter: 'all',
    expanded: { 'line:line-2': false, 'line:line-3': true },
    selectedLineId: 'line-3',
  });
  assert.equal(overridden.lines.find((line) => line.lineNo === 2).expanded, false);
  assert.equal(overridden.lines.find((line) => line.lineNo === 3).expanded, true);

  // 事件历史保留操作人/渠道/时间，文案为业务语且不含内部词。
  assert.equal(rv.eventsCount, 5);
  assert.equal(rv.eventsExpanded, false);
  const expandedEvents = buildReviewView(view, raw, { eventsExpanded: true });
  assert.equal(expandedEvents.eventsExpanded, true);
  const eventTexts = expandedEvents.events.map((event) => event.text);
  assert.equal(eventTexts[0], '第 1 次 · 第 2 趟 开始记录');
  assert.equal(eventTexts[1], '新增：第 2 行 · 手输 · 条码 0099zZ · 1 包');
  assert.equal(eventTexts[2], '撤回：第 3 行 · 原因：重复扫码');
  assert.equal(eventTexts[3], '换包：第 1 行 · 原条码 OLD-01 · 原因：换包原因');
  assert.equal(eventTexts[4], '保存数量调整（2 项）');
  assert.ok(expandedEvents.events[4].metaText.includes('操作人 operator2'));
  assert.ok(expandedEvents.events[4].metaText.includes('手持终端'));
  expandedEvents.events.forEach((event) => {
    assert.deepEqual(internalHits(`${event.actionLabel} ${event.text} ${event.metaText}`), []);
  });
  const allRendered = JSON.stringify(rv);
  assert.deepEqual(internalHits(allRendered), [], '复核只读视图生成的可见数据不得含内部词');
});

test('S2 review-view：无原始 work-list 时仍按 presentReview 分组，事件回退清理；业务语映射保留旧安全字段语义', () => {
  const { view } = makeReviewView();
  const rv = buildReviewView(view, null, { filter: 'all' });
  assert.ok(rv);
  assert.equal(rv.lines.length, 3);
  const line1 = rv.lines.find((line) => line.lineNo === 1);
  assert.equal(line1.validCount, 2);
  assert.equal(line1.historyCount, 1);
  assert.equal(line1.validItems[0].id, 'item-select');
  assert.equal(line1.validItems[0].headline, `批号 B1 · 等级 A · 件重 ${formatKg(25000)}`);
  assert.ok(rv.events.length > 0);
  rv.events.forEach((event) => {
    assert.deepEqual(internalHits(`${event.actionLabel} ${event.text} ${event.metaText}`), []);
  });

  const guardSamples = [
    '当前没有可用的活动趟作业身份，请重新读取并按当前现场确认后再操作',
    '当前没有可用的活动趟作业身份，请重新确认当前现场后再操作',
    '当前没有可用的活动趟作业身份，请先重新读取并按当前现场确认后再换包。',
    '原作业次已不是当前活动趟（旧作业次或旧趟），不能继续换包；请重新确认当前现场后再操作。',
    '换包目标不属于当前作业次，不能挂到当前趟；请关闭后重新选择。',
    '该作业项属于旧作业次或其他作业次，不能挂到当前趟换包；请刷新清单后重试。',
    '未找到要换包的有效作业项，请刷新清单后重试。',
  ];
  guardSamples.forEach((source) => {
    const shown = businessCopy(source);
    assert.ok(shown.length > 0);
    assert.deepEqual(internalHits(shown), [], `业务语仍含内部词：${shown}`);
  });
  assert.equal(
    businessCopy('该作业项属于旧作业次或其他作业次，不能挂到当前趟换包；请刷新清单后重试。'),
    '该记录属于旧趟或其他趟，不能挂到当前趟换包；请刷新本趟记录后重试。',
  );
  assert.equal(
    businessCopy('当前没有可用的活动趟作业身份，请重新读取并按当前现场确认后再操作'),
    '当前没有可用的活动趟，请重新读取并按当前现场确认后再操作',
  );
  const generic = businessCopy('原待确认请求的请求编号、正文、原文、幂等 UUID 由服务端写入，作业清单与作业项在作业次内。');
  assert.deepEqual(internalHits(generic), []);
  assert.equal(businessCopy(''), '');
  assert.equal(businessCopy(null), '');
});

test('S2-FS-03 复核错误派生：完整/部分/仅被删词/未知码/空消息均有非空可读业务提示，原始数据层兼容', () => {
  // 完整匹配：旧安全提示走既有业务对照，保持原语义。
  const complete = '该作业项属于旧作业次或其他作业次，不能挂到当前趟换包；请刷新清单后重试。';
  assert.equal(
    errorDisplayText(complete, ERROR_FALLBACK.action),
    '该记录属于旧趟或其他趟，不能挂到当前趟换包；请刷新本趟记录后重试。',
  );
  // 含 ASCII 标识（UUID）的错误文本：按 S2-FS-R3 新规则不再清理后直接展示，整句回落场景固定业务提示。
  const partialRaw = '原待确认请求的请求编号、正文、原文、幂等 UUID 由服务端写入，请稍后重试';
  const partial = errorDisplayText(partialRaw, ERROR_FALLBACK.action);
  assert.equal(partial, ERROR_FALLBACK.action, '含 ASCII 字母的原文一律回落对应场景固定业务提示');
  assert.deepEqual(internalHits(partial), []);
  for (const rawWord of ['原待确认请求', '请求编号', '正文', '原文', '幂等', 'UUID', '服务端', '写入']) {
    assert.equal(partial.includes(rawWord), false, `界面派生仍含内部词 ${rawWord}：${partial}`);
  }
  assert.equal(/[A-Za-z]/.test(partial), false, '可见输出不得含 ASCII 字母/内部码');
  // 无 ASCII 的纯业务中文：仍走旧业务语清理并保留可读业务含义。
  const chineseOnlyPartial = '幂等校验失败，请重新读取';
  assert.equal(
    errorDisplayText(chineseOnlyPartial, ERROR_FALLBACK.action),
    '校验失败，请重新读取',
    '纯业务中文（无 ASCII）清理内部用词后保留业务含义',
  );
  // 仅被删词：businessCopy 会是空串（旧测试兼容），errorDisplayText 必须给固定可操作提示。
  assert.equal(businessCopy('幂等'), '');
  assert.equal(errorDisplayText('幂等', ERROR_FALLBACK.action), ERROR_FALLBACK.action);
  assert.equal(errorDisplayText('幂等  幂等 ', ERROR_FALLBACK.load), ERROR_FALLBACK.load);
  assert.equal(errorDisplayText('幂等'), ERROR_FALLBACK.action, '缺省兜底也非空');
  // 空白/空消息/非字符串：纯函数仍返回非空业务提示；页面层空 error 才不显示错误态。
  for (const empty of ['', '   ', null, undefined, 0]) {
    assert.equal(errorDisplayText(empty, ERROR_FALLBACK.action), ERROR_FALLBACK.action);
  }
  // 未知错误码：直接原始码或错误对象的未知码都不回显编码/实现术语。
  const unknownDirect = errorDisplayText('SOME_UNKNOWN_ERROR_CODE', ERROR_FALLBACK.load);
  assert.equal(unknownDirect, ERROR_FALLBACK.load);
  assert.equal(unknownDirect.includes('SOME_UNKNOWN_ERROR_CODE'), false);
  const unknownObject = createAppError('SOME_UNKNOWN_ERROR_CODE', '');
  const unknownShown = errorDisplayText(appErrorText(unknownObject), ERROR_FALLBACK.load);
  assert.equal(unknownShown, '操作未完成，请稍后重试');
  assert.equal(unknownShown.includes('SOME_UNKNOWN_ERROR_CODE'), false);
  assert.deepEqual(internalHits(unknownShown), []);
  // 固定兜底：全部可读、可操作、不含内部词。
  Object.values(ERROR_FALLBACK).forEach((copy) => {
    assert.ok(copy.length >= 8);
    assert.deepEqual(internalHits(copy), []);
    assert.match(copy, /[\u4e00-\u9fff]/);
  });
  assert.equal(ERROR_FALLBACK.load, '加载失败，请稍后重试');
  assert.equal(ERROR_FALLBACK.action, '操作未完成，请核对当前现场后再试');
  // 自定义 fallback 也会清理内部词；清理为空回落默认固定提示。
  assert.equal(errorDisplayText('幂等', '服务端写入失败'), '系统登记失败');
  assert.equal(errorDisplayText('幂等', '幂等'), ERROR_FALLBACK.action);
});

test('S2-FS-R3 复核错误展示：任何含 ASCII 字母/机器码/技术片段的文案一律固定 fallback，纯业务中文保留，businessCopy 旧语义不变', () => {
  const fallbacks = [
    ERROR_FALLBACK.load,
    ERROR_FALLBACK.action,
    ERROR_FALLBACK.context,
    ERROR_FALLBACK.replace,
    ERROR_FALLBACK.recovery,
  ];
  const assertSafe = (value, label) => {
    assert.equal(typeof value, 'string', `${label}: 必须是字符串`);
    assert.ok(value.length > 0, `${label}: 可见输出不得为空`);
    assert.match(value, /[\u4e00-\u9fff]/, `${label}: 必须可读中文`);
    assert.equal(/[A-Za-z]/.test(value), false, `${label}: 不得含 ASCII 字母/内部码：${value}`);
    assert.equal(/[\\\r\n\t]/.test(value), false, `${label}: 不得含反斜线/换行/制表符：${JSON.stringify(value)}`);
    assert.equal(/[<>]/.test(value), false, `${label}: 不得含 HTML 尖括号：${value}`);
    assert.deepEqual(internalHits(value), [], `${label}: 不得含内部词：${value}`);
  };
  // 纯函数白名单：汉字 + 数字 + 中文标点/全角括号（及空格）；其余（尤其任意 ASCII 字母）一律拒绝。
  assert.equal(readableBusinessText('  纯业务中文，请重试（500）  '), '纯业务中文，请重试（500）');
  assert.equal(readableBusinessText('第 2 次读取失败，请重试'), '第 2 次读取失败，请重试');
  assert.equal(readableBusinessText('抱歉，暂时无法读取，请稍后重试'), '抱歉，暂时无法读取，请稍后重试');
  assert.equal(readableBusinessText('ERR_S2FS_UNKNOWN'), '');
  assert.equal(readableBusinessText('加载失败（ERR_S2FS_UNKNOWN），请重试'), '');
  assert.equal(readableBusinessText('本趟记录已变化（WORK_LIST_CONFLICT），请刷新'), '');
  assert.equal(readableBusinessText('<b>加载失败</b>'), '');
  assert.equal(readableBusinessText('加载失败\\请重试'), '');
  assert.equal(readableBusinessText('加载失败\n请重试'), '');
  // 中文夹码：每类场景都回落各自固定业务提示，不残留内部码/机器标识。
  const mixed = [
    ['加载失败（ERR_S2FS_UNKNOWN），请重试', ERROR_FALLBACK.load],
    ['本趟记录已变化（WORK_LIST_CONFLICT），请刷新', ERROR_FALLBACK.replace],
    ['本趟记录已变化（WORK_LIST_CONFLICT），请刷新', ERROR_FALLBACK.action],
    ['原趟已变化（WORK_TRIP_CHANGED），请重新确认', ERROR_FALLBACK.context],
    ['操作未完成（ERR_S2FS_UNKNOWN），请重试', ERROR_FALLBACK.action],
    ['加载失败（ERR_S2FS_UNKNOWN），请重试', ERROR_FALLBACK.recovery],
    ['请求失败（HTTP_ERROR），请稍后重试', ERROR_FALLBACK.load],
    ['登录状态失效（UNAUTHORIZED），请重新登录', ERROR_FALLBACK.action],
    ['提交冲突（IDEMPOTENCY_CONFLICT），请刷新', ERROR_FALLBACK.replace],
    ['数据已变化（P2025），请刷新', ERROR_FALLBACK.context],
    ['数据库连接失败（ECONNREFUSED），请稍后重试', ERROR_FALLBACK.action],
    ['保存失败（ER_DUP_ENTRY），请重试', ERROR_FALLBACK.replace],
  ];
  for (const [raw, fallback] of mixed) {
    const shown = errorDisplayText(raw, fallback);
    assert.equal(shown, fallback, `含 ASCII 字母的混合错误必须固定 fallback：${raw}`);
    assertSafe(shown, raw);
    assert.equal(readableBusinessText(raw), '', `readableBusinessText 必须拒绝混合错误码：${raw}`);
  }
  // 纯码 / 常见 API code / DB/SQL 标识 / HTML / 栈 / 换行 / 反斜线 / 控制符 / ASCII 标点：所有场景均固定 fallback。
  const hostile = [
    'ERR_S2FS_UNKNOWN',
    'WORK_LIST_CONFLICT',
    'WORK_TRIP_CHANGED',
    'INTERNAL_ERROR',
    'HTTP_ERROR',
    'UNAUTHORIZED',
    'FORBIDDEN',
    'P2025',
    'ECONNREFUSED',
    'SQLITE_CONSTRAINT',
    "ER_DUP_ENTRY: Duplicate entry 'B1' for key 'PRIMARY'",
    "Unknown column 'review_status' in 'field list'",
    'SELECT * FROM work_items WHERE session_id = 1',
    'INSERT INTO work_events (id) VALUES (1)',
    'SQLSTATE[23000]: Integrity constraint violation',
    '<html><body>加载失败</body></html>',
    '<div class="error">加载失败</div>',
    '加载失败<script>alert(1)</script>',
    'TypeError: Cannot read properties of undefined\n    at load (pages/review/index.js:10:2)',
    'Error: boom\\n    at C:\\app\\review.js:1:1',
    '加载失败\n请重试',
    '加载失败\r\n请重试',
    '加载失败\\请重试',
    '加载失败\t请重试',
    '加载失败(请重试)',
    '加载失败: 请重试',
    '加载失败,请重试',
    '加载失败{status}',
    '加载失败&nbsp;请重试',
    '加载失败；请重试 & 重试',
  ];
  for (const raw of hostile) {
    for (const fallback of fallbacks) {
      const shown = errorDisplayText(raw, fallback);
      assert.equal(shown, fallback, `技术/机器串必须使用固定 fallback：${JSON.stringify(raw)}`);
      assertSafe(shown, JSON.stringify(raw));
    }
    assert.equal(readableBusinessText(raw), '', `readableBusinessText 必须拒绝技术串：${JSON.stringify(raw)}`);
  }
  // 仅被删词：businessCopy 为空 → 固定 fallback（不因含汉字而放行）。
  for (const raw of ['幂等', '  幂等  幂等  ', '幂等幂等']) {
    for (const fallback of fallbacks) {
      const shown = errorDisplayText(raw, fallback);
      assert.equal(shown, fallback, `仅被删词必须回落：${JSON.stringify(raw)}`);
      assertSafe(shown, raw);
    }
  }
  // 正常业务中文（含数字/中文标点/全角括号/普通空格）保持原样，不误伤。
  const preserved = [
    '无法解除上一笔，已保留',
    '当前没有可用的活动趟，请重新确认当前现场后再操作',
    '已核对确认原趟已变化、上一笔未生效（请重试）',
    '加载失败（500），请稍后重试',
    '第 2 次读取失败，请重试',
    '已核对：上一笔未生效（1 项）',
    '原趟已变化，请核对当前现场后重新确认',
  ];
  for (const raw of preserved) {
    for (const fallback of fallbacks) {
      const shown = errorDisplayText(raw, fallback);
      assert.equal(shown, raw, `正常业务中文应保持：${raw}`);
      assertSafe(shown, raw);
    }
  }
  // 空消息/空白/非字符串：纯函数仍返回非空固定业务提示。
  for (const empty of ['', '   ', '\n', '\t', null, undefined, 0, {}]) {
    for (const fallback of fallbacks) {
      const shown = errorDisplayText(empty, fallback);
      assert.equal(shown, fallback, `空/非字符串消息必须回落：${JSON.stringify(empty)}`);
      assertSafe(shown, JSON.stringify(empty));
    }
  }
  // 自定义 fallback 同样受安全过滤；纯中文 fallback 仍做旧业务语清理。
  assert.equal(errorDisplayText('幂等', '请重试 ERR_X'), ERROR_FALLBACK.action);
  assert.equal(errorDisplayText('幂等', '<b>服务异常</b>'), ERROR_FALLBACK.action);
  assert.equal(errorDisplayText('幂等', '加载失败\n请重试'), ERROR_FALLBACK.action);
  assert.equal(errorDisplayText('幂等', '服务端写入失败'), '系统登记失败');
  assert.equal(errorDisplayText('幂等', '幂等'), ERROR_FALLBACK.action);
  // businessCopy 旧语义/数据层原文保持：仍做旧业务语替换（含 UUID 等），展示层准入由其后的安全校验负责。
  assert.equal(businessCopy('幂等 UUID 原文 服务端写入'), '编号 内容 系统登记');
  assert.equal(businessCopy('作业清单'), '本趟记录');
  assert.equal(businessCopy('加载失败（ERR_S2FS_UNKNOWN），请重试'), '加载失败（ERR_S2FS_UNKNOWN），请重试');
});

test('S2 复核 WXML/资源：紧凑单头/摘要/原行折叠/筛选与既有动作入口保留；无旧回传/未装/计划变更/内部词', () => {
  const wxml = read('pages/review/index.wxml');
  const wxss = read('pages/review/index.wxss');
  const json = JSON.parse(read('pages/review/index.json'));
  const js = read('pages/review/index.js');

  assert.equal(json.navigationBarTitleText, '本趟复核');
  assert.ok(wxml.includes('class="card rv-head"'));
  assert.ok(wxml.includes('class="card rv-summary"'));
  assert.ok(wxml.includes('class="rv-filters"'));
  assert.ok(wxml.includes('bindtap="toggleLine"'));
  assert.ok(wxml.includes('bindtap="selectFilter"'));
  assert.ok(wxml.includes('bindtap="toggleEvents"'));
  assert.ok(wxml.includes('bindtap="openLineRecord"'));
  assert.ok(wxml.includes('data-line-id="{{item.lineId}}"'));
  assert.ok(wxml.includes('{{item.lineChip}}'));
  assert.ok(wxml.includes('{{item.productLabel}}'));
  assert.ok(wxml.includes('{{item.planText}}'));
  assert.ok(wxml.includes('{{item.registeredText}}'));
  assert.ok(wxml.includes('{{item.statusLabel}}'));
  assert.ok(wxml.includes('有效 {{item.validCount}}'));
  assert.ok(wxml.includes('待核对 {{item.pendingCount}}'));
  assert.ok(wxml.includes('历史 {{item.historyCount}}'));
  assert.ok(wxml.includes('{{it.headline}}'));
  assert.ok(wxml.includes('{{it.quantityText}}'));
  assert.ok(wxml.includes('{{it.weightText}}'));
  assert.ok(wxml.includes('{{it.metaText}}'));
  assert.ok(wxml.includes('{{it.replaceLabel}}'));
  assert.ok(wxml.includes('bind:click="revokeItem"'));
  assert.ok(wxml.includes('bind:click="openReplace"'));
  assert.ok(wxml.includes('bind:click="releasePending"'));
  assert.ok(wxml.includes('bind:click="verifyPending"'));
  assert.ok(wxml.includes('bind:click="retryPending"'));
  assert.ok(wxml.includes('bind:click="dismissPending"'));
  assert.ok(wxml.includes('bind:click="reopenPending"'));
  assert.ok(wxml.includes('bind:click="reconfirmContext"'));
  assert.ok(wxml.includes('bind:click="submitReplace"'));
  assert.ok(wxml.includes('replaceDialog.show'));
  // 状态：加载/空/错/待确认/恢复/原趟变化仍在模板中。
  ['loading && !rv', 'errorText && !rv', '!rv', 'pendingNotice && !pendingNotice.otherAccount', 'pendingHidden && pendingCanRecover', 'contextChangedText', 'recoveryResult', 'actionErrorText', 'errorText', 'refreshing'].forEach((needle) => {
    assert.ok(wxml.includes(needle), `复核模板缺少状态：${needle}`);
  });
  // S2-FS-03：错误/提示区只绑定派生业务字段，不得回退原始 error/actionError/contextChanged/replaceDialog.error。
  for (const rawFallback of [
    'errorText || error',
    'actionErrorText || actionError',
    'contextChangedText || contextChanged',
    'replaceDialog.errorText || replaceDialog.error',
  ]) {
    assert.equal(wxml.includes(rawFallback), false, `复核模板不得绑定原始字符串兜底：${rawFallback}`);
  }
  for (const rawBinding of [
    '{{error}}',
    '{{actionError}}',
    '{{contextChanged}}',
    '{{replaceDialog.error}}',
    'wx:if="{{error}}"',
    'wx:if="{{actionError}}"',
    'wx:if="{{contextChanged}}"',
  ]) {
    assert.equal(wxml.includes(rawBinding), false, `复核模板不得直接绑定原始错误字段：${rawBinding}`);
  }
  assert.ok(wxml.includes('wx:if="{{errorText}}"'));
  assert.ok(wxml.includes('wx:if="{{actionErrorText}}"'));
  assert.ok(wxml.includes('wx:if="{{contextChangedText}}"'));
  assert.ok(wxml.includes('wx:if="{{replaceDialog.errorText}}"'));
  assert.ok(wxml.includes('<view class="error-box">{{errorText}}</view>'));
  assert.ok(wxml.includes('<view>{{contextChangedText}}</view>'));
  assert.ok(wxml.includes('<view>{{actionErrorText}}</view>'));
  assert.ok(wxml.includes('{{replaceDialog.errorText}}</view>'));
  // 数据层原文仍由页面 JS 保留；展示字段只在 applyPatch / updateReplaceDialog 里派生。
  assert.ok(js.includes("const { buildReviewView, errorDisplayText, ERROR_FALLBACK } = require('../../utils/review-view');"));
  assert.ok(js.includes("next.errorText = next.error ? errorDisplayText(next.error, ERROR_FALLBACK.load) : '';"));
  assert.ok(js.includes('next.actionErrorText = next.actionError'));
  assert.ok(js.includes('ERROR_FALLBACK.action'));
  assert.ok(js.includes('ERROR_FALLBACK.context'));
  assert.ok(js.includes('ERROR_FALLBACK.replace'));
  assert.equal(js.includes('businessCopy('), false, '页面不再用会得到空串的 businessCopy 直接派生错误展示');
  for (const handler of ['verifyPending', 'retryPending', 'dismissPending', 'reopenPending', 'releasePending', 'reconfirmContext', 'revokeItem', 'openReplace', 'openLineRecord', 'toggleLine', 'selectFilter', 'toggleEvents', 'submitReplace', 'closeReplace', 'replaceBarcodeChanged', 'replaceReasonChanged', 'retry']) {
    assert.ok(read('pages/review/index.js').includes(handler), `复核 JS 缺少处理函数 ${handler}`);
  }
  assert.ok(js.includes("require('../../utils/review-view')"));
  assert.ok(js.includes('buildReviewView('));
  assert.ok(js.includes('sourceNavigationQuery(frozen)'));

  // 不恢复旧流程/旧长篇实现说明。
  for (const banned of ['完成并回传', '并回传', '回传回执', '回执', '本趟未装', '未装', '计划变更', 'newAttempt', '结束作业', '不提供提交', '只读展示共享作业清单', '不落库', '原趟同原行同版本', '新作业次参数']) {
    assert.equal(wxml.includes(banned), false, `复核模板不得出现旧流程/实现语：${banned}`);
  }
  assert.equal(/(^|[^已])提交/.test(wxml), false, '复核模板不再出现旧“提交”话术');
  for (const word of [...FORBIDDEN_INTERNAL, 'P12-4', '模拟器', '验收', '开发批次', '排期', '库表']) {
    assert.equal(wxml.includes(word), false, `复核模板不应出现内部词：${word}`);
    assert.equal(wxss.includes(word), false, `复核样式不应出现内部词：${word}`);
  }
  // 只引用主题 token，不写裸色值。
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(wxss), false, '复核样式不得硬编码色值');
  assert.ok(wxss.includes('var(--color-'));
  assert.ok(wxss.includes('var(--touch-target)'));
  assert.ok(wxss.includes('@media (max-width: 340px)'));
});

test('S2 F-02 复核摘要 KPI：数值+单位拆为 nowrap 片段，只在「·」「/」边界换行；320 收紧、390 保持', () => {
  const wxml = read('pages/review/index.wxml');
  const wxss = read('pages/review/index.wxss');

  // 数据层字段未改：视图对象仍保留原摘要字段（旧断言/兼容使用），模板改用 presentReview 已提供的分段字段。
  const { raw, view } = makeReviewView();
  const rv = buildReviewView(view, raw, {});
  assert.equal(view.summary.pendingCountText, '1 项');
  assert.equal(view.summary.pendingPackagesText, '1 件');
  assert.equal(view.summary.pendingWeightText, '0.0253 吨');
  assert.equal(view.metrics.plan.packagesText, '27 包');
  assert.equal(view.metrics.plan.weightText, '7.3544 吨');
  assert.equal(rv.planDisplay, '27 包 / 7.3544 吨');
  assert.equal(rv.pendingSummary, '1 项 · 1 件 / 0.0253 吨');
  assert.equal(rv.actualDisplay, '待确认');
  assert.equal(rv.unconfirmedDisplay, '待确认');

  // 待核对：三项分别成 nowrap token，分隔符「·」「/」附着在前一 token 尾部，不再整串 break-all。
  assert.ok(wxml.includes('<text class="rv-stat-token">{{view.summary.pendingCountText}} ·</text>'));
  assert.ok(wxml.includes('<text class="rv-stat-token">{{view.summary.pendingPackagesText}} /</text>'));
  assert.ok(wxml.includes('<text class="rv-stat-token">{{view.summary.pendingWeightText}}</text>'));
  assert.equal(wxml.includes('{{rv.pendingSummary}}'), false, '摘要模板不再整串渲染待核对值');

  // 计划量 / Web 确认实发 / 尚未确认量：可用时 packagesText 与 weightText 各自 nowrap；不可用时单段“待确认”。
  ['plan', 'actual', 'unconfirmed'].forEach((key) => {
    assert.ok(wxml.includes(`wx:if="{{view.metrics.${key}.available}}"`), `${key} 必须在 available 时渲染分段`);
    assert.ok(wxml.includes(`<text class="rv-stat-token">{{view.metrics.${key}.packagesText}} /</text>`));
    assert.ok(wxml.includes(`<text class="rv-stat-token">{{view.metrics.${key}.weightText}}</text>`));
    assert.ok(wxml.includes(`<text wx:else class="rv-stat-token">{{view.metrics.${key}.displayText}}</text>`));
  });
  ['planDisplay', 'actualDisplay', 'unconfirmedDisplay'].forEach((field) => {
    assert.equal(wxml.includes(`{{rv.${field}}}`), false, `摘要模板不再整串渲染 ${field}`);
  });

  // 样式：值容器改为可换行 flex + 片段 nowrap；禁止任何 break-all 拆数字/单位。
  const valueBlock = /\.rv-stat-value\s*\{([^}]*)\}/.exec(wxss);
  assert.ok(valueBlock, '缺少 .rv-stat-value 样式块');
  assert.ok(valueBlock[1].includes('display: flex'));
  assert.ok(valueBlock[1].includes('flex-wrap: wrap'));
  assert.ok(valueBlock[1].includes('column-gap'));
  assert.equal(/word-break:\s*break-all/.test(valueBlock[1]), false, '.rv-stat-value 不得使用 break-all');
  const tokenBlock = /\.rv-stat-token\s*\{([^}]*)\}/.exec(wxss);
  assert.ok(tokenBlock, '缺少 .rv-stat-token 样式块');
  assert.ok(tokenBlock[1].includes('white-space: nowrap'));
  assert.ok(tokenBlock[1].includes('word-break: normal'));
  assert.ok(tokenBlock[1].includes('overflow-wrap: normal'));

  // 390 基础字号保持 14px；≤350px 才收紧字号/间距（320 生效），不改数据与安全逻辑。
  assert.ok(valueBlock[1].includes('font-size: 14px'));
  const narrow = /@media \(max-width: 350px\)\s*\{([\s\S]*?)\n\}/.exec(wxss);
  assert.ok(narrow, '缺少 ≤350px 的摘要收紧样式');
  assert.ok(narrow[1].includes('.rv-stat'));
  assert.ok(narrow[1].includes('.rv-stat-value'));
  assert.ok(narrow[1].includes('font-size: 13px'));
  assert.ok(narrow[1].includes('column-gap: 2px'));
});

test('S2 登录 WXML/资源：清内部文案，保留微信/首次绑定/退出/开发兼容流程门禁与加载错误禁用态', () => {
  const wxml = read('pages/login/index.wxml');
  const wxss = read('pages/login/index.wxss');
  const json = JSON.parse(read('pages/login/index.json'));
  const js = read('pages/login/index.js');
  assert.equal(json.navigationBarTitleText, '登录');

  // 清内部批次/模拟器/验收/调试/服务端/库表等用户可见词。
  for (const word of ['P12-4', '模拟器', '验收', '开发批次', '排期', '服务端', '库表', '调试', 'touristappid', ...FORBIDDEN_INTERNAL]) {
    assert.equal(wxml.includes(word), false, `登录模板不应出现内部词：${word}`);
    assert.equal(wxss.includes(word), false, `登录样式不应出现内部词：${word}`);
    assert.equal(js.includes(word), false, `登录脚本不应出现内部词：${word}`);
  }

  // 四相位 + 开发门禁结构保持（旧 R4 结构门禁继续在 r4-runtime-env.test.cjs 覆盖）。
  ['phase === \'loading\'', 'phase === \'loggedOut\'', 'phase === \'error\'', 'phase === \'bind\'', 'devAvailable && showDev'].forEach((needle) => {
    assert.ok(wxml.includes(needle), `登录模板缺少状态：${needle}`);
  });
  assert.ok(wxml.includes('正在登录'));
  assert.ok(wxml.includes('van-loading'));
  assert.ok(wxml.includes('已退出登录'));
  assert.ok(wxml.includes('微信登录暂不可用'));
  assert.ok(wxml.includes('首次绑定账号'));
  assert.ok(wxml.includes('绑定并登录'));
  assert.ok(wxml.includes('重试微信登录'));
  assert.ok(wxml.includes('loading="{{bindLoading}}"'));
  assert.ok(wxml.includes('disabled="{{bindLoading}}"'));
  assert.ok(wxml.includes('loading="{{devLoading}}"'));
  assert.ok(wxml.includes('disabled="{{devLoading}}"'));
  assert.ok(wxml.includes('<view wx:if="{{devAvailable && showDev}}" class="card dev-card">'));
  assert.ok(wxml.includes('<view wx:if="{{devAvailable}}" class="dev-toggle">'));
  assert.ok(wxml.includes('<view wx:if="{{devAvailable}}" class="notice">'));
  assert.ok(wxml.includes('<view wx:else class="notice">正式环境请使用微信登录'));

  // 开发相关提示只能出现在 devAvailable/showDev 门禁区域，页面头部与正式错误/绑定态零开发文案。
  const devStart = wxml.indexOf('wx:if="{{devAvailable && showDev}}"');
  const toggleStart = wxml.indexOf('<view wx:if="{{devAvailable}}" class="dev-toggle">');
  const noticeStart = wxml.indexOf('<view wx:if="{{devAvailable}}" class="notice">');
  assert.ok(devStart > 0 && toggleStart > devStart && noticeStart > toggleStart);
  const devWord = /本地开发|兼容登录|开发验证|开发账号|开发密码|开发登录|调试/g;
  assert.equal(/本地开发|兼容登录|开发验证|开发账号|开发密码|开发登录|调试/.test(wxml.slice(0, devStart)), false, '门禁前不得出现开发/兼容登录文案');
  const allowedEnd = wxml.indexOf('</view>', wxml.indexOf('</view>', noticeStart) + 7) + 7;
  let match;
  let count = 0;
  while ((match = devWord.exec(wxml))) {
    count += 1;
    assert.ok(match.index >= devStart && match.index < allowedEnd, `开发文案不在门禁区：${wxml.slice(match.index - 20, match.index + 20)}`);
  }
  assert.ok(count > 0, '开发兼容登录卡片仍在显式门禁内保留');

  // 登录页 JS 保持开发兼容门禁与真实流程（未改用模拟登录替代）。
  assert.ok(js.includes('Boolean(devAvailable && options && options.reason'));
  assert.ok(js.includes('if (!devAccess.isDevAvailable())'));
  assert.ok(js.includes('auth.loginWithWechat()'));
  assert.ok(js.includes('auth.bindWithWechat('));
  assert.ok(js.includes('auth.compatLogin('));
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(wxss), false, '登录样式不得硬编码色值');
  assert.ok(wxss.includes('var(--color-'));
  assert.ok(wxss.includes('var(--touch-target)'));
  assert.ok(wxss.includes('@media (max-height: 620px)'));
});

function instantiate(pagePath) {
  let captured = null;
  global.Page = (configPage) => {
    captured = configPage;
  };
  const full = path.join(ROOT, pagePath + '.js');
  delete require.cache[require.resolve(full)];
  require(full);
  assert.ok(captured, `${pagePath} 未调用 Page()`);
  const page = Object.assign({}, captured);
  page.data = JSON.parse(JSON.stringify(captured.data || {}));
  page.setData = function setData(patch) {
    Object.assign(this.data, patch);
  };
  return page;
}

async function microFlush(rounds = 30) {
  for (let i = 0; i < rounds; i += 1) await Promise.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
}

/** 用户可见复核提示：非空、可读中文、无 ASCII 字母/内部码、无反斜线/换行/HTML 尖括号、无内部词。 */
function assertSafeBusiness(value, label) {
  const text = String(value == null ? '' : value);
  assert.ok(text.length > 0, `${label}: 可见输出不得为空`);
  assert.match(text, /[\u4e00-\u9fff]/, `${label}: 必须包含可读中文`);
  assert.equal(/[A-Za-z]/.test(text), false, `${label}: 不得含 ASCII 字母/内部码：${text}`);
  assert.equal(/[\\\r\n\t]/.test(text), false, `${label}: 不得含反斜线/换行/制表符：${JSON.stringify(text)}`);
  assert.equal(/[<>]/.test(text), false, `${label}: 不得含 HTML 尖括号：${text}`);
  assert.deepEqual(internalHits(text), [], `${label}: 不得含内部词：${text}`);
}

/** 复核页所有可能进入可见区域的派生错误/恢复文案。 */
function visibleDerivedTexts(page) {
  const data = page.data || {};
  const list = [
    ['errorText', data.errorText],
    ['actionErrorText', data.actionErrorText],
    ['contextChangedText', data.contextChangedText],
    ['replaceDialog.errorText', data.replaceDialog && data.replaceDialog.errorText],
  ];
  if (data.recoveryResult) {
    list.push(['recoveryResult.title', data.recoveryResult.title]);
    list.push(['recoveryResult.message', data.recoveryResult.message]);
  }
  return list;
}

/** 真实 onLoad：两个读取接口都按 mock 500 返回指定内部码/消息，捕获页面派生字段与 toast。 */
function openReviewWithLoadFailure(code, message, statusCode = 500) {
  const server = createServer({ reviewMode: true });
  const env = installWx({
    storage: {
      [STORAGE_KEYS.token]: 'tok',
      [STORAGE_KEYS.sessionMeta]: { username: 'operator1', role: 'operator' },
    },
    envVersion: 'develop',
    onRequest: (opts) => {
      if (opts.url.includes('/work-sessions/s1') || /\/outbound\/order-1(\?|$)/.test(opts.url)) {
        opts.success({ statusCode, data: { code, message } });
        return { abort() {} };
      }
      return server.handleRequest(opts);
    },
  });
  for (const name of ['navigateTo', 'redirectTo', 'navigateBack', 'showLoading', 'hideLoading', 'stopPullDownRefresh', 'switchTab']) {
    env.wx[name] = (opts) => env.calls.push({ kind: name, opts });
  }
  const page = instantiate('pages/review/index');
  page.onLoad({ orderId: 'order-1', sessionId: 's1', lineId: 'line-1' });
  return { env, page, server };
}

test('S2 登录页：release 不暴露开发兼容入口且错误文案无内部词；develop 仅显式开启才受控显示；退出后不自动微信登录', async () => {
  const forbiddenLogin = ['P12-4', '模拟器', '验收', '开发批次', '排期', '服务端', '本地开发', '兼容登录'];

  // release + 显式开关 true + reason=dev：仍不显示、不可用、直接调用也拒绝。
  let env = installWx({
    envVersion: 'release',
    storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true },
    codes: ['code-1'],
    onRequest: (opts) => {
      opts.fail({ errMsg: 'request:fail' });
      return { abort() {} };
    },
  });
  let page = instantiate('pages/login/index');
  page.onLoad({ reason: 'dev' });
  await microFlush();
  assert.equal(page.data.devAvailable, false);
  assert.equal(page.data.showDev, false);
  assert.equal(page.data.phase, 'error');
  assert.equal(forbiddenLogin.some((word) => String(page.data.error || '').includes(word)), false, `release 错误含开发文案：${page.data.error}`);
  page.setData({ devUsername: 'operator1', devPassword: 'SecretPass123456' });
  await page.submitDevLogin();
  assert.equal(requests(env.calls).some((call) => /\/auth\/login$/.test(call.opts.url)), false, 'release 直接提交开发登录也不得发出 /auth/login');
  assert.equal(forbiddenLogin.some((word) => String(page.data.error || '').includes(word)), false);

  // develop + 显式开启 + reason=logout：显示开发入口但不自动 wx.login；toggle 后显示；仍无网络请求。
  env = installWx({ envVersion: 'develop', storage: { [devAccess.DEV_ACCESS_STORAGE_KEY]: true } });
  page = instantiate('pages/login/index');
  page.onLoad({ reason: 'logout' });
  assert.equal(page.data.phase, 'loggedOut');
  assert.equal(page.data.devAvailable, true);
  assert.equal(page.data.showDev, false);
  assert.equal(requests(env.calls).length, 0, '主动退出后不得自动 wx.login');
  page.toggleDev();
  assert.equal(page.data.showDev, true);
  assert.equal(requests(env.calls).length, 0);

  // develop 未显式开启：不显示、toggle 无效。
  env = installWx({ envVersion: 'develop', storage: {} });
  page = instantiate('pages/login/index');
  page.onLoad({ reason: 'logout' });
  assert.equal(page.data.devAvailable, false);
  assert.equal(page.data.showDev, false);
  page.toggleDev();
  assert.equal(page.data.showDev, false);
  assert.equal(requests(env.calls).length, 0);
});

test('S2 复核页：加载后生成紧凑 rv；折叠/筛选/事件/本行记录入口只读不写；安全数据仍由原 view 驱动', async () => {
  const server = createServer({ reviewMode: true });
  const { env, page } = setupPage('pages/review/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  assert.equal(page.data.error, '');
  assert.ok(page.data.rv);
  assert.equal(page.data.rv.lines.length, 1);
  const line = page.data.rv.lines[0];
  assert.equal(line.lineChip, '第 1 行');
  assert.equal(line.isSelectedLine, true);
  assert.equal(line.expanded, true);
  assert.equal(line.statusLabel, '已登记');
  assert.equal(line.validCount, 1);
  assert.equal(line.validItems[0].id, 'item-old');
  assert.ok(line.planText.startsWith('计划 '));
  assert.ok(line.registeredText.startsWith('已记 '));
  assert.ok(line.productLabel.includes('腈纶短纤'));
  // 原视图保留，撤回/换包继续从 data.view.validItems 查找并沿用既有安全校验。
  assert.equal(page.data.view.validItems.length, 1);
  assert.equal(page.data.view.validItems[0].id, 'item-old');
  assert.equal(server.state.writes.length, 0);

  // 折叠/展开。
  page.toggleLine({ currentTarget: { dataset: { key: line.key } } });
  assert.equal(page.data.rv.lines[0].expanded, false);
  page.toggleLine({ currentTarget: { dataset: { key: line.key } } });
  assert.equal(page.data.rv.lines[0].expanded, true);

  // 筛选：待核对无行时显示空；已撤回/替换无行时显示空；切回全部恢复。
  page.selectFilter({ currentTarget: { dataset: { key: 'pending' } } });
  assert.equal(page.data.rv.filter, 'pending');
  assert.equal(page.data.rv.lines.length, 0);
  assert.equal(page.data.rv.filters.find((item) => item.key === 'pending').count, 0);
  page.selectFilter({ currentTarget: { dataset: { key: 'history' } } });
  assert.equal(page.data.rv.lines.length, 0);
  page.selectFilter({ currentTarget: { dataset: { key: 'all' } } });
  assert.equal(page.data.rv.lines.length, 1);
  // 无效筛选 key 不改变状态。
  page.selectFilter({ currentTarget: { dataset: { key: 'bogus' } } });
  assert.equal(page.data.rv.filter, 'all');

  // 变更记录默认折叠，点击展开；无记录时计数为 0。
  const eventsCount = page.data.rv.eventsCount;
  assert.equal(page.data.rv.eventsExpanded, false);
  page.toggleEvents();
  assert.equal(page.data.rv.eventsExpanded, eventsCount > 0);
  page.toggleEvents();
  assert.equal(page.data.rv.eventsExpanded, false);

  // 本行记录入口沿用既有 line-record 页面并携带冻结来源身份（不改绑新趟）。
  page.openLineRecord({ currentTarget: { dataset: { lineId: 'line-1' } } });
  const nav = env.calls.filter((call) => call.kind === 'navigateTo').pop();
  assert.ok(nav, '应导航到本行记录');
  assert.match(nav.opts.url, /^\/pages\/line-record\/index\?orderId=order-1&lineId=line-1&from=review&sessionId=s1&tripId=trip-1&tripNo=2&tripVehicleNo=/);
  assert.ok(decodeURIComponent(nav.opts.url).includes('tripVehicleNo=沪A11111'));
  assert.equal(server.state.writes.length, 0, '折叠/筛选/展开事件/进入本行记录均不得产生写请求');
});

test('S2 复核页：旧换包拒绝数据保持 R4 断言兼容，界面展示字段与 toast 使用无内部词业务语', async () => {
  const server = createServer({ reviewMode: true });
  const { env, page } = setupPage('pages/review/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  page.data.view.validItems.push({
    id: 'item-other-session',
    sessionId: 's-other',
    lineId: 'line-1',
    lineNo: 1,
    isSelect: false,
    barcodeText: 'OTHER-01',
    quantityText: '1 件',
  });
  page.openReplace({ currentTarget: { dataset: { id: 'item-other-session' } } });
  assert.match(page.data.actionError, /旧作业次|其他作业次/, '旧测试依赖的数据层安全原因保持兼容');
  assert.ok(internalHits(page.data.actionError).length > 0, '测试前提：数据层保留旧安全原因');
  assert.deepEqual(internalHits(page.data.actionErrorText), [], '界面展示字段不得含内部词');
  assert.ok(page.data.actionErrorText.includes('旧趟'));
  const toast = env.calls.filter((call) => call.kind === 'toast').pop();
  assert.ok(toast);
  assert.deepEqual(internalHits(toast.opts.title), [], 'toast 也不得含内部词');
  assert.equal(page.data.replaceDialog.show, false);
  assert.equal(server.state.writes.length, 0);
});

test('S2-FS-03 复核页：错误原文保留在数据层，派生展示为空时回落固定业务提示并可重试/清除，安全状态不变', async () => {
  const server = createServer({ reviewMode: true });
  const { page } = setupPage('pages/review/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  assert.equal(page.data.error, '');
  assert.equal(page.data.errorText, '');
  assert.equal(page.data.actionErrorText, '');
  assert.equal(page.data.contextChangedText, '');

  page.applyPatch({ error: '幂等' });
  assert.equal(page.data.error, '幂等', '数据层原文保持兼容（旧安全/调试断言）');
  assert.equal(page.data.errorText, ERROR_FALLBACK.load, '仅被删词时界面使用固定加载提示');
  assert.deepEqual(internalHits(page.data.errorText), []);

  page.applyPatch({ actionError: '幂等 UUID 原文 服务端', error: '' });
  assert.equal(page.data.actionError, '幂等 UUID 原文 服务端');
  assert.equal(page.data.errorText, '');
  assert.ok(page.data.actionErrorText.length > 0);
  assert.deepEqual(internalHits(page.data.actionErrorText), []);
  assert.equal(page.data.actionErrorText.includes('幂等'), false);
  assert.equal(page.data.actionErrorText.includes('UUID'), false);

  page.applyPatch({ actionError: 'SOME_UNKNOWN_ERROR_CODE' });
  assert.equal(page.data.actionError, 'SOME_UNKNOWN_ERROR_CODE');
  assert.equal(page.data.actionErrorText, ERROR_FALLBACK.action);

  page.applyPatch({ contextChanged: '幂等' });
  assert.equal(page.data.contextChanged, '幂等');
  assert.equal(page.data.contextChangedText, ERROR_FALLBACK.context);
  page.applyPatch({ contextChanged: '' });
  assert.equal(page.data.contextChanged, '');
  assert.equal(page.data.contextChangedText, '');

  // 完整/部分匹配：数据层保留旧安全原文，展示字段仍是无内部词业务语。
  page.applyPatch({ actionError: '该作业项属于旧作业次或其他作业次，不能挂到当前趟换包；请刷新清单后重试。' });
  assert.match(page.data.actionError, /旧作业次|其他作业次/);
  assert.equal(page.data.actionErrorText, '该记录属于旧趟或其他趟，不能挂到当前趟换包；请刷新本趟记录后重试。');
  page.applyPatch({ error: '原待确认请求的请求编号、正文、原文、幂等 UUID 由服务端写入' });
  assert.ok(page.data.errorText.length > 0);
  assert.deepEqual(internalHits(page.data.errorText), []);

  // 恢复为空：错误清除后派生字段同步清空，不显示残影。
  page.applyPatch({ error: '', actionError: '', contextChanged: '' });
  assert.equal(page.data.errorText, '');
  assert.equal(page.data.actionErrorText, '');
  assert.equal(page.data.contextChangedText, '');

  // 换包弹窗：校验失败错误同样保留 error 原文，errorText 使用固定业务兜底；清空错误后同步清空。
  page.updateReplaceDialog({ show: true, error: '幂等' });
  assert.equal(page.data.replaceDialog.error, '幂等');
  assert.equal(page.data.replaceDialog.errorText, ERROR_FALLBACK.replace);
  assert.deepEqual(internalHits(page.data.replaceDialog.errorText), []);
  page.updateReplaceDialog({ barcode: 'NEW-01', error: '' });
  assert.equal(page.data.replaceDialog.errorText, '');
  assert.equal(page.data.replaceDialog.barcode, 'NEW-01');

  // 弹窗内清除按钮：清空条码与旧错误，保持旧换包草稿作废且不产生任何写请求。
  page.updateReplaceDialog({ error: '幂等' });
  page.clearReplaceBarcode();
  assert.equal(page.data.replaceDialog.barcode, '');
  assert.equal(page.data.replaceDialog.error, '');
  assert.equal(page.data.replaceDialog.errorText, '');
  assert.equal(page.data.replaceDialog.show, true, '清除条码不关闭弹窗');
  assert.equal(server.state.writes.length, 0, '错误派生/清除条码不产生写请求');
  assert.equal(typeof page.retry, 'function');
});

test('S2-FS-03 复核页：非 errorText 路径的原始提示（解除上一笔被阻止）也走固定兜底，toast/界面不回显被删词', async () => {
  const pendingRelease = require('../utils/pending-release');
  const original = pendingRelease.reconcilePendingForReconfirm;
  const server = createServer({ reviewMode: true });
  const { env, page } = setupPage('pages/review/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  pendingRelease.reconcilePendingForReconfirm = async () => ({
    cleared: false,
    blocked: true,
    message: '幂等',
  });
  try {
    await page.reconfirmContext();
  } finally {
    pendingRelease.reconcilePendingForReconfirm = original;
  }
  assert.equal(page.data.actionError, '幂等', '数据层保留原始提示');
  assert.equal(page.data.actionErrorText, ERROR_FALLBACK.action, '界面派生使用固定可操作提示');
  assert.deepEqual(internalHits(page.data.actionErrorText), []);
  const toast = env.calls.filter((call) => call.kind === 'toast').pop();
  assert.ok(toast, '应提示用户');
  assert.equal(toast.opts.title, ERROR_FALLBACK.action, 'toast 也不回显被删词/空串');
  assert.equal(String(toast.opts.title).includes('幂等'), false);
  assert.equal(server.state.writes.length, 0);
});

test('S2-FS-R3 复核页：mock 500 中文夹码/纯码/API/DB/HTML/栈经 onLoad→applyPatch→Toast/WXML 安全展示，诊断原文保留', async () => {
  const wxml = read('pages/review/index.wxml');
  assert.ok(wxml.includes('wx:elif="{{errorText && !rv}}"'), '空视图错误态条件绑定派生 errorText');
  assert.ok(wxml.includes('<view class="error-box">{{errorText}}</view>'), '错误态 WXML 只渲染 errorText');
  assert.ok(wxml.includes('<view wx:if="{{errorText}}" class="banner banner-danger rv-error-banner">'));
  assert.ok(wxml.includes('<view class="rv-error-text">{{errorText}}</view>'));
  const cases = [
    {
      label: '中文夹码 ERR_S2FS_UNKNOWN',
      code: 'ERR_S2FS_UNKNOWN',
      message: '加载失败（ERR_S2FS_UNKNOWN），请重试',
      expected: ERROR_FALLBACK.load,
      diagnostic: '加载失败（ERR_S2FS_UNKNOWN），请重试',
    },
    {
      label: '中文夹码 WORK_LIST_CONFLICT',
      code: 'WORK_LIST_CONFLICT',
      message: '本趟记录已变化（WORK_LIST_CONFLICT），请刷新',
      expected: ERROR_FALLBACK.load,
      diagnostic: '本趟记录已变化（WORK_LIST_CONFLICT），请刷新',
    },
    { label: '纯码', code: 'ERR_S2FS_UNKNOWN', message: 'ERR_S2FS_UNKNOWN', expected: ERROR_FALLBACK.load, diagnostic: 'ERR_S2FS_UNKNOWN' },
    { label: '常见 API code', code: 'INTERNAL_ERROR', message: 'INTERNAL_ERROR', expected: ERROR_FALLBACK.load, diagnostic: 'INTERNAL_ERROR' },
    {
      label: 'DB/SQL 标识',
      code: 'ER_DUP_ENTRY',
      message: "ER_DUP_ENTRY: Duplicate entry 'B1' for key 'PRIMARY'",
      expected: ERROR_FALLBACK.load,
      diagnostic: "ER_DUP_ENTRY: Duplicate entry 'B1' for key 'PRIMARY'",
    },
    {
      label: 'HTML/栈',
      code: 'HTTP_ERROR',
      message: '<html><body>加载失败</body></html>\n    at handler (pages/review/index.js:1:1)',
      expected: ERROR_FALLBACK.load,
      diagnostic: '<html><body>加载失败</body></html>\n    at handler (pages/review/index.js:1:1)',
    },
    {
      label: '正常中文',
      code: 'S2FS_BIZ',
      message: '本趟记录暂时无法读取，请稍后重试',
      expected: '本趟记录暂时无法读取，请稍后重试',
      diagnostic: '本趟记录暂时无法读取，请稍后重试',
    },
    {
      label: '空消息（沿用请求层中文兜底）',
      code: 'HTTP_ERROR',
      message: '',
      expected: '服务暂时不可用，结果未确认，请稍后核对重试',
      diagnostic: '服务暂时不可用，结果未确认，请稍后核对重试',
    },
  ];
  for (const item of cases) {
    const { env, page } = openReviewWithLoadFailure(item.code, item.message);
    await flush(160);
    // 数据层/诊断：保留既有 errorText(error) 规范化后的原文（含内部码/技术串），不改写安全判定。
    assert.equal(page.data.error, item.diagnostic, `${item.label}: 数据层诊断保留原文`);
    assert.equal(page.data.loading, false, `${item.label}: 加载结束`);
    assert.equal(page.data.rv, null, `${item.label}: 失败时无视图`);
    // 用户可见派生字段：非空可读业务中文、无内部码/技术片段。
    assert.equal(page.data.errorText, item.expected, `${item.label}: errorText 使用固定业务 fallback 或纯业务中文`);
    assertSafeBusiness(page.data.errorText, `${item.label} errorText`);
    assert.ok(Boolean(page.data.errorText) && !page.data.rv, `${item.label}: WXML error 区条件成立且绑定安全文案`);
    // Toast 与 WXML errorText 同源，安全且不回显内部码。
    const toast = env.calls.filter((call) => call.kind === 'toast').pop();
    assert.ok(toast, `${item.label}: 加载失败应弹 toast`);
    assert.equal(toast.opts.title, page.data.errorText, `${item.label}: toast 与界面错误文案一致`);
    assertSafeBusiness(toast.opts.title, `${item.label} toast`);
    for (const [label, text] of visibleDerivedTexts(page)) {
      if (text) assertSafeBusiness(text, `${item.label} ${label}`);
    }
  }
});

test('S2-FS-R3 复核页：applyPatch/updateReplaceDialog 对夹码/纯码/DB/HTML/栈/仅删词回落各场景固定文案，正常中文与空消息行为保持', async () => {
  const server = createServer({ reviewMode: true });
  const { page } = setupPage('pages/review/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  assert.ok(page.data.rv);
  const unsafeSamples = [
    '加载失败（ERR_S2FS_UNKNOWN），请重试',
    '本趟记录已变化（WORK_LIST_CONFLICT），请刷新',
    'WORK_TRIP_CHANGED',
    'HTTP_ERROR',
    'UNAUTHORIZED',
    "ER_DUP_ENTRY: Duplicate entry 'B1' for key 'PRIMARY'",
    "Unknown column 'review_status' in 'field list'",
    'SELECT * FROM work_items WHERE session_id = 1',
    '<div class="error">加载失败</div>',
    '加载失败\n    at review (pages/review/index.js:1:1)',
    '加载失败\\请重试',
    '幂等',
    '  幂等 幂等 ',
  ];
  for (const raw of unsafeSamples) {
    page.applyPatch({ error: raw, actionError: raw, contextChanged: raw });
    // 数据层原文保持（安全判定/旧测试兼容），展示字段统一走安全派生。
    assert.equal(page.data.error, raw, `error 数据层原文保留：${raw}`);
    assert.equal(page.data.actionError, raw, `actionError 数据层原文保留：${raw}`);
    assert.equal(page.data.contextChanged, raw, `contextChanged 数据层原文保留：${raw}`);
    assert.equal(page.data.errorText, ERROR_FALLBACK.load, `加载场景固定 fallback：${raw}`);
    assert.equal(page.data.actionErrorText, ERROR_FALLBACK.action, `操作场景固定 fallback：${raw}`);
    assert.equal(page.data.contextChangedText, ERROR_FALLBACK.context, `现场变化场景固定 fallback：${raw}`);
    page.updateReplaceDialog({ show: true, error: raw });
    assert.equal(page.data.replaceDialog.error, raw, `replaceDialog.error 原文保留：${raw}`);
    assert.equal(page.data.replaceDialog.errorText, ERROR_FALLBACK.replace, `换包场景固定 fallback：${raw}`);
    for (const [label, text] of visibleDerivedTexts(page)) {
      if (text) assertSafeBusiness(text, `${raw} -> ${label}`);
    }
  }
  // 正常业务中文（含数字/中文标点/全角括号）保持原样；只清理旧内部词、不误伤。
  const plainSamples = [
    '无法解除上一笔，已保留',
    '当前没有可用的活动趟，请重新确认当前现场后再操作',
    '已核对确认原趟已变化、上一笔未生效（请重试）',
    '加载失败（500），请稍后重试',
    '第 2 次读取失败，请重试',
    '幂等校验失败，请重新读取',
  ];
  for (const raw of plainSamples) {
    const expected = raw === '幂等校验失败，请重新读取' ? '校验失败，请重新读取' : raw;
    page.applyPatch({ error: raw, actionError: raw, contextChanged: raw });
    assert.equal(page.data.error, raw);
    assert.equal(page.data.actionError, raw);
    assert.equal(page.data.contextChanged, raw);
    assert.equal(page.data.errorText, expected, `正常中文加载提示保持：${raw}`);
    assert.equal(page.data.actionErrorText, expected, `正常中文操作提示保持：${raw}`);
    assert.equal(page.data.contextChangedText, expected, `正常中文现场提示保持：${raw}`);
    assertSafeBusiness(page.data.errorText, `${raw} errorText`);
    page.updateReplaceDialog({ show: true, error: raw });
    assert.equal(page.data.replaceDialog.errorText, expected, `正常中文换包提示保持：${raw}`);
    assertSafeBusiness(page.data.replaceDialog.errorText, `${raw} replaceDialog.errorText`);
  }
  // 空消息：页面错误态清空，不显示残留；数据层同步为空。
  page.applyPatch({ error: '', actionError: '', contextChanged: '' });
  assert.equal(page.data.error, '');
  assert.equal(page.data.errorText, '');
  assert.equal(page.data.actionErrorText, '');
  assert.equal(page.data.contextChangedText, '');
  page.updateReplaceDialog({ error: '' });
  assert.equal(page.data.replaceDialog.error, '');
  assert.equal(page.data.replaceDialog.errorText, '');
  assert.equal(server.state.writes.length, 0, '错误文案派生不产生写请求');
});

test('S2-FS-R3 复核页：recoveryResult.message 旁路（applyPatch/describeRecoveryResult/humanizeCopy/errorText）统一安全化，固定标题与恢复诊断保持', async () => {
  const server = createServer({ reviewMode: true });
  const { env, page } = setupPage('pages/review/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  assert.ok(page.data.rv);
  const wxml = read('pages/review/index.wxml');
  assert.ok(wxml.includes('<view class="banner-title">{{recoveryResult.title}}</view>'));
  assert.ok(wxml.includes('<view>{{recoveryResult.message}}</view>'));

  // 1) applyPatch 直接注入带内部码的 recoveryResult.message：固定标题/语气保留，message 安全化。
  page.applyPatch({
    recoveryResult: {
      tone: 'danger',
      title: '记录内容或目标状态冲突',
      message: '同一记录内容不一致（WORK_LIST_CONFLICT），请核对后重试',
    },
  });
  assert.equal(page.data.recoveryResult.tone, 'danger');
  assert.equal(page.data.recoveryResult.title, '记录内容或目标状态冲突');
  assert.equal(page.data.recoveryResult.message, ERROR_FALLBACK.recovery);
  assertSafeBusiness(page.data.recoveryResult.message, '直接注入 recoveryResult.message');

  // 2) 纯业务中文 recoveryResult.message 保持可读。
  const pureMessage = '尚未核对到原趟变化，已保留待确认提示';
  page.applyPatch({
    recoveryResult: { tone: 'warning', title: '暂不能解除原提示', message: pureMessage },
  });
  assert.equal(page.data.recoveryResult.title, '暂不能解除原提示');
  assert.equal(page.data.recoveryResult.message, pureMessage);
  assertSafeBusiness(page.data.recoveryResult.message, '纯中文 recoveryResult.message');

  // 3) describeRecoveryResult conflict 分支：humanizeCopy(result.message) 动态服务错误进入 recoveryResult.message。
  const conflict = { state: 'conflict', tone: 'danger', message: '本趟记录已变化（WORK_LIST_CONFLICT），请刷新' };
  await page.applyRecoveryOutcome(conflict);
  assert.equal(conflict.message, '本趟记录已变化（WORK_LIST_CONFLICT），请刷新', '原结果对象保持诊断原文，不被改写');
  assert.equal(page.data.recoveryResult.title, '记录内容或目标状态冲突', '固定业务标题保留');
  assert.equal(page.data.recoveryResult.tone, 'danger');
  assert.equal(page.data.recoveryResult.message, ERROR_FALLBACK.recovery, '动态冲突文案安全化');
  assert.equal(page.data.actionError, '', 'conflict 分支不写 actionError');
  for (const [label, text] of visibleDerivedTexts(page)) {
    if (text) assertSafeBusiness(text, `conflict ${label}`);
  }

  // 4) retryPending 结果未确认（isOutcomeUnknown）：errorText(error) 进入 recoveryResult.message。
  pending.savePendingAction({
    type: 'addItem',
    orderId: 'order-1',
    sessionId: 's1',
    lineId: 'line-1',
    idempotencyKey: 'idem-r3-recovery-1',
    actorUsername: 'operator1',
    createdAt: '2026-12-19T10:00:00.000Z',
  });
  const originalRetry = workClient.retryPendingAction;
  const mixedError = createAppError('ERR_S2FS_UNKNOWN', '结果未确认（ERR_S2FS_UNKNOWN），请核对后重试', { status: 500 });
  workClient.retryPendingAction = async () => {
    throw mixedError;
  };
  try {
    await page.retryPending();
  } finally {
    workClient.retryPendingAction = originalRetry;
  }
  assert.equal(mixedError.code, 'ERR_S2FS_UNKNOWN', '诊断错误码保持');
  assert.equal(mixedError.message, '结果未确认（ERR_S2FS_UNKNOWN），请核对后重试', '诊断错误原文保持');
  assert.equal(page.data.recoveryResult.title, '结果仍未确认', '固定业务标题保留');
  assert.equal(page.data.recoveryResult.tone, 'warning');
  assert.equal(page.data.recoveryResult.message, ERROR_FALLBACK.recovery, 'errorText 动态错误文案安全化');
  assert.equal(JSON.stringify(pending.getPendingAction()).includes('idem-r3-recovery-1'), true, '结果未确认时待确认记录保留（恢复判定不变）');
  for (const [label, text] of visibleDerivedTexts(page)) {
    if (text) assertSafeBusiness(text, `retryPending ${label}`);
  }

  // 5) 纯中文 errorText（固定网络提示）保持原样展示，不误伤正常恢复提示。
  const pureError = createAppError('NETWORK_ERROR', '', { status: 0 });
  workClient.retryPendingAction = async () => {
    throw pureError;
  };
  try {
    await page.retryPending();
  } finally {
    workClient.retryPendingAction = originalRetry;
  }
  const pureNetworkText = '网络连接失败，结果未确认，请检查网络后核对或重试';
  assert.equal(page.data.recoveryResult.title, '结果仍未确认');
  assert.equal(page.data.recoveryResult.message, pureNetworkText, '纯业务中文恢复文案保持');
  assertSafeBusiness(page.data.recoveryResult.message, '纯中文恢复文案');
  assert.equal(env.calls.filter((call) => call.kind === 'toast').length, 0, '结果未确认只展示恢复提示，不误报成功 toast');
  assert.equal(server.state.writes.length, 0, '恢复文案安全化不产生写请求');
});

test('S2-FS-R3 复核页：解除上一笔/换包动态服务错误经 actionError、Toast、replaceDialog 与 recoveryResult 统一安全展示', async () => {
  const pendingRelease = require('../utils/pending-release');
  const originalReconcile = pendingRelease.reconcilePendingForReconfirm;
  const originalReplace = workClient.replaceItem;
  const server = createServer({ reviewMode: true });
  const { env, page } = setupPage('pages/review/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  assert.ok(page.data.rv);

  // 解除上一笔被阻止：动态服务错误进入 actionError 数据层与 toast。
  const blockedMessage = '无法解除上一笔（WORK_LIST_CONFLICT），请核对后重试';
  pendingRelease.reconcilePendingForReconfirm = async () => ({
    cleared: false,
    blocked: true,
    message: blockedMessage,
  });
  try {
    await page.reconfirmContext();
  } finally {
    pendingRelease.reconcilePendingForReconfirm = originalReconcile;
  }
  assert.equal(page.data.actionError, blockedMessage, 'actionError 数据层原文保留');
  assert.equal(page.data.actionErrorText, ERROR_FALLBACK.action, '界面派生固定业务提示');
  assertSafeBusiness(page.data.actionErrorText, 'actionErrorText');
  const blockedToast = env.calls.filter((call) => call.kind === 'toast').pop();
  assert.ok(blockedToast, '解除被阻止应提示用户');
  assert.equal(blockedToast.opts.title, ERROR_FALLBACK.action);
  assertSafeBusiness(blockedToast.opts.title, '解除被阻止 toast');

  // 换包冲突：describeRecoveryResult conflict 动态文案进入 replaceDialog 与 recoveryResult。
  assert.ok(page._frozen && page._frozen.sessionId, '加载后已冻结当前现场');
  const replaceMessage = '本趟记录已变化（WORK_LIST_CONFLICT），请刷新';
  const replaceOutcome = { state: 'conflict', message: replaceMessage };
  workClient.replaceItem = async () => replaceOutcome;
  try {
    page.updateReplaceDialog({
      show: true,
      itemId: 'item-old',
      sessionId: page._frozen.sessionId,
      lineId: 'line-1',
      lineNo: 1,
      barcode: 'NEW-01',
      reason: '',
      submitting: false,
      error: '',
    });
    await page.submitReplace();
  } finally {
    workClient.replaceItem = originalReplace;
  }
  assert.equal(replaceOutcome.message, replaceMessage, '恢复结果原对象保持诊断原文');
  assert.equal(page.data.replaceDialog.error, replaceMessage, 'replaceDialog.error 数据层原文保留');
  assert.equal(page.data.replaceDialog.errorText, ERROR_FALLBACK.replace, '换包提示固定 fallback');
  assert.equal(page.data.recoveryResult.tone, 'danger');
  assert.equal(page.data.recoveryResult.title, '记录内容或目标状态冲突', '固定业务标题保留');
  assert.equal(page.data.recoveryResult.message, ERROR_FALLBACK.recovery, '恢复提示固定业务短句');
  assertSafeBusiness(page.data.replaceDialog.errorText, 'replaceDialog.errorText');
  assertSafeBusiness(page.data.recoveryResult.message, 'recoveryResult.message');
  assert.equal(server.state.writes.length, 0, '仅 mock 恢复结果，无真实写请求');
});

test('S2-FS-04 复核热区：错误重试/本行记录/筛选/行头/事件头/弹窗清除为真实 ≥44px 盒，文字不再直接绑定点击', () => {
  const wxml = read('pages/review/index.wxml');
  const wxss = read('pages/review/index.wxss');
  const appCss = read('app.wxss');
  // 不得在 <text> 上直接绑定点击（原生 text 不保证 min-height/盒模型，旧量测仅 24px）。
  assert.equal(/<text[^>]*\bbind(?:tap|:click)=/.test(wxml), false, '复核页不得用 <text> 直接绑定点击');
  assert.ok(wxml.includes('<view class="rv-banner-retry" bindtap="retry">重试</view>'));
  assert.ok(wxml.includes('class="rv-filter {{item.active'));
  assert.ok(wxml.includes('<view class="rv-line-head" data-key="{{item.key}}" bindtap="toggleLine">'));
  assert.ok(wxml.includes('<view class="rv-link" data-line-id="{{item.lineId}}" bindtap="openLineRecord">查看本行记录</view>'));
  assert.ok(wxml.includes('<view class="rv-events-head" bindtap="toggleEvents">'));
  assert.ok(wxml.includes('class="rv-field-clear"'));
  assert.ok(wxml.includes('catchtap="clearReplaceBarcode"'));
  // 整行头已可点且行头 >44，不把其内部 .rv-expand 另算；它本身不单独绑定点击。
  assert.equal(/class="rv-expand"[^>]*bind/.test(wxml), false);
  function block(selector) {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = new RegExp(escaped + '\\s*\\{([^}]*)\\}').exec(wxss);
    assert.ok(match, `缺少样式块 ${selector}`);
    return match[1];
  }
  for (const selector of ['.rv-filter', '.rv-line-head', '.rv-events-head', '.rv-link', '.rv-banner-retry', '.rv-field-clear']) {
    assert.ok(block(selector).includes('min-height: var(--touch-target)'), `${selector} 应声明 44 高最小盒`);
  }
  for (const selector of ['.rv-link', '.rv-banner-retry', '.rv-field-clear']) {
    assert.ok(block(selector).includes('min-width: var(--touch-target)'), `${selector} 应声明 44 宽最小盒`);
  }
  assert.ok(block('.rv-banner-retry').includes('display: flex'));
  assert.ok(block('.rv-field-clear').includes('display: flex'));
  assert.ok(block('.rv-link').includes('display: inline-flex'));
  // Vant 小号按钮/plain/block 全部走全局 44 高 token（不再有 <44 的小按钮）。
  assert.ok(appCss.includes('--touch-target: 44px;'));
  assert.ok(appCss.includes('--control-height: 44px;'));
  assert.ok(appCss.includes('--button-small-height: var(--control-height);'));
});
