const { formatDateTime, toFiniteNumber } = require('./format');
const { normalizeGrade } = require('./ops-present');
const { newUuid } = require('./uuid');
const {
  buildCustomFieldRows,
  buildObjectFieldRows,
  isBlankCustomFieldValue,
} = require('./custom-display');

/**
 * R5 选件重展示与原子数量计划（纯函数）：
 * - 分组：批号 → 等级 → 具体件重；同重不同批号/等级永远是独立行；
 * - 已选口径：只统计当前单/当前趟/当前原行/完全匹配桶（批号+等级+件重）且 active 非待核对的有效项；
 * - 差额计划：增加用 add（每包一条），减少从最新记录起 remove 整项或 replace 为更少件数；
 *   所有操作一次 saveWorkList 提交（同一 version，整单回滚/幂等重放由服务端事务保证）。
 */
const MAX_SAVE_OPERATIONS = 200;

function normalizeGradeText(value) {
  return normalizeGrade(value);
}

function bucketKeyOf(bucket) {
  const batchId = bucket && bucket.batchId ? bucket.batchId : '';
  const grade = normalizeGradeText(bucket && (bucket.grade === undefined ? null : bucket.grade));
  const weight = Number(bucket && (bucket.pieceWeightGrams === undefined ? bucket.unitWeightGrams : bucket.pieceWeightGrams));
  return `${batchId}|${grade}|${Number.isFinite(weight) ? weight : 0}`;
}

function itemBucketKey(item) {
  const batchId = item && item.batchId ? item.batchId : '';
  const grade = normalizeGradeText(item && item.grade);
  const weight = Number(item && item.unitWeightGrams);
  return `${batchId}|${grade}|${Number.isFinite(weight) ? weight : 0}`;
}

function groupKeyOf(bucket) {
  return `g:${bucket.batchId || ''}|${normalizeGradeText(bucket.grade)}`;
}

/** 把 presentBucketOptions 的扁平实际桶列表按「批号 + 等级」分组，组内保留具体件重行。 */
function mergeFieldValues(target, source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return;
  Object.keys(source).forEach((key) => {
    if (isBlankCustomFieldValue(source[key])) return;
    if (!Object.prototype.hasOwnProperty.call(target, key) || isBlankCustomFieldValue(target[key])) {
      target[key] = source[key];
    }
  });
}

function groupBuckets(bucketLine, definitions) {
  const groups = [];
  const index = new Map();
  const accumulators = new Map();
  const defs = definitions && typeof definitions === 'object' ? definitions : {};
  const buckets = bucketLine && Array.isArray(bucketLine.buckets) ? bucketLine.buckets : [];
  buckets.forEach((bucket) => {
    const gk = groupKeyOf(bucket);
    if (!index.has(gk)) {
      const group = {
        key: gk,
        batchId: bucket.batchId || null,
        grade: normalizeGradeText(bucket.grade) || null,
        batchNoText: bucket.batchNoText || '未分批',
        gradeText: bucket.gradeText || '未分级',
        stockPieces: 0,
        selectedPieces: 0,
        rows: [],
      };
      index.set(gk, group);
      groups.push(group);
      accumulators.set(gk, { productValues: {}, productOrder: [], batchValues: {}, ownerValues: {} });
    }
    const group = index.get(gk);
    const acc = accumulators.get(gk);
    const byObject =
      bucket.customFieldsByObject && typeof bucket.customFieldsByObject === 'object'
        ? bucket.customFieldsByObject
        : {};
    mergeFieldValues(acc.productValues, byObject.product);
    mergeFieldValues(acc.batchValues, byObject.batch);
    mergeFieldValues(acc.ownerValues, byObject.owner);
    const order =
      bucket.customFieldOrderByObject && Array.isArray(bucket.customFieldOrderByObject.product)
        ? bucket.customFieldOrderByObject.product
        : [];
    order.forEach((key) => {
      if (typeof key === 'string' && !acc.productOrder.includes(key)) acc.productOrder.push(key);
    });
    const pieces = Math.max(0, Number(bucket.pieces) || 0);
    const selected = Math.max(0, Number(bucket.alreadySelectedPieces) || 0);
    const available = Math.max(0, Number(bucket.availablePieces) || 0);
    group.stockPieces += pieces;
    group.selectedPieces += selected;
    group.rows.push({
      key: bucket.key,
      bucketKey: bucketKeyOf(bucket),
      bucketId: bucket.id || '',
      batchId: bucket.batchId || null,
      grade: bucket.grade === null || bucket.grade === undefined ? null : normalizeGradeText(bucket.grade),
      batchNoText: bucket.batchNoText || '未分批',
      gradeText: bucket.gradeText || '未分级',
      pieceWeightGrams: Number(bucket.pieceWeightGrams),
      pieceWeightText: bucket.pieceWeightText || '',
      weightText: bucket.weightText || '',
      stockPieces: pieces,
      stockText: `库存 ${pieces} 件`,
      selectedPieces: selected,
      selectedInput: String(selected),
      alreadySelectedPieces: selected,
      availablePieces: available,
      availableText: bucket.availableText || '',
      maxPieces: pieces,
      canPlus: Boolean(bucket.selectable) && available > 0 && pieces > 0,
      canMinus: selected > 0,
      selectable: Boolean(bucket.selectable),
    });
  });
  groups.forEach((group) => {
    group.subtitle = `等级 ${group.gradeText} · 库存 ${group.stockPieces} 件`;
    group.selectedText = `已选 ${group.selectedPieces} 件`;
    const acc = accumulators.get(group.key) || {
      productValues: {},
      productOrder: [],
      batchValues: {},
      ownerValues: {},
    };
    const productFieldRows = buildObjectFieldRows(
      defs,
      'product',
      acc.productValues,
      acc.productOrder,
    );
    const batchFieldRows = buildCustomFieldRows(defs.batch || [], acc.batchValues);
    const ownerFieldRows = buildCustomFieldRows(defs.owner || [], acc.ownerValues);
    if (productFieldRows.length) group.productFieldRows = productFieldRows;
    if (batchFieldRows.length) group.batchFieldRows = batchFieldRows;
    if (ownerFieldRows.length) group.ownerFieldRows = ownerFieldRows;
  });
  return groups;
}

