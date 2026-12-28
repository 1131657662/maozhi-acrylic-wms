const { formatTonnes, toFiniteNumber } = require('./format');
const { confirmedActualLabel } = require('./labels');

/**
 * 数量口径（P13WX-12 / §9.1）：
 * - 计划量：只取单据/行的计划字段。
 * - 已登记作业量：只取当前有效 work-list summary（active 且非待核对/撤回/替换），
 *   行级取同一有效集合在该行的合计；不读 scanPackages、facts。
 * - Web 确认实发：只取服务端 work-list 的 confirmed 块（同趟、同原行、唯一作业版本、有效更正后的 effective 值）。
 *   confirmed.matched !== true 或数量缺失时返回 null，由页面显示“待确认”；绝不读 order.actual* / 原始实发/整单累计。
 *   LINK-UX-01：仅附加展示元数据 label/tripNo，不改数值、匹配条件或差额算法。可用时按 confirmed.tripNo
 *   或同会话 session.tripNo 标明“第N趟确认实发”（无活动趟时 session 仍是该历史已确认会话）；
 *   未匹配/数量缺失仍是待确认；已匹配但趟次缺失时为“确认实发（趟次待确认）”，不伪造趟次。
 * - 尚未确认量：仅在 confirmed.matched === true 且已登记与确认实发均可用时取 max(已登记 - 确认实发, 0)；
 *   否则返回 null（页面显示“待确认”）。clamp 到 0 只在同范围核对成立时使用，仅作展示、不落库。
 * - 估算数量：当前无可验证服务端来源，不推算、不显示数字。
 */
const CONFIRMED_ORDER_STATUSES = ['confirmed', 'partially_shipped', 'short_closed'];
const ESTIMATE_TEXT = '暂无可验证估算';

function numeric(value) {
  return toFiniteNumber(value);
}

function isOrderConfirmed(order) {
  if (!order) return false;
  if (typeof order.actualConfirmed === 'boolean') return order.actualConfirmed;
  return CONFIRMED_ORDER_STATUSES.includes(order.status);
}

function isLineConfirmed(order, line) {
  if (line && typeof line.actualConfirmed === 'boolean') return line.actualConfirmed;
  return isOrderConfirmed(order);
}

function confirmedBlock(workList) {
  const block = workList && workList.confirmed;
  if (!block || typeof block !== 'object' || block.matched !== true) return null;
  return block;
}

