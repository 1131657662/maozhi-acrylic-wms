/**
 * 商品编码展示净化（纯只读：不访问 wx/网络/存储，不参与业务计算）。
 * 与 packages/contracts/src/product-code.ts 的 INTERNAL_PRODUCT_CODE 同规则；
 * 改动任一须同步（本批不改 contracts/PDA）。
 */
const INTERNAL_PRODUCT_CODE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isInternalProductCode(code) {
  return Boolean(typeof code === 'string' && code && INTERNAL_PRODUCT_CODE.test(code));
}

/** 可展示的商品编码：内部 UUID/空/非字符串→''；其余返回 trim 后的原字符串（前导零/大小写原样）。 */
function productCodeText(code) {
  if (typeof code !== 'string') return '';
  const trimmed = code.trim();
  if (!trimmed) return '';
  if (isInternalProductCode(code) || isInternalProductCode(trimmed)) return '';
  return trimmed;
}

module.exports = { INTERNAL_PRODUCT_CODE, isInternalProductCode, productCodeText };
