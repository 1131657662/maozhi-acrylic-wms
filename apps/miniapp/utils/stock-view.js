/**
 * P13-WX S2 实际库存只读视图投影（纯函数：不访问 wx / 网络 / 存储，不写任何库存）。
 *
 * 口径（与 GET /miniapp/stock 双层只读返回一致）：
 * - 按包/吨（按包/吨库存）与按件重（按件重库存层）是两类独立来源，分列展示、分别汇总，绝不相加；
 * - 只有按件重库存行带有批号/等级/单包件重，才能参与“按标签找货 / 查件重明细”的已知匹配判断；
 * - 包吨聚合行没有这些明细：任何标签/件重条件下都列为“资料不足待核对”，不能当作 0 匹配；
 * - 按件重库存行：所需字段齐全且与条件不符 → 已知不匹配；字段缺失无法判断 → 资料不足；匹配 → 已知匹配。
 */
const { formatKg, formatTonnesText, formatDateTime, toFiniteNumber } = require('./format');
const { productCodeText } = require('./product-code');
const {
  buildCustomFieldRows,
  buildOrderedFieldRows,
  rawFieldKeysFromViewFields,
  normalizeMatchedFieldRows,
} = require('./custom-display');

const STOCK_VIEW = {
  maxRowsPerLayer: 200,
  tabs: [
    { value: 'inventory', label: '实际库存' },
    { value: 'catalog', label: '条码资料' },
  ],
};

const INVALID_WEIGHT_TEXT = '件重须为正数，精确到 0.1 千克。';
const INVALID_LABEL_TEXT = '批号或等级须包含可查询的文字。';
const LABEL_REQUIRED_TEXT = '请填写批号、等级或件重中的一项。';
const LABEL_WEIGHT_INVALID_TEXT = '请输入大于零的千克数，最多一位小数。';
const CHECK_NOTE = '两类库存分别核对、不相加；资料不足不等于零。';

function plainText(value) {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function displayName(value, missing) {
  return plainText(value) || missing || '待确认';
}

function nfkc(value) {
  const source = value === null || value === undefined ? '' : String(value);
  try {
    return source.normalize('NFKC');
  } catch (error) {
    return source;
  }
}

function toGrams(value) {
  const number = toFiniteNumber(value);
  return number === null ? 0 : Math.round(number);
}

function toCount(value) {
  const number = toFiniteNumber(value);
  return number === null ? 0 : Math.round(number);
}

function plainFieldValues(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function mergeStockFieldValues(target, source) {
  const src = plainFieldValues(source);
  Object.keys(src).forEach((key) => {
    if (!Object.prototype.hasOwnProperty.call(target, key)) target[key] = src[key];
  });
}

/** 收集一组库存行对应的 product（按 display.viewFields 顺序裁剪）/owner/batch 原始值；不修改入参。 */
function stockRowFieldAccumulator(rows) {
  const acc = { productValues: {}, productOrder: [], ownerValues: {}, batchValues: {} };
  const seenOrder = new Set();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    if (!row || typeof row !== 'object') return;
    const order = rawFieldKeysFromViewFields(row.display && row.display.viewFields);
    const customFields = plainFieldValues(row.customFields);
    order.forEach((key) => {
      if (!seenOrder.has(key)) {
        seenOrder.add(key);
        acc.productOrder.push(key);
      }
      if (
        Object.prototype.hasOwnProperty.call(customFields, key) &&
        !Object.prototype.hasOwnProperty.call(acc.productValues, key)
      ) {
        acc.productValues[key] = customFields[key];
      }
    });
    const byObject = plainFieldValues(row.customFieldsByObject);
    mergeStockFieldValues(acc.ownerValues, byObject.owner);
    mergeStockFieldValues(acc.batchValues, byObject.batch);
  });
  return acc;
}

function stockFieldRowsFor(rows, definitions) {
  const defs = definitions && typeof definitions === 'object' ? definitions : {};
  const acc = stockRowFieldAccumulator(rows);
  return {
    productFieldRows: buildOrderedFieldRows(defs.product || [], acc.productValues, acc.productOrder),
    ownerFieldRows: buildCustomFieldRows(defs.owner || [], acc.ownerValues),
    batchFieldRows: buildCustomFieldRows(defs.batch || [], acc.batchValues),
    acc,
  };
}

function attachStockRows(target, fieldRows, options) {
  if (!fieldRows || typeof fieldRows !== 'object') return target;
  const opts = options || {};
  if (opts.product !== false && fieldRows.productFieldRows.length) {
    target.productFieldRows = fieldRows.productFieldRows;
  }
  if (opts.owner !== false && fieldRows.ownerFieldRows.length) {
    target.ownerFieldRows = fieldRows.ownerFieldRows;
  }
  if (opts.batch === true && fieldRows.batchFieldRows.length) {
    target.batchFieldRows = fieldRows.batchFieldRows;
  }
  return target;
}

function attachStockMatchedRows(target, rows) {
  if (!target || typeof target !== 'object') return target;
  const list = Array.isArray(rows) ? rows : [];
  const matched = [];
  list.forEach((row) => {
    if (row && Array.isArray(row.matchedFields)) matched.push(...row.matchedFields);
  });
  const matchedFieldRows = normalizeMatchedFieldRows(matched);
  if (matchedFieldRows.length) target.matchedFieldRows = matchedFieldRows;
  return target;
}

function stockFieldValueSignature(values) {
  const source = plainFieldValues(values);
  return JSON.stringify(Object.keys(source).sort().map((key) => [key, source[key]]));
}

// ---------------------------------------------------------------------------
// 筛选条件与件重解析
// ---------------------------------------------------------------------------

function normalizeFilter(filter) {
  const source = filter || {};
  const rawKg = source.kg === undefined || source.kg === null ? '' : String(source.kg);
  return { batch: plainText(source.batch), kg: rawKg.trim() };
}

function filterActive(filter) {
  const f = normalizeFilter(filter);
  return Boolean(f.batch || f.kg);
}

/**
 * 件重（千克）文本解析：允许全角数字/句号、末尾“千克/千克/kg”，最多一位小数，必须为正数。
 * 返回：空输入 → null；合法 → 整数克；非法 → NaN。
 */
