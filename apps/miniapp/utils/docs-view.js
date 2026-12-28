const {
  formatKg,
  formatTonnes,
  formatTonnesText,
  formatDateTime,
  toFiniteNumber,
} = require('./format');
const {
  orderStatusLabel,
  orderStatusTone,
  inboundStatusLabel,
  inboundStatusTone,
  measureModeLabel,
} = require('./labels');
const { businessCodeOf, cleanText, presentDetail, presentInboundDetail } = require('./present');
const { productCodeText } = require('./product-code');

/**
 * 单据（出库单 / 入库单）只读视图投影：纯函数，不做网络请求、不写存储。
 * 数据口径：
 * - 出库列表来自 GET /miniapp/docs/outbound（只读）；入库列表来自 GET /miniapp/docs/inbound（只读）。
 * - 列表是服务端批量摘要投影（P13-WX S2-FS-05）：列表项只含单头/数量/日期/lineCount/facets 与命中行摘要
 *   matchedLines，不含完整 lines；本模块的列表投影只读这些摘要字段，不读取、不推断完整行。
 *   完整行仅由 /outbound/:id、/inbound/:id 只读详情接口提供（presentOutboundDocDetail / presentInboundDocDetail）。
 * - 行命中 matchedLines 由服务端按 keyword 返回（保留旧行字段的命中行摘要），本模块只负责展示分段高亮，
 *   不自行重算命中范围；无 keyword 或仅命中单头时 matchedLines 为空数组。
 * - 数量：出库列表只展示计划量与已确认状态下的服务端整单累计实发投影（assembleOrders 原确认累计，
 *   不自行合计、不叠加更正、不当作同趟 confirmed）；未确认单不把投影 0 当实发。
 *   出库详情三组数量复用 present.presentDetail 的 metrics（计划 / 有效作业 / 按趟次标注的确认实发）。
 * - 日期：出库没有独立计划日期字段时显示“待确认”，不造字段；业务日期取 effectiveBusinessDate 回退 businessDate。
 */

const DOC_MODES = { OUTBOUND: 'outbound', INBOUND: 'inbound' };

const DOC_TABS = [
  { value: DOC_MODES.OUTBOUND, label: '出库单' },
  { value: DOC_MODES.INBOUND, label: '入库单' },
];

const DOC_PAGE_SIZE = 10;
const SEARCH_PLACEHOLDER = {
  outbound: '搜车号、收货方或单号',
  inbound: '搜单号、型号或批号',
};
const DETAIL_SEARCH_PLACEHOLDER = '在本单查品名、型号、合同或批号';
const DEFAULT_DATE_FIELD = 'business';
const EMPTY_FILTERS = {
  owner: '',
  ownerName: '',
  warehouse: '',
  warehouseName: '',
  status: '',
  dateField: DEFAULT_DATE_FIELD,
  dateFrom: '',
  dateTo: '',
};

function trimText(value) {
  return String(value === null || value === undefined ? '' : value).trim();
}

function normalizeKey(value) {
  return String(value === null || value === undefined ? '' : value)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·•]/g, '')
    .replace(/[×*]/g, 'x');
}

function idKey(value) {
  return normalizeKey(value).replace(/[-‐‑‒–—]/g, '');
}

