const { formatTonnesText, formatDateTime, formatDate } = require('./format');
const { orderStatusLabel, orderStatusTone } = require('./labels');
const { presentOrderSummary, presentInboundRow, presentWorkHistory, presentMe } = require('./present');
const { RECENT_TYPES } = require('./recent');

/** “我的”首页最多展示的条数；完整列表在“作业记录”与“最近查看”展开中查看。 */
const RECENT_HOME_LIMIT = 2;
const WORK_HOME_LIMIT = 2;

function cleanText(value, fallback) {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback || '待确认';
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function pad(value) {
  return String(value).padStart(2, '0');
}

function formatClock(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDayLabel(value) {
  if (!value) return '日期待确认';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '日期待确认';
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const now = new Date();
  return year === now.getFullYear() ? `${month}月${day}日` : `${year}年${month}月${day}日`;
}

/**
 * 仓库库存概览：只消费 `/miniapp/stock` 的服务端双层结果。
 * - 总量严格采用各层服务端 summary（全筛选集合计），不在前端把包吨层与件重实桶层相加；
 * - 分仓明细只在同一层内归并已返回的行，并标明两层各自口径；返回不完整时标注“部分”；
 * - 不展示仓库编码等内部标识。
 */
function presentStockOverview(result) {
  const data = result || {};
  const aggregate = data.aggregate || {};
  const buckets = data.buckets || {};
  const aggregateItems = Array.isArray(aggregate.items) ? aggregate.items : [];
  const bucketItems = Array.isArray(buckets.items) ? buckets.items : [];
  const aggregateTotal = Math.max(0, safeNumber(aggregate.total));
  const bucketTotal = Math.max(0, safeNumber(buckets.total));
  const aggregateSummary = aggregate.summary || {};
  const bucketSummary = buckets.summary || {};
  const aggregateComplete = aggregateItems.length >= aggregateTotal;
  const bucketComplete = bucketItems.length >= bucketTotal;

  const warehouses = new Map();
  const warehouseOf = (name) => {
    const key = cleanText(name, '仓库待确认');
    if (!warehouses.has(key)) {
      warehouses.set(key, {
        key,
        warehouseName: key,
        aggregateCount: 0,
        packages: 0,
        aggregateWeightGrams: 0,
        bucketCount: 0,
        pieces: 0,
        bucketWeightGrams: 0,
      });
    }
    return warehouses.get(key);
  };
  aggregateItems.forEach((row) => {
    const entry = warehouseOf(row && row.warehouseName);
    entry.aggregateCount += 1;
    entry.packages += safeNumber(row && row.packages);
    entry.aggregateWeightGrams += safeNumber(row && row.weightGrams);
  });
  bucketItems.forEach((row) => {
    const entry = warehouseOf(row && row.warehouseName);
    entry.bucketCount += 1;
    entry.pieces += safeNumber(row && row.pieces);
    entry.bucketWeightGrams += safeNumber(row && row.weightGrams);
  });

  const warehouseRows = Array.from(warehouses.values())
    .map((entry) => ({
      key: entry.key,
      warehouseName: entry.warehouseName,
      aggregateText: entry.aggregateCount
        ? `${entry.packages} 包 · ${formatTonnesText(entry.aggregateWeightGrams)}`
        : '—',
      bucketText: entry.bucketCount
        ? `${entry.pieces} 件 · ${formatTonnesText(entry.bucketWeightGrams)}`
        : '—',
      sortWeight: entry.aggregateWeightGrams + entry.bucketWeightGrams,
    }))
    .sort((a, b) => b.sortWeight - a.sortWeight || a.warehouseName.localeCompare(b.warehouseName, 'zh-CN'))
    .map(({ sortWeight, ...row }) => row);

  return {
    asOfText: data.asOf ? formatDateTime(data.asOf) : '—',
    aggregate: {
      packagesText: `${safeNumber(aggregateSummary.packages)} 包`,
      weightText: formatTonnesText(safeNumber(aggregateSummary.weightGrams)),
      productCountText: `${safeNumber(aggregateSummary.productCount)} 个商品`,
      total: aggregateTotal,
      complete: aggregateComplete,
    },
    buckets: {
      piecesText: `${safeNumber(bucketSummary.pieces)} 件`,
      weightText: formatTonnesText(safeNumber(bucketSummary.weightGrams)),
      productCountText: `${safeNumber(bucketSummary.productCount)} 个商品`,
      total: bucketTotal,
      complete: bucketComplete,
    },
    warehouseRows,
    warehouseCount: warehouseRows.length,
    partial: !aggregateComplete || !bucketComplete,
    isEmpty: aggregateTotal === 0 && bucketTotal === 0 && warehouseRows.length === 0,
  };
}

function layerText(hasValue, quantityText, weightGrams) {
  return hasValue ? `${quantityText} · ${formatTonnesText(weightGrams)}` : '—';
}

/**
 * 仓库库存概览（首选）：只消费 `/miniapp/stock/warehouses` 的服务端双层汇总。
 * - 总量与分仓数字都来自服务端，前端不归并、不相加；
 * - 包吨聚合层与件重实桶层分别展示，某一层在仓库无库存时以 — 表示；
 * - 不展示仓库编码等内部标识。
 */
function presentStockWarehouses(result) {
  const data = result || {};
  const aggregate = data.aggregate || {};
  const buckets = data.buckets || {};
  const warehouses = Array.isArray(data.warehouses) ? data.warehouses : [];
  const packages = safeNumber(aggregate.packages);
  const aggregateWeightGrams = safeNumber(aggregate.weightGrams);
  const pieces = safeNumber(buckets.pieces);
  const bucketWeightGrams = safeNumber(buckets.weightGrams);
  const warehouseRows = warehouses.map((entry, index) => {
    const row = entry && typeof entry === 'object' ? entry : {};
    const rowAggregate = row.aggregate || {};
    const rowBuckets = row.buckets || {};
    const rowPackages = safeNumber(rowAggregate.packages);
    const rowAggregateWeight = safeNumber(rowAggregate.weightGrams);
    const rowPieces = safeNumber(rowBuckets.pieces);
    const rowBucketWeight = safeNumber(rowBuckets.weightGrams);
    return {
      key: `wh-${index}`,
      warehouseName: cleanText(row.warehouseName, '仓库待确认'),
      aggregateText: layerText(
        rowPackages !== 0 || rowAggregateWeight !== 0,
        `${rowPackages} 包`,
        rowAggregateWeight,
      ),
      bucketText: layerText(rowPieces !== 0 || rowBucketWeight !== 0, `${rowPieces} 件`, rowBucketWeight),
    };
  });
  return {
    asOfText: data.asOf ? formatDateTime(data.asOf) : '—',
    aggregate: {
      packagesText: `${packages} 包`,
      weightText: formatTonnesText(aggregateWeightGrams),
      productCountText: `${safeNumber(aggregate.productCount)} 个商品`,
      total: warehouseRows.length,
      complete: true,
    },
    buckets: {
      piecesText: `${pieces} 件`,
      weightText: formatTonnesText(bucketWeightGrams),
      productCountText: `${safeNumber(buckets.productCount)} 个商品`,
      total: warehouseRows.length,
      complete: true,
    },
    warehouseRows,
    warehouseCount: warehouseRows.length,
    partial: false,
    isEmpty:
      warehouseRows.length === 0 &&
      packages === 0 &&
      aggregateWeightGrams === 0 &&
      pieces === 0 &&
      bucketWeightGrams === 0,
  };
}

function itemViewWithTime(view, raw, index) {
  const ts = Date.parse(raw && raw.recordedAt);
  const validTs = Number.isFinite(ts) ? ts : 0;
  return Object.assign({}, view || {}, {
    key: (view && view.key) || `${(raw && raw.id) || index}`,
    pieceCount: safeNumber(raw && raw.pieceCount),
    weightGrams: safeNumber(raw && raw.weightGrams),
    effective: Boolean(raw && raw.status === 'active' && raw.reviewStatus !== 'pending'),
    recordedAtRaw: (raw && raw.recordedAt) || '',
    timeText: formatClock(raw && raw.recordedAt),
    endedTimeText: raw && raw.endedAt ? formatClock(raw.endedAt) : '',
    dateKey: formatDate(raw && raw.recordedAt),
    dayLabel: formatDayLabel(raw && raw.recordedAt),
    sortTs: validTs,
  });
}

function summarizeItems(items) {
  let pieces = 0;
  let weightGrams = 0;
  items.forEach((item) => {
    // 只统计当前有效且不待核对的作业；撤回/替换/待核对不计入“有效”数量。
    if (!item || item.effective === false) return;
    pieces += safeNumber(item.pieceCount);
    weightGrams += safeNumber(item.weightGrams);
  });
  return { pieces, weightGrams, piecesText: `${pieces} 件`, weightText: formatTonnesText(weightGrams) };
}

/**
 * 本人作业按“单 + 作业趟”聚合（数据源只接受 `/miniapp/work-history` 的本人记录）：
 * - 不把全体进行中订单当“我的”；
 * - 保留每条作业项的服务端状态、登记时间与结束时间；
 * - 待核对优先标识，其次进行中，再其次订单服务端状态。
 */
function presentWorkGroups(history) {
  const data = history || {};
  const source = Array.isArray(data.items) ? data.items : [];
  const rawByKey = new Map();
  source.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const key = `${item.orderId}||${item.sessionId}`;
    if (!rawByKey.has(key)) rawByKey.set(key, []);
    rawByKey.get(key).push(item);
  });

  const groups = [];
  rawByKey.forEach((rawItems, key) => {
    const first = rawItems[0];
    const baseItems = presentWorkHistory({
      items: rawItems,
      total: rawItems.length,
      page: 1,
      pageSize: rawItems.length,
    }).groups[0].items;
    const items = rawItems.map((raw, index) => itemViewWithTime(baseItems[index], raw, index));

    let open = false;
    let pendingCount = 0;
    let activeCount = 0;
    let revokedCount = 0;
    let replacedCount = 0;
    let latestTs = 0;
    let latestRecordedAt = '';
    rawItems.forEach((raw) => {
      if (raw.sessionStatus === 'open') open = true;
      if (raw.status === 'active') {
        if (raw.reviewStatus === 'pending') pendingCount += 1;
        else activeCount += 1;
      } else if (raw.status === 'revoked') {
        revokedCount += 1;
      } else if (raw.status === 'replaced') {
        replacedCount += 1;
      }
      const ts = Date.parse(raw.recordedAt);
      if (Number.isFinite(ts) && ts >= latestTs) {
        latestTs = ts;
        latestRecordedAt = raw.recordedAt;
      }
    });
    const totals = summarizeItems(items);
    const attemptNo = safeNumber(first.attemptNo) || 1;
    const tripNo = first.tripNo === null || first.tripNo === undefined ? 0 : safeNumber(first.tripNo);

    let statusText = orderStatusLabel(first.orderStatus);
    let statusTone = orderStatusTone(first.orderStatus);
    if (pendingCount > 0) {
      statusText = `待核对 ${pendingCount}`;
      statusTone = 'warning';
    } else if (first.sessionStatus === 'open') {
      statusText = '记录中';
      statusTone = 'success';
    }

    groups.push({
      key,
      orderId: String(first.orderId || ''),
      sessionId: String(first.sessionId || ''),
      orderNo: cleanText(first.orderNo, '单号待确认'),
      orderStatusLabel: orderStatusLabel(first.orderStatus),
      orderStatusTone: orderStatusTone(first.orderStatus),
      customerName: cleanText(first.customerName, '收货方待确认'),
      ownerName: cleanText(first.ownerName, '货主待确认'),
      tripText: `第 ${attemptNo} 次作业${tripNo ? ` · 第 ${tripNo} 趟` : ''}`,
      open,
      pendingCount,
      activeCount,
      revokedCount,
      replacedCount,
      recordCount: items.length,
      piecesText: totals.piecesText,
      weightText: totals.weightText,
      totalText: `${items.length} 条记录 · 有效 ${totals.piecesText} / ${totals.weightText}`,
      statusText,
      statusTone,
      latestTs,
      latestRecordedAt,
      latestText: formatDateTime(latestRecordedAt),
      items,
    });
  });

  groups.sort((a, b) => b.latestTs - a.latestTs || String(b.key).localeCompare(String(a.key)));
  return {
    groups,
    total: Math.max(0, safeNumber(data.total)),
    page: Math.max(1, safeNumber(data.page) || 1),
    pageSize: Math.max(1, safeNumber(data.pageSize) || 20),
  };
}

