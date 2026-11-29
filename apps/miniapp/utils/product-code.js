// P2-1：商品身份是内部 UUID（新商品 master_products.code = product_id），界面不展示；
// 历史人工编码（如 ACR-032）仍可作为辅助信息保留。规则与 @wms/contracts/product-code 保持一致。
const INTERNAL_PRODUCT_CODE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isInternalProductCode(code) {
  return Boolean(code && INTERNAL_PRODUCT_CODE.test(code));
}

function productLabel(name, code) {
  const label = name || '';
  if (!code || isInternalProductCode(code)) return label;
  return `${label} · ${code}`;
}

module.exports = { isInternalProductCode, productLabel };
