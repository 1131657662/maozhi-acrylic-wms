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

/** 仅输出启用的定义 + 有实际值的字段；false/0 显示；空/停用/未定义/UUID 值省略。 */
function buildCustomFieldRows(definitions, values) {
  const defs = sortCustomFieldDefinitions(definitions);
  if (!defs.length) return [];
  const source =
    values && typeof values === 'object' && !Array.isArray(values) ? values : {};
  const rows = [];
  defs.forEach((def) => {
    const fieldKey = typeof def.fieldKey === 'string' ? def.fieldKey.trim() : '';
    const label = typeof def.label === 'string' ? def.label.trim() : '';
    if (!fieldKey || !label) return;
    if (!Object.prototype.hasOwnProperty.call(source, fieldKey)) return;
    const rawValue = source[fieldKey];
    if (isBlankCustomFieldValue(rawValue)) return;
    if (isUuidLikeValue(rawValue)) return;
    const formatted = formatCustomFieldValue(def, rawValue);
    if (formatted === null || formatted === undefined) return;
    const valueText = String(formatted);
    if (valueText.trim() === '') return;
    rows.push({ key: fieldKey, label, valueText });
  });
  return rows;
}

module.exports = {
  isBlankCustomFieldValue,
  hasAnyCustomFieldValue,
  sortCustomFieldDefinitions,
  formatCustomFieldValue,
  buildCustomFieldRows,
};
