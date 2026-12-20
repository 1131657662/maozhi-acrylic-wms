const { formatKg, formatTonnesText, formatDateTime, toFiniteNumber } = require('./format');
const {
  entryMethodLabel,
  sourceLabel,
  orderStatusLabel,
  orderStatusTone,
  measureModeLabel,
  reviewReasons,
  workItemStatusLabel,
} = require('./labels');
const {
  presentSiteContext,
  presentFrozenSiteContext,
  activeTripFromWorkList,
  sessionMatchesActiveTrip,
} = require('./work-context');

/**
 * R5 现场作业（扫码 / 手输 / 选件重 / 本行记录）共用展示：
 * - 只读 work-list 当前单/当前趟/原行数据；不伪造数量、不把待核对/撤回/替换计入本行已记；
 * - 输出只含业务中文与可读数字，不输出内部 UUID/技术字段。
 */

function asText(value, fallback) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback === undefined ? '' : fallback;
}

function normalizeGrade(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function findOrderLine(order, workList, lineId) {
  const orderLines = order && Array.isArray(order.lines) ? order.lines : [];
  const workLines = workList && Array.isArray(workList.lines) ? workList.lines : [];
  const orderLine = orderLines.find((line) => line && line.id === lineId) || null;
  const workLine = workLines.find((line) => line && line.id === lineId) || null;
  if (!orderLine && !workLine) return null;
  const base = orderLine || {};
  const work = workLine || {};
  const plannedPackages =
    toFiniteNumber(base.plannedPackages) !== null
      ? toFiniteNumber(base.plannedPackages)
      : toFiniteNumber(work.plannedPackages);
  const plannedWeightGrams =
    toFiniteNumber(base.plannedWeightGrams) !== null
      ? toFiniteNumber(base.plannedWeightGrams)
      : toFiniteNumber(work.plannedWeightGrams);
  return {
    id: lineId,
    lineNo: Number(work.lineNo || base.lineNo) || 1,
    productName: asText(base.productName, asText(work.productName, '')),
    productModel: asText(base.productModel, asText(work.productModel, '')),
    contractNo: asText(base.contractNo, asText(work.contractNo, '')),
    memo: asText(base.memo, asText(work.memo, '')),
    measureMode: asText(base.measureMode, asText(work.measureMode, '')),
    plannedPackages,
    plannedWeightGrams,
    batchNo: asText(base.batchNo, asText(work.batchNo, '')),
    grade: asText(base.grade, asText(work.grade, '')),
  };
}

function presentOpsHeader(order, lineId, workList, site) {
  const line = findOrderLine(order, workList, lineId);
  if (!line) return null;
  const wlOrder = (workList && workList.order) || {};
  const rawOrder = order || {};
  const isPieceWeight = line.measureMode === 'piece_weight';
  const unit = isPieceWeight ? '件' : '包';
  const planPackagesText =
    line.plannedPackages === null ? '待确认' : `${Math.round(line.plannedPackages)} ${unit}`;
  const planWeightText = formatTonnesText(line.plannedWeightGrams);
  const productName = line.productName || '商品名称待确认';
  return {
    lineId,
    lineNo: line.lineNo,
    lineLabel: `第 ${line.lineNo} 行`,
    lineChip: line.contractNo ? `第 ${line.lineNo} 行 · 合同 ${line.contractNo}` : `第 ${line.lineNo} 行`,
    contractNoText: line.contractNo,
    productName,
    productModel: line.productModel,
    productLabel: line.productModel ? `${productName} · ${line.productModel}` : productName,
    specText: line.productModel || '规格未填',
    measureMode: line.measureMode,
    measureModeLabel: measureModeLabel(line.measureMode),
    isPieceWeight,
    unit,
    plannedPackages: line.plannedPackages,
    plannedWeightGrams: line.plannedWeightGrams,
    planPackagesText,
    planWeightText,
    planText: `计划 ${planPackagesText} / ${planWeightText}`,
    planBatchText: line.batchNo || '不限制',
    planGradeText: line.grade || '不限制',
    orderNo: asText(wlOrder.orderNo, asText(rawOrder.orderNo, '单号待确认')),
    statusLabel: orderStatusLabel(rawOrder.status || wlOrder.status),
    statusTone: orderStatusTone(rawOrder.status || wlOrder.status),
    customerName: site.customerName,
    vehicleNo: site.vehicleNo,
    ownerName: site.ownerName,
    warehouseName: site.warehouseName,
    tripLabel: site.tripLabel,
  };
}

/**
 * 当前是否可以把 workList 的作业项计入“本行已记/最近码/本行记录明细”：
 * - frozen（R4 原趟/挂起恢复场景）：沿用冻结作业次展示，不要求与当前活动趟一致（保持 R4 原逻辑）；
 * - 非 frozen：必须当前活动趟存在，且 workList.session 与活动趟一致（同 id/车号/趟号、
 *   open、未确认/取消）。Web 部分确认后 activeTrip=null、latest session closed，旧趟
 *   items/summary 仍在响应里，但不得再冒充当前趟的本行进度；
 * - 其余（无活动趟 / 旧会话不匹配 / 无 session）一律不计入当前展示。
 */
function isCurrentTripWork(workList, frozen) {
  if (frozen && frozen.sessionId) return true;
  const activeTrip = activeTripFromWorkList(workList);
  if (!activeTrip) return false;
  return sessionMatchesActiveTrip(workList && workList.session, activeTrip);
}

/** 当前单/当前趟（冻结会话）的作业项；历史会话/其他趟/已确认结束的旧趟不得混入本行统计。 */
function currentSessionItems(workList, frozen) {
  if (!isCurrentTripWork(workList, frozen)) return [];
  const items = workList && Array.isArray(workList.items) ? workList.items : [];
  const sessionId =
    (frozen && frozen.sessionId) || (workList && workList.session && workList.session.id) || '';
  if (!sessionId) return [];
  return items.filter((item) => item && item.sessionId === sessionId);
}

function isEffectiveItem(item) {
  return Boolean(item && item.status === 'active' && item.reviewStatus !== 'pending');
}

function isPendingReviewItem(item) {
  return Boolean(item && item.status === 'active' && item.reviewStatus === 'pending');
}

function sumPieces(items) {
  return items.reduce((sum, item) => sum + (toFiniteNumber(item.pieceCount) || 0), 0);
}

function sumWeight(items) {
  return items.reduce((sum, item) => sum + (toFiniteNumber(item.weightGrams) || 0), 0);
}

/** 本行进度：计划只取原行；已记只取当前趟有效项；待核对单列且不计入已记。 */
function presentLineProgress(header, workList, frozen) {
  const sessionItems = currentSessionItems(workList, frozen);
  const lineItems = sessionItems.filter((item) => item.lineId === header.lineId);
  const effective = lineItems.filter(isEffectiveItem);
  const pending = lineItems.filter(isPendingReviewItem);
  const packages = sumPieces(effective);
  const weightGrams = sumWeight(effective);
  const pendingPackages = sumPieces(pending);
  const pendingWeightGrams = sumWeight(pending);
  const unit = header.unit;
  return {
    unit,
    planPackagesText: header.planPackagesText,
    planWeightText: header.planWeightText,
    planText: header.planText,
    registeredPackages: packages,
    registeredWeightGrams: weightGrams,
    registeredPackagesText: `${packages} ${unit}`,
    registeredWeightText: formatTonnesText(weightGrams),
    registeredText: `${packages} ${unit} / ${formatTonnesText(weightGrams)}`,
    hasRegistered: effective.length > 0,
    pendingCount: pending.length,
    hasPending: pending.length > 0,
    pendingPackages,
    pendingWeightGrams,
    pendingPackagesText: `${pendingPackages} ${unit}`,
    pendingWeightText: formatTonnesText(pendingWeightGrams),
    pendingText: pending.length
      ? `待核对 ${pending.length} 项 · ${pendingPackages} ${unit} / ${formatTonnesText(pendingWeightGrams)}`
      : '',
  };
}

function recordedDesc(left, right) {
  const lt = Date.parse(left.recordedAt || '') || 0;
  const rt = Date.parse(right.recordedAt || '') || 0;
  if (rt !== lt) return rt - lt;
  return String(right.id || '').localeCompare(String(left.id || ''));
}

/**
 * 最近有效条码（最多 3 条，最新在上）：
 * 只取当前单/当前趟/当前原行的有效扫码/手输项；排除待核对、撤回、替换与选件重。
 */
function presentRecentBarcodes(workList, lineId, frozen, limit) {
  const max = Number.isFinite(Number(limit)) ? Number(limit) : 3;
  const items = currentSessionItems(workList, frozen).filter(
    (item) =>
      item.lineId === lineId &&
      isEffectiveItem(item) &&
      (item.entryMethod === 'scan' || item.entryMethod === 'manual') &&
      typeof item.barcode === 'string' &&
      item.barcode.length > 0,
  );
  return items
    .slice()
    .sort(recordedDesc)
    .slice(0, max)
    .map((item) => ({
      id: item.id,
      barcode: item.barcode,
      barcodeText: item.barcode,
      entryMethod: item.entryMethod,
      sourceLabel: entryMethodLabel(item.entryMethod),
      pieceWeightText: formatKg(item.unitWeightGrams),
      weightText: formatTonnesText(item.weightGrams),
      recordedAtText: formatDateTime(item.recordedAt),
    }));
}

function presentLineOps(order, lineId, workList, options) {
  const opts = options || {};
  const frozen = opts.frozen || null;
  const site =
    opts.site || (frozen ? presentFrozenSiteContext(order, frozen, workList) : presentSiteContext(order, workList));
  const header = presentOpsHeader(order, lineId, workList, site);
  if (!header) return null;
  return {
    header,
    progress: presentLineProgress(header, workList, frozen),
    recentBarcodes: presentRecentBarcodes(workList, lineId, frozen, 3),
    hasCurrentSession: isCurrentTripWork(workList, frozen),
  };
}

function presentLineRecordItem(item, rawItems) {
  const list = Array.isArray(rawItems) ? rawItems : [];
  const isPending = item.status === 'active' && item.reviewStatus === 'pending';
  const isActive = item.status === 'active' && !isPending;
  const isHistory = item.status === 'revoked' || item.status === 'replaced';
  const isSelect = item.entryMethod === 'select';
  const status = workItemStatusLabel(item);
  const replacedBy = item.replacedByItemId
    ? list.find((other) => other && other.id === item.replacedByItemId) || null
    : null;
  const replaces = item.replacesItemId
    ? list.find((other) => other && other.id === item.replacesItemId) || null
    : null;
  const batchNoText = isSelect ? item.batchNo || '未分批' : '未确认';
  const gradeText = isSelect ? item.grade || '未分级' : '未确认';
  const pieceWeightText = formatKg(item.unitWeightGrams);
  const hasBarcode = typeof item.barcode === 'string' && item.barcode.length > 0;
  let replacedByText = '';
  if (item.replacedByItemId) {
    replacedByText = replacedBy
      ? `已换包为新记录：${replacedBy.barcode || `选件重 ${formatKg(replacedBy.unitWeightGrams)}`} · ${Number(replacedBy.pieceCount) || 0} 件`
      : '已换包为新记录（原记录保留）';
  }
  const replacesText = replaces
    ? `替换原记录：${replaces.barcode || `选件重 ${formatKg(replaces.unitWeightGrams)}`} · ${Number(replaces.pieceCount) || 0} 件`
    : '';
  const revokeReason = asText(item.revokeReason, '');
  return {
    id: item.id,
    sessionId: item.sessionId || '',
    lineId: item.lineId || '',
    lineNo: Number(item.lineNo) || 0,
    rawStatus: item.status,
    isActive,
    isPending,
    isHistory,
    isSelect,
    hasBarcode,
    statusLabel: status.label,
    statusTone: status.tone,
    entryMethodLabel: entryMethodLabel(item.entryMethod),
    methodTone: isSelect ? 'primary' : 'info',
    sourceLabel: sourceLabel(item.source),
    barcodeText: hasBarcode ? item.barcode : '无条码',
    headline: hasBarcode
      ? item.barcode
      : isSelect
        ? `${batchNoText} · ${gradeText} · ${pieceWeightText}`
        : pieceWeightText,
    detailText: isSelect
      ? `批号 ${batchNoText} · 等级 ${gradeText} · 件重 ${pieceWeightText}`
      : `单包 ${pieceWeightText}`,
    quantityText: `${Number(item.pieceCount) || 0} 件`,
    weightText: formatTonnesText(item.weightGrams),
    pieceWeightText,
    operatorText: `操作人 ${asText(item.recordedBy, '待确认')}`,
    recordedAtText: formatDateTime(item.recordedAt),
    endedByText: item.endedBy ? `操作人 ${item.endedBy}` : '',
    endedAtText: item.endedAt ? formatDateTime(item.endedAt) : '',
    reviewReasons: isPending ? reviewReasons(item.reviewReasons) : [],
    revokeReasonText: revokeReason ? `撤回原因：${revokeReason}` : '',
    replacedByText,
    replacesText,
    canRevoke: isActive,
    canReplace: isActive,
  };
}

/** 共享本行记录视图：只当前单/当前趟/原行；有效、待核对、撤回/替换历史分开呈现。 */
function presentLineRecordView(order, lineId, workList, options) {
  const opts = options || {};
  const frozen = opts.frozen || null;
  const base = presentLineOps(order, lineId, workList, opts);
  if (!base) return null;
  const lineItems = currentSessionItems(workList, frozen).filter((item) => item.lineId === lineId);
  const historySort = (left, right) => {
    const lt = Date.parse(left.endedAt || left.recordedAt || '') || 0;
    const rt = Date.parse(right.endedAt || right.recordedAt || '') || 0;
    if (rt !== lt) return rt - lt;
    return String(right.id || '').localeCompare(String(left.id || ''));
  };
  const views = lineItems.map((item) => ({
    raw: item,
    view: presentLineRecordItem(item, lineItems),
  }));
  const validItems = views
    .filter((entry) => entry.view.isActive)
    .sort((left, right) => recordedDesc(left.raw, right.raw))
    .map((entry) => entry.view);
  const pendingItems = views
    .filter((entry) => entry.view.isPending)
    .sort((left, right) => recordedDesc(left.raw, right.raw))
    .map((entry) => entry.view);
  const historyItems = views
    .filter((entry) => entry.view.isHistory)
    .sort((left, right) => historySort(left.raw, right.raw))
    .map((entry) => entry.view);
  return Object.assign({}, base, {
    validItems,
    pendingItems,
    historyItems,
    validCount: validItems.length,
    pendingCount: pendingItems.length,
    historyCount: historyItems.length,
  });
}

module.exports = {
  normalizeGrade,
  findOrderLine,
  presentOpsHeader,
  presentLineProgress,
  presentRecentBarcodes,
  presentLineOps,
  presentLineRecordItem,
  presentLineRecordView,
  currentSessionItems,
  isCurrentTripWork,
  isEffectiveItem,
  isPendingReviewItem,
};