function positiveTripNo(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * confirmed 块所属趟次：优先 confirmed.tripNo（若服务端未来加性提供），否则同一快照的 session.tripNo。
 * 只认这两个与 confirmed 同源的权威字段；不用 context.activeTrip/latestSession 猜测历史确认趟。
 */
function confirmedTripNo(workList) {
  const block = confirmedBlock(workList);
  if (!block) return null;
  const direct = positiveTripNo(block.tripNo);
  if (direct !== null) return direct;
  return positiveTripNo(workList && workList.session && workList.session.tripNo);
}

function withConfirmedMeta(metricValue, workList, available) {
  const tripNo = available ? confirmedTripNo(workList) : null;
  metricValue.tripNo = tripNo;
  metricValue.label = confirmedActualLabel(tripNo, Boolean(available));
  return metricValue;
}

function quantityPair(packagesValue, weightValue) {
  const packages = numeric(packagesValue);
  const weightGrams = numeric(weightValue);
  if (packages === null || weightGrams === null) return null;
  return { packages, weightGrams };
}

/** 订单级 Web 确认实发：只取服务端同趟匹配 confirmed 块的有效值。 */
function confirmedActual(workList) {
  const block = confirmedBlock(workList);
  if (!block) return null;
  return quantityPair(block.packages, block.weightGrams);
}

/** 行级 Web 确认实发：必须 confirmed.matched 且 confirmed.lines 中同 lineId 的 effective 值齐全。 */
function lineConfirmedActual(workList, lineId) {
  const block = confirmedBlock(workList);
  if (!block || !lineId || !Array.isArray(block.lines)) return null;
  const line = block.lines.find((item) => item && item.lineId === lineId);
  if (!line) return null;
  return quantityPair(line.packages, line.weightGrams);
}

function isEffectiveWorkItem(item) {
  return Boolean(item && item.status === 'active' && item.reviewStatus !== 'pending');
}

function validWorkItems(workList) {
  if (!workList || !Array.isArray(workList.items)) return [];
  return workList.items.filter(isEffectiveWorkItem);
}

/** 订单级已登记作业量只认服务端 summary，不自行从 record/facts/scan 重算。 */
function registeredSummary(workList) {
  if (!workList || !workList.summary) return null;
  const packages = numeric(workList.summary.packages);
  const weightGrams = numeric(workList.summary.weightGrams);
  if (packages === null || weightGrams === null) return null;
  return {
    packages,
    weightGrams,
    itemCount: numeric(workList.summary.itemCount) || 0,
  };
}

/** 行级展示：只汇总当前 work-list 中该行的有效作业项（与 summary 同过滤口径）。 */
function registeredForLine(workList, lineId) {
  if (!workList || !Array.isArray(workList.items)) return null;
  const items = validWorkItems(workList).filter((item) => item.lineId === lineId);
  return {
    packages: items.reduce((sum, item) => sum + (numeric(item.pieceCount) || 0), 0),
    weightGrams: items.reduce((sum, item) => sum + (numeric(item.weightGrams) || 0), 0),
    itemCount: items.length,
  };
}

/**
 * 尚未确认量：只有 confirmed 同范围匹配且 registered/effective actual 都可用时才计算；
 * 其他情况返回 null（显示“待确认”），不得把 clamp 后的 0 当成已核对。
 */
function pendingConfirmation(registered, actual, matched) {
  if (matched !== true) return null;
  if (!registered || !actual) return null;
  const registeredPackages = numeric(registered.packages);
  const registeredWeight = numeric(registered.weightGrams);
  const actualPackages = numeric(actual.packages);
  const actualWeight = numeric(actual.weightGrams);
  if (
    registeredPackages === null ||
    registeredWeight === null ||
    actualPackages === null ||
    actualWeight === null
  ) {
    return null;
  }
  return {
    packages: Math.max(registeredPackages - actualPackages, 0),
    weightGrams: Math.max(registeredWeight - actualWeight, 0),
  };
}

function metric(available, packages, weightGrams, unit) {
  if (!available || packages === null || packages === undefined || weightGrams === null || weightGrams === undefined) {
    return { available: false, packagesText: '待确认', weightText: '待确认', displayText: '待确认' };
  }
  const packagesText = `${Math.round(Number(packages))} ${unit}`;
  const weightText = `${formatTonnes(weightGrams)} 吨`;
  return { available: true, packagesText, weightText, displayText: `${packagesText} / ${weightText}` };
}

function computeOrderMetrics(order, workList) {
  const source = order || {};
  const plan = metric(
    numeric(source.plannedPackages) !== null && numeric(source.plannedWeightGrams) !== null,
    numeric(source.plannedPackages),
    numeric(source.plannedWeightGrams),
    '包',
  );
  const registered = registeredSummary(workList);
  const matched = Boolean(confirmedBlock(workList));
  const actual = confirmedActual(workList);
  const diff = pendingConfirmation(registered, actual, matched);
  const actualMetric = withConfirmedMeta(
    metric(Boolean(actual), actual && actual.packages, actual && actual.weightGrams, '包'),
    workList,
    Boolean(actual),
  );
  return {
    plan,
    registered: metric(Boolean(registered), registered && registered.packages, registered && registered.weightGrams, '件'),
    unconfirmed: metric(Boolean(diff), diff && diff.packages, diff && diff.weightGrams, '件'),
    actual: actualMetric,
    estimateText: ESTIMATE_TEXT,
    source: {
      plannedPackages: numeric(source.plannedPackages),
      plannedWeightGrams: numeric(source.plannedWeightGrams),
      registered: registered || null,
      confirmedMatched: matched,
      confirmed: matched ? workList.confirmed : null,
      confirmedActual: actual,
      confirmedTripNo: actualMetric.tripNo,
      pendingDiff: diff,
      pendingBasis: diff ? 'matched_effective' : null,
    },
  };
}

function computeLineMetrics(order, line, workList) {
  const unit = line && line.measureMode === 'piece_weight' ? '件' : '包';
  const plan = metric(
    numeric(line && line.plannedPackages) !== null && numeric(line && line.plannedWeightGrams) !== null,
    numeric(line && line.plannedPackages),
    numeric(line && line.plannedWeightGrams),
    unit,
  );
  const registered = line ? registeredForLine(workList, line.id) : null;
  const actual = line ? lineConfirmedActual(workList, line.id) : null;
  const matched = Boolean(actual);
  const diff = pendingConfirmation(registered, actual, matched);
  const actualMetric = withConfirmedMeta(
    metric(Boolean(actual), actual && actual.packages, actual && actual.weightGrams, unit),
    workList,
    Boolean(actual),
  );
  return {
    plan,
    registered: metric(Boolean(registered), registered && registered.packages, registered && registered.weightGrams, unit),
    unconfirmed: metric(Boolean(diff), diff && diff.packages, diff && diff.weightGrams, unit),
    actual: actualMetric,
    estimateText: ESTIMATE_TEXT,
    source: {
      registered: registered || null,
      confirmedMatched: matched,
      confirmedLine: actual && line ? workList.confirmed.lines.find((item) => item && item.lineId === line.id) || null : null,
      confirmedActual: actual,
      confirmedTripNo: actualMetric.tripNo,
      pendingDiff: diff,
      pendingBasis: diff ? 'matched_effective' : null,
    },
  };
}

module.exports = {
  ESTIMATE_TEXT,
  CONFIRMED_ORDER_STATUSES,
  isOrderConfirmed,
  confirmedTripNo,
  confirmedActual,
  lineConfirmedActual,
  isEffectiveWorkItem,
  validWorkItems,
  registeredSummary,
  registeredForLine,
  pendingConfirmation,
  computeOrderMetrics,
  computeLineMetrics,
};
