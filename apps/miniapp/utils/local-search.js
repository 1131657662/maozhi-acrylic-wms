/**
 * Phase 2b 本地过滤：详情当前行 / 选件重当前候选的已加载、已投影字段值。
 * 只使用服务端 customFieldSearchKeysByObject.* 作为对象级白名单（不扫描 raw JSON、不发请求、不访问索引）。
 * typed 匹配与后端 matchIndexedValue 同口径：text/select 小写包含；number/date/boolean 精确 typed 值。
 * owner/header 字段不参与；同名 fieldKey 不跨对象取值。
 */

function normalizeSearchNeedle(value) {
  return String(value === undefined || value === null ? '' : value).trim().toLowerCase();
}

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function parseNumberKeyword(needle) {
  const value = String(needle === undefined || needle === null ? '' : needle).trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseDateKeyword(needle) {
  const value = String(needle === undefined || needle === null ? '' : needle).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return null;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1] ? value : null;
}

function parseBooleanKeyword(needle) {
  const value = String(needle === undefined || needle === null ? '' : needle).trim().toLowerCase();
  if (['true', '1', '是'].includes(value)) return true;
  if (['false', '0', '否'].includes(value)) return false;
  return null;
}

function normalizeLocalDate(value) {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  const text = String(value).trim();
  return text ? text.slice(0, 10) : null;
}

function isBlankLocalValue(value) {
  if (value === undefined || value === null) return true;
  return typeof value === 'string' && value.trim() === '';
}

/** typed 匹配（与后端 matchIndexedValue 同口径；false/0 为有效原始值）。 */
function matchLocalFieldValue(definition, rawValue, needle) {
  if (!definition || typeof definition !== 'object') return false;
  const target = normalizeSearchNeedle(needle);
  if (!target) return false;
  if (isBlankLocalValue(rawValue)) return false;
  switch (definition.dataType) {
    case 'text':
    case 'select':
      return String(rawValue).toLowerCase().includes(target);
    case 'number': {
      const expected = parseNumberKeyword(target);
      if (expected === null) return false;
      if (typeof rawValue === 'boolean') return false;
      const actual = Number(rawValue);
      return Number.isFinite(actual) && actual === expected;
    }
    case 'date': {
      const expected = parseDateKeyword(target);
      if (expected === null) return false;
      return normalizeLocalDate(rawValue) === expected;
    }
    case 'boolean': {
      const expected = parseBooleanKeyword(target);
      if (expected === null) return false;
      const actual = rawValue === true || rawValue === 1 || rawValue === '1' || rawValue === 'true';
      return actual === expected;
    }
    default:
      return false;
  }
}

function activeDefinitionMap(definitionsByType, objectType) {
  const map =
    definitionsByType && typeof definitionsByType === 'object' && !Array.isArray(definitionsByType)
      ? definitionsByType
      : {};
  const defs = Array.isArray(map[objectType]) ? map[objectType] : [];
  const byKey = new Map();
  defs.forEach((definition) => {
    if (!definition || typeof definition !== 'object' || definition.active !== true) return;
    const key = typeof definition.fieldKey === 'string' ? definition.fieldKey.trim() : '';
    if (key && !byKey.has(key)) byKey.set(key, definition);
  });
  return byKey;
}

/**
 * 对象级匹配：仅遍历 searchKeys 白名单，且定义 active、值存在、typed 匹配成功才 true。
 * rawValues 只应传该对象的投影值；searchKeys 只应传该对象的键（两者由调用方按对象分组）。
 */
function matchesLocalObjectSearch(definitionsByType, objectType, rawValues, searchKeys, needle) {
  const target = normalizeSearchNeedle(needle);
  if (!target || !Array.isArray(searchKeys) || !searchKeys.length) return false;
  const byKey = activeDefinitionMap(definitionsByType, objectType);
  if (!byKey.size) return false;
  const values = plainObject(rawValues);
  for (const rawKey of searchKeys) {
    if (typeof rawKey !== 'string') continue;
    const definition = byKey.get(rawKey.trim());
    if (!definition) continue;
    if (!hasOwn(values, rawKey)) continue;
    if (matchLocalFieldValue(definition, values[rawKey], target)) return true;
  }
  return false;
}

function lineSearchKeys(line) {
  const keys = line && line.searchKeys && typeof line.searchKeys === 'object' ? line.searchKeys : {};
  return {
    line: Array.isArray(keys.line) ? keys.line : [],
    product: Array.isArray(keys.product) ? keys.product : [],
    batch: Array.isArray(keys.batch) ? keys.batch : [],
  };
}

/**
 * 详情行内本地搜索：仅当前 field-context 当前行的 line own + product + batch。
 * owner/header 不参与；无上下文/无该行/无 searchKeys → false（调用方保留固定字段搜索）。
 */
function matchesContextLineLocalSearch(context, lineId, ownObjectType, definitionsByType, needle) {
  const target = normalizeSearchNeedle(needle);
  if (!target || !context || !context.linesById || typeof context.linesById.get !== 'function') return false;
  if (!lineId || !context.linesById.has(lineId)) return false;
  const line = context.linesById.get(lineId) || {};
  const keys = lineSearchKeys(line);
  if (
    matchesLocalObjectSearch(definitionsByType, ownObjectType, line.customFields, keys.line, target)
  ) {
    return true;
  }
  if (
    matchesLocalObjectSearch(definitionsByType, 'product', line.productValues, keys.product, target)
  ) {
    return true;
  }
  return matchesLocalObjectSearch(definitionsByType, 'batch', line.batchValues, keys.batch, target);
}

/**
 * 选件候选本地过滤：候选自身 product 值与 product keys；候选实际 batch 值与候选 batch keys。
 * 不使用 owner/header 字段，不读取其他候选/计划行值；缺失 keys/definitions → false（固定搜索保留）。
 */
function matchesBucketCandidateLocalSearch(candidate, definitionsByType, needle) {
  const target = normalizeSearchNeedle(needle);
  if (!target || !candidate || typeof candidate !== 'object') return false;
  const byObject = plainObject(candidate.customFieldsByObject);
  const keysByObject = plainObject(candidate.customFieldSearchKeysByObject);
  if (
    matchesLocalObjectSearch(
      definitionsByType,
      'product',
      byObject.product,
      Array.isArray(keysByObject.product) ? keysByObject.product : [],
      target,
    )
  ) {
    return true;
  }
  return matchesLocalObjectSearch(
    definitionsByType,
    'batch',
    byObject.batch,
    Array.isArray(keysByObject.batch) ? keysByObject.batch : [],
    target,
  );
}

module.exports = {
  normalizeSearchNeedle,
  parseNumberKeyword,
  parseDateKeyword,
  parseBooleanKeyword,
  matchLocalFieldValue,
  matchesLocalObjectSearch,
  matchesContextLineLocalSearch,
  matchesBucketCandidateLocalSearch,
};
