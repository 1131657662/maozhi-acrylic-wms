/**
 * 库存明细独立原生页路由：库存列表 → pages/stock-detail/index。
 *
 * 仅携带重建一致快照窄查询所需的查询上下文（不携带大对象）：
 * - ownerCode/productCode：所点商品卡的精确选择；
 * - owner/warehouse/warehouseCode/product/keyword：打开时库存列表的已应用筛选；
 * - labelBatch/labelKg：当时原始标签/件重草稿值（是否生效由明细页按 stockView 规则归一）。
 */
const DETAIL_PATH = '/pages/stock-detail/index';

function rawText(value) {
  return String(value === null || value === undefined ? '' : value);
}

function safeDecode(value) {
  const text = rawText(value);
  try {
    return decodeURIComponent(text);
  } catch (error) {
    return text;
  }
}

function buildStockDetailUrl(selection, context) {
  const target = selection && typeof selection === 'object' ? selection : {};
  const state = context && typeof context === 'object' ? context : {};
  const pairs = [
    ['ownerCode', target.ownerCode],
    ['productCode', target.productCode],
    ['owner', state.owner],
    ['warehouse', state.warehouse],
    ['warehouseCode', state.warehouseCode],
    ['product', state.product],
    ['keyword', state.keyword],
    ['labelBatch', state.labelBatch],
    ['labelKg', state.labelKg],
  ];
  const query = pairs
    .map((pair) => [pair[0], rawText(pair[1])])
    .filter((pair) => pair[1] !== '')
    .map((pair) => `${pair[0]}=${encodeURIComponent(pair[1])}`)
    .join('&');
  return query ? `${DETAIL_PATH}?${query}` : DETAIL_PATH;
}

function parseStockDetailOptions(options) {
  const source = options && typeof options === 'object' ? options : {};
  const read = (key) => {
    const value = source[key];
    return value === undefined || value === null ? '' : safeDecode(value);
  };
  return {
    selection: { ownerCode: read('ownerCode'), productCode: read('productCode') },
    filters: {
      owner: read('owner'),
      warehouse: read('warehouse'),
      warehouseCode: read('warehouseCode'),
      product: read('product'),
      keyword: read('keyword'),
    },
    label: { labelBatch: read('labelBatch'), labelKg: read('labelKg') },
  };
}

module.exports = {
  DETAIL_PATH,
  buildStockDetailUrl,
  parseStockDetailOptions,
};