/** “我的”首页作业概览：只列进行中或有待核对的本人作业，最多 2 单；其余在“作业记录”。 */
function presentMineWork(history) {
  const view = presentWorkGroups(history);
  const active = view.groups
    .filter((group) => group.open || group.pendingCount > 0)
    .sort((a, b) => (b.pendingCount > 0 ? 1 : 0) - (a.pendingCount > 0 ? 1 : 0) || b.latestTs - a.latestTs);
  const loadedCount = view.groups.reduce((sum, group) => sum + group.recordCount, 0);
  return {
    total: view.total,
    hasAny: view.total > 0,
    loadedCount,
    partial: loadedCount < view.total,
    activeCount: active.length,
    activeGroups: active.slice(0, WORK_HOME_LIMIT),
    moreActiveCount: Math.max(0, active.length - WORK_HOME_LIMIT),
    linkText: view.total > 0 ? `全部 ${view.total} 条` : '作业记录',
  };
}

/** “作业记录”时间线：按登记日期分组，日期内按单/趟聚合，时间倒序；保留本人每条作业项。 */
function presentWorkTimeline(history) {
  const view = presentWorkGroups(history);
  const sections = [];
  const byDate = new Map();
  view.groups.forEach((group) => {
    const itemsByDate = new Map();
    group.items.forEach((item) => {
      const dateKey = item.dateKey || 'unknown';
      if (!itemsByDate.has(dateKey)) itemsByDate.set(dateKey, []);
      itemsByDate.get(dateKey).push(item);
    });
    itemsByDate.forEach((items, dateKey) => {
      if (!byDate.has(dateKey)) {
        const section = {
          key: `day:${dateKey}`,
          dateKey,
          dayLabel: formatDayLabel(items[0] && items[0].recordedAtRaw),
          count: 0,
          sortTs: 0,
          groups: [],
        };
        byDate.set(dateKey, section);
        sections.push(section);
      }
      const section = byDate.get(dateKey);
      const totals = summarizeItems(items);
      const latest = items.reduce((max, item) => Math.max(max, safeNumber(item.sortTs)), 0);
      section.count += items.length;
      section.sortTs = Math.max(section.sortTs, latest);
      section.groups.push(
        Object.assign({}, group, {
          key: `${group.key}@${dateKey}`,
          items,
          recordCount: items.length,
          piecesText: totals.piecesText,
          weightText: totals.weightText,
          totalText: `${items.length} 条记录 · 有效 ${totals.piecesText} / ${totals.weightText}`,
          latestTs: latest,
        }),
      );
    });
  });
  sections.sort((a, b) => b.sortTs - a.sortTs || String(b.dateKey).localeCompare(String(a.dateKey)));
  sections.forEach((section) =>
    section.groups.sort((a, b) => b.latestTs - a.latestTs || String(b.key).localeCompare(String(a.key))),
  );
  return {
    timeline: sections,
    groups: view.groups,
    total: view.total,
    page: view.page,
    pageSize: view.pageSize,
  };
}