function queryTerms(query) {
  return String(query || '')
    .normalize('NFKC')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * 把原始文本切成命中/未命中片段，供 WXML 逐段渲染（不向 WXML 注入 HTML）。
 * 仅做展示高亮；命中与否以服务端 matchedLines / 本地单内过滤为准。
 */
function markSegments(raw, query, kind) {
  const text = String(raw === null || raw === undefined ? '' : raw);
  if (!text) return [];
  const words = queryTerms(query);
  const keyOf = kind === 'id' ? idKey : normalizeKey;
  if (!words.length) return [{ text, hit: false }];
  const chars = Array.from(text);
  const map = [];
  let haystack = '';
  chars.forEach((ch, charIndex) => {
    const keyed = keyOf(ch);
    haystack += keyed;
    for (let i = 0; i < keyed.length; i += 1) map.push(charIndex);
  });
  const selected = new Set();
  words.forEach((word) => {
    const needle = keyOf(word);
    if (!needle) return;
    let from = 0;
    for (;;) {
      const at = haystack.indexOf(needle, from);
      if (at < 0) break;
      const start = map[at];
      const end = map[at + needle.length - 1];
      for (let i = start; i <= end; i += 1) selected.add(i);
      from = at + needle.length;
    }
  });
  const segments = [];
  chars.forEach((ch, index) => {
    const hit = selected.has(index);
    const last = segments[segments.length - 1];
    if (last && last.hit === hit) last.text += ch;
    else segments.push({ text: ch, hit });
  });
  return segments;
}

/** 为 WXML wx:key 提供稳定键（不改变 markSegments 的纯输出）。 */
function keyedSegments(raw, query, kind) {
  return markSegments(raw, query, kind).map((seg, index) => Object.assign({ key: `seg-${index}` }, seg));
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidDateText(value) {
  const match = DATE_RE.exec(trimText(value));
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateDateRange(from, to) {
  const start = trimText(from);
  const end = trimText(to);
  if (start && !isValidDateText(start)) {
    return { ok: false, message: '起始日期格式不正确，请按 年-月-日 填写' };
  }
  if (end && !isValidDateText(end)) {
    return { ok: false, message: '截止日期格式不正确，请按 年-月-日 填写' };
  }
  if (start && end && start > end) {
    return { ok: false, message: '截止日期须等于或晚于起始日期' };
  }
  return { ok: true, message: '' };
}

function defaultFilters() {
  return Object.assign({}, EMPTY_FILTERS);
}

function dateFieldLabel(mode, field) {
  if (field === 'created') return '建单日期';
  return mode === DOC_MODES.INBOUND ? '入库业务日期' : '出库业务日期';
}

function dateFieldOptions(mode) {
  return [
    { value: 'business', label: dateFieldLabel(mode, 'business') },
    { value: 'created', label: '建单日期' },
  ];
}

function inboundStatusOptionLabel(status) {
  const value = trimText(status);
  if (value === 'pending') return '待入账';
  if (value === 'confirmed') return '已入账';
  if (value === 'cancelled') return '已撤销确认';
  if (value === 'voided') return '已作废';
  if (value === 'reversed') return '已冲销';
  if (value === 'legacy') return '历史单据';
  if (value === 'audited' || value === 'submit') return '历史单据';
  return '其他状态';
}

function statusOptionLabel(mode, status) {
  const value = trimText(status);
  if (!value) return '全部状态';
  return mode === DOC_MODES.INBOUND ? inboundStatusOptionLabel(value) : orderStatusLabel(value);
}

function statusTone(mode, item) {
  return mode === DOC_MODES.INBOUND
    ? inboundStatusTone(item || {})
    : orderStatusTone(item && item.status);
}

function statusLabel(mode, item) {
  return mode === DOC_MODES.INBOUND
    ? inboundStatusLabel(item || {})
    : orderStatusLabel(item && item.status);
}

function statusPillTone(tone) {
  if (!tone || tone === 'info') return 'neutral';
  return tone;
}

function buildChips(mode, filters) {
  const source = filters || {};
  const chips = [];
  if (source.owner) {
    chips.push({ key: 'owner', label: `货主：${source.ownerName || '已选货主'}` });
  }
  if (source.warehouse) {
    chips.push({ key: 'warehouse', label: `仓库：${source.warehouseName || source.warehouse}` });
  }
  if (source.status) {
    chips.push({ key: 'status', label: `状态：${statusOptionLabel(mode, source.status)}` });
  }
  if (source.dateFrom || source.dateTo) {
    const start = source.dateFrom || '不限';
    const end = source.dateTo || '不限';
    chips.push({
      key: 'dates',
      label: `${dateFieldLabel(mode, source.dateField)} ${start} 至 ${end}`,
    });
  }
  return chips;
}

function buildListParams(mode, state, page, pageSize) {
  const filters = (state && state.filters) || {};
  const keyword = trimText(state && state.keyword).slice(0, 80);
  const params = {
    page: page || 1,
    pageSize: pageSize || DOC_PAGE_SIZE,
  };
  if (keyword) params.keyword = keyword;
  if (filters.owner) params.owner = filters.owner;
  if (filters.warehouse) params.warehouse = filters.warehouse;
  if (filters.status) params.status = filters.status;
  if (filters.dateFrom || filters.dateTo) {
    params.dateField = filters.dateField || DEFAULT_DATE_FIELD;
    if (filters.dateFrom) params.dateFrom = filters.dateFrom;
    if (filters.dateTo) params.dateTo = filters.dateTo;
  }
  return params;
}

function safeFacets(facets) {
  const source = facets && typeof facets === 'object' ? facets : {};
  const owners = (Array.isArray(source.owners) ? source.owners : [])
    .filter((row) => row && (row.ownerCode || row.ownerName))
    .map((row) => ({
      ownerCode: trimText(row.ownerCode),
      ownerName: cleanText(row.ownerName, '货主待确认'),
    }));
  const warehouses = (Array.isArray(source.warehouses) ? source.warehouses : [])
    .filter((row) => row && (row.warehouseCode || row.warehouseName))
    .map((row) => ({
      warehouseCode: trimText(row.warehouseCode),
      warehouseName: cleanText(row.warehouseName, '仓库待确认'),
    }));
  const statuses = (Array.isArray(source.statuses) ? source.statuses : [])
    .map((value) => trimText(value))
    .filter(Boolean);
  return { owners, warehouses, statuses };
}

/** 由 facets 生成筛选下拉（值为编码/原始状态，展示为中文名称）。 */
function buildFacetOptions(mode, facets) {
  const safe = safeFacets(facets);
  return {
    ownerOptions: [{ value: '', label: '全部货主' }].concat(
      safe.owners.map((row) => ({ value: row.ownerCode || row.ownerName, label: row.ownerName })),
    ),
    warehouseOptions: [{ value: '', label: '全部仓库' }].concat(
      safe.warehouses.map((row) => ({
        value: row.warehouseCode || row.warehouseName,
        label: row.warehouseName,
      })),
    ),
    statusOptions: [{ value: '', label: '全部状态' }].concat(
      safe.statuses.map((status) => ({ value: status, label: statusOptionLabel(mode, status) })),
    ),
    dateFieldOptions: dateFieldOptions(mode),
  };
}

function optionIndex(options, value) {
  const index = (options || []).findIndex((option) => option.value === (value || ''));
  return index < 0 ? 0 : index;
}

function formatPlanPair(packages, weightGrams) {
  const packageNumber = toFiniteNumber(packages);
  const weightNumber = toFiniteNumber(weightGrams);
  if (packageNumber === null || weightNumber === null) return '待确认';
  return `${Math.round(packageNumber)} 包 / ${formatTonnesText(weightNumber)}`;
}

function formatCountText(packages) {
  const number = toFiniteNumber(packages);
  if (number === null) return '待确认';
  return `${Math.round(number)} 包`;
}

function formatWeightText(weightGrams) {
  const number = toFiniteNumber(weightGrams);
  if (number === null) return '待确认';
  return formatTonnesText(number);
}

const OUTBOUND_ACTUAL_STATUSES = ['confirmed', 'partially_shipped', 'short_closed'];
/** LINK-UX-01：docs 列表 actualPackages/actualWeightGrams 是服务端整单累计投影，不是当前趟 confirmed。 */
const OUTBOUND_CUMULATIVE_ACTUAL_LABEL = '整单累计实发';

function outboundDateKey(order) {
  return trimText(order && order.effectiveBusinessDate) || trimText(order && order.businessDate);
}

function outboundDateLabel(order) {
  const date = outboundDateKey(order);
  return date ? `出库业务日期 ${date}` : '出库业务日期 待确认';
}

function inboundDateKey(receipt) {
  return trimText(receipt && receipt.effectiveBusinessDate) || trimText(receipt && receipt.businessDate);
}

function inboundDateLabel(receipt) {
  const date = inboundDateKey(receipt);
  return date ? `入库业务日期 ${date}` : '入库业务日期 待确认';
}

function inboundConfirmed(receipt) {
  const posting = trimText(receipt && receipt.postingState);
  if (posting === 'confirmed') return true;
  if (posting === 'pending' || posting === 'reversed' || posting === 'voided') return false;
  return trimText(receipt && receipt.status) === 'confirmed';
}

function outboundHitView(line, query, index) {
  const lineNo = Number(line && line.lineNo) > 0 ? Number(line.lineNo) : index + 1;
  const productRaw = cleanOptionalText(line && line.productName) || '商品名称待确认';
  const model = cleanOptionalText(line && line.productModel);
  const productText = model ? `${productRaw} · ${model}` : productRaw;
  const metaParts = [];
  if (cleanOptionalText(line && line.contractNo)) metaParts.push(`合同 ${cleanOptionalText(line.contractNo)}`);
  if (cleanOptionalText(line && line.batchNo)) metaParts.push(`批号 ${cleanOptionalText(line.batchNo)}`);
  if (cleanOptionalText(line && line.grade)) metaParts.push(`等级 ${cleanOptionalText(line.grade)}`);
  if (cleanOptionalText(line && line.measureMode)) metaParts.push(measureModeLabel(line.measureMode));
  const metaText = metaParts.join(' · ');
  const goodsCodeText = productCodeText(line && line.productCode);
  return {
    key: `hit-${line && line.lineId ? line.lineId : lineNo}-${index}`,
    lineId: line && line.lineId ? line.lineId : '',
    lineNo,
    lineNoText: `第 ${lineNo} 行`,
    productSegments: keyedSegments(productText, query, 'text'),
    goodsCodeText,
    goodsCodeSegments: keyedSegments(goodsCodeText, query, 'text'),
    hasGoodsCode: Boolean(goodsCodeText),
    metaSegments: keyedSegments(metaText, query, 'text'),
    hasMeta: Boolean(metaText),
  };
}

function inboundHitView(line, query, index) {
  const lineNo = Number(line && line.lineNo) > 0 ? Number(line.lineNo) : index + 1;
  const productRaw = cleanOptionalText(line && line.productName) || '商品名称待确认';
  const model = cleanOptionalText(line && line.productModel);
  const productText = model ? `${productRaw} · ${model}` : productRaw;
  const metaParts = [];
  if (cleanOptionalText(line && line.batchNo)) metaParts.push(`批号 ${cleanOptionalText(line.batchNo)}`);
  if (cleanOptionalText(line && line.grade)) metaParts.push(`等级 ${cleanOptionalText(line.grade)}`);
  if (cleanOptionalText(line && line.measureMode)) metaParts.push(measureModeLabel(line.measureMode));
  const metaText = metaParts.join(' · ');
  const goodsCodeText = productCodeText(line && line.productCode);
  return {
    key: `hit-${line && line.lineId ? line.lineId : lineNo}-${index}`,
    lineId: line && line.lineId ? line.lineId : '',
    lineNo,
    lineNoText: `第 ${lineNo} 行`,
    productSegments: keyedSegments(productText, query, 'text'),
    goodsCodeText,
    goodsCodeSegments: keyedSegments(goodsCodeText, query, 'text'),
    hasGoodsCode: Boolean(goodsCodeText),
    metaSegments: keyedSegments(metaText, query, 'text'),
    hasMeta: Boolean(metaText),
  };
}

function cleanOptionalText(value) {
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function presentOutboundDocCard(order, query) {
  const source = order || {};
  const q = trimText(query);
  const status = trimText(source.status);
  const hasActual =
    OUTBOUND_ACTUAL_STATUSES.includes(status) &&
    toFiniteNumber(source.actualPackages) !== null &&
    toFiniteNumber(source.actualWeightGrams) !== null;
  const lineCount = toFiniteNumber(source.lineCount);
  // 批量列表投影没有 lines：仅使用摘要字段与 matchedLines 命中行摘要。
  const matched = Array.isArray(source.matchedLines) ? source.matchedLines : [];
  const vehicleRaw = cleanText(source.vehicleNo, '车号待确认');
  const customerRaw = cleanText(source.customerName, '收货方待确认');
  const ownerRaw = cleanText(source.ownerName, '货主待确认');
  const warehouseRaw = cleanText(source.warehouseName, '仓库待确认');
  const orderNoRaw = cleanText(source.orderNo, '单号待确认');
  const tone = statusTone(DOC_MODES.OUTBOUND, source);
  const dateKey = outboundDateKey(source);
  return {
    id: source.id,
    kind: DOC_MODES.OUTBOUND,
    titleRaw: vehicleRaw,
    titleSegments: keyedSegments(vehicleRaw, q, 'id'),
    statusLabel: statusLabel(DOC_MODES.OUTBOUND, source),
    statusTone: tone,
    statusPillTone: statusPillTone(tone),
    partyLabel: '收货方',
    partyRaw: customerRaw,
    partySegments: keyedSegments(customerRaw, q, 'text'),
    quantityText: `计划 ${formatPlanPair(source.plannedPackages, source.plannedWeightGrams)}`,
    actualText: hasActual
      ? `${OUTBOUND_CUMULATIVE_ACTUAL_LABEL} ${formatPlanPair(source.actualPackages, source.actualWeightGrams)}`
      : '',
    lineCountText: lineCount && lineCount > 0 ? `${Math.round(lineCount)} 行商品` : '',
    ownerRaw,
    ownerSegments: keyedSegments(ownerRaw, q, 'text'),
    warehouseRaw,
    warehouseSegments: keyedSegments(warehouseRaw, q, 'text'),
    orderNoRaw,
    orderNoSegments: keyedSegments(orderNoRaw, q, 'id'),
    dateKey,
    dateLabel: outboundDateLabel(source),
    searchActive: Boolean(q),
    matches: matched.map((line, index) => outboundHitView(line, q, index)),
    hitTotal: matched.length,
    moreText: matched.length > 2 ? `查看全部 ${matched.length} 个匹配行` : '',
    expandedHits: false,
  };
}

function presentInboundDocCard(receipt, query) {
  const source = receipt || {};
  const q = trimText(query);
  const lineCount = toFiniteNumber(source.lineCount);
  // 批量列表投影没有 lines：仅使用摘要字段与 matchedLines 命中行摘要。
  const matched = Array.isArray(source.matchedLines) ? source.matchedLines : [];
  const ownerRaw = cleanText(source.ownerName, '货主待确认');
  const warehouseRaw = cleanText(source.warehouseName, '仓库待确认');
  const receiptNoRaw = cleanText(source.receiptNo, '入库单号待确认');
  const vehicleRaw = cleanOptionalText(source.vehicleNo);
  const tone = statusTone(DOC_MODES.INBOUND, source);
  const dateKey = inboundDateKey(source);
  const confirmed = inboundConfirmed(source);
  return {
    id: source.id,
    kind: DOC_MODES.INBOUND,
    titleRaw: ownerRaw,
    titleSegments: keyedSegments(ownerRaw, q, 'text'),
    statusLabel: statusLabel(DOC_MODES.INBOUND, source),
    statusTone: tone,
    statusPillTone: statusPillTone(tone),
    partyLabel: '仓库',
    partyRaw: warehouseRaw,
    partySegments: keyedSegments(warehouseRaw, q, 'text'),
    quantityText: `${confirmed ? '确认入库' : '入库'} ${formatPlanPair(source.packages, source.weightGrams)}`,
    actualText: '',
    lineCountText: lineCount && lineCount > 0 ? `${Math.round(lineCount)} 行商品` : '',
    ownerRaw,
    ownerSegments: keyedSegments(ownerRaw, q, 'text'),
    warehouseRaw,
    warehouseSegments: keyedSegments(warehouseRaw, q, 'text'),
    orderNoRaw: receiptNoRaw,
    orderNoSegments: keyedSegments(receiptNoRaw, q, 'id'),
    footLeftText: vehicleRaw ? `车号 ${vehicleRaw}` : '',
    footLeftSegments: vehicleRaw ? keyedSegments(`车号 ${vehicleRaw}`, q, 'id') : [],
    dateKey,
    dateLabel: inboundDateLabel(source),
    searchActive: Boolean(q),
    matches: matched.map((line, index) => inboundHitView(line, q, index)),
    hitTotal: matched.length,
    moreText: matched.length > 2 ? `查看全部 ${matched.length} 个匹配行` : '',
    expandedHits: false,
  };
}

/**
 * 按日期分组：无搜索词时按当前有效业务日期分组（缺失归“待确认”），保持服务端返回顺序；
 * 搜索态不分组，卡片内直接给出日期与命中行。
 */
function groupCards(cards, mode, keyword) {
  const list = Array.isArray(cards) ? cards : [];
  if (trimText(keyword)) {
    return [{ key: 'search', label: '', count: list.length, items: list }];
  }
  const groups = [];
  const byKey = new Map();
  list.forEach((card) => {
    const key = card && card.dateKey ? card.dateKey : '__pending__';
    if (!byKey.has(key)) {
      const group = {
        key,
        label: card && card.dateLabel ? card.dateLabel : mode === 'inbound' ? '入库业务日期 待确认' : '出库业务日期 待确认',
        count: 0,
        items: [],
      };
      byKey.set(key, group);
      groups.push(group);
    }
    const group = byKey.get(key);
    group.items.push(card);
    group.count = group.items.length;
  });
  return groups;
}

function lineSearchHaystack(parts) {
  return parts
    .filter((value) => value !== null && value !== undefined && String(value).trim() !== '')
    .map((value) => String(value))
    .join(' ');
}

function outboundDetailLineView(line, index, order) {
  const lineNo = Number(line.lineNo) > 0 ? Number(line.lineNo) : index + 1;
  const contractNo = cleanOptionalText(line.contractNo) || cleanOptionalText(line.contractNoText);
  const businessCode = cleanOptionalText(line.businessCode) || cleanOptionalText(line.businessCodeText) || businessCodeOf(line);
  const measure = measureModeLabel(line.measureMode);
  const metaParts = [`原单第 ${lineNo} 行`, measure];
  if (contractNo) metaParts.push(`合同 ${contractNo}`);
  if (businessCode) metaParts.push(`编码 ${businessCode}`);
  const metaText = metaParts.join(' · ');
  const batchNo = cleanOptionalText(line.batchNo) || cleanOptionalText(line.batchNoText);
  const grade = cleanOptionalText(line.grade) || cleanOptionalText(line.gradeText);
  const memoText = cleanOptionalText(line.memoText) || cleanOptionalText(line.memo);
  const goodsCodeText = productCodeText(line.productCode);
  return {
    id: line.id,
    sourceIndex: line.sourceIndex,
    lineNo,
    nameText:
      cleanOptionalText(line.productNameText) || cleanOptionalText(line.productName) || '商品名称待确认',
    modelText: cleanOptionalText(line.productModelText) || cleanOptionalText(line.productModel),
    productName: cleanOptionalText(line.productName),
    productNameText: cleanOptionalText(line.productNameText),
    productModel: cleanOptionalText(line.productModel),
    productModelText: cleanOptionalText(line.productModelText),
    productLabel: cleanOptionalText(line.productLabel),
    packageType: cleanOptionalText(line.packageType),
    metaText,
    contractNoText: contractNo,
    businessCodeText: businessCode,
    goodsCodeText,
    measureMode: cleanOptionalText(line.measureMode),
    measureModeLabel: measure,
    isPieceWeight: Boolean(line.isPieceWeight),
    batchNo: cleanOptionalText(line.batchNo),
    batchNoText: batchNo,
    grade: cleanOptionalText(line.grade),
    gradeText: grade,
    planBatchText: cleanOptionalText(line.planBatchText),
    planGradeText: cleanOptionalText(line.planGradeText),
    memo: cleanOptionalText(line.memo),
    memoText,
    pieceWeightsGrams: Array.isArray(line.pieceWeightsGrams) ? line.pieceWeightsGrams.slice() : [],
    metrics: line.metrics,
    lineState: line.lineState,
    stateLabel: line.stateLabel,
    stateTone: line.stateTone,
    pendingCount: Number(line.pendingCount) || 0,
    quantitySummary: `计划 ${line.metrics && line.metrics.plan ? line.metrics.plan.displayText : '待确认'}`,
    searchText: lineSearchHaystack([
      cleanOptionalText(line.productNameText) || cleanOptionalText(line.productName),
      cleanOptionalText(line.productModelText) || cleanOptionalText(line.productModel),
      goodsCodeText,
      cleanOptionalText(line.packageType),
      contractNo,
      businessCode,
      measure,
      batchNo,
      grade,
      memoText,
      ...outboundPieceWeightTexts(line),
    ]),
  };
}

function outboundPieceWeightTexts(line) {
  if (!line) return [];
  if (Array.isArray(line.pieceWeightsGrams)) return line.pieceWeightsGrams.map((grams) => formatKg(grams));
  return [];
}

function inboundDetailLineView(rawLine, baseLine, index) {
  const line = rawLine || {};
  const lineNo = Number(line.lineNo) > 0 ? Number(line.lineNo) : index + 1;
  const productName = cleanText(line.productName, '商品名称待确认');
  const model = cleanOptionalText(line.productModel);
  const productLabel = model ? `${productName} · ${model}` : productName;
  const measureMode = cleanOptionalText(line.measureMode);
  const measureLabel = measureModeLabel(measureMode);
  const isPieceWeight = measureMode === 'piece_weight';
  const batchNoRaw = cleanOptionalText(line.batchNo);
  const gradeRaw = cleanOptionalText(line.grade);
  const batchNoText = batchNoRaw || '未分批';
  const gradeText = gradeRaw || '未分级';
  const pieceWeightsGrams = Array.isArray(line.pieceWeightsGrams) ? line.pieceWeightsGrams : [];
  const weights = pieceWeightsGrams.map((grams, weightIndex) => ({
    key: `weight-${weightIndex}`,
    index: weightIndex + 1,
    text: formatKg(grams),
  }));
  const memoText = cleanOptionalText(line.memo);
  const metaText = `${measureLabel} · 批号 ${batchNoText} · 等级 ${gradeText}`;
  const goodsCodeText = productCodeText(line.productCode);
  return {
    key: baseLine && baseLine.key ? baseLine.key : `line-${line.id || index}`,
    id: line.id || '',
    lineNo,
    productName,
    productModel: model,
    productLabel,
    nameText: productName,
    modelText: model,
    measureMode,
    measureModeLabel: measureLabel,
    isPieceWeight,
    batchNoText,
    gradeText,
    metaText,
    goodsCodeText,
    packagesText: formatCountText(line.packages),
    weightText: formatWeightText(line.weightGrams),
    displayText: `${formatCountText(line.packages)} / ${formatWeightText(line.weightGrams)}`,
    pieceWeights: weights,
    pieceWeightCount: weights.length,
    pieceWeightsText: baseLine && baseLine.pieceWeightsText ? baseLine.pieceWeightsText : weights.map((w) => w.text).join('、') || '—',
    memoText,
    searchText: lineSearchHaystack([
      productName,
      model,
      goodsCodeText,
      cleanOptionalText(line.packageType),
      cleanOptionalText(line.contractNo),
      businessCodeOf(line),
      measureLabel,
      batchNoRaw,
      gradeRaw,
      memoText,
      ...weights.map((w) => w.text),
    ]),
  };
}

function presentOutboundDocDetail(order, workList) {
  if (!order) return null;
  const base = presentDetail(order, workList);
  if (!base) return null;
  const rawLines = Array.isArray(order.lines) ? order.lines : [];
  const baseById = new Map((base.lines || []).map((line) => [line.id, line]));
  const lines = rawLines.map((rawLine, index) => {
    const baseLine = baseById.get(rawLine.id) || (base.lines || [])[index] || {};
    const merged = Object.assign({}, baseLine, {
      id: rawLine.id,
      productCode: rawLine.productCode,
      packageType: rawLine.packageType,
      productName: rawLine.productName,
      productModel: rawLine.productModel,
      contractNo: rawLine.contractNo,
      businessCode: businessCodeOf(rawLine),
      measureMode: rawLine.measureMode,
      batchNo: rawLine.batchNo,
      grade: rawLine.grade,
      memo: rawLine.memo,
      pieceWeightsGrams: rawLine.pieceWeightsGrams,
    });
    return outboundDetailLineView(merged, index, order);
  });
  const effective = outboundDateKey(order);
  const createdText = formatDateTime(order.createdAt);
  const planDate = cleanOptionalText(order.plannedDate) || cleanOptionalText(order.planDate);
  return {
    kind: DOC_MODES.OUTBOUND,
    id: order.id,
    titleRaw: base.vehicleNo,
    statusLabel: base.statusLabel,
    statusTone: base.statusTone,
    statusPillTone: base.statusPillTone,
    customerName: base.customerName,
    ownerName: base.ownerName,
    warehouseName: base.warehouseName,
    orderNo: base.orderNo,
    lineCount: lines.length,
    lines,
    hasMultipleLines: lines.length > 1,
    metrics: base.metrics,
    tripSummary: base.tripSummary,
    planDateText: planDate || '待确认',
    businessDateText: effective || '待确认',
    createdDateText: createdText && createdText !== '—' ? createdText : '待确认',
    searchPlaceholder: DETAIL_SEARCH_PLACEHOLDER,
  };
}

function presentInboundDocDetail(receipt) {
  if (!receipt) return null;
  const base = presentInboundDetail(receipt);
  if (!base) return null;
  const rawLines = Array.isArray(receipt.lines) ? receipt.lines : [];
  const baseLines = Array.isArray(base.lines) ? base.lines : [];
  const lines = rawLines.map((rawLine, index) => inboundDetailLineView(rawLine, baseLines[index], index));
  const effective = inboundDateKey(receipt);
  const confirmed = inboundConfirmed(receipt);
  const createdText = base.createdAtText && base.createdAtText !== '—' ? base.createdAtText : '待确认';
  const quantityLabel = confirmed ? '确认入库' : '入库';
  return Object.assign({}, base, {
    kind: DOC_MODES.INBOUND,
    id: base.id,
    titleRaw: base.ownerName,
    quantityLabel,
    packagesLabel: `${quantityLabel}包数`,
    weightLabel: `${quantityLabel}吨位`,
    statusPillTone: statusPillTone(base.statusTone),
    metricsText: `${base.packagesText} / ${base.weightText}`,
    businessDateText: effective || '待确认',
    createdDateText: createdText,
    billTypeText: base.billTypeLabel,
    vehicleNoText: cleanOptionalText(receipt.vehicleNo) || '—',
    deliveryNoText: cleanOptionalText(receipt.deliveryNo) || '—',
    containerNoText: cleanOptionalText(receipt.containerNo) || '—',
    memoText: base.memoText,
    lines,
    lineCount: lines.length,
    searchPlaceholder: DETAIL_SEARCH_PLACEHOLDER,
  });
}

/** 单内行搜索：所有词（忽略大小写/空白）均在原行资料内即命中；保持原行顺序。 */
function filterDocLines(lines, query, options) {
  const list = Array.isArray(lines) ? lines : [];
  const words = queryTerms(query).map((word) => normalizeKey(word)).filter(Boolean);
  if (!words.length) return list.slice();
  const customMatcher =
    options && typeof options.customMatcher === 'function' ? options.customMatcher : null;
  return list.filter((line) => {
    const haystack = normalizeKey(line && line.searchText);
    if (words.every((word) => haystack.includes(word))) return true;
    return customMatcher ? Boolean(customMatcher(line, trimText(query))) : false;
  });
}

/**
 * 生成单内行视图：搜索时只留命中行并默认展开；无搜索词时按 expandedKeys 展开。
 * collapsedKeys 用于在搜索态手动收起某一行；清空搜索后恢复原展开集合。
 */
function buildDocLineView(baseLines, query, expandedKeys, collapsedKeys, options) {
  const list = Array.isArray(baseLines) ? baseLines : [];
  const q = trimText(query);
  const expandedMap = expandedKeys && typeof expandedKeys === 'object' ? expandedKeys : {};
  const collapsedMap = collapsedKeys && typeof collapsedKeys === 'object' ? collapsedKeys : {};
  const visible = filterDocLines(list, q, options).map((line) => {
    const key = line.key || line.id || `line-${line.lineNo}`;
    const collapsed = Boolean(collapsedMap[key]);
    const expanded = collapsed ? false : q ? true : Boolean(expandedMap[key]);
    return Object.assign({}, line, {
      key,
      expanded,
      nameSegments: keyedSegments(line.nameText || line.productLabel || '', q, 'text'),
      modelSegments: keyedSegments(line.modelText || '', q, 'text'),
      metaSegments: keyedSegments(line.metaText || '', q, 'text'),
    });
  });
  const total = list.length;
  return {
    lines: visible,
    visibleCount: visible.length,
    totalCount: total,
    countText: q ? `匹配 ${visible.length} / ${total} 行` : `共 ${total} 行`,
    hasQuery: Boolean(q),
  };
}

module.exports = {
  DOC_MODES,
  DOC_TABS,
  DOC_PAGE_SIZE,
  SEARCH_PLACEHOLDER,
  DETAIL_SEARCH_PLACEHOLDER,
  DEFAULT_DATE_FIELD,
  trimText,
  normalizeKey,
  idKey,
  queryTerms,
  markSegments,
  isValidDateText,
  validateDateRange,
  defaultFilters,
  dateFieldLabel,
  dateFieldOptions,
  statusOptionLabel,
  buildChips,
  buildListParams,
  safeFacets,
  buildFacetOptions,
  optionIndex,
  formatPlanPair,
  OUTBOUND_CUMULATIVE_ACTUAL_LABEL,
  outboundDateKey,
  outboundDateLabel,
  inboundDateKey,
  inboundDateLabel,
  inboundConfirmed,
  presentOutboundDocCard,
  presentInboundDocCard,
  groupCards,
  presentOutboundDocDetail,
  presentInboundDocDetail,
  filterDocLines,
  buildDocLineView,
  formatTonnes,
};