/** 按批号/等级/具体重量搜索；保留每组已选与原顺序，只过滤显示。 */
function filterGroups(groups, keyword, customMatcher) {
  const kw = String(keyword === undefined || keyword === null ? '' : keyword).trim().toLowerCase();
  if (!kw) return groups || [];
  const matcher = typeof customMatcher === 'function' ? customMatcher : null;
  const result = [];
  (groups || []).forEach((group) => {
    const groupHaystack = `${group.batchNoText} ${group.gradeText}`.toLowerCase();
    const rows = group.rows.filter((row) => {
      if (groupHaystack.includes(kw)) return true;
      const rowHaystack = `${row.pieceWeightText} ${row.pieceWeightGrams} ${row.weightText}`.toLowerCase();
      if (rowHaystack.includes(kw)) return true;
      return matcher ? Boolean(matcher(group, row, kw)) : false;
    });
    if (rows.length) result.push(Object.assign({}, group, { rows }));
  });
  return result;
}

/** 当前单/当前趟/当前原行/完全匹配桶 且 active 的有效选件重记录。 */
function activeBucketItems(items, lineId, sessionId, bucket) {
  const key = bucketKeyOf(bucket);
  return (Array.isArray(items) ? items : []).filter(
    (item) =>
      item &&
      item.lineId === lineId &&
      item.sessionId === sessionId &&
      item.entryMethod === 'select' &&
      item.status === 'active' &&
      item.reviewStatus !== 'pending' &&
      itemBucketKey(item) === key,
  );
}

function newestFirst(left, right) {
  const lt = Date.parse(left.recordedAt || '') || 0;
  const rt = Date.parse(right.recordedAt || '') || 0;
  if (rt !== lt) return rt - lt;
  return String(right.id || '').localeCompare(String(left.id || ''));
}

function makeSelectInput(lineId, bucket, pieceCount, clientKey) {
  const pieceWeightGrams = Number(bucket.pieceWeightGrams);
  return {
    lineId,
    barcode: null,
    entryMethod: 'select',
    pieceCount,
    unitWeightGrams: pieceWeightGrams,
    scanFactId: null,
    clientKey,
    bucket: {
      batchId: bucket.batchId ? bucket.batchId : null,
      grade: bucket.grade === null || bucket.grade === undefined ? null : normalizeGradeText(bucket.grade),
      pieceWeightGrams,
    },
  };
}

/**
 * 计算把某桶「本组本趟已选总包数」改成 targetTotal 所需的原子操作。
 * 返回 { ok, noop?, operations, currentTotal, targetTotal, delta, direction,
 *        targets, mismatchItems, undetermined, needReview?, error? }。
 */