function viewedAtText(ref) {
  const text = formatDateTime(ref && ref.viewedAt);
  return text === '—' ? '查看时间待确认' : text;
}

/** 出库单最近查看视图：只用本次从服务端重新读取的单据，不保留旧正文。 */
function presentRecentOutbound(ref, order) {
  if (!ref || !order || typeof order !== 'object') return null;
  const view = presentOrderSummary(order, null);
  if (!view) return null;
  return {
    key: `${RECENT_TYPES.OUTBOUND}:${ref.id}`,
    type: RECENT_TYPES.OUTBOUND,
    id: ref.id,
    typeLabel: '出库单',
    noText: view.orderNo,
    statusLabel: view.statusLabel,
    tone: view.statusTone,
    partyText: `收货方 ${view.customerName}`,
    metaText: `${view.ownerName} · ${view.warehouseName}`,
    viewedAtText: viewedAtText(ref),
  };
}

/** 入库单最近查看视图：只用本次从服务端重新读取的单据，不保留旧正文。 */
function presentRecentInbound(ref, receipt) {
  if (!ref || !receipt || typeof receipt !== 'object') return null;
  const view = presentInboundRow(receipt);
  if (!view) return null;
  return {
    key: `${RECENT_TYPES.INBOUND}:${ref.id}`,
    type: RECENT_TYPES.INBOUND,
    id: ref.id,
    typeLabel: '入库单',
    noText: view.receiptNo,
    statusLabel: view.statusLabel,
    tone: view.statusTone,
    partyText: `货主 ${view.ownerName}`,
    metaText: `${view.warehouseName} · ${view.packagesText} · ${view.weightText}`,
    viewedAtText: viewedAtText(ref),
  };
}

/** 最近查看引用对应的只读详情入口：出库单 → 发货详情；入库单 → 入库详情。 */
function recentTargetUrl(type, id) {
  if (typeof id !== 'string' || !id.trim()) return '';
  const refId = id.trim();
  if (type === RECENT_TYPES.INBOUND) return `/pages/inbound-detail/index?id=${encodeURIComponent(refId)}`;
  if (type === RECENT_TYPES.OUTBOUND) return `/pages/detail/index?id=${encodeURIComponent(refId)}`;
  return '';
}

/** 已删除、不可用或无权查看的引用从本机移除；网络/超时等暂时性失败保留引用。 */
function isGoneRecentError(error) {
  const status = Number(error && error.status);
  const code = error && error.code;
  return status === 404 || status === 403 || code === 'NOT_FOUND' || code === 'FORBIDDEN';
}

module.exports = {
  RECENT_HOME_LIMIT,
  WORK_HOME_LIMIT,
  presentMe,
  presentStockOverview,
  presentStockWarehouses,
  presentWorkGroups,
  presentMineWork,
  presentWorkTimeline,
  presentRecentOutbound,
  presentRecentInbound,
  recentTargetUrl,
  isGoneRecentError,
};