function parseWeightKg(input) {
  const raw = nfkc(input).trim();
  if (!raw) return null;
  const value = raw.replace('。', '.').replace(/\s*(?:千克|kg)$/i, '').trim();
  if (!value) return NaN;
  if (!/^\d+(?:\.\d?)?$/.test(value)) return NaN;
  const pieces = value.split('.');
  const whole = Number(pieces[0]);
  const decimal = Number(pieces[1] || '0');
  const grams = whole * 1000 + decimal * 100;
  if (!Number.isSafeInteger(grams) || grams < 100) return NaN;
  return grams;
}

function filterInvalid(filter) {
  const f = normalizeFilter(filter);
  if (Number.isNaN(parseWeightKg(f.kg))) return true;
  // 回归 R2：规范化后为空（如旧实现删掉 mm/dtex 后为空）不得自动匹配全部行。
  return Boolean(f.batch) && !labelQueryText(f.batch);
}

function filterInvalidText(filter) {
  const f = normalizeFilter(filter);
  if (Number.isNaN(parseWeightKg(f.kg))) return INVALID_WEIGHT_TEXT;
  if (f.batch && !labelQueryText(f.batch)) return INVALID_LABEL_TEXT;
  return '';
}

function filterCaption(filter) {
  const f = normalizeFilter(filter);
  const parts = [];
  if (f.batch) parts.push(f.batch);
  const grams = parseWeightKg(f.kg);
  if (grams !== null && !Number.isNaN(grams)) parts.push(`${(grams / 1000).toFixed(1)} 千克`);
  return parts.join(' · ');
}

/** 传给 /stock/buckets?label= 的单框文本：全角/半角归一（与页面输入校验后的展示值一致）。 */
function serverLabelText(value) {
  return nfkc(value).trim();
}

// ---------------------------------------------------------------------------
// 批号/等级/件重匹配（与服务端 labelMatch 的 SQL 谓词严格同口径）
// 服务端：LOWER(COALESCE(batch_no,''))/LOWER(COALESCE(grade,'')) LIKE '%label%'（整串忽略大小写包含）
//         + piece_weight_grams 精确相等；不拆词、不删 mm/dtex/空白、不做乘号替换。
// ---------------------------------------------------------------------------

/** 传给服务端谓词的归一文本：全角/半角归一 + 去首尾空白 + 小写；不删除任何内容字符。 */
function labelQueryText(value) {
  return nfkc(value).trim().toLowerCase();
}

/**
 * 兼容导出：只做与 labelQueryText 相同的归一。
 * 旧实现会删除 mm/dtex/空白并把 × 换成 *，导致 MM-01 误命中 JC-01、MM/dtex 归一为空后全匹配，已废弃。
 */
function normalizeToken(value) {
  return labelQueryText(value);
}

function matchesWords(query, values) {
  const raw = plainText(query);
  if (!raw) return true;
  const term = labelQueryText(raw);
  if (!term) return false;
  return (values || [])
    .map((value) => plainText(value).toLowerCase())
    .filter(Boolean)
    .some((field) => field.indexOf(term) >= 0);
}

/** 批号或等级文本匹配：yes 已知匹配 / no 已知不匹配 / unknown 字段不全、资料不足。 */
function bucketBatchState(row, batchQuery) {
  const raw = plainText(batchQuery);
  if (!raw) return 'yes';
  const fields = [plainText(row && row.batchNo), plainText(row && row.grade)].filter(Boolean);
  if (matchesWords(raw, fields)) return 'yes';
  return fields.length === 2 ? 'no' : 'unknown';
}

/** 对一条按件重库存行按当前条件归类：known / other / unknown。 */
function classifyBucketRow(row, filter) {
  const f = normalizeFilter(filter);
  if (!filterActive(f)) return 'known';
  if (filterInvalid(f)) return 'unknown';
  const grams = parseWeightKg(f.kg);
  const state = bucketBatchState(row, f.batch);
  if (state === 'no') return 'other';
  if (grams !== null && toCount(row && row.pieceWeightGrams) !== grams) return 'other';
  if (state === 'unknown') return 'unknown';
  return 'known';
}

/**
 * 判断快照内的服务端 labelMatch 是否对应当前筛选条件。
 * 仅当请求回显的 label（NFKC 后忽略大小写）与件重克数都与当前条件一致时，才由服务端同快照结果主导；
 * 明细内再次编辑筛选（与快照回显不一致）时才走严格等价服务端的本地回退。
 */
function labelMatchApplies(filter, labelMatch) {
  if (!labelMatch || !Array.isArray(labelMatch.items)) return false;
  const f = normalizeFilter(filter);
  if (!filterActive(f) || filterInvalid(f)) return false;
  const grams = parseWeightKg(f.kg);
  const wantLabel = serverLabelText(f.batch).toLowerCase();
  const echoLabel = plainText(labelMatch.label).toLowerCase();
  if (wantLabel !== echoLabel) return false;
  const wantGrams = grams === null ? null : grams;
  const echoRaw = labelMatch.pieceWeightGrams;
  const echoGrams = echoRaw === null || echoRaw === undefined || echoRaw === '' ? null : Number(echoRaw);
  if (echoGrams !== null && !Number.isFinite(echoGrams)) return false;
  return wantGrams === echoGrams;
}

// ---------------------------------------------------------------------------
// 行归并
// ---------------------------------------------------------------------------

function stockRowKey(row, layer) {
  if (!row) return '';
  if (row.key) return String(row.key);
  if (row.id) return String(row.id);
  if (layer === 'aggregate') {
    return ['a', row.warehouseCode, row.ownerCode, row.productCode].join('|');
  }
  return [
    'b',
    row.warehouseCode,
    row.ownerCode,
    row.productCode,
    row.batchNo || '',
    row.grade || '',
    row.pieceWeightGrams,
  ].join('|');
}

function appendUniqueRows(target, incoming, layer) {
  const list = target || [];
  const seen = new Set(list.map((row) => stockRowKey(row, layer)));
  let added = 0;
  (incoming || []).forEach((row) => {
    if (!row) return;
    const key = stockRowKey(row, layer);
    if (seen.has(key)) return;
    seen.add(key);
    list.push(row);
    added += 1;
  });
  return added;
}

