import { displayProductCode } from '../../lib/product-label';

/** F-02：目标商品展示的原始部分（来源：groups/template/diff/lookup/目录表/轨迹 API 字段）。 */
export interface CatalogProductDisplayParts {
  /** 系统商品编码 `master_products.code`；内部 UUID 或空值不展示。 */
  code?: string | null;
  name?: string | null;
  model?: string | null;
  externalCode?: string | null;
}

/**
 * 统一的目标商品展示文案：完整品名 · 规格/型号 · 商品编码（非内部系统编码）· 外部编码。
 * 内部 UUID 商品编码一律省略（不展示、不编造）；空字段省略；无任何可用字段时返回空串。
 */
export function catalogProductDisplayText(product: CatalogProductDisplayParts | null | undefined): string {
  if (!product) return '';
  const code = displayProductCode(product.code, '').trim();
  const externalCode = product.externalCode?.trim();
  return [
    product.name?.trim(),
    product.model?.trim(),
    code ? `商品编码 ${code}` : null,
    externalCode ? `外部编码 ${externalCode}` : null,
  ]
    .filter((part): part is string => Boolean(part))
    .join(' · ');
}

/** 只展示系统商品编码：内部 UUID/空值显示占位符（—），不展示 UUID。 */
export function catalogProductCodeText(code: string | null | undefined): string {
  return displayProductCode(code, '—');
}

/** 比较两个系统商品编码是否发生可见变化（内部 UUID/空值视为无可见编码）。 */
export function catalogProductCodeChanged(
  oldCode: string | null | undefined,
  newCode: string | null | undefined,
): boolean {
  return displayProductCode(oldCode, '') !== displayProductCode(newCode, '');
}
