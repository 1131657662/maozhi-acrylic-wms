/**
 * P13-WX S2-FS-01/02 库存一致快照校验与请求投影（纯函数：不访问 wx / 网络 / 存储）。
 *
 * 契约：GET /miniapp/stock/snapshot 单请求、单数据库读快照：
 * - 顶层 complete=true 才允许展示；complete=false / 缺字段 / 任一层行数与 total 或 summary 不一致 → 拒绝展示；
 * - 每层上限（limits.aggregateRows / bucketRows / labelRows，默认 200）内才完整；超限由服务端置 complete=false；
 * - 行与汇总、标签匹配必须来自同一个 snapshotVersion；校验不通过时页面只显示明确说明与刷新/缩小范围操作，
 *   绝不显示为 0、部分或完整余额。
 */
const stockView = require('./stock-view');

const SNAPSHOT_VIEW = {
  maxRowsPerLayer: 200,
  versionPattern: /^sha256:[0-9a-f]{64}$/,
};

const SNAPSHOT_TEXT = {
  blockedTitle: '当前筛选范围库存较多，暂无法完整显示',
  blockedText: '请选择货主或仓库缩小范围后刷新重试；为避免显示不完整或错误余额，本次不展示库存数量与核对结论。',
  invalidTitle: '库存数据未通过一致性校验，已停止展示',
  invalidText: '请刷新重试或缩小范围；校验通过前不展示库存数量与核对结论。',
  detailBlockedText: '该商品库存明细较多，暂无法完整显示；请先按仓库筛选缩小范围后刷新重试；本次不展示库存数量与核对结论。',
  detailInvalidText: '该商品明细数据未通过一致性校验，已停止展示；请刷新重试或缩小范围。',
  labelBlockedText: '匹配的库存明细较多，暂无法完整列出；请补充更精确的批号、等级或件重，或选择货主或仓库缩小范围后重试。',
  labelInvalidText: '标签匹配结果与库存数据不一致，已停止展示；请刷新重试或缩小范围。',
  detailGoneText: '当前筛选范围内已无该商品库存，请返回列表刷新。',
  detailMissingText: '缺少商品库存明细参数，请返回库存列表重新进入。',
};

function plain(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function nonNegativeInteger(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || Math.floor(number) !== number) return null;
  return number;
}

function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function readLimit(value) {
  const number = nonNegativeInteger(value);
  if (number === null || number <= 0) return SNAPSHOT_VIEW.maxRowsPerLayer;
  return number;
}

function normalizeLimits(limits) {
  const source = isObject(limits) ? limits : {};
  return {
    aggregateRows: readLimit(source.aggregateRows),
    bucketRows: readLimit(source.bucketRows),
    labelRows: readLimit(source.labelRows),
  };
}

function sumAggregateRows(items) {
  let packages = 0;
  let weightGrams = 0;
  for (let index = 0; index < items.length; index += 1) {
    const row = items[index];
    if (!isObject(row)) return null;
    const rowPackages = finiteNumber(row.packages);
    const rowWeight = finiteNumber(row.weightGrams);
    if (rowPackages === null || rowWeight === null) return null;
    packages += rowPackages;
    weightGrams += rowWeight;
  }
  return { packages, weightGrams };
}

function sumBucketRows(items) {
  let pieces = 0;
  let weightGrams = 0;
  for (let index = 0; index < items.length; index += 1) {
    const row = items[index];
    if (!isObject(row)) return null;
    const rowPieces = finiteNumber(row.pieces);
    const rowWeight = finiteNumber(row.weightGrams);
    if (rowPieces === null || rowWeight === null) return null;
    pieces += rowPieces;
    weightGrams += rowWeight;
  }
  return { pieces, weightGrams };
}

function distinctProductCount(items) {
  const seen = new Set();
  items.forEach((row) => {
    if (isObject(row)) seen.add(String(row.productCode === undefined || row.productCode === null ? '' : row.productCode));
  });
  return seen.size;
}

function layerShapeError(layer, kind) {
  if (!isObject(layer)) return 'LAYER_MISSING';
  if (!Array.isArray(layer.items)) return 'ITEMS_MISSING';
  if (nonNegativeInteger(layer.total) === null) return 'TOTAL_INVALID';
  if (typeof layer.complete !== 'boolean') return 'COMPLETE_INVALID';
  if (!isObject(layer.summary)) return 'SUMMARY_MISSING';
  if (kind === 'aggregate') {
    if (
      finiteNumber(layer.summary.packages) === null ||
      finiteNumber(layer.summary.weightGrams) === null ||
      finiteNumber(layer.summary.productCount) === null
    ) {
      return 'SUMMARY_INVALID';
    }
  } else if (
    finiteNumber(layer.summary.pieces) === null ||
    finiteNumber(layer.summary.weightGrams) === null ||
    finiteNumber(layer.summary.productCount) === null
  ) {
    return 'SUMMARY_INVALID';
  }
  return '';
}

