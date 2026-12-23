/**
 * 本趟复核（review）只读展示视图：
 * - 只消费 presentReview() 的只读结果与原始 work-list（用于行计划、操作人、事件细节）；
 * - 不新增任何接口/写动作，不改 present.js / api.js；
 * - 把展示重排为：紧凑单头 + 本趟总量/待核对/计划摘要 + 按原行折叠/筛选（待核对优先）；
 * - 所有展示数据仍是只读 view-model，不改变确认/撤回/换包的数据路径与安全校验。
 */
const { formatKg, formatTonnesText, formatDateTime, toFiniteNumber } = require('./format');
const { entryMethodLabel, sourceLabel, eventActionLabel, measureModeLabel } = require('./labels');
const { productCodeText } = require('./product-code');

/** 用户可见文案清理：数据/安全字段不在这里改，只用于界面展示与提示。 */
const COPY_REPLACEMENTS = [
  ['作业清单', '本趟记录'],
  ['原待确认请求', '上一笔未确认操作'],
  ['待确认请求', '未确认操作'],
  ['作业身份', '本趟记录'],
  ['作业请求', '上一笔操作'],
  ['作业趟次', '原趟'],
  ['原作业次', '原趟'],
  ['旧作业次', '旧趟'],
  ['其他作业次', '其他趟'],
  ['作业次', '趟次'],
  ['作业项', '记录'],
  ['请求编号', '上一笔操作'],
  ['新造记录标识', '新编号'],
  ['记录标识', '编号'],
  ['UUID', '编号'],
  ['uuid', '编号'],
  ['幂等', ''],
  ['正文', '内容'],
  ['原文', '内容'],
  ['服务端', '系统'],
  ['写入', '登记'],
  ['改挂', '带到'],
];

/** 旧安全校验提示的展示对照（数据层保持既有语义与旧测试兼容，界面只显示业务短句）。 */
const EXACT_DISPLAY = {
  '当前没有可用的活动趟作业身份，请重新读取并按当前现场确认后再操作':
    '当前没有可用的活动趟，请重新读取并按当前现场确认后再操作',
  '当前没有可用的活动趟作业身份，请重新确认当前现场后再操作':
    '当前没有可用的活动趟，请重新确认当前现场后再操作',
  '当前没有可用的活动趟作业身份，请先重新读取并按当前现场确认后再换包。':
    '当前没有可用的活动趟，请先重新读取并按当前现场确认后再换包。',
  '该作业项属于旧作业次或其他作业次，不能挂到当前趟换包；请刷新清单后重试。':
    '该记录属于旧趟或其他趟，不能挂到当前趟换包；请刷新本趟记录后重试。',
  '原作业次已不是当前活动趟（旧作业次或旧趟），不能继续换包；请重新确认当前现场后再操作。':
    '原趟已不是当前活动趟，不能继续换包；请重新确认当前现场后再操作。',
  '换包目标不属于当前作业次，不能挂到当前趟；请关闭后重新选择。':
    '换包目标不属于当前趟，不能挂到当前趟；请关闭后重新选择。',
  '未找到要换包的有效作业项，请刷新清单后重试。':
    '未找到要换包的有效记录，请刷新本趟记录后重试。',
};

function businessCopy(text) {
  if (typeof text !== 'string' || !text) return '';
  if (EXACT_DISPLAY[text]) return EXACT_DISPLAY[text];
  let out = text;
  COPY_REPLACEMENTS.forEach(([from, to]) => {
    if (out.includes(from)) out = out.split(from).join(to);
  });
  return out.replace(/ {2,}/g, ' ').trim();
}

/** 复核错误/提示派生展示的固定业务兜底；原始错误仍在数据层保留（安全判定/旧测试兼容），界面只绑定派生字段。 */
const ERROR_FALLBACK = {
  load: '加载失败，请稍后重试',
  action: '操作未完成，请核对当前现场后再试',
  context: '当前现场已变化，请重新读取并按当前现场确认后再操作',
  replace: '换包未完成，请核对当前现场后再试',
  recovery: '操作结果待核对，请先核对本趟记录后再继续',
};

