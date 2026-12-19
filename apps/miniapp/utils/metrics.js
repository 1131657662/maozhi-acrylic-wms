const { formatTonnes, toFiniteNumber } = require('./format');

/**
 * 数量口径（P13WX-10）：
 * - 计划量：只取单据/行的计划字段。
 * - 已登记作业量：只取当前有效 work-list summary（active 且非待核对/撤回/替换），
 *   行级取同一有效集合在该行的合计；不读 scanPackages、facts、scanPackages。
 * - Web 确认实发：只取服务端已确认状态的 actual 字段；未确认返回 null，由页面显示“待确认”。
 * - 尚未确认量：同口径 max(已登记 - Web 确认实发, 0)，只做展示，不落库。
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

function confirmedActual(order) {
  if (!order || !isOrderConfirmed(order)) return null;
  const packages = numeric(order.actualPackages);
  const weightGrams = numeric(order.actualWeightGrams);
  if (packages === null || weightGrams === null) return null;
  return { packages, weightGrams };
}

function lineConfirmedActual(order, line) {
  if (!line || !isLineConfirmed(order, line)) return null;
  const packages = numeric(line.actualPackages);
  const weightGrams = numeric(line.actualWeightGrams);
  if (packages === null || weightGrams === null) return null;
  return { packages, weightGrams };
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

function pendingConfirmation(registered, actual) {
  if (!registered || !actual) return null;
  return {
    packages: Math.max(registered.packages - actual.packages, 0),
    weightGrams: Math.max(registered.weightGrams - actual.weightGrams, 0),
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

function unavailableMetric() {
  return metric(false);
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
  const actual = confirmedActual(source);
  const diff = pendingConfirmation(registered, actual);
  return {
    plan,
    registered: metric(Boolean(registered), registered && registered.packages, registered && registered.weightGrams, '件'),
    unconfirmed: metric(Boolean(diff), diff && diff.packages, diff && diff.weightGrams, '件'),
    actual: metric(Boolean(actual), actual && actual.packages, actual && actual.weightGrams, '包'),
    estimateText: ESTIMATE_TEXT,
    source: {
      plannedPackages: numeric(source.plannedPackages),
      plannedWeightGrams: numeric(source.plannedWeightGrams),
      registered: registered || null,
      confirmedActual: actual,
      pendingDiff: diff,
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
  const actual = lineConfirmedActual(order, line);
  const diff = pendingConfirmation(registered, actual);
  return {
    plan,
    registered: metric(Boolean(registered), registered && registered.packages, registered && registered.weightGrams, unit),
    unconfirmed: metric(Boolean(diff), diff && diff.packages, diff && diff.weightGrams, unit),
    actual: metric(Boolean(actual), actual && actual.packages, actual && actual.weightGrams, unit),
    estimateText: ESTIMATE_TEXT,
    source: {
      registered: registered || null,
      confirmedActual: actual,
      pendingDiff: diff,
    },
  };
}

module.exports = {
  ESTIMATE_TEXT,
  CONFIRMED_ORDER_STATUSES,
  isOrderConfirmed,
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