/** /stock/buckets 行补齐稳定 key，字段与 /miniapp/stock 按件重库存行同名。 */
function canonicalBucketRow(row) {
  if (!row) return row;
  const key = row.key || `sb-${stockRowKey(row, 'bucket')}`;
  return Object.assign({}, row, { key });
}

function isLayersResponse(result) {
  return Boolean(
    result &&
      result.aggregate &&
      result.buckets &&
      Array.isArray(result.aggregate.items) &&
      Array.isArray(result.buckets.items) &&
      typeof result.aggregate.total === 'number' &&
      typeof result.buckets.total === 'number' &&
      result.aggregate.summary &&
      typeof result.aggregate.summary === 'object' &&
      result.buckets.summary &&
      typeof result.buckets.summary === 'object',
  );
}

function rowMatchesKeyword(row, keyword) {
  const q = plainText(keyword).toLowerCase();
  if (!q) return true;
  const fields = [
    row.ownerName,
    row.warehouseName,
    row.productCode,
    row.productName,
    row.productModel,
    row.batchNo,
  ];
  return fields.some((value) => plainText(value).toLowerCase().indexOf(q) >= 0);
}

function rowMatchesProduct(row, product) {
  const q = plainText(product).toLowerCase();
  if (!q) return true;
  return [row.productCode, row.productName].some(
    (value) => plainText(value).toLowerCase().indexOf(q) >= 0,
  );
}

function rowMatchesScope(row, scope) {
  const value = scope || {};
  return rowMatchesKeyword(row, value.keyword) && rowMatchesProduct(row, value.product);
}

// ---------------------------------------------------------------------------
// 仓库显示标签：同名不同 code 时显示「名称（code）」；非同名仓保持原名。
// 仅影响展示文案；仓库身份仍按 warehouseCode（无 code 时退回名称），
// 不改变任何查询参数、两层行、汇总口径或仓库精确过滤语义。
// ---------------------------------------------------------------------------

function warehouseCodeOf(row) {
  return plainText(row && row.warehouseCode);
}

function warehouseRawNameOf(row) {
  return plainText(row && row.warehouseName);
}

/**
 * 构造仓库显示标签解析器。
 * - rowLists 为当前可见的全部两层行，用于自动识别同名仓；
 * - warehouseOptions 为页面已有的仓库候选项（{code,name,label}），窄查询（明细/标签）
 *   只返回所选仓行时仍能依据候选识别同名仓并显示「名称（code）」。
 */
function createWarehouseLabeler(warehouseOptions, rowLists) {
  const codesByName = new Map();
  const register = (code, name) => {
    if (!name) return;
    if (!codesByName.has(name)) codesByName.set(name, new Set());
    if (code) codesByName.get(name).add(code);
  };
  (Array.isArray(warehouseOptions) ? warehouseOptions : []).forEach((item) => {
    if (!item) return;
    register(plainText(item.code || item.warehouseCode), plainText(item.name || item.warehouseName));
  });
  (rowLists || []).forEach((rows) => {
    (rows || []).forEach((row) => register(warehouseCodeOf(row), warehouseRawNameOf(row)));
  });
  const isDuplicateName = (name) => {
    const codes = codesByName.get(name);
    return Boolean(codes && codes.size > 1);
  };
  return {
    isDuplicateName,
    labelOf(code, rawName) {
      const name = displayName(rawName, '仓库待确认');
      if (rawName && code && isDuplicateName(rawName)) return `${rawName}（${code}）`;
      return name;
    },
  };
}

function asWarehouseLabeler(warehouseOptionsOrLabeler, rowLists) {
  if (warehouseOptionsOrLabeler && typeof warehouseOptionsOrLabeler.labelOf === 'function') {
    return warehouseOptionsOrLabeler;
  }
  return createWarehouseLabeler(warehouseOptionsOrLabeler, rowLists);
}

function warehouseDisplayLabel(labeler, row) {
  return labeler.labelOf(warehouseCodeOf(row), warehouseRawNameOf(row));
}

function warehouseIdentityKey(labeler, row) {
  const code = warehouseCodeOf(row);
  if (code) return `code:${code}`;
  return `name:${labeler.labelOf('', warehouseRawNameOf(row))}`;
}