/**
 * 纯业务中文白名单：汉字 + 数字 + 中文标点/全角括号（及普通空格）。
 * 任意 ASCII 字母、ASCII 标点/符号、反斜线、换行/控制符、尖括号等均不可直接展示。
 */
const READABLE_BUSINESS_TEXT = /^[\u4e00-\u9fff0-9 \u3000，。、；：？！“”‘’（）《》〈〉【】〔〕「」『』…—–·～％／]+$/;

/**
 * 只把可确认的纯业务中文短句当作界面文案。
 * 机器码/API code（含中文夹码）、DB/SQL 标识、HTML/栈、换行/反斜线、空白或空串一律拒绝。
 */
function readableBusinessText(text) {
  const value = typeof text === 'string' ? text.trim() : '';
  if (!value) return '';
  if (!/[\u4e00-\u9fff]/.test(value)) return '';
  if (!READABLE_BUSINESS_TEXT.test(value)) return '';
  return value;
}

/**
 * 错误/提示的界面派生文案：原始文案（含任意 ASCII 字母/技术片段）不做业务语清理，
 * 直接判定为不可展示并回落到对应场景的固定业务兜底；仅无 ASCII 的纯业务中文才允许清理后保留。
 * 始终返回非空可读业务短句；原始文本只保留在数据层，不修改重试/取消/待确认/恢复/撤回/换包的安全语义。
 */
function errorDisplayText(text, fallback) {
  const readable = readableBusinessText(text) ? readableBusinessText(businessCopy(text)) : '';
  if (readable) return readable;
  const fallbackText = readableBusinessText(fallback) ? readableBusinessText(businessCopy(fallback)) : '';
  return fallbackText || ERROR_FALLBACK.action;
}

function cleanText(value, fallback) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback || '待确认';
}

function cleanOptional(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function pillTone(tone) {
  if (!tone || tone === 'info') return 'neutral';
  return tone;
}

function productLabel(name, model, fallback) {
  const base = cleanText(name, fallback || '商品名称待确认');
  const modelText = cleanOptional(model);
  return modelText ? `${base} · ${modelText}` : base;
}

function buildLineMeta(line) {
  if (!line) return '';
  const parts = [];
  if (line.measureMode === 'piece_weight' || line.measureMode === 'package_tonne') {
    parts.push(measureModeLabel(line.measureMode));
  }
  const contractNo = cleanOptional(line.contractNo);
  if (contractNo) parts.push(`合同 ${contractNo}`);
  const batchNo = cleanOptional(line.batchNo);
  if (batchNo) parts.push(`计划批号 ${batchNo}`);
  const grade = cleanOptional(line.grade);
  if (grade) parts.push(`计划等级 ${grade}`);
  return parts.join(' · ');
}

function planTextOf(line) {
  const packages = toFiniteNumber(line && line.plannedPackages);
  const weightGrams = toFiniteNumber(line && line.plannedWeightGrams);
  if (packages === null || weightGrams === null) return '计划待确认';
  const unit = line && line.measureMode === 'piece_weight' ? '件' : '包';
  return `计划 ${Math.round(packages)} ${unit} / ${formatTonnesText(weightGrams)}`;
}

function normalizeItem(item, raw, line) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const hasRaw = Object.keys(source).length > 0;
  const entryMethod = source.entryMethod || '';
  const isSelect = item.isSelect === true || entryMethod === 'select';
  const count = toFiniteNumber(source.pieceCount);
  const weightGrams = toFiniteNumber(source.weightGrams);
  let unit = '件';
  if (!isSelect) {
    unit = line && line.measureMode === 'package_tonne' ? '包' : '件';
  }
  let headline = '';
  let headlineMono = false;
  if (isSelect) {
    if (hasRaw) {
      const batchNo = cleanOptional(source.batchNo) || '未分批';
      const grade = cleanOptional(source.grade) || '未分级';
      headline = `批号 ${batchNo} · 等级 ${grade} · 件重 ${formatKg(source.unitWeightGrams)}`;
    } else {
      headline = cleanOptional(item.bucketText) || '选件重';
    }
  } else {
    const barcode = typeof source.barcode === 'string' ? source.barcode.trim() : '';
    if (barcode) {
      headline = `条码 ${barcode}`;
      headlineMono = true;
    } else {
      const fallbackCode = cleanOptional(item.barcodeText);
      headline =
        fallbackCode && !fallbackCode.includes('无条码')
          ? `条码 ${fallbackCode.replace(/^条码\s*/, '')}`
          : fallbackCode || '条码待确认';
      headlineMono = Boolean(fallbackCode && !fallbackCode.includes('无条码'));
    }
  }
  const operator = cleanOptional(source.recordedBy);
  const metaParts = [];
  const sourceText = source.source ? sourceLabel(source.source) : cleanOptional(item.sourceLabel);
  if (sourceText) metaParts.push(sourceText);
  if (operator) metaParts.push(`操作人 ${operator}`);
  if (item.recordedAtText) metaParts.push(item.recordedAtText);
  return Object.assign({}, item, {
    isSelect,
    headline,
    headlineMono,
    quantityText: count === null ? item.quantityText || '数量待确认' : `${Math.round(count)} ${unit}`,
    weightText: weightGrams === null ? item.weightText || '待确认' : formatTonnesText(weightGrams),
    countValue: count === null ? 0 : count,
    weightValue: weightGrams === null ? 0 : weightGrams,
    unit,
    operatorText: operator ? `操作人 ${operator}` : '',
    metaText: metaParts.join(' · '),
    statusPillTone: pillTone(item.statusTone),
    replaceLabel: isSelect ? '换包 · 改选件重' : '换包 · 新条码',
    reasonList: Array.isArray(item.reviewReasons) ? item.reviewReasons : [],
    historyNotes: [item.replacedByText, item.revokeReasonText, item.endedLineText]
      .map((value) => businessCopy(cleanOptional(value)))
      .filter(Boolean),
  });
}