/**
 * 校验单层：必须 complete=true、行数=total、未超限、行合计=summary（含商品数）。
 * 返回 { ok:true } 或 { ok:false, kind:'incomplete'|'invalid', reason }。
 */
function checkLayer(layer, kind, limit) {
  const shape = layerShapeError(layer, kind);
  if (shape) return { ok: false, kind: 'invalid', reason: shape };
  const total = nonNegativeInteger(layer.total);
  if (layer.complete !== true) return { ok: false, kind: 'incomplete', reason: 'LAYER_INCOMPLETE' };
  if (total > limit || layer.items.length > limit) return { ok: false, kind: 'incomplete', reason: 'LAYER_LIMIT' };
  if (layer.items.length < total) return { ok: false, kind: 'incomplete', reason: 'LAYER_PARTIAL' };
  if (layer.items.length > total) return { ok: false, kind: 'invalid', reason: 'LAYER_EXTRA' };
  const products = distinctProductCount(layer.items);
  const summaryProducts = finiteNumber(layer.summary.productCount);
  if (kind === 'aggregate') {
    const sums = sumAggregateRows(layer.items);
    if (!sums) return { ok: false, kind: 'invalid', reason: 'ROW_INVALID' };
    if (
      sums.packages !== finiteNumber(layer.summary.packages) ||
      sums.weightGrams !== finiteNumber(layer.summary.weightGrams) ||
      products !== summaryProducts
    ) {
      return { ok: false, kind: 'invalid', reason: 'SUMMARY_MISMATCH' };
    }
  } else {
    const sums = sumBucketRows(layer.items);
    if (!sums) return { ok: false, kind: 'invalid', reason: 'ROW_INVALID' };
    if (
      sums.pieces !== finiteNumber(layer.summary.pieces) ||
      sums.weightGrams !== finiteNumber(layer.summary.weightGrams) ||
      products !== summaryProducts
    ) {
      return { ok: false, kind: 'invalid', reason: 'SUMMARY_MISMATCH' };
    }
  }
  return { ok: true };
}

/** 校验同快照标签匹配块（仅 active 时非 null）。 */
function checkLabelMatch(labelMatch, labelLimit) {
  if (labelMatch === null || labelMatch === undefined) return { ok: true, provided: false };
  if (!isObject(labelMatch) || !Array.isArray(labelMatch.items)) {
    return { ok: false, kind: 'invalid', reason: 'LABEL_SHAPE' };
  }
  if (nonNegativeInteger(labelMatch.total) === null || typeof labelMatch.complete !== 'boolean') {
    return { ok: false, kind: 'invalid', reason: 'LABEL_SHAPE' };
  }
  if (!isObject(labelMatch.summary)) return { ok: false, kind: 'invalid', reason: 'LABEL_SHAPE' };
  if (finiteNumber(labelMatch.summary.pieces) === null || finiteNumber(labelMatch.summary.weightGrams) === null) {
    return { ok: false, kind: 'invalid', reason: 'LABEL_SHAPE' };
  }
  const total = nonNegativeInteger(labelMatch.total);
  if (
    labelMatch.complete !== true ||
    total > labelLimit ||
    labelMatch.items.length > labelLimit ||
    labelMatch.items.length < total
  ) {
    return { ok: false, kind: 'incomplete', reason: 'LABEL_INCOMPLETE', message: SNAPSHOT_TEXT.labelBlockedText };
  }
  if (labelMatch.items.length > total) {
    return { ok: false, kind: 'invalid', reason: 'LABEL_EXTRA', message: SNAPSHOT_TEXT.labelInvalidText };
  }
  const sums = sumBucketRows(labelMatch.items);
  if (!sums) return { ok: false, kind: 'invalid', reason: 'LABEL_ROW_INVALID', message: SNAPSHOT_TEXT.labelInvalidText };
  if (sums.pieces !== finiteNumber(labelMatch.summary.pieces) || sums.weightGrams !== finiteNumber(labelMatch.summary.weightGrams)) {
    return { ok: false, kind: 'invalid', reason: 'LABEL_SUMMARY_MISMATCH', message: SNAPSHOT_TEXT.labelInvalidText };
  }
  const summaryProductCount = finiteNumber(labelMatch.summary.productCount);
  if (summaryProductCount !== null && summaryProductCount !== distinctProductCount(labelMatch.items)) {
    return { ok: false, kind: 'invalid', reason: 'LABEL_PRODUCT_MISMATCH', message: SNAPSHOT_TEXT.labelInvalidText };
  }
  return { ok: true, provided: true };
}

