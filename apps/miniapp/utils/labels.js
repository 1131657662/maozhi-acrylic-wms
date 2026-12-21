const ORDER_STATUS = {
  open: { label: '计划中', tone: 'info' },
  frozen: { label: '已结束扫码，待确认', tone: 'warning' },
  confirmed: { label: '已出库', tone: 'success' },
  partially_shipped: { label: '部分发货', tone: 'primary' },
  short_closed: { label: '已短关', tone: 'info' },
  voided: { label: '已作废', tone: 'danger' },
  cancelled: { label: '已撤销确认', tone: 'danger' },
  audited: { label: '历史单据', tone: 'info' },
  submit: { label: '历史已提交', tone: 'info' },
};

const ROLE_LABELS = { admin: '管理员', operator: '仓管员' };
const ENTRY_METHOD_LABELS = { scan: '扫码', manual: '手输', select: '选件重' };
const SOURCE_LABELS = { web: '网页端', pda: '手持终端', miniapp: '小程序' };
const WORK_ITEM_STATUS_LABELS = { active: '有效', revoked: '已撤回', replaced: '已被替换' };
const SESSION_STATUS_LABELS = { open: '进行中', closed: '已关闭' };
const MEASURE_MODE_LABELS = { package_tonne: '按包/吨', piece_weight: '按件重' };
const EVENT_ACTION_LABELS = {
  'session.created': '开始本趟作业',
  'session.closed': '结束本趟作业',
  'item.added': '新增一条记录',
  'item.revoked': '撤回一条记录',
  'item.replaced': '换包替换',
  'list.saved': '保存数量调整',
};
const REVIEW_REASON_LABELS = {
  directory_corrected: '目录商品已纠正，原记录保留待核对',
  product_changed: '当前目录商品归属或重量已变化，原记录待核对',
  unmapped: '条码在当前货主目录未映射商品，待核对',
  line_changed: '订单计划行或商品已变更，待核对',
  line_missing: '原计划行不存在或已结束，待核对',
  line_cancelled: '原计划行已取消，待核对',
  plan_changed: '订单计划已变更，待核对',
  device_mismatch: '设备提交信息与当前行不一致，待核对',
};
const POSTING_STATE_LABELS = {
  confirmed: '已入账',
  pending: '待入账',
  reversed: '已冲销',
  voided: '已作废',
  legacy: '历史单据',
};
const BILL_TYPE_LABELS = {
  sales: '销售出库',
  sample: '样品出库',
  purchase: '采购入库',
  return: '退货',
  other: '其他',
};
/**
 * LINK-UX-01：由 work-list confirmed（同趟、同原行、唯一作业版本、有效更正）派生的确认实发指标，
 * 可用时必须带权威趟次（confirmed.tripNo 或同会话 session.tripNo）；不得用当前活动趟冒充历史确认趟。
 * 未匹配/数量缺失仍是待确认（不显示伪确趟次）；已匹配但趟次缺失时明确提示趟次待确认。
 */
const CONFIRMED_ACTUAL_LABELS = {
  pending: 'Web 确认实发',
  tripUnknown: '确认实发（趟次待确认）',
};

function confirmedActualLabel(tripNo, available) {
  if (!available) return CONFIRMED_ACTUAL_LABELS.pending;
  const parsed = Number(tripNo);
  if (Number.isInteger(parsed) && parsed > 0) return `第${parsed}趟确认实发`;
  return CONFIRMED_ACTUAL_LABELS.tripUnknown;
}

function orderStatusLabel(status) {
  return (ORDER_STATUS[status] && ORDER_STATUS[status].label) || '状态待确认';
}

function orderStatusTone(status) {
  return (ORDER_STATUS[status] && ORDER_STATUS[status].tone) || 'info';
}

function roleLabel(role) {
  return ROLE_LABELS[role] || '角色待确认';
}

function entryMethodLabel(method) {
  return ENTRY_METHOD_LABELS[method] || '录入方式待确认';
}

function sourceLabel(source) {
  return SOURCE_LABELS[source] || '来源待确认';
}

function sessionStatusLabel(status) {
  return SESSION_STATUS_LABELS[status] || '本趟状态待确认';
}

function measureModeLabel(mode) {
  return MEASURE_MODE_LABELS[mode] || '计量方式待确认';
}

function eventActionLabel(action) {
  return EVENT_ACTION_LABELS[action] || '记录变更';
}

function billTypeLabel(billType) {
  return BILL_TYPE_LABELS[billType] || '类型待确认';
}

function reviewReasons(reasons) {
  const list = Array.isArray(reasons) ? reasons : [];
  const labels = [];
  list.forEach((reason) => {
    const text = REVIEW_REASON_LABELS[reason] || '有待核对项，请到网页端核实';
    if (!labels.includes(text)) labels.push(text);
  });
  return labels.length ? labels : ['有待核对项，请到网页端核实'];
}

function workItemStatusLabel(item) {
  if (item && item.status === 'active' && item.reviewStatus === 'pending') {
    return { label: '待核对', tone: 'warning' };
  }
  const status = item && item.status;
  if (status === 'active') return { label: WORK_ITEM_STATUS_LABELS.active, tone: 'success' };
  if (status === 'revoked') return { label: WORK_ITEM_STATUS_LABELS.revoked, tone: 'info' };
  if (status === 'replaced') return { label: WORK_ITEM_STATUS_LABELS.replaced, tone: 'info' };
  return { label: '状态待确认', tone: 'info' };
}

function inboundStatusLabel(receipt) {
  const posting = receipt && receipt.postingState;
  if (posting === 'legacy') {
    const status = receipt && receipt.status;
    if (status === 'confirmed') return '已入账（历史）';
    if (status === 'cancelled') return '已撤销确认';
    if (status === 'voided') return '已作废';
    return '历史单据';
  }
  if (posting && POSTING_STATE_LABELS[posting]) {
    if (posting === 'confirmed') return '已入账';
    return POSTING_STATE_LABELS[posting];
  }
  const status = receipt && receipt.status;
  if (status === 'confirmed') return '已入账';
  if (status === 'cancelled') return '已撤销确认';
  if (status === 'voided') return '已作废';
  return '单据状态待确认';
}

function inboundStatusTone(receipt) {
  const posting = receipt && receipt.postingState;
  if (posting === 'confirmed') return 'success';
  if (posting === 'pending') return 'warning';
  if (posting === 'reversed' || posting === 'voided') return 'danger';
  if (receipt && receipt.status === 'confirmed') return 'success';
  return 'info';
}

module.exports = {
  ORDER_STATUS,
  orderStatusLabel,
  orderStatusTone,
  roleLabel,
  entryMethodLabel,
  sourceLabel,
  sessionStatusLabel,
  measureModeLabel,
  eventActionLabel,
  billTypeLabel,
  reviewReasons,
  workItemStatusLabel,
  inboundStatusLabel,
  inboundStatusTone,
  CONFIRMED_ACTUAL_LABELS,
  confirmedActualLabel,
};
