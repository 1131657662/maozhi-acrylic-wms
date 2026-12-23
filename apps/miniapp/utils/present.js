const {
  formatKg,
  formatTonnesText,
  formatDateTime,
  formatDate,
  toFiniteNumber,
} = require('./format');
const {
  orderStatusLabel,
  orderStatusTone,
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
  roleLabel,
} = require('./labels');
const {
  computeOrderMetrics,
  computeLineMetrics,
  validWorkItems,
} = require('./metrics');
const {
  activeTripFromWorkList,
  sessionMatchesActiveTrip,
  presentSiteContext,
} = require('./work-context');
const { productCodeText } = require('./product-code');

function cleanText(value, fallback) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback || '待确认';
}

function cleanOptional(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function productLabel(name, model) {
  const label = cleanText(name, '商品名称待确认');
  return model ? `${label} · ${model}` : label;
}

function uniqueJoin(values, fallback) {
  const result = [];
  (values || []).forEach((value) => {
    const text = cleanOptional(value);
    if (text && !result.includes(text)) result.push(text);
  });
  return result.length ? result.join('、') : fallback;
}

const TASK_STATE_LABELS = {
  pending: '待开始',
  working: '记录中',
  confirmed: '已确认',
  other: '其他',
};

function statusPillTone(tone) {
  if (!tone || tone === 'info') return 'neutral';
  return tone;
}

function cleanBusinessCode(value) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** 仅采用明确配置的货主业务编码；不把内部 productCode 暴露为业务编码。 */
function businessCodeOf(line) {
  if (!line || typeof line !== 'object') return '';
  const direct = [
    line.businessCode,
    line.businessProductCode,
    line.ownerProductCode,
    line.productBusinessCode,
  ];
  for (const value of direct) {
    const code = cleanBusinessCode(value);
    if (code) return code;
  }
  const custom = line.customFields && typeof line.customFields === 'object' ? line.customFields : {};
  const keys = [
    'businessCode',
    'businessProductCode',
    'ownerProductCode',
    'productBusinessCode',
    'business_code',
    'owner_product_code',
  ];
  for (const key of keys) {
    const code = cleanBusinessCode(custom[key]);
    if (code) return code;
  }
  return '';
}

function zeroTripWorkList(workList) {
  return Object.assign({}, workList, {
    items: [],
    events: [],
    summary: {
      itemCount: 0,
      packages: 0,
      weightGrams: 0,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
  });
}

/**
 * 详情/列表展示口径：正常单据只在当前活动趟存在且最新会话与该活动趟匹配（open、同趟/同车/同趟号）
 * 时采用 work-list 的 summary/items；否则本趟按零口径展示，保留 confirmed 实发块。
 * - frozen：保持 R4 历史口径不变；
 * - 旧服务无 context：保持 R4 兼容口径；
 * - 活动趟存在但尚无会话：可查看本趟（空记录），已有不匹配旧会话或无活动趟时不开放旧趟入口。
 */
function resolveTripWorkList(order, workList) {
  if (!workList) {
    return { workList: null, hasActiveTrip: false, canViewTrip: true, currentTripMatched: false };
  }
  const hasContext = Boolean(workList.context && typeof workList.context === 'object');
  const activeTrip = hasContext ? activeTripFromWorkList(workList) : null;
  const frozen = Boolean(order && order.status === 'frozen');
  if (frozen || !hasContext) {
    return {
      workList,
      hasActiveTrip: hasContext ? Boolean(activeTrip) : false,
      canViewTrip: true,
      currentTripMatched: false,
    };
  }
  const session = workList.session;
  if (activeTrip && sessionMatchesActiveTrip(session, activeTrip)) {
    return { workList, hasActiveTrip: true, canViewTrip: true, currentTripMatched: true };
  }
  return {
    workList: zeroTripWorkList(workList),
    hasActiveTrip: Boolean(activeTrip),
    canViewTrip: Boolean(activeTrip) && !session,
    currentTripMatched: false,
  };
}

function presentOrderSummary(order, workList) {
  if (!order) return null;
  const tripScope = resolveTripWorkList(order, workList);
  const effectiveWorkList = tripScope.workList;
  const statusTone = orderStatusTone(order.status);
  const taskState = ['pending', 'working', 'confirmed', 'other'].includes(order.taskState)
    ? order.taskState
    : '';
  const rawSameCount = Number(order.sameVehicleCount);
  const sameVehicleCount =
    Number.isFinite(rawSameCount) && rawSameCount > 0 ? Math.floor(rawSameCount) : 0;
  const lineCount =
    effectiveWorkList && Array.isArray(effectiveWorkList.lines) ? effectiveWorkList.lines.length : 0;
  let taskTagText = '';
  if (taskState === 'working' && order.status !== 'frozen') taskTagText = '记录中';
  else if (order.status === 'partially_shipped' && taskState === 'pending') taskTagText = '待开始';
  return {
    id: order.id,
    orderNo: cleanText(order.orderNo, '单号待确认'),
    statusLabel: orderStatusLabel(order.status),
    statusTone,
    statusPillTone: statusPillTone(statusTone),
    taskState,
    taskStateLabel: TASK_STATE_LABELS[taskState] || '',
    taskTagText,
    taskTagTone: taskTagText === '记录中' ? 'success' : 'neutral',
    sameVehicleCount,
    sameVehicleText: sameVehicleCount > 1 ? `同车 ${sameVehicleCount} 单` : '',
    lineCount,
    lineCountText: lineCount > 0 ? `${lineCount} 行商品` : '',
    customerName: cleanText(order.customerName, '收货方待确认'),
    vehicleNo: cleanText(order.vehicleNo, '车号待确认'),
    hasVehicleNo: typeof order.vehicleNo === 'string' && order.vehicleNo.trim() !== '',
    ownerName: cleanText(order.ownerName, '货主待确认'),
    warehouseName: cleanText(order.warehouseName, '仓库待确认'),
    hasActiveTrip: tripScope.hasActiveTrip,
    canViewTrip: tripScope.canViewTrip,
    metrics: computeOrderMetrics(order, effectiveWorkList),
  };
}

function presentLine(order, line, workList, index, workLine) {
  const lineNo = (workLine && workLine.lineNo) || line.lineNo || index + 1;
  const measureMode = line.measureMode || (workLine && workLine.measureMode) || '';
  const batchNo = line.batchNo || (workLine && workLine.batchNo) || '';
  const grade = line.grade || (workLine && workLine.grade) || '';
  const metrics = computeLineMetrics(order, line, workList);
  const items = workList && Array.isArray(workList.items) ? workList.items : null;
  const pendingItems = items
    ? items.filter(
        (item) =>
          item &&
          item.lineId === line.id &&
          item.status === 'active' &&
          item.reviewStatus === 'pending',
      )
    : [];
  let lineState = 'unknown';
  if (items) {
    if (pendingItems.length > 0) lineState = 'pending';
    else if (
      metrics.registered.available &&
      metrics.source.registered &&
      metrics.source.registered.packages > 0
    ) {
      lineState = 'registered';
    } else {
      lineState = 'unregistered';
    }
  }
  const stateLabel =
    lineState === 'pending'
      ? '有待核对'
      : lineState === 'registered'
        ? '已登记'
        : lineState === 'unregistered'
          ? '尚未登记'
          : '登记状态待确认';
  const businessCode = businessCodeOf(line);
  const contractNo = cleanOptional(line.contractNo);
  const metaParts = [`原单第 ${lineNo} 行`];
  if (contractNo) metaParts.push(`合同 ${contractNo}`);
  if (businessCode) metaParts.push(`编码 ${businessCode}`);
  return {
    id: line.id,
    lineNo,
    sourceIndex: index,
    metaText: metaParts.join(' · '),
    productNameText: cleanText(line.productName, '商品名称待确认'),
    productLabel: productLabel(line.productName, line.productModel),
    productModel: cleanOptional(line.productModel),
    productModelText: cleanOptional(line.productModel),
    measureMode,
    measureModeLabel: measureModeLabel(measureMode),
    isPieceWeight: measureMode === 'piece_weight',
    planBatchText: batchNo || '不限制',
    planGradeText: grade || '不限制',
    contractNoText: contractNo,
    businessCodeText: businessCode,
    goodsCodeText: productCodeText(line.productCode),
    memoText: cleanOptional(line.memo),
    lineState,
    stateLabel,
    stateTone:
      lineState === 'registered' ? 'success' : lineState === 'pending' ? 'warning' : 'muted',
    pendingCount: pendingItems.length,
    metrics,
  };
}

function presentTripSummary(workList) {
  const summary = workList && workList.summary;
  const packages = toFiniteNumber(summary && summary.packages);
  const weightGrams = toFiniteNumber(summary && summary.weightGrams);
  const pendingReview = summary && summary.pendingReview;
  const pendingCount = Number(pendingReview && pendingReview.itemCount) || 0;
  if (packages === null || weightGrams === null) {
    return {
      available: false,
      packagesText: '待确认',
      weightText: '待确认',
      displayText: '待确认',
      pendingCount,
    };
  }
  const packagesText = `${Math.round(packages)} 包`;
  const weightText = formatTonnesText(weightGrams);
  return {
    available: true,
    packagesText,
    weightText,
    displayText: `${packagesText} / ${weightText}`,
    pendingCount,
  };
}

function presentDetail(order, workList) {
  if (!order) return null;
  const tripScope = resolveTripWorkList(order, workList);
  const effectiveWorkList = tripScope.workList;
  const summary = presentOrderSummary(order, workList);
  const workLineMap = new Map(
    ((effectiveWorkList && effectiveWorkList.lines) || []).map((line) => [line.id, line]),
  );
  const lines = (Array.isArray(order.lines) ? order.lines : []).map((line, index) =>
    presentLine(order, line, effectiveWorkList, index, workLineMap.get(line.id)),
  );
  return Object.assign(summary, {
    lines,
    lineCount: lines.length,
    hasMultipleLines: lines.length > 1,
    hasBusinessCodeSort: lines.some((line) => Boolean(line.businessCodeText)),
    tripSummary: presentTripSummary(effectiveWorkList),
  });
}

/** 同车分卡：键包含车号 + 收货方；同车不同收货方绝不合并，车号缺失时按单隔离。 */
function groupOutboundCards(orders) {
  const groups = [];
  const byKey = new Map();
  (orders || []).forEach((order) => {
    if (!order) return;
    const vehicle = order.vehicleNo || '车号待确认';
    const customer = order.customerName || '收货方待确认';
    const key = `${vehicle}||${customer}||${order.hasVehicleNo || order.vehicleNo !== '车号待确认' ? '' : order.id}`;
    if (!byKey.has(key)) {
      const group = {
        key,
        vehicleNo: vehicle,
        customerName: customer,
        ownerText: '',
        warehouseText: '',
        orders: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    byKey.get(key).orders.push(order);
  });
  groups.forEach((group) => {
    group.ownerText = uniqueJoin(group.orders.map((order) => order.ownerName), '货主待确认');
    group.warehouseText = uniqueJoin(group.orders.map((order) => order.warehouseName), '仓库待确认');
  });
  return groups;
}

function normalizeGrade(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function presentWorkItem(item) {
  const isSelect = item.entryMethod === 'select';
  const status = workItemStatusLabel(item);
  const reviewPending = item.status === 'active' && item.reviewStatus === 'pending';
  return {
    id: item.id,
    sessionId: item.sessionId,
    lineId: item.lineId,
    lineNo: item.lineNo || 0,
    rawStatus: item.status,
    productLabel: productLabel(item.productName, item.productModel),
    entryMethodLabel: entryMethodLabel(item.entryMethod),
    isSelect,
    hasBarcode: Boolean(item.barcode),
    barcodeText: item.barcode ? item.barcode : '无条码（选件重）',
    quantityText: `${Number(item.pieceCount) || 0} 件`,
    weightText: formatTonnesText(item.weightGrams),
    weightNote: isSelect ? '按实际桶件重计算' : '目录参考重量预填，不证明库存桶',
    pieceWeightText: formatKg(item.unitWeightGrams),
    batchNoText: isSelect ? item.batchNo || '未分批' : '未确认',
    gradeText: isSelect ? item.grade || '未分级' : '未确认',
    bucketText: isSelect
      ? `批号 ${item.batchNo || '未分批'} · 等级 ${item.grade || '未分级'} · 件重 ${formatKg(item.unitWeightGrams)}`
      : '批号 未确认 · 等级 未确认',
    bucketNote: isSelect
      ? '实际桶来源；Web 确认仍以当前库存为准'
      : '条码预填，未选定实际件重桶',
    sourceLabel: sourceLabel(item.source),
    statusLabel: status.label,
    statusTone: status.tone,
    reviewPending,
    reviewReasons: reviewPending ? reviewReasons(item.reviewReasons) : [],
    revokeReasonText: cleanOptional(item.revokeReason) ? `原因：${cleanOptional(item.revokeReason)}` : '',
    recordedAtText: formatDateTime(item.recordedAt),
    endedAtText: item.endedAt ? formatDateTime(item.endedAt) : '',
    endedLineText: item.endedAt ? `结束时间：${formatDateTime(item.endedAt)}` : '',
  };
}

function presentEvent(event) {
  const detail = event && event.detail && typeof event.detail === 'object' ? event.detail : {};
  let text = '';
  if (event.action === 'session.created') {
    const attempt = detail.attemptNo ? `第 ${detail.attemptNo} 次作业` : '作业次';
    const trip = detail.tripNo ? `（第 ${detail.tripNo} 趟）` : '';
    text = `${attempt}已创建${trip}`;
  } else if (event.action === 'session.closed') {
    text = detail.attemptNo ? `第 ${detail.attemptNo} 次作业次已关闭` : '作业次已关闭';
  } else if (event.action === 'item.added') {
    const pieces = [];
    if (detail.lineNo) pieces.push(`第 ${detail.lineNo} 行`);
    if (detail.entryMethod) pieces.push(entryMethodLabel(detail.entryMethod));
    if (typeof detail.barcode === 'string' && detail.barcode) pieces.push(`条码 ${detail.barcode}`);
    if (detail.pieceCount) pieces.push(`${detail.pieceCount} 件`);
    text = pieces.length ? `新增：${pieces.join(' · ')}` : '新增作业项';
  } else if (event.action === 'item.revoked') {
    const line = detail.lineNo ? `第 ${detail.lineNo} 行` : '作业项';
    const reason = cleanOptional(detail.reason);
    text = `撤回${line}${reason ? ` · 原因：${reason}` : ''}`;
  } else if (event.action === 'item.replaced') {
    const line = detail.lineNo ? `第 ${detail.lineNo} 行` : '作业项';
    const reason = cleanOptional(detail.reason);
    const barcode = cleanOptional(detail.barcode);
    text = `换包${line}${barcode ? ` · 原条码 ${barcode}` : ''}${reason ? ` · 原因：${reason}` : ''}`;
  } else if (event.action === 'list.saved') {
    const operations = toFiniteNumber(detail.operations);
    text = operations !== null ? `整单保存 ${operations} 项操作` : '整单保存作业清单';
  } else {
    text = '作业记录变更';
  }
  return {
    id: event.id,
    actionLabel: eventActionLabel(event.action),
    text,
    actorText: cleanOptional(event.actor) ? `操作人：${cleanOptional(event.actor)}` : '',
    channelLabel: sourceLabel(event.channel),
    timeText: formatDateTime(event.createdAt),
  };
}

function findReplacedTarget(rawItems, replacedByItemId) {
  if (!replacedByItemId) return null;
  return (
    (rawItems || []).find((item) => item && item.id === replacedByItemId) || null
  );
}

function presentReview(order, workList, selectedLineId, siteOverride) {
  if (!workList) return null;
  const rawItems = Array.isArray(workList.items) ? workList.items : [];
  const views = rawItems.map((item) => {
    const view = presentWorkItem(item);
    if (item.replacedByItemId) {
      const target = findReplacedTarget(rawItems, item.replacedByItemId);
      view.replacedByText = target
        ? `已换包为新记录：第 ${target.lineNo || '?'} 行 · ${target.barcode || '选件重'} · ${target.pieceCount} 件`
        : '已换包为新记录（原记录保留为历史）';
    } else {
      view.replacedByText = '';
    }
    return view;
  });
  const validItems = views.filter((item) => item.rawStatus === 'active' && !item.reviewPending);
  const pendingItems = views.filter((item) => item.reviewPending);
  const historyItems = views.filter((item) => item.rawStatus === 'revoked' || item.rawStatus === 'replaced');
  const summary = workList.summary || {};
  const pendingSummary = summary.pendingReview || {};
  const session = workList.session;
  const orderLike = order || {
    plannedPackages: (workList.lines || []).reduce((sum, line) => sum + (Number(line.plannedPackages) || 0), 0),
    plannedWeightGrams: (workList.lines || []).reduce((sum, line) => sum + (Number(line.plannedWeightGrams) || 0), 0),
    status: '',
  };
  const site = siteOverride || presentSiteContext(order, workList);
  const workLines = Array.isArray(workList.lines) ? workList.lines : [];
  const orderLines = order && Array.isArray(order.lines) ? order.lines : [];
  const selectedWorkLine = selectedLineId ? workLines.find((line) => line && line.id === selectedLineId) || null : null;
  const selectedOrderLine = selectedLineId ? orderLines.find((line) => line && line.id === selectedLineId) || null : null;
  let originalLineLabel = '';
  if (selectedWorkLine || selectedOrderLine) {
    const lineNo = (selectedOrderLine && selectedOrderLine.lineNo) || (selectedWorkLine && selectedWorkLine.lineNo) || '?';
    const lineName = (selectedOrderLine && productLabel(selectedOrderLine.productName, selectedOrderLine.productModel)) ||
      (selectedWorkLine && productLabel(selectedWorkLine.productName, selectedWorkLine.productModel)) || '商品待确认';
    originalLineLabel = `第 ${lineNo} 行 · ${lineName}`;
  }
  return {
    orderNo: cleanText(workList.order && workList.order.orderNo, '单号待确认'),
    statusLabel: orderStatusLabel(workList.order && workList.order.status),
    statusTone: orderStatusTone(workList.order && workList.order.status),
    customerName: site.customerName,
    ownerName: site.ownerName,
    warehouseName: site.warehouseName,
    vehicleNo: site.vehicleNo,
    tripLabel: site.tripLabel,
    originalLineLabel,
    metrics: computeOrderMetrics(orderLike, workList),
    summary: {
      itemCountText: `${Number(summary.itemCount) || 0} 项`,
      packagesText: `${Number(summary.packages) || 0} 件`,
      weightText: formatTonnesText(summary.weightGrams || 0),
      pendingCountText: `${Number(pendingSummary.itemCount) || 0} 项`,
      pendingPackagesText: `${Number(pendingSummary.packages) || 0} 件`,
      pendingWeightText: formatTonnesText(pendingSummary.weightGrams || 0),
    },
    sessionInfo: session
      ? {
          statusLabel: sessionStatusLabel(session.status),
          statusTone: session.status === 'open' ? 'primary' : 'info',
          attemptText: `第 ${session.attemptNo || 1} 次作业`,
          tripText: site.tripLabel,
          vehicleText: site.vehicleNo,
          createdAtText: formatDateTime(session.createdAt),
          updatedAtText: formatDateTime(session.updatedAt),
        }
      : null,
    validItems,
    pendingItems,
    historyItems,
    events: (Array.isArray(workList.events) ? workList.events : []).map(presentEvent),
  };
}

function selectedByBucket(workList, lineId, excludeItemId) {
  const map = new Map();
  validWorkItems(workList)
    .filter(
      (item) =>
        item.entryMethod === 'select' &&
        item.lineId === lineId &&
        (!excludeItemId || item.id !== excludeItemId),
    )
    .forEach((item) => {
      const key = `${item.batchId || ''}|${normalizeGrade(item.grade)}|${item.unitWeightGrams}`;
      map.set(key, (map.get(key) || 0) + (Number(item.pieceCount) || 0));
    });
  return map;
}

function presentBucketOptions(options, lineId, orderLine, workList, excludeItemId) {
  if (!options || !Array.isArray(options.lines)) return null;
  const found = options.lines.find((line) => line.lineId === lineId);
  if (!found) return null;
  // 换包（replace）时被替换的原项仍处于 active，不能把它算作“其他已选”占用候选库存。
  const selected = selectedByBucket(workList, lineId, excludeItemId || '');
  const buckets = (Array.isArray(found.buckets) ? found.buckets : []).map((bucket) => {
    const batchId = bucket.batchId || null;
    const grade = bucket.grade === null || bucket.grade === undefined ? null : String(bucket.grade);
    const pieceWeightGrams = Number(bucket.pieceWeightGrams);
    const key =
      bucket.id ||
      `${lineId}:${batchId || ''}:${grade || ''}:${pieceWeightGrams}`;
    const mapKey = `${batchId || ''}|${normalizeGrade(grade)}|${pieceWeightGrams}`;
    const alreadySelectedPieces = selected.get(mapKey) || 0;
    const pieces = Number(bucket.pieces) || 0;
    const availablePieces = Math.max(pieces - alreadySelectedPieces, 0);
    const bucketByObject =
      bucket.customFieldsByObject &&
      typeof bucket.customFieldsByObject === 'object' &&
      !Array.isArray(bucket.customFieldsByObject)
        ? bucket.customFieldsByObject
        : {};
    const bucketOrder =
      bucket.customFieldOrderByObject &&
      typeof bucket.customFieldOrderByObject === 'object' &&
      Array.isArray(bucket.customFieldOrderByObject.product)
        ? { product: bucket.customFieldOrderByObject.product.slice() }
        : { product: [] };
    const bucketSearchKeys =
      bucket.customFieldSearchKeysByObject &&
      typeof bucket.customFieldSearchKeysByObject === 'object'
        ? {
            product: Array.isArray(bucket.customFieldSearchKeysByObject.product)
              ? bucket.customFieldSearchKeysByObject.product.slice()
              : [],
            batch: Array.isArray(bucket.customFieldSearchKeysByObject.batch)
              ? bucket.customFieldSearchKeysByObject.batch.slice()
              : [],
          }
        : { product: [], batch: [] };
    return {
      key,
      batchId,
      grade,
      batchNoText: bucket.batchNo || '未分批',
      gradeText: bucket.grade || '未分级',
      pieceWeightGrams,
      pieceWeightText: formatKg(pieceWeightGrams),
      pieces,
      piecesText: `${pieces} 件`,
      weightText: formatTonnesText(bucket.weightGrams),
      alreadySelectedPieces,
      availablePieces,
      selectable: availablePieces > 0,
      availableText:
        alreadySelectedPieces > 0
          ? `候选可用 ${pieces} 件；本趟已选 ${alreadySelectedPieces} 件；还可选 ${availablePieces} 件`
          : `候选可用 ${pieces} 件`,
      customFieldsByObject: Object.assign({}, bucketByObject),
      customFieldOrderByObject: bucketOrder,
      customFieldSearchKeysByObject: bucketSearchKeys,
    };
  });
  return {
    lineId: found.lineId,
    productLabel: productLabel(found.productName || (orderLine && orderLine.productName), orderLine && orderLine.productModel),
    measureMode: found.measureMode,
    measureModeLabel: measureModeLabel(found.measureMode),
    planBatchText: found.batchNo || '不限制',
    planGradeText: found.grade || '不限制',
    buckets,
    bucketCount: buckets.length,
  };
}

function presentHistoryItem(item) {
  const status = workItemStatusLabel({ status: item.status, reviewStatus: item.reviewStatus });
  const isSelect = item.entryMethod === 'select';
  const key =
    item.id ||
    item.clientKey ||
    [item.orderId, item.sessionId, item.lineId, item.recordedAt, item.entryMethod, item.barcode || ''].join('|');
  return {
    key,
    lineNo: item.lineNo,
    productLabel: productLabel(item.productName, item.productModel),
    entryMethodLabel: entryMethodLabel(item.entryMethod),
    isSelect,
    barcodeText: item.barcode ? item.barcode : '无条码（选件重）',
    quantityText: `${Number(item.pieceCount) || 0} 件`,
    weightText: formatTonnesText(item.weightGrams),
    pieceWeightText: formatKg(item.pieceWeightGrams),
    batchNoText: isSelect ? item.batchNo || '未分批' : '未确认',
    gradeText: isSelect ? item.grade || '未分级' : '未确认',
    reviewPending: status.label === '待核对',
    reviewReasons: status.label === '待核对' ? reviewReasons(item.reviewReasons) : [],
    statusLabel: status.label,
    statusTone: status.tone,
    sourceLabel: sourceLabel(item.source),
    recordedAtText: formatDateTime(item.recordedAt),
    endedAtText: item.endedAt ? formatDateTime(item.endedAt) : '',
  };
}

function presentWorkHistory(history) {
  const source = history && Array.isArray(history.items) ? history.items : [];
  const groups = [];
  const byKey = new Map();
  source.forEach((item) => {
    const key = `${item.orderId}||${item.sessionId}`;
    if (!byKey.has(key)) {
      const sessionStatus = item.sessionStatus === 'open' ? 'open' : item.sessionStatus === 'closed' ? 'closed' : '';
      const group = {
        key,
        orderId: item.orderId,
        sessionId: item.sessionId,
        orderNo: cleanText(item.orderNo, '单号待确认'),
        orderStatusLabel: orderStatusLabel(item.orderStatus),
        orderStatusTone: orderStatusTone(item.orderStatus),
        customerName: cleanText(item.customerName, '收货方待确认'),
        ownerName: cleanText(item.ownerName, '货主待确认'),
        warehouseText: cleanText(item.warehouseName, '仓库信息见单据'),
        sessionText: `第 ${item.attemptNo || 1} 次作业${item.tripNo ? ` · 第 ${item.tripNo} 趟` : ''} · ${sessionStatusLabel(sessionStatus)}`,
        items: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    byKey.get(key).items.push(presentHistoryItem(item));
  });
  return {
    groups,
    total: Number(history && history.total) || 0,
    page: Number(history && history.page) || 1,
    pageSize: Number(history && history.pageSize) || 20,
  };
}

function presentStockRow(row) {
  const rawKey =
    row.id ||
    [
      row.warehouseName,
      row.ownerName,
      row.productName,
      row.productModel || '',
      row.batchNo || '',
      row.grade || '',
      row.pieceWeightGrams,
      row.lastInboundAt || '',
    ].join('|');
  let hash = 2166136261;
  for (let i = 0; i < rawKey.length; i += 1) {
    hash ^= rawKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return {
    key: `stock-${(hash >>> 0).toString(36)}`,
    warehouseName: cleanText(row.warehouseName, '仓库待确认'),
    ownerName: cleanText(row.ownerName, '货主待确认'),
    productLabel: productLabel(row.productName, row.productModel),
    productModel: cleanOptional(row.productModel),
    batchNoText: row.batchNo || '未分批',
    gradeText: row.grade || '未分级',
    pieceWeightText: formatKg(row.pieceWeightGrams),
    piecesText: `${Number(row.pieces) || 0} 件`,
    weightText: formatTonnesText(row.weightGrams),
    lastInboundText: row.lastInboundAt ? formatDateTime(row.lastInboundAt) : '—',
  };
}

function presentStockList(result) {
  const data = result || {};
  return {
    items: (Array.isArray(data.items) ? data.items : []).map(presentStockRow),
    total: Number(data.total) || 0,
    page: Number(data.page) || 1,
    pageSize: Number(data.pageSize) || 20,
    summaryPiecesText: `${Number(data.summary && data.summary.pieces) || 0} 件`,
    summaryWeightText: formatTonnesText(data.summary && data.summary.weightGrams),
    asOfText: formatDateTime(data.asOf),
  };
}

function presentStockLayers(result) {
  const data = result || {};
  const aggregate = data.aggregate || {};
  const buckets = data.buckets || {};
  const aggregateSummary = aggregate.summary || {};
  const bucketSummary = buckets.summary || {};
  return {
    asOfText: formatDateTime(data.asOf),
    aggregate: {
      items: (Array.isArray(aggregate.items) ? aggregate.items : []).map((row, index) => ({
        key: `aggregate-${row.key || index}`,
        layer: 'aggregate',
        layerLabel: '包吨聚合层',
        sourceLabel: '包吨聚合库存（按包/吨）',
        warehouseName: cleanText(row.warehouseName, '仓库待确认'),
        ownerName: cleanText(row.ownerName, '货主待确认'),
        productLabel: productLabel(row.productName, row.productModel),
        packagesText: `${Number(row.packages) || 0} 包`,
        weightText: formatTonnesText(row.weightGrams),
      })),
      total: Number(aggregate.total) || 0,
      page: Number(aggregate.page) || 1,
      pageSize: Number(aggregate.pageSize) || 20,
      summaryPackagesText: `${Number(aggregateSummary.packages) || 0} 包`,
      summaryWeightText: formatTonnesText(aggregateSummary.weightGrams),
      summaryProductCountText: `${Number(aggregateSummary.productCount) || 0} 个商品`,
    },
    buckets: {
      items: (Array.isArray(buckets.items) ? buckets.items : []).map((row, index) => ({
        key: `bucket-${row.key || index}`,
        layer: 'bucket',
        layerLabel: '件重实桶层',
        sourceLabel: '件重实桶库存（按件重，非影子桶）',
        warehouseName: cleanText(row.warehouseName, '仓库待确认'),
        ownerName: cleanText(row.ownerName, '货主待确认'),
        productLabel: productLabel(row.productName, row.productModel),
        batchNoText: row.batchNo || '未分批',
        gradeText: row.grade || '未分级',
        pieceWeightText: formatKg(row.pieceWeightGrams),
        piecesText: `${Number(row.pieces) || 0} 件`,
        weightText: formatTonnesText(row.weightGrams),
      })),
      total: Number(buckets.total) || 0,
      page: Number(buckets.page) || 1,
      pageSize: Number(buckets.pageSize) || 20,
      summaryPiecesText: `${Number(bucketSummary.pieces) || 0} 件`,
      summaryWeightText: formatTonnesText(bucketSummary.weightGrams),
      summaryProductCountText: `${Number(bucketSummary.productCount) || 0} 个商品`,
    },
  };
}

function presentInboundRow(receipt) {
  return {
    // 列表按 id 去重并用于跳转入库详情；该技术引用不在界面文本中展示。
    id: receipt.id,
    receiptNo: cleanText(receipt.receiptNo, '入库单号待确认'),
    statusLabel: inboundStatusLabel(receipt),
    statusTone: inboundStatusTone(receipt),
    ownerName: cleanText(receipt.ownerName, '货主待确认'),
    warehouseName: cleanText(receipt.warehouseName, '仓库待确认'),
    vehicleNo: cleanText(receipt.vehicleNo, '—'),
    deliveryNo: cleanText(receipt.deliveryNo, '—'),
    packagesText: `${Number(receipt.packages) || 0} 包`,
    weightText: formatTonnesText(receipt.weightGrams),
    createdAtText: formatDateTime(receipt.createdAt),
    businessDateText: receipt.businessDate || '—',
  };
}

function presentInboundLine(line, index) {
  const pieceWeights = Array.isArray(line.pieceWeightsGrams) ? line.pieceWeightsGrams : [];
  return {
    key: `inbound-line-${index}`,
    productLabel: productLabel(line.productName, line.productModel),
    measureModeLabel: measureModeLabel(line.measureMode),
    batchNoText: line.batchNo || '未分批',
    gradeText: line.grade || '未分级',
    packagesText: `${Number(line.packages) || 0} 包`,
    weightText: formatTonnesText(line.weightGrams),
    pieceWeightsText: pieceWeights.length ? pieceWeights.map((grams) => formatKg(grams)).join('、') : '—',
    memoText: cleanOptional(line.memo),
  };
}

function presentInboundDetail(receipt) {
  if (!receipt) return null;
  const base = presentInboundRow(receipt);
  return Object.assign(base, {
    billTypeLabel: billTypeLabel(receipt.billType),
    containerNo: cleanText(receipt.containerNo, '—'),
    effectiveBusinessDateText: receipt.effectiveBusinessDate || '—',
    businessDateText: formatDate(receipt.businessDate || receipt.effectiveBusinessDate) || '—',
    memoText: cleanOptional(receipt.memo),
    lines: (Array.isArray(receipt.lines) ? receipt.lines : []).map(presentInboundLine),
  });
}

function presentCatalogResult(result, ownerName) {
  const data = result || {};
  const mapped = Boolean(data.found && data.mappingStatus === 'mapped' && data.productName);
  let statusText = '未找到';
  if (mapped) statusText = '已映射商品';
  else if (data.found && data.mappingStatus === 'unmapped') statusText = '未映射商品';
  else if (data.found && data.mappingStatus === 'invalid') statusText = '映射无效';
  else if (data.found && data.mappingStatus === 'ambiguous') statusText = '映射有歧义';
  else if (data.found) statusText = '目录映射待确认';
  return {
    barcode: cleanOptional(data.barcode),
    ownerName: cleanText(ownerName, '已选货主'),
    found: Boolean(data.found),
    mapped,
    statusText,
    tone: mapped ? 'success' : data.found ? 'warning' : 'info',
    productLabel: mapped ? productLabel(data.productName, data.productModel) : '',
    productModel: mapped ? cleanOptional(data.productModel) : '',
    weightText: data.weightGrams !== null && data.weightGrams !== undefined ? formatKg(data.weightGrams) : '—',
    sourceSpecText: cleanOptional(data.sourceSpec) || '—',
    externalCodeText: cleanOptional(data.productExternalCode) || '—',
    goodsCodeText: mapped ? productCodeText(data.productCode) : '',
    remark: mapped
      ? '当前发布目录资料，仅作参考；不证明实际库存桶，也不替代 Web 确认。'
      : '未形成有效商品映射，不会作为有效出库作业项。',
  };
}

function presentMe(me) {
  const data = me || {};
  return {
    username: cleanText(data.username, '账号待确认'),
    displayName: cleanText(data.displayName || data.username, '账号待确认'),
    roleLabel: roleLabel(data.role),
    boundLabel: data.miniappBound ? '已绑定当前微信' : '未绑定当前微信',
    boundTone: data.miniappBound ? 'success' : 'warning',
    lastLoginText: data.miniappLastLoginAt ? formatDateTime(data.miniappLastLoginAt) : '暂无记录',
  };
}

module.exports = {
  cleanText,
  productLabel,
  businessCodeOf,
  presentOrderSummary,
  presentDetail,
  presentTripSummary,
  groupOutboundCards,
  presentWorkItem,
  presentEvent,
  presentReview,
  presentBucketOptions,
  presentWorkHistory,
  presentStockList,
  presentStockLayers,
  presentInboundRow,
  presentInboundDetail,
  presentCatalogResult,
  presentMe,
};