/**
 * 校验完整响应。
 * - { ok:false, kind:'incomplete'|'invalid', reason }：顶层不完整/不一致，整页拒绝展示；
 * - { ok:true, snapshot, labelProblem: null | { kind, message } }：基础两层完整可用；标签匹配块若超限/不一致则单独拒绝。
 */
function validateSnapshot(result) {
  if (!isObject(result)) return { ok: false, kind: 'invalid', reason: 'SHAPE' };
  const version = plain(result.snapshotVersion);
  if (!SNAPSHOT_VIEW.versionPattern.test(version)) {
    return { ok: false, kind: 'invalid', reason: 'VERSION' };
  }
  if (typeof result.complete !== 'boolean') return { ok: false, kind: 'invalid', reason: 'COMPLETE' };
  const limits = normalizeLimits(result.limits);
  const aggregateShape = layerShapeError(result.aggregate, 'aggregate');
  if (aggregateShape) return { ok: false, kind: 'invalid', reason: aggregateShape };
  const bucketShape = layerShapeError(result.buckets, 'bucket');
  if (bucketShape) return { ok: false, kind: 'invalid', reason: bucketShape };
  if (result.complete !== true) {
    return { ok: false, kind: 'incomplete', reason: 'TOP_INCOMPLETE' };
  }
  const aggregateCheck = checkLayer(result.aggregate, 'aggregate', limits.aggregateRows);
  if (!aggregateCheck.ok) return aggregateCheck;
  const bucketCheck = checkLayer(result.buckets, 'bucket', limits.bucketRows);
  if (!bucketCheck.ok) return bucketCheck;
  const labelCheck = checkLabelMatch(result.labelMatch, limits.labelRows);
  if (!labelCheck.ok) {
    return {
      ok: true,
      snapshot: {
        asOf: result.asOf,
        snapshotVersion: version,
        complete: true,
        limits,
        aggregate: {
          items: result.aggregate.items,
          total: result.aggregate.total,
          summary: result.aggregate.summary,
        },
        buckets: {
          items: result.buckets.items,
          total: result.buckets.total,
          summary: result.buckets.summary,
        },
        labelMatch: null,
      },
      labelProblem: { kind: labelCheck.kind, message: labelCheck.message },
    };
  }
  const labelMatch = labelCheck.provided
    ? {
        label: result.labelMatch.label === undefined ? null : result.labelMatch.label,
        pieceWeightGrams:
          result.labelMatch.pieceWeightGrams === undefined ? null : result.labelMatch.pieceWeightGrams,
        items: result.labelMatch.items,
        total: result.labelMatch.total,
        complete: true,
        summary: result.labelMatch.summary,
      }
    : null;
  return {
    ok: true,
    snapshot: {
      asOf: result.asOf,
      snapshotVersion: version,
      complete: true,
      limits,
      aggregate: {
        items: result.aggregate.items,
        total: result.aggregate.total,
        summary: result.aggregate.summary,
      },
      buckets: {
        items: result.buckets.items,
        total: result.buckets.total,
        summary: result.buckets.summary,
      },
      labelMatch,
    },
    labelProblem: null,
  };
}

/** 构造 GET /miniapp/stock/snapshot 查询参数：去掉空值，仅保留合法正整数件重（克）。 */
function buildSnapshotQuery(input) {
  const source = isObject(input) ? input : {};
  const query = {};
  ['owner', 'warehouse', 'product', 'keyword', 'ownerCode', 'warehouseCode', 'productCode', 'label'].forEach((key) => {
    const value = plain(source[key]);
    if (value) query[key] = value;
  });
  if (source.pieceWeightGrams !== undefined && source.pieceWeightGrams !== null && source.pieceWeightGrams !== '') {
    const grams = Number(source.pieceWeightGrams);
    if (Number.isFinite(grams) && Math.floor(grams) === grams && grams > 0) query.pieceWeightGrams = grams;
  }
  return query;
}

/**
 * 快照标签条件是否应由服务端 labelMatch 主导。
 * 服务端回显的 label/pieceWeightGrams 与当前条件一致即采用（含多词、单位后缀、全角/大小写）；
 * 不再因多词输入而关闭服务端口径。
 */
function useServerLabelMatch(filter, labelMatch) {
  return stockView.labelMatchApplies(filter, labelMatch);
}

module.exports = {
  SNAPSHOT_VIEW,
  SNAPSHOT_TEXT,
  validateSnapshot,
  buildSnapshotQuery,
  useServerLabelMatch,
  normalizeLimits,
  sumAggregateRows,
  sumBucketRows,
};
