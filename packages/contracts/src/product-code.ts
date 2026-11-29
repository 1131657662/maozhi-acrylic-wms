/**
 * P2-1：商品身份是内部 UUID（新建商品的 `master_products.code = product_id`），只在内部关联使用，
 * 界面与导出都不得展示；历史人工编码（如 ACR-032）仍可作为辅助信息保留。
 */
const INTERNAL_PRODUCT_CODE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isInternalProductCode(code: string | null | undefined): boolean {
  return Boolean(code && INTERNAL_PRODUCT_CODE.test(code));
}

/** 商品显示文案：`品名 · 编码`；内部 UUID 编码只显示品名。 */
export function productLabel(name: string | null | undefined, code: string | null | undefined): string {
  const label = name ?? '';
  if (!code || isInternalProductCode(code)) return label;
  return `${label} · ${code}`;
}

/** 只展示编码的场景（表格「商品编码」列、导出）：内部 UUID 一律显示占位符。 */
export function displayProductCode(code: string | null | undefined, placeholder = '—'): string {
  if (code == null || code === '') return placeholder;
  return isInternalProductCode(code) ? placeholder : code;
}