function sumItems(items) {
  return (items || []).reduce(
    (acc, item) => {
      acc.pieces += Number(item.countValue) || 0;
      acc.weightGrams += Number(item.weightValue) || 0;
      return acc;
    },
    { pieces: 0, weightGrams: 0 },
  );
}

function buildEvent(event, lineById, lineByNo) {
  if (!event) return null;
  const detail = event.detail && typeof event.detail === 'object' ? event.detail : {};
  const action = event.action;
  let line = null;
  if (detail.lineId) line = lineById.get(String(detail.lineId)) || null;
  if (!line && detail.lineNo) line = lineByNo.get(Number(detail.lineNo)) || null;
  const reason = cleanOptional(detail.reason);
  const barcode = cleanOptional(detail.barcode);
  let text = '';
  if (action === 'session.created') {
    const attempt = detail.attemptNo ? `第 ${detail.attemptNo} 次` : '';
    const trip = detail.tripNo ? `第 ${detail.tripNo} 趟` : '';
    const prefix = [attempt, trip].filter(Boolean).join(' · ');
    text = prefix ? `${prefix} 开始记录` : '开始本趟记录';
  } else if (action === 'session.closed') {
    text = detail.attemptNo ? `第 ${detail.attemptNo} 次记录已结束` : '本趟记录已结束';
  } else if (action === 'item.added') {
    const parts = [];
    if (detail.lineNo) parts.push(`第 ${detail.lineNo} 行`);
    if (detail.entryMethod) parts.push(entryMethodLabel(detail.entryMethod));
    if (barcode) parts.push(`条码 ${barcode}`);
    if (detail.pieceCount) {
      const unit =
        detail.entryMethod === 'select'
          ? '件'
          : line && line.measureMode === 'package_tonne'
            ? '包'
            : '件';
      parts.push(`${detail.pieceCount} ${unit}`);
    }
    text = parts.length ? `新增：${parts.join(' · ')}` : '新增一条记录';
  } else if (action === 'item.revoked') {
    const lineText = detail.lineNo ? `第 ${detail.lineNo} 行` : '一条记录';
    text = `撤回：${lineText}${reason ? ` · 原因：${reason}` : ''}`;
  } else if (action === 'item.replaced') {
    const lineText = detail.lineNo ? `第 ${detail.lineNo} 行` : '一条记录';
    text = `换包：${lineText}${barcode ? ` · 原条码 ${barcode}` : ''}${reason ? ` · 原因：${reason}` : ''}`;
  } else if (action === 'list.saved') {
    const operations = toFiniteNumber(detail.operations);
    text = operations !== null ? `保存数量调整（${operations} 项）` : '保存数量调整';
  } else {
    text = '记录已变更';
  }
  const actor = cleanOptional(event.actor);
  const metaParts = [];
  if (event.channel) metaParts.push(sourceLabel(event.channel));
  if (actor) metaParts.push(`操作人 ${actor}`);
  return {
    id: event.id || `event-${action || 'unknown'}`,
    actionLabel: eventActionLabel(action),
    text,
    metaText: metaParts.join(' · '),
    timeText: formatDateTime(event.createdAt),
  };
}