/** 当前组内按仓库身份（code 优先，缺 code 退回名称）去重后的显示条目，保持原有出现顺序。 */
function warehouseEntries(group, warehouseOptionsOrLabeler) {
  const labeler = asWarehouseLabeler(warehouseOptionsOrLabeler, [
    group && group.aggregateRows,
    group && group.bucketRows,
  ]);
  const entries = [];
  const seen = new Set();
  const push = (row) => {
    if (!row) return;
    const code = warehouseCodeOf(row);
    const rawName = warehouseRawNameOf(row);
    const key = code ? `code:${code}` : `name:${labeler.labelOf('', rawName)}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({ key, code, name: labeler.labelOf(code, rawName) });
  };
  ((group && group.aggregateRows) || []).forEach(push);
  ((group && group.bucketRows) || []).forEach(push);
  return entries;
}

// ---------------------------------------------------------------------------
// 汇总与分组
// ---------------------------------------------------------------------------

function sumRows(rows) {
  let pieces = 0;
  let weightGrams = 0;
  (rows || []).forEach((row) => {
    if (!row) return;
    pieces += toCount(row.pieces);
    weightGrams += toGrams(row.weightGrams);
  });
  return { pieces, weightGrams };
}

function sumAggregateRows(rows) {
  let packages = 0;
  let weightGrams = 0;
  (rows || []).forEach((row) => {
    if (!row) return;
    packages += toCount(row.packages);
    weightGrams += toGrams(row.weightGrams);
  });
  return { packages, weightGrams };
}

function groupRawKey(ownerCode, productCode) {
  return `${ownerCode || ''}\u0001${productCode || ''}`;
}

function groupWarehouses(group, warehouseOptions) {
  const names = [];
  warehouseEntries(group, warehouseOptions).forEach((entry) => {
    const name = entry.name;
    if (names.indexOf(name) < 0) names.push(name);
  });
  return names;
}

/**
 * 将当前筛选范围内的按包/吨库存行与按件重库存层行按 货主×商品 归并成商品卡原始模型。
 * 两层分别挂在 aggregateRows / bucketRows，绝不合并数量。
 */
function buildGroups(aggregateRows, bucketRows) {
  const map = new Map();
  const ensure = (row) => {
    const ownerCode = plainText(row.ownerCode);
    const productCode = plainText(row.productCode);
    const key = groupRawKey(ownerCode, productCode);
    if (!map.has(key)) {
      map.set(key, {
        rawKey: key,
        ownerCode,
        ownerName: displayName(row.ownerName, '货主待确认'),
        productCode,
        productName: displayName(row.productName, '商品名称待确认'),
        productModel: plainText(row.productModel),
        aggregateRows: [],
        bucketRows: [],
      });
    }
    const group = map.get(key);
    if (group.ownerName === '货主待确认' && plainText(row.ownerName)) group.ownerName = plainText(row.ownerName);
    if (plainText(row.productName)) group.productName = plainText(row.productName);
    if (!group.productModel && plainText(row.productModel)) group.productModel = plainText(row.productModel);
    return group;
  };
  (aggregateRows || []).forEach((row) => {
    if (row) ensure(row).aggregateRows.push(row);
  });
  (bucketRows || []).forEach((row) => {
    if (row) ensure(row).bucketRows.push(row);
  });
  const groups = Array.from(map.values());
  groups.sort((left, right) => {
    const owner = left.ownerName.localeCompare(right.ownerName, 'zh-Hans-CN');
    if (owner !== 0) return owner;
    const name = left.productName.localeCompare(right.productName, 'zh-Hans-CN');
    if (name !== 0) return name;
    return left.productCode.localeCompare(right.productCode);
  });
  return groups;
}

function groupDisplay(group, index, warehouseOptions, definitions) {
  const warehouses = groupWarehouses(group, warehouseOptions);
  const aggregateSum = group.aggregateRows.length ? sumAggregateRows(group.aggregateRows) : null;
  const bucketSum = group.bucketRows.length ? sumRows(group.bucketRows) : null;
  const warehouseText =
    warehouses.length === 1 ? warehouses[0] : `${warehouses.length} 个仓库`;
  const display = {
    key: `g-${index}`,
    index,
    ownerName: group.ownerName,
    productName: group.productName,
    productCode: group.productCode,
    productModel: group.productModel,
    subTitle: [productCodeText(group.productCode), group.productModel].filter(Boolean).join(' · '),
    aggregate: aggregateSum
      ? {
          packages: aggregateSum.packages,
          weightGrams: aggregateSum.weightGrams,
          packagesText: `${aggregateSum.packages} 包`,
          weightText: formatTonnesText(aggregateSum.weightGrams),
          text: `${aggregateSum.packages} 包 · ${formatTonnesText(aggregateSum.weightGrams)}`,
        }
      : null,
    buckets: bucketSum
      ? {
          pieces: bucketSum.pieces,
          weightGrams: bucketSum.weightGrams,
          piecesText: `${bucketSum.pieces} 件`,
          weightText: formatTonnesText(bucketSum.weightGrams),
          text: `${bucketSum.pieces} 件 · ${formatTonnesText(bucketSum.weightGrams)}`,
        }
      : null,
    warehouseCount: warehouses.length,
    warehouseText,
    scopeText: `${group.ownerName} · ${warehouseText}`,
  };
  const rows = (group.aggregateRows || []).concat(group.bucketRows || []);
  const fieldRows = stockFieldRowsFor(rows, definitions);
  attachStockRows(display, fieldRows, { owner: true, product: true });
  return attachStockMatchedRows(display, rows);
}

/**
 * 列表页头与两层服务端汇总（summary 原样取服务端口径，不在前端相加）。
 * 只有完整快照才允许投影：不完整时返回 blocked（不显示部分行、0 或“已显示”式完整结论）。
 */
function buildOverview(input) {
  const groups = (input && input.groups) || [];
  const complete = Boolean(input && input.complete);
  const aggregateSummary = (input && input.aggregateSummary) || {};
  const bucketSummary = (input && input.bucketSummary) || {};
  if (!complete) {
    return {
      blocked: true,
      countText: '',
      fullCountText: '',
      groups: [],
      warehouseCount: 0,
      summary: {
        aggregate: { packagesText: '—', weightText: '—', productCountText: '—' },
        buckets: { piecesText: '—', weightText: '—', productCountText: '—' },
        asOfText: formatDateTime(input && input.asOf),
      },
    };
  }
  const rowLists = [];
  groups.forEach((group) => {
    rowLists.push(group.aggregateRows || [], group.bucketRows || []);
  });
  const labeler = createWarehouseLabeler(input && input.warehouseOptions, rowLists);
  const warehouseSet = [];
  groups.forEach((group) => {
    groupWarehouses(group, labeler).forEach((name) => {
      if (warehouseSet.indexOf(name) < 0) warehouseSet.push(name);
    });
  });
  const aggregate = {
    packagesText: `${toCount(aggregateSummary.packages)} 包`,
    weightText: formatTonnesText(toGrams(aggregateSummary.weightGrams)),
    productCountText: `${toCount(aggregateSummary.productCount)} 个商品`,
  };
  const buckets = {
    piecesText: `${toCount(bucketSummary.pieces)} 件`,
    weightText: formatTonnesText(toGrams(bucketSummary.weightGrams)),
    productCountText: `${toCount(bucketSummary.productCount)} 个商品`,
  };
  return {
    blocked: false,
    countText: `${groups.length} 项商品 · ${warehouseSet.length} 个仓库`,
    fullCountText: `${groups.length} 项商品 · ${warehouseSet.length} 个仓库`,
    groups: groups.map((group, index) =>
      groupDisplay(group, index, labeler, input && input.definitions),
    ),
    warehouseCount: warehouseSet.length,
    summary: {
      aggregate,
      buckets,
      asOfText: formatDateTime(input && input.asOf),
    },
  };
}

// ---------------------------------------------------------------------------
// 账面核对（已知匹配 / 已知不匹配 / 资料不足 / 账面合计）
// ---------------------------------------------------------------------------

function buildReconciliation(input) {
  const known = input.known;
  const other = input.other;
  const unknown = input.unknown;
  const bucketTotal = input.bucketTotal;
  const aggregateBook = input.aggregateBook;
  return {
    bucketTitle: '按件重库存',
    knownText: `已知匹配 ${known.pieces} 件 / ${formatTonnesText(known.weightGrams)}`,
    otherText: `已知不匹配 ${other.pieces} 件 / ${formatTonnesText(other.weightGrams)}`,
    unknownText: `资料不足 ${unknown.pieces} 件 / ${formatTonnesText(unknown.weightGrams)}`,
    totalText: `按件重合计 ${bucketTotal.pieces} 件 / ${formatTonnesText(bucketTotal.weightGrams)}`,
    aggregateTitle: '按包/吨库存（账面）',
    aggregateText: `账面合计 ${aggregateBook.packages} 包 / ${formatTonnesText(aggregateBook.weightGrams)}`,
    aggregateNote: '按包/吨库存无批号、等级、件重明细，不参与件重匹配，列为资料不足待核对。',
    balanced: !input.difference,
    differenceText: input.difference ? '明细与按件重合计有差异，请核对原始记录。' : '',
    note: CHECK_NOTE,
  };
}

/**
 * 归并当前范围两层行。
 * - 未提供 knownKeySet：全部按本地规则分类（known / other / unknown）；
 * - 提供服务端同快照已知匹配行的 key 集合：这些行不再重复计入 other/unknown，
 *   其余行即使本地规则命中（例如多词输入）也仅按“是否资料不足”分入 unknown/other，
 *   确保 已知匹配(同快照) + 已知不匹配 + 资料不足 = 当前快照按件重合计，不重不漏。
 */
function classifyGroups(groups, filter, knownKeySet) {
  const known = [];
  const other = [];
  const unknown = [];
  const aggregateRows = [];
  const serverOverride = knownKeySet instanceof Set;
  (groups || []).forEach((group) => {
    (group.bucketRows || []).forEach((row) => {
      if (serverOverride && knownKeySet.has(stockRowKey(row, 'bucket'))) return;
      let state = classifyBucketRow(row, filter);
      if (serverOverride && state === 'known') state = 'other';
      if (state === 'known') known.push(row);
      else if (state === 'other') other.push(row);
      else unknown.push(row);
    });
    (group.aggregateRows || []).forEach((row) => aggregateRows.push(row));
  });
  return { known, other, unknown, aggregateRows };
}

// ---------------------------------------------------------------------------
// 商品库存明细（含“查件重明细”即时筛选）
// ---------------------------------------------------------------------------

function buildDetail(group, filter, options) {
  const f = normalizeFilter(filter);
  const expandedKeys = (options && options.expandedKeys) || {};
  const definitions = (options && options.definitions) || {};
  const active = filterActive(f);
  const invalid = filterInvalid(f);
  const validActive = active && !invalid;

  const aggregateRows = (group.aggregateRows || []).slice();
  const bucketRows = (group.bucketRows || []).slice();
  const aggregateSum = sumAggregateRows(aggregateRows);
  const bucketSum = sumRows(bucketRows);
  const labeler = createWarehouseLabeler(options && options.warehouseOptions, [aggregateRows, bucketRows]);
  const whEntries = warehouseEntries(group, labeler);

  // 服务端同快照 labelMatch 主导已知匹配：其 items 的 key 即已知匹配行，summary 即已知匹配合计；
  // 其余行仍按同一（严格等价服务端的）谓词区分 unknown/other，本地命中的行也强制归 other，三分类闭合。
  const serverMatch =
    validActive && options && labelMatchApplies(f, options.labelMatch) ? options.labelMatch : null;
  const stateOf = new Map();
  if (serverMatch) {
    const knownKeys = new Set(serverMatch.items.map((row) => stockRowKey(row, 'bucket')));
    bucketRows.forEach((row) => {
      if (knownKeys.has(stockRowKey(row, 'bucket'))) {
        stateOf.set(row, 'known');
        return;
      }
      let state = classifyBucketRow(row, f);
      if (state === 'known') state = 'other';
      stateOf.set(row, state);
    });
  } else {
    bucketRows.forEach((row) => {
      stateOf.set(row, validActive ? classifyBucketRow(row, f) : 'known');
    });
  }
  const pick = (state) => bucketRows.filter((row) => stateOf.get(row) === state);
  const knownRows = pick('known');
  const otherRows = pick('other');
  const unknownRows = pick('unknown');

  const aggregateLayer = aggregateRows.length
    ? {
        exists: true,
        totalText: `${aggregateSum.packages} 包 / ${formatTonnesText(aggregateSum.weightGrams)}`,
        packagesText: `${aggregateSum.packages} 包`,
        weightText: formatTonnesText(aggregateSum.weightGrams),
        warehouses: aggregateRows
          .slice()
          .sort((left, right) => {
            const byName = warehouseDisplayLabel(labeler, left).localeCompare(
              warehouseDisplayLabel(labeler, right),
              'zh-Hans-CN',
            );
            if (byName !== 0) return byName;
            return warehouseCodeOf(left).localeCompare(warehouseCodeOf(right));
          })
          .map((row, index) => ({
            key: `agw-${index}`,
            name: warehouseDisplayLabel(labeler, row),
            text: `${toCount(row.packages)} 包 / ${formatTonnesText(row.weightGrams)}`,
          })),
        pendingText: validActive
          ? '按包/吨库存没有批号、等级或件重明细，本次查询列为资料不足待核对。'
          : '',
      }
    : null;

  const blocks = [];
  if (bucketRows.length) {
    whEntries.forEach((entry, whIndex) => {
      const name = entry.name;
      const allRows = bucketRows.filter((row) => warehouseIdentityKey(labeler, row) === entry.key);
      if (!allRows.length) return;
      const whKnown = validActive ? allRows.filter((row) => stateOf.get(row) === 'known') : active ? [] : allRows;
      const whUnknown = validActive ? allRows.filter((row) => stateOf.get(row) === 'unknown') : [];
      const whOther = validActive ? allRows.filter((row) => stateOf.get(row) === 'other') : [];
      if (validActive && whKnown.length === 0 && whUnknown.length === 0) return;
      const batchMap = new Map();
      whKnown.forEach((row) => {
        const batchNo = plainText(row.batchNo);
        const grade = plainText(row.grade);
        const byObject = plainFieldValues(row.customFieldsByObject);
        const batchKey = `${batchNo}\u0001${grade}\u0001${stockFieldValueSignature(byObject.batch)}`;
        if (!batchMap.has(batchKey)) {
          batchMap.set(batchKey, { batchKey, batchNo, grade, rows: [] });
        }
        batchMap.get(batchKey).rows.push(row);
      });
      const batchGroups = Array.from(batchMap.values()).map((batch, batchIndex) => {
        const rows = batch.rows
          .slice()
          .sort((left, right) => toCount(left.pieceWeightGrams) - toCount(right.pieceWeightGrams));
        const pieces = rows.reduce((total, row) => total + toCount(row.pieces), 0);
        const label = [batch.batchNo, batch.grade].filter(Boolean).join(' · ') || '未登记批号等级';
        const toggleKey = `${name}|${batch.batchNo}|${batch.grade}`;
        const batchView = {
          key: `bg-${whIndex}-${batchIndex}`,
          label,
          piecesText: `${pieces} 件`,
          toggleKey,
          expanded:
            expandedKeys[toggleKey] !== undefined
              ? Boolean(expandedKeys[toggleKey])
              : validActive,
          weights: rows.map((row, weightIndex) => ({
            key: `w-${whIndex}-${batchIndex}-${weightIndex}`,
            weightText: formatKg(row.pieceWeightGrams),
            piecesText: `${toCount(row.pieces)} 件`,
          })),
        };
        const batchFieldRows = buildCustomFieldRows(
          definitions.batch || [],
          stockRowFieldAccumulator(rows).batchValues,
        );
        if (batchFieldRows.length) batchView.batchFieldRows = batchFieldRows;
        attachStockMatchedRows(batchView, rows);
        return batchView;
      });
      const whSum = sumRows(allRows);
      const whUnknownSum = sumRows(whUnknown);
      const whOtherSum = sumRows(whOther);
      blocks.push({
        key: `wh-${whIndex}`,
        name,
        totalText: `${whSum.pieces} 件 / ${formatTonnesText(whSum.weightGrams)}`,
        batchGroups,
        hasKnown: batchGroups.length > 0,
        emptyKnownText: validActive && batchGroups.length === 0 ? '此仓暂无已知匹配' : '',
        unknownText:
          validActive && whUnknownSum.pieces > 0
            ? `其中 ${whUnknownSum.pieces} 件缺少本次查询所需资料，需核对实物或原始清单。`
            : '',
        otherText:
          validActive && whOtherSum.pieces > 0
            ? `已知不匹配 ${whOtherSum.pieces} 件 / ${formatTonnesText(whOtherSum.weightGrams)}`
            : '',
      });
    });
  }

  const serverKnown =
    serverMatch && serverMatch.summary && typeof serverMatch.summary.pieces === 'number'
      ? { pieces: toCount(serverMatch.summary.pieces), weightGrams: toGrams(serverMatch.summary.weightGrams) }
      : null;
  const knownSum = serverKnown || sumRows(knownRows);
  const otherSum = sumRows(otherRows);
  const unknownSum = sumRows(unknownRows);
  let knownGroupCount = 0;
  blocks.forEach((block) => {
    knownGroupCount += block.batchGroups.length;
  });

  let matchText = '';
  if (validActive) {
    const parts = [];
    if (knownRows.length) {
      parts.push(
        `已知匹配 ${knownGroupCount} 组 · ${knownSum.pieces} 件 / ${formatTonnesText(knownSum.weightGrams)}`,
      );
    } else {
      parts.push('尚无已知匹配');
    }
    if (otherSum.pieces > 0) parts.push(`已知不匹配 ${otherSum.pieces} 件`);
    if (unknownSum.pieces > 0) parts.push(`另有 ${unknownSum.pieces} 件资料不足`);
    if (aggregateSum.packages > 0) parts.push(`按包/吨库存 ${aggregateSum.packages} 包待核对`);
    matchText = parts.join('；');
  }

  const difference =
    knownSum.pieces + otherSum.pieces + unknownSum.pieces !== bucketSum.pieces ||
    knownSum.weightGrams + otherSum.weightGrams + unknownSum.weightGrams !== bucketSum.weightGrams;

  const detail = {
    active,
    invalid,
    validActive,
    invalidText: invalid ? INVALID_WEIGHT_TEXT : '',
    ownerName: group.ownerName,
    productName: group.productName,
    productCode: group.productCode,
    productModel: group.productModel,
    subTitle: [productCodeText(group.productCode), group.productModel].filter(Boolean).join(' · '),
    scopeText: `${group.ownerName} · ${
      whEntries.length === 1 ? whEntries[0].name : `${whEntries.length} 个仓库合计`
    }`,
    aggregateLayer,
    bucketLayer: bucketRows.length
      ? {
          exists: true,
          totalText: `${bucketSum.pieces} 件 / ${formatTonnesText(bucketSum.weightGrams)}`,
          piecesText: `${bucketSum.pieces} 件`,
          weightText: formatTonnesText(bucketSum.weightGrams),
          warehouses: blocks,
        }
      : { exists: false },
    matchText,
    clearVisible: active,
    reconciliation: validActive
      ? buildReconciliation({
          known: knownSum,
          other: otherSum,
          unknown: unknownSum,
          bucketTotal: bucketSum,
          aggregateBook: aggregateSum,
          difference,
        })
      : null,
    noBucketNote: bucketRows.length ? '' : '此商品仅有按包/吨库存汇总，暂无按件重库存明细。',
  };
  attachStockRows(
    detail,
    stockFieldRowsFor(aggregateRows.concat(bucketRows), definitions),
    { owner: true, product: true },
  );
  attachStockMatchedRows(detail, aggregateRows.concat(bucketRows));
  return detail;
}

// ---------------------------------------------------------------------------
// 按标签找货（列表级）
// ---------------------------------------------------------------------------

/**
 * 输入：
 * - groups：当前筛选范围内全部商品原始组（全量快照）；
 * - filter：{batch, kg}；
 * - knownRows：可选，/stock/buckets?hasStock=1 按服务端条件查到的已知匹配行；
 *               未提供时用全量快照逐行判定（与明细“查件重明细”同一规则）；
 * - knownSummary：可选，上述服务端查询返回的 summary（已知匹配数以服务端口径为准，不重数 items）；
 * - bucketSummary / aggregateSummary：服务端 summary（两层分别使用，不相加）。
 */
function buildLabelResult(input) {
  const groups = (input && input.groups) || [];
  const definitions = (input && input.definitions) || {};
  const filter = normalizeFilter(input && input.filter);
  const overrideKnown = input && input.knownRows;
  const override = Array.isArray(overrideKnown) ? overrideKnown : null;
  const bucketSummary = (input && input.bucketSummary) || null;
  const aggregateSummary = (input && input.aggregateSummary) || null;
  const rowLists = [];
  groups.forEach((group) => {
    rowLists.push(group.aggregateRows || [], group.bucketRows || []);
  });
  const labeler = createWarehouseLabeler(input && input.warehouseOptions, rowLists);

  const knownKeySet = override ? new Set(override.map((row) => stockRowKey(row, 'bucket'))) : null;
  const classified = classifyGroups(groups, filter, knownKeySet);
  const knownRows = override || classified.known;
  const knownSummary = input && input.knownSummary;
  const known =
    knownSummary && typeof knownSummary.pieces === 'number'
      ? { pieces: toCount(knownSummary.pieces), weightGrams: toGrams(knownSummary.weightGrams) }
      : sumRows(knownRows);
  const other = sumRows(classified.other);
  const unknown = sumRows(classified.unknown);
  const allBucketRows = [];
  groups.forEach((group) => {
    (group.bucketRows || []).forEach((row) => allBucketRows.push(row));
  });
  const classifiedTotal = sumRows(allBucketRows);

  const groupIndexByKey = new Map();
  groups.forEach((group, index) => groupIndexByKey.set(group.rawKey || groupRawKey(group.ownerCode, group.productCode), index));

  // 已知匹配：按 货主×商品 聚合，附分仓件数
  const hitMap = new Map();
  const hitOrder = [];
  const hitRows = new Map();
  knownRows.forEach((row) => {
    const key = groupRawKey(plainText(row.ownerCode), plainText(row.productCode));
    if (!hitRows.has(key)) hitRows.set(key, []);
    hitRows.get(key).push(row);
    if (!hitMap.has(key)) {
      hitMap.set(key, {
        key,
        ownerName: displayName(row.ownerName, '货主待确认'),
        productName: displayName(row.productName, '商品名称待确认'),
        productCode: plainText(row.productCode),
        productModel: plainText(row.productModel),
        warehouses: new Map(),
        pieces: 0,
        weightGrams: 0,
      });
      hitOrder.push(key);
    }
    const hit = hitMap.get(key);
    if (hit.ownerName === '货主待确认' && plainText(row.ownerName)) hit.ownerName = plainText(row.ownerName);
    if (hit.productName === '商品名称待确认' && plainText(row.productName)) hit.productName = plainText(row.productName);
    if (!hit.productModel && plainText(row.productModel)) hit.productModel = plainText(row.productModel);
    const warehouseKey = warehouseIdentityKey(labeler, row);
    const warehouseName = warehouseDisplayLabel(labeler, row);
    const warehouseCode = warehouseCodeOf(row);
    const pieces = toCount(row.pieces);
    const weightGrams = toGrams(row.weightGrams);
    const warehouse = hit.warehouses.get(warehouseKey) || {
      name: warehouseName,
      code: warehouseCode,
      pieces: 0,
    };
    warehouse.pieces += pieces;
    hit.warehouses.set(warehouseKey, warehouse);
    hit.pieces += pieces;
    hit.weightGrams += weightGrams;
  });
  const hits = hitOrder
    .map((key, index) => {
      const hit = hitMap.get(key);
      const warehouses = Array.from(hit.warehouses.values()).sort((left, right) => {
        const byName = left.name.localeCompare(right.name, 'zh-Hans-CN');
        if (byName !== 0) return byName;
        return left.code.localeCompare(right.code);
      });
      const hitView = {
        key: `hit-${index}`,
        index: groupIndexByKey.has(key) ? groupIndexByKey.get(key) : -1,
        ownerName: hit.ownerName,
        productName: hit.productName,
        subTitle: [productCodeText(hit.productCode), hit.productModel].filter(Boolean).join(' · '),
        breakdownText: warehouses.map((warehouse) => `${warehouse.name} ${warehouse.pieces} 件`).join(' · '),
        knownText: `匹配 ${hit.pieces} 件 / ${formatTonnesText(hit.weightGrams)}`,
        pieces: hit.pieces,
        weightGrams: hit.weightGrams,
      };
      attachStockRows(hitView, stockFieldRowsFor(hitRows.get(key) || [], definitions), {
        owner: true,
        product: true,
      });
      attachStockMatchedRows(hitView, hitRows.get(key) || []);
      return hitView;
    })
    .sort((left, right) => {
      const owner = left.ownerName.localeCompare(right.ownerName, 'zh-Hans-CN');
      if (owner !== 0) return owner;
      return left.productName.localeCompare(right.productName, 'zh-Hans-CN');
    });

  // 资料不足：按件重库存（缺批号/等级字段，无法判断）+ 按包/吨库存（天然无件重标签明细）
  const unresolved = [];
  groups.forEach((group, index) => {
    const groupFieldRows = stockFieldRowsFor(
      (group.aggregateRows || []).concat(group.bucketRows || []),
      definitions,
    );
    const warehouseUnknown = new Map();
    (group.bucketRows || []).forEach((row) => {
      if (knownKeySet && knownKeySet.has(stockRowKey(row, 'bucket'))) return;
      if (classifyBucketRow(row, filter) !== 'unknown') return;
      const warehouseKey = warehouseIdentityKey(labeler, row);
      const item = warehouseUnknown.get(warehouseKey) || {
        name: warehouseDisplayLabel(labeler, row),
        pieces: 0,
        weightGrams: 0,
      };
      item.pieces += toCount(row.pieces);
      item.weightGrams += toGrams(row.weightGrams);
      warehouseUnknown.set(warehouseKey, item);
    });
    warehouseUnknown.forEach((value, warehouseKey) => {
      if (value.pieces <= 0) return;
      const unresolvedView = attachStockRows({
        key: `unknown-b-${index}-${warehouseKey}`,
        index,
        kind: 'bucket',
        scopeLine: `${group.ownerName} · ${value.name}`,
        productName: group.productName,
        subTitle: [productCodeText(group.productCode), group.productModel].filter(Boolean).join(' · '),
        text: `资料不足 ${value.pieces} 件 / ${formatTonnesText(value.weightGrams)}`,
      }, groupFieldRows, { owner: true, product: true });
      attachStockMatchedRows(unresolvedView, group.bucketRows || []);
      unresolved.push(unresolvedView);
    });
    const warehouseAggregate = new Map();
    (group.aggregateRows || []).forEach((row) => {
      if (toCount(row.packages) <= 0) return;
      const warehouseKey = warehouseIdentityKey(labeler, row);
      const item = warehouseAggregate.get(warehouseKey) || {
        name: warehouseDisplayLabel(labeler, row),
        packages: 0,
        weightGrams: 0,
      };
      item.packages += toCount(row.packages);
      item.weightGrams += toGrams(row.weightGrams);
      warehouseAggregate.set(warehouseKey, item);
    });
    warehouseAggregate.forEach((value, warehouseKey) => {
      if (value.packages <= 0) return;
      const unresolvedView = attachStockRows({
        key: `unknown-a-${index}-${warehouseKey}`,
        index,
        kind: 'aggregate',
        scopeLine: `${group.ownerName} · ${value.name}`,
        productName: group.productName,
        subTitle: [productCodeText(group.productCode), group.productModel].filter(Boolean).join(' · '),
        text: `按包/吨库存 ${value.packages} 包 / ${formatTonnesText(value.weightGrams)}，无件重标签明细`,
      }, groupFieldRows, { owner: true, product: true });
      attachStockMatchedRows(unresolvedView, group.aggregateRows || []);
      unresolved.push(unresolvedView);
    });
  });

  const bucketTotal =
    bucketSummary && typeof bucketSummary.pieces === 'number'
      ? { pieces: toCount(bucketSummary.pieces), weightGrams: toGrams(bucketSummary.weightGrams) }
      : classifiedTotal;
  const aggregateRowsSum = sumAggregateRows(classified.aggregateRows);
  const aggregateBook =
    aggregateSummary && typeof aggregateSummary.packages === 'number'
      ? { packages: toCount(aggregateSummary.packages), weightGrams: toGrams(aggregateSummary.weightGrams) }
      : aggregateRowsSum;

  const hasUnknown = unknown.pieces > 0 || aggregateBook.packages > 0;
  const unknownParts = [];
  if (unknown.pieces > 0) unknownParts.push(`${unknown.pieces} 件`);
  if (aggregateBook.packages > 0) unknownParts.push(`按包/吨库存 ${aggregateBook.packages} 包`);
  const unknownTotalText = hasUnknown ? `资料不足 · ${unknownParts.join(' + ')}待核对` : '';
  const matchText =
    known.pieces > 0
      ? `已知匹配 ${known.pieces} 件 / ${formatTonnesText(known.weightGrams)}`
      : hasUnknown
        ? '已知匹配 0 件；另有库存资料不足待核对'
        : '已知匹配 0 件';
  const emptyText =
    hits.length === 0
      ? hasUnknown
        ? '已登记明细中暂无匹配，另有库存缺少核对资料，需核对实物或原始记录。'
        : '当前查询范围内没有匹配的库存明细。'
      : '';
  const difference =
    known.pieces + other.pieces + unknown.pieces !== bucketTotal.pieces ||
    known.weightGrams + other.weightGrams + unknown.weightGrams !== bucketTotal.weightGrams;

  return {
    active: filterActive(filter),
    caption: filterCaption(filter),
    matchText,
    hits,
    hasHits: hits.length > 0,
    unresolved,
    hasUnresolved: unresolved.length > 0,
    hasOther: other.pieces > 0,
    unknownTotalText,
    hasUnknown,
    emptyText,
    knownPieces: known.pieces,
    knownWeightGrams: known.weightGrams,
    otherPieces: other.pieces,
    otherWeightGrams: other.weightGrams,
    unknownPieces: unknown.pieces,
    unknownWeightGrams: unknown.weightGrams,
    aggregatePackages: aggregateBook.packages,
    aggregateWeightGrams: aggregateBook.weightGrams,
    reconciliation: buildReconciliation({
      known,
      other,
      unknown,
      bucketTotal,
      aggregateBook,
      difference,
    }),
  };
}

module.exports = {
  STOCK_VIEW,
  INVALID_WEIGHT_TEXT,
  INVALID_LABEL_TEXT,
  LABEL_REQUIRED_TEXT,
  LABEL_WEIGHT_INVALID_TEXT,
  CHECK_NOTE,
  plainText,
  displayName,
  normalizeFilter,
  filterActive,
  filterInvalid,
  filterInvalidText,
  filterCaption,
  serverLabelText,
  labelQueryText,
  parseWeightKg,
  normalizeToken,
  matchesWords,
  bucketBatchState,
  classifyBucketRow,
  labelMatchApplies,
  stockRowKey,
  appendUniqueRows,
  canonicalBucketRow,
  isLayersResponse,
  rowMatchesKeyword,
  rowMatchesProduct,
  rowMatchesScope,
  sumRows,
  sumAggregateRows,
  buildGroups,
  groupWarehouses,
  groupDisplay,
  buildOverview,
  buildDetail,
  buildLabelResult,
};
