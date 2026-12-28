/**
 * Phase 2a：只读单据字段上下文（header/line 自身 + owner/product/batch 值/顺序）。
 * 永不 reject；documentType/documentId 不匹配、畸形、404、失败 → null（页面保留 1B 既有字段）。
 * 不打印响应，不写 storage；页面仅把最小展示行放入 data，原始值保存在页面 JS 私有缓存。
 */
const api = require('./api');

const FIELD_CONTEXT_KINDS = { OUTBOUND: 'outbound', INBOUND: 'inbound' };

function plainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function normalizeFieldContext(data, kind, documentId) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (kind !== FIELD_CONTEXT_KINDS.OUTBOUND && kind !== FIELD_CONTEXT_KINDS.INBOUND) return null;
  if (data.documentType !== kind) return null;
  if (String(data.documentId || '') !== String(documentId || '')) return null;
  if (!data.header || typeof data.header !== 'object' || Array.isArray(data.header)) return null;
  if (!Array.isArray(data.lines)) return null;
  const headerValues = data.header.customFields;
  const headerByObject = plainObject(data.header.customFieldsByObject);
  const header = {
    customFields: plainObject(headerValues),
    ownerValues: plainObject(headerByObject.owner),
  };
  const linesById = new Map();
  for (const rawLine of data.lines) {
    if (!rawLine || typeof rawLine !== 'object' || Array.isArray(rawLine)) return null;
    const lineId = typeof rawLine.lineId === 'string' ? rawLine.lineId : '';
    if (!lineId || linesById.has(lineId)) return null;
    const byObject = plainObject(rawLine.customFieldsByObject);
    const order = rawLine.customFieldOrderByObject;
    const productOrder =
      order && Array.isArray(order.product)
        ? order.product.filter((key) => typeof key === 'string')
        : [];
    const rawSearchKeys =
      rawLine.customFieldSearchKeysByObject &&
      typeof rawLine.customFieldSearchKeysByObject === 'object' &&
      !Array.isArray(rawLine.customFieldSearchKeysByObject)
        ? rawLine.customFieldSearchKeysByObject
        : {};
    const ownType = kind === FIELD_CONTEXT_KINDS.INBOUND ? 'inbound_line' : 'outbound_line';
    const stringKeys = (value) =>
      Array.isArray(value) ? value.filter((key) => typeof key === 'string' && key.trim() !== '') : [];
    linesById.set(lineId, {
      customFields: plainObject(rawLine.customFields),
      productValues: plainObject(byObject.product),
      batchValues: plainObject(byObject.batch),
      productOrder,
      searchKeys: {
        line: stringKeys(rawSearchKeys[ownType]),
        product: stringKeys(rawSearchKeys.product),
        batch: stringKeys(rawSearchKeys.batch),
      },
    });
  }
  return {
    documentType: kind,
    documentId: String(documentId || ''),
    header,
    linesById,
  };
}

async function loadDocumentFieldContext(kind, documentId, options) {
  if (!documentId) return null;
  if (kind !== FIELD_CONTEXT_KINDS.OUTBOUND && kind !== FIELD_CONTEXT_KINDS.INBOUND) return null;
  const requestOptions = Object.assign(
    {},
    options && typeof options === 'object' ? options : {},
    { skipRelogin: true, skipAuthRedirect: true },
  );
  try {
    const data =
      kind === FIELD_CONTEXT_KINDS.OUTBOUND
        ? await api.getOutboundFieldContext(documentId, requestOptions)
        : await api.getInboundFieldContext(documentId, requestOptions);
    return normalizeFieldContext(data, kind, documentId);
  } catch (error) {
    return null;
  }
}

module.exports = {
  FIELD_CONTEXT_KINDS,
  normalizeFieldContext,
  loadDocumentFieldContext,
};
