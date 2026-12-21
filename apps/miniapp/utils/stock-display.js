/**
 * P13-WX 库存页正式原型（双层库存账 · 分列核对）只读显示投影。
 *
 * 纯函数模块：只把既有展示字符串切成「数字文本 + 单位文本」供模板分列排版。
 * - 只做原文字符串切片（trim 后取空白两侧），不换算、不补零、不去尾零、不四舍五入；
 * - 不读取原始克/包/件数值字段，不跨层求和，不生成合计；
 * - 无法解析时回退原串 fallback（ok:false），绝不编造零值或空白；
 * - 返回新对象，不修改传入的 summary / overview / groups 及其嵌套字段。
 */

function rawText(value) {
  if (value === null || value === undefined) return '';
  return String(value);
}

/** 把既有单元格原文切成「数字文本 + 单位」；失败保留原文 fallback。 */
function splitUnit(text) {
  const raw = rawText(text);
  const matched = /^(.*\S)\s+(\S+)$/.exec(raw.trim());
  if (!matched) {
    return { ok: false, numberText: '', unitText: '', text: raw };
  }
  const numberText = matched[1];
  const unitText = matched[2];
  if (!numberText || !unitText) {
    return { ok: false, numberText: '', unitText: '', text: raw };
  }
  return { ok: true, numberText: numberText, unitText: unitText, text: raw };
}

/** 把既有层读数（如「65 包 · 20.8000 吨」）按精确分隔符切成两段；任一段失败整体回退。 */
function splitLayerText(text) {
  const raw = rawText(text);
  const parts = raw.split(' · ');
  if (parts.length !== 2) {
    return { ok: false, first: null, second: null, fallbackText: raw };
  }
  const first = splitUnit(parts[0]);
  const second = splitUnit(parts[1]);
  if (!first.ok || !second.ok) {
    return { ok: false, first: null, second: null, fallbackText: raw };
  }
  return {
    ok: true,
    first: { numberText: first.numberText, unitText: first.unitText },
    second: { numberText: second.numberText, unitText: second.unitText },
    fallbackText: raw,
  };
}

function parsePair(firstText, secondText) {
  const first = splitUnit(firstText);
  const second = splitUnit(secondText);
  if (!first.ok || !second.ok) {
    return { ok: false, parsedFirst: null, parsedSecond: null };
  }
  return {
    ok: true,
    parsedFirst: { numberText: first.numberText, unitText: first.unitText },
    parsedSecond: { numberText: second.numberText, unitText: second.unitText },
  };
}

/** 概览账头：服务端两层 summary 的展示原文分别切片，两层互不引用/不相加。 */
function buildOverviewView(summary) {
  const source = summary && typeof summary === 'object' ? summary : {};
  const aggregate = source.aggregate && typeof source.aggregate === 'object' ? source.aggregate : {};
  const buckets = source.buckets && typeof source.buckets === 'object' ? source.buckets : {};
  const packagesText = rawText(aggregate.packagesText);
  const aggregateWeightText = rawText(aggregate.weightText);
  const piecesText = rawText(buckets.piecesText);
  const bucketWeightText = rawText(buckets.weightText);
  const aggregateParsed = parsePair(packagesText, aggregateWeightText);
  const bucketParsed = parsePair(piecesText, bucketWeightText);
  return {
    aggregate: {
      ok: aggregateParsed.ok,
      packages: aggregateParsed.parsedFirst,
      weight: aggregateParsed.parsedSecond,
      countText: rawText(aggregate.productCountText),
      fallbackText: `${packagesText} · ${aggregateWeightText}`,
    },
    buckets: {
      ok: bucketParsed.ok,
      pieces: bucketParsed.parsedFirst,
      weight: bucketParsed.parsedSecond,
      countText: rawText(buckets.productCountText),
      fallbackText: `${piecesText} · ${bucketWeightText}`,
    },
  };
}

/**
 * 列表显示投影：
 * - overviewView：概览两层切片（由服务端 summary 原文生成）；
 * - groups：逐组复制后追加 aggregateView / bucketsView（既有字段/顺序/key/index 原样保留）。
 */
function buildListDisplay(input) {
  const source = input && typeof input === 'object' ? input : {};
  const overview = source.overview && typeof source.overview === 'object' ? source.overview : null;
  const groups = source.groups || [];
  const overviewView = overview ? buildOverviewView(overview.summary) : null;
  const projected = groups.map(function mapGroup(group) {
    if (!group || typeof group !== 'object') return group;
    const next = Object.assign({}, group);
    next.aggregateView = group.aggregate ? splitLayerText(group.aggregate.text) : null;
    next.bucketsView = group.buckets ? splitLayerText(group.buckets.text) : null;
    return next;
  });
  return { overviewView: overviewView, groups: projected };
}

module.exports = {
  splitUnit: splitUnit,
  splitLayerText: splitLayerText,
  buildOverviewView: buildOverviewView,
  buildListDisplay: buildListDisplay,
};
