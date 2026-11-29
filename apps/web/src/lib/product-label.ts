const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * P2-1 起商品身份是内部 UUID（新商品 `master_products.code = product_id`），
 * 只在内部关联用，界面不得展示。历史手工编码（如 ACR-032）仍作为辅助信息显示。
 */
export function isInternalProductCode(code: string | null | undefined): boolean {
  return Boolean(code && UUID_PATTERN.test(code));
}

/** 商品显示文案：`品名 · 编码`；内部 UUID 编码只显示品名。 */
export function productLabel(name: string | null | undefined, code: string | null | undefined): string {
  const label = name ?? '';
  if (!code || isInternalProductCode(code)) return label;
  return `${label} · ${code}`;
}