function planTotalChange(params) {
  const input = params || {};
  const lineId = input.lineId;
  const sessionId = input.sessionId;
  const bucket = input.bucket;
  const actor = typeof input.actor === 'string' ? input.actor : '';
  const makeKey = typeof input.makeKey === 'function' ? input.makeKey : () => newUuid();
  const rawTarget = input.targetTotal;
  const numericTarget = toFiniteNumber(rawTarget);
  if (numericTarget === null || numericTarget < 0 || Math.round(numericTarget) !== Number(rawTarget)) {
    return { ok: false, error: '请输入不小于 0 的整数件数' };
  }
  const targetTotal = Math.round(numericTarget);
  const maxPieces = Math.max(0, Number(bucket && bucket.pieces) || 0);
  if (maxPieces > 0 && targetTotal > maxPieces) {
    return { ok: false, error: `本组库存只有 ${maxPieces} 件，最多可选 ${maxPieces} 件` };
  }
  const current = activeBucketItems(input.items, lineId, sessionId, bucket).sort(newestFirst);
  const currentTotal = current.reduce((sum, item) => sum + (Number(item.pieceCount) || 0), 0);
  if (targetTotal === currentTotal) {
    return {
      ok: true,
      noop: true,
      operations: [],
      currentTotal,
      targetTotal,
      delta: 0,
      direction: 'none',
      targets: [],
      mismatchItems: [],
      undetermined: false,
    };
  }
  const delta = targetTotal - currentTotal;
  const operations = [];
  const targets = [];
  if (delta > 0) {
    if (delta > MAX_SAVE_OPERATIONS) {
      return { ok: false, error: `一次最多调整 ${MAX_SAVE_OPERATIONS} 件，请分次操作` };
    }
    for (let index = 0; index < delta; index += 1) {
      operations.push({ type: 'add', item: makeSelectInput(lineId, bucket, 1, makeKey()) });
    }
    return {
      ok: true,
      noop: false,
      operations,
      currentTotal,
      targetTotal,
      delta,
      direction: 'increase',
      targets: [],
      mismatchItems: [],
      undetermined: false,
    };
  }
  const reduceBy = -delta;
  if (reduceBy > MAX_SAVE_OPERATIONS) {
    return { ok: false, error: `一次最多调整 ${MAX_SAVE_OPERATIONS} 件，请分次操作` };
  }
  let remaining = reduceBy;
  for (const target of current) {
    if (remaining <= 0) break;
    targets.push(target);
    const count = Number(target.pieceCount) || 0;
    if (count <= remaining) {
      operations.push({ type: 'remove', itemId: target.id, reason: '减少已选数量' });
      remaining -= count;
    } else {
      operations.push({
        type: 'replace',
        itemId: target.id,
        reason: '减少已选数量',
        item: makeSelectInput(lineId, bucket, count - remaining, makeKey()),
      });
      remaining = 0;
    }
  }
  if (remaining > 0) return { ok: false, error: '当前清单已变化，请刷新后重试' };
  const mismatchItems = [];
  let undetermined = false;
  targets.forEach((target) => {
    const owner = typeof target.recordedBy === 'string' ? target.recordedBy : '';
    if (!owner || !actor) {
      undetermined = true;
      return;
    }
    if (owner !== actor) {
      mismatchItems.push({
        id: target.id,
        operator: owner,
        pieces: Number(target.pieceCount) || 0,
        recordedAt: target.recordedAt || '',
        timeText: formatDateTime(target.recordedAt),
        summary: `操作人 ${owner} · ${Number(target.pieceCount) || 0} 件 · ${formatDateTime(target.recordedAt)}`,
      });
    }
  });
  return {
    ok: true,
    noop: false,
    operations,
    currentTotal,
    targetTotal,
    delta,
    direction: 'decrease',
    targets,
    mismatchItems,
    undetermined,
    needReview: undetermined,
    error: undetermined ? '无法确认该组部分记录的原操作人或归属，请停止操作并到本行记录逐项核对后再试' : '',
  };
}

/** 单次 +1（addItem 一包一次请求）或 −1（saveWorkList 撤/替换一包）的计划。 */
function planStepChange(params, step) {
  const input = params || {};
  const current = activeBucketItems(input.items, input.lineId, input.sessionId, input.bucket);
  const currentTotal = current.reduce((sum, item) => sum + (Number(item.pieceCount) || 0), 0);
  return planTotalChange(Object.assign({}, input, { targetTotal: currentTotal + (Number(step) || 0) }));
}

module.exports = {
  MAX_SAVE_OPERATIONS,
  bucketKeyOf,
  itemBucketKey,
  groupKeyOf,
  groupBuckets,
  filterGroups,
  activeBucketItems,
  makeSelectInput,
  planTotalChange,
  planStepChange,
};
