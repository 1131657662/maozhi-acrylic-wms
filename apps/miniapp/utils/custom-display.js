/**
 * 小程序自定义字段只读展示投影（纯函数：无 wx/网络/存储/时间/随机）。
 * 仅输出最少展示信息；number/boolean 等格式与 contracts formatCustomFieldValue 的 canonical 逐分支一致。
 */
const { isInternalProductCode } = require('./product-code');

function isBlankCustomFieldValue(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string' && value.trim() === '') return true;
  return false;
}

function hasAnyCustomFieldValue(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) return false;
  return Object.keys(values).some((key) => !isBlankCustomFieldValue(values[key]));
}

/** 仅 active 且 fieldKey/label 有效的定义；按 sortOrder 升序（同序稳定，非数字置末），按 fieldKey 去重保留首个。 */
function sortCustomFieldDefinitions(definitions) {
  const list = Array.isArray(definitions) ? definitions : [];
  const seen = new Set();
  const entries = [];
  list.forEach((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    if (item.active !== true) return;
    const fieldKey = typeof item.fieldKey === 'string' ? item.fieldKey.trim() : '';
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    if (!fieldKey || !label || seen.has(fieldKey)) return;
    seen.add(fieldKey);
    const sortOrder =
      typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder) ? item.sortOrder : null;
    entries.push({ item, index, sortOrder });
  });
  entries.sort((left, right) => {
    if (left.sortOrder === null && right.sortOrder === null) return left.index - right.index;
    if (left.sortOrder === null) return 1;
    if (right.sortOrder === null) return -1;
    if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
    return left.index - right.index;
  });
  return entries.map((entry) => entry.item);
}

/**
 * canonical 格式化：返回字符串或 null（不展示）。
 * 空/纯空白先返回 null；false/0 为有效值；未知 dataType 返回 null；不修改入参。
 */
function formatCustomFieldValue(definition, value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const def = definition && typeof definition === 'object' ? definition : {};
  const dataType = def.dataType;
  if (dataType === 'number') {
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    const places =
      def.decimalPlaces === null || def.decimalPlaces === undefined ? 0 : def.decimalPlaces;
    let text = '';
    try {
      text = number.toFixed(places);
    } catch (error) {
      return null;
    }
    return def.unit ? `${text} ${def.unit}` : text;
  }
  if (dataType === 'boolean') {
    return value === true || value === 1 || value === '1' || value === 'true' ? '是' : '否';
  }
  if (dataType === 'date' || dataType === 'text' || dataType === 'select') {
    return String(value);
  }
  return null;
}

function isUuidLikeValue(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return isInternalProductCode(value) || isInternalProductCode(trimmed);
}

function plainValueMap(values) {
  return values && typeof values === 'object' && !Array.isArray(values) ? values : {};
}

function rowForDefinition(definition, source) {
  if (!definition || typeof definition !== 'object') return null;
  const fieldKey = typeof definition.fieldKey === 'string' ? definition.fieldKey.trim() : '';
  const label = typeof definition.label === 'string' ? definition.label.trim() : '';
  if (!fieldKey || !label) return null;
  if (!Object.prototype.hasOwnProperty.call(source, fieldKey)) return null;
  const rawValue = source[fieldKey];
  if (isBlankCustomFieldValue(rawValue)) return null;
  if (isUuidLikeValue(rawValue)) return null;
  const formatted = formatCustomFieldValue(definition, rawValue);
  if (formatted === null || formatted === undefined) return null;
  const valueText = String(formatted);
  if (valueText.trim() === '') return null;
  return { key: fieldKey, label, valueText };
}

/** 仅输出启用的定义 + 有实际值的字段；false/0 显示；空/停用/未定义/UUID 值省略。 */
function buildCustomFieldRows(definitions, values) {
  const defs = sortCustomFieldDefinitions(definitions);
  if (!defs.length) return [];
  const source = plainValueMap(values);
  const rows = [];
  defs.forEach((def) => {
    const row = rowForDefinition(def, source);
    if (row) rows.push(row);
  });
  return rows;
}

/** 将 stock `display.viewFields`（cf:<rawKey> 列表）转为 raw fieldKey 顺序；忽略非法项。 */
function rawFieldKeysFromViewFields(viewFields) {
  if (!Array.isArray(viewFields)) return [];
  const keys = [];
  const seen = new Set();
  viewFields.forEach((entry) => {
    if (typeof entry !== 'string' || !/^cf:[a-z][a-z0-9_]{1,39}$/.test(entry)) return;
    const key = entry.slice(3);
    if (seen.has(key)) return;
    seen.add(key);
    keys.push(key);
  });
  return keys;
}

/**
 * 按服务端给定 raw key 顺序输出行（product effective visible/sortOrder 或 catalog 自身 customFields 顺序）；
 * 只保留 orderKeys 中且存在 active 定义/有实际值/格式化非空的字段；不补未返回的键。
 */
function buildOrderedFieldRows(definitions, values, orderKeys) {
  const defs = sortCustomFieldDefinitions(definitions);
  if (!defs.length || !Array.isArray(orderKeys)) return [];
  const source = plainValueMap(values);
  const byKey = new Map();
  defs.forEach((def) => {
    const fieldKey = typeof def.fieldKey === 'string' ? def.fieldKey.trim() : '';
    if (fieldKey && !byKey.has(fieldKey)) byKey.set(fieldKey, def);
  });
  const rows = [];
  const seen = new Set();
  orderKeys.forEach((rawKey) => {
    if (typeof rawKey !== 'string' || seen.has(rawKey)) return;
    seen.add(rawKey);
    const def = byKey.get(rawKey);
    if (!def) return;
    const row = rowForDefinition(def, source);
    if (row) rows.push(row);
  });
  return rows;
}

/**
 * 对象归属行：
 * - product：必须提供 raw orderKeys（owner effective visible/sortOrder、bucket/bucket display.viewFields 或 catalog 顺序）；
 * - owner/batch/header/line：按定义全局 sortOrder（buildCustomFieldRows）。
 */
function buildObjectFieldRows(definitionsByType, objectType, values, orderKeys) {
  const map =
    definitionsByType && typeof definitionsByType === 'object' && !Array.isArray(definitionsByType)
      ? definitionsByType
      : {};
  const defs = Array.isArray(map[objectType]) ? map[objectType] : [];
  if (objectType === 'product') return buildOrderedFieldRows(defs, values, orderKeys);
  return buildCustomFieldRows(defs, values);
}

module.exports = {
  isBlankCustomFieldValue,
  hasAnyCustomFieldValue,
  sortCustomFieldDefinitions,
  formatCustomFieldValue,
  buildCustomFieldRows,
  rawFieldKeysFromViewFields,
  buildOrderedFieldRows,
  buildObjectFieldRows,
};