function fromPresentedEvent(event) {
  return {
    id: event.id || '',
    actionLabel: event.actionLabel || '记录变更',
    text: businessCopy(event.text || ''),
    metaText: [event.channelLabel, event.actorText].map((value) => cleanOptional(value)).filter(Boolean).join(' · '),
    timeText: event.timeText || '—',
  };
}

function buildReviewView(view, raw, state) {
  if (!view) return null;
  const options = state && typeof state === 'object' ? state : {};
  const filter = ['all', 'pending', 'history'].includes(options.filter) ? options.filter : 'all';
  const overrides = options.expanded && typeof options.expanded === 'object' ? options.expanded : {};
  const selectedLineId = options.selectedLineId ? String(options.selectedLineId) : '';
  const rawWorkList = raw && typeof raw === 'object' ? raw : {};
  const rawItems = Array.isArray(rawWorkList.items) ? rawWorkList.items : [];
  const rawById = new Map();
  rawItems.forEach((item) => {
    if (item && item.id) rawById.set(item.id, item);
  });
  const rawLines = Array.isArray(rawWorkList.lines) ? rawWorkList.lines : [];
  const headerFieldRows = Array.isArray(options.headerFieldRows)
    ? options.headerFieldRows.slice()
    : [];
  const headerOwnerFieldRows = Array.isArray(options.headerOwnerFieldRows)
    ? options.headerOwnerFieldRows.slice()
    : [];
  const lineFieldRowsById =
    options.lineFieldRowsById && typeof options.lineFieldRowsById === 'object'
      ? options.lineFieldRowsById
      : {};
  const lineProductFieldRowsById =
    options.lineProductFieldRowsById && typeof options.lineProductFieldRowsById === 'object'
      ? options.lineProductFieldRowsById
      : {};
  const lineBatchFieldRowsById =
    options.lineBatchFieldRowsById && typeof options.lineBatchFieldRowsById === 'object'
      ? options.lineBatchFieldRowsById
      : {};
  function fieldRowsForLine(lineId) {
    if (!lineId) return [];
    const rows =
      typeof lineFieldRowsById.get === 'function'
        ? lineFieldRowsById.get(lineId)
        : lineFieldRowsById[lineId];
    return Array.isArray(rows) ? rows.slice() : [];
  }
  function objectFieldRowsForLine(rowsById, lineId) {
    if (!lineId) return [];
    const rows =
      typeof rowsById.get === 'function' ? rowsById.get(lineId) : rowsById[lineId];
    return Array.isArray(rows) ? rows.slice() : [];
  }
  const groups = [];
  const byKey = new Map();
  const byLineId = new Map();
  const byLineNo = new Map();

  function addGroup(line, order, fallbackProduct) {
    const lineNo = Number(line && line.lineNo) || 0;
    const lineId = line && line.id ? String(line.id) : '';
    const key = lineId ? `line:${lineId}` : `line-no:${lineNo}`;
    const existing = byKey.get(key);
    if (existing) return existing;
    const rawLine = line && typeof line === 'object' ? line : {};
    const product = productLabel(
      rawLine.productName,
      rawLine.productModel,
      cleanOptional(fallbackProduct) || '商品名称待确认',
    );
    const group = {
      key,
      lineId,
      lineNo,
      order: Number.isFinite(order) ? order : groups.length,
      rawLine,
      lineChip: lineNo ? `第 ${lineNo} 行` : '原行待确认',
      productLabel: product,
      goodsCodeText: productCodeText(rawLine.productCode),
      planText: planTextOf(rawLine),
      lineMetaText: buildLineMeta(rawLine),
      validItems: [],
      pendingItems: [],
      historyItems: [],
    };
    groups.push(group);
    byKey.set(key, group);
    if (lineId) byLineId.set(lineId, group);
    if (lineNo && !byLineNo.has(lineNo)) byLineNo.set(lineNo, group);
    return group;
  }

  rawLines.forEach((line, index) => {
    if (line && typeof line === 'object') addGroup(line, index, '');
  });

  function groupForItem(item) {
    if (!item) return null;
    if (item.lineId) {
      const found = byLineId.get(String(item.lineId));
      if (found) return found;
    }
    if (item.lineNo) {
      const found = byLineNo.get(Number(item.lineNo));
      if (found) return found;
    }
    const fallbackLine = {
      id: item.lineId || '',
      lineNo: Number(item.lineNo) || 0,
      productName: item.productLabel || '',
      productModel: '',
      measureMode: '',
      plannedPackages: null,
      plannedWeightGrams: null,
    };
    return addGroup(fallbackLine, rawLines.length + groups.length, item.productLabel || '');
  }

  const validPresented = Array.isArray(view.validItems) ? view.validItems : [];
  const pendingPresented = Array.isArray(view.pendingItems) ? view.pendingItems : [];
  const historyPresented = Array.isArray(view.historyItems) ? view.historyItems : [];
  const buckets = [
    ['validItems', validPresented],
    ['pendingItems', pendingPresented],
    ['historyItems', historyPresented],
  ];
  buckets.forEach(([field, list]) => {
    list.forEach((item) => {
      const group = groupForItem(item);
      if (!group) return;
      const rawItem = rawById.get(item.id) || {};
      group[field].push(normalizeItem(item, rawItem, group.rawLine));
    });
  });

  const filterCounts = {
    all: groups.length,
    pending: 0,
    history: 0,
  };
  const prepared = groups.map((group) => {
    const hasPending = group.pendingItems.length > 0;
    const hasValid = group.validItems.length > 0;
    const historyCount = group.historyItems.length;
    if (hasPending) filterCounts.pending += 1;
    if (historyCount > 0) filterCounts.history += 1;
    const totals = sumItems(group.validItems);
    const unit = hasValid
      ? group.validItems[0].unit
      : group.rawLine && group.rawLine.measureMode === 'package_tonne'
        ? '包'
        : '件';
    let statusLabel = '尚未登记';
    let statusTone = 'neutral';
    if (hasPending) {
      statusLabel = '待核对';
      statusTone = 'warning';
    } else if (hasValid) {
      statusLabel = '已登记';
      statusTone = 'success';
    }
    const isSelectedLine = Boolean(group.lineId && selectedLineId && group.lineId === selectedLineId);
    const lineView = {
      key: group.key,
      lineId: group.lineId,
      lineNo: group.lineNo,
      order: group.order,
      lineChip: group.lineChip,
      productLabel: group.productLabel,
      goodsCodeText: group.goodsCodeText,
      fieldRows: fieldRowsForLine(group.lineId),
      planText: group.planText,
      registeredText: `已记 ${Math.round(totals.pieces)} ${unit} / ${formatTonnesText(totals.weightGrams)}`,
      lineMetaText: group.lineMetaText,
      statusLabel,
      statusTone,
      hasPending,
      hasValid,
      hasHistory: historyCount > 0,
      validCount: group.validItems.length,
      pendingCount: group.pendingItems.length,
      historyCount,
      validItems: group.validItems,
      pendingItems: group.pendingItems,
      historyItems: group.historyItems,
      isSelectedLine,
      measureMode: group.rawLine && group.rawLine.measureMode ? group.rawLine.measureMode : '',
      expanded: false,
    };
    const productFieldRows = objectFieldRowsForLine(lineProductFieldRowsById, group.lineId);
    const batchFieldRows = objectFieldRowsForLine(lineBatchFieldRowsById, group.lineId);
    if (productFieldRows.length) lineView.productFieldRows = productFieldRows;
    if (batchFieldRows.length) lineView.batchFieldRows = batchFieldRows;
    return lineView;
  });

  const visible = prepared.filter((group) => {
    if (filter === 'pending') return group.hasPending;
    if (filter === 'history') return group.hasHistory;
    return true;
  });
  const priorityOf = (group) => (group.hasPending ? 0 : group.hasValid ? 1 : 2);
  visible.sort((left, right) => {
    if (filter === 'all') {
      const pLeft = priorityOf(left);
      const pRight = priorityOf(right);
      if (pLeft !== pRight) return pLeft - pRight;
    }
    return left.order - right.order;
  });
  visible.forEach((group) => {
    const override = Object.prototype.hasOwnProperty.call(overrides, group.key)
      ? overrides[group.key]
      : null;
    group.expanded = override === null ? group.hasPending || group.isSelectedLine : Boolean(override);
  });

  const filters = [
    { key: 'all', label: '全部', count: filterCounts.all },
    { key: 'pending', label: '待核对', count: filterCounts.pending },
    { key: 'history', label: '已撤回/替换', count: filterCounts.history },
  ].map((item) =>
    Object.assign({}, item, {
      active: item.key === filter,
      warn: item.key === 'pending' && item.count > 0 && item.key !== filter,
    }),
  );

  const metrics = view.metrics || {};
  const summary = view.summary || {};
  const pendingCountTotal = pendingPresented.length;
  let events = [];
  if (Array.isArray(rawWorkList.events)) {
    const eventLineById = new Map();
    const eventLineByNo = new Map();
    groups.forEach((group) => {
      if (group.lineId) eventLineById.set(group.lineId, group.rawLine);
      if (group.lineNo && !eventLineByNo.has(group.lineNo)) eventLineByNo.set(group.lineNo, group.rawLine);
    });
    events = rawWorkList.events
      .map((event) => buildEvent(event, eventLineById, eventLineByNo))
      .filter(Boolean);
  } else if (Array.isArray(view.events)) {
    events = view.events.map(fromPresentedEvent);
  }

  const reviewView = {
    statusPillTone: pillTone(view.statusTone),
    registeredDisplay: metrics.registered && metrics.registered.displayText ? metrics.registered.displayText : '待确认',
    planDisplay: metrics.plan && metrics.plan.displayText ? metrics.plan.displayText : '待确认',
    actualDisplay: metrics.actual && metrics.actual.displayText ? metrics.actual.displayText : '待确认',
    actualLabel: metrics.actual && metrics.actual.label ? metrics.actual.label : 'Web 确认实发',
    unconfirmedDisplay:
      metrics.unconfirmed && metrics.unconfirmed.displayText ? metrics.unconfirmed.displayText : '待确认',
    estimateText: metrics.estimateText || '暂无可验证估算',
    pendingSummary: `${summary.pendingCountText || `${pendingCountTotal} 项`} · ${
      summary.pendingPackagesText || '0 件'
    } / ${summary.pendingWeightText || '0.0000 吨'}`,
    validCountTotal: validPresented.length,
    pendingCountTotal,
    hasPendingTotal: pendingCountTotal > 0,
    historyCountTotal: historyPresented.length,
    filter,
    filters,
    totalLineCount: prepared.length,
    visibleLineCount: visible.length,
    lines: visible,
    headerFieldRows,
    events,
    eventsCount: events.length,
    eventsExpanded: Boolean(options.eventsExpanded) && events.length > 0,
  };
  if (headerOwnerFieldRows.length) reviewView.headerOwnerFieldRows = headerOwnerFieldRows;
  return reviewView;
}

module.exports = {
  businessCopy,
  errorDisplayText,
  ERROR_FALLBACK,
  readableBusinessText,
  buildReviewView,
};
