import type { Database } from '../../../db/mysql.ts';
import { isInternalProductCode, type CatalogSourceFieldValue } from '@wms/contracts';

export interface ProductRecord {
  id: string;
  code: string;
  name: string;
  model: string | null;
  externalCode: string | null;
  ownerCode: string;
  active: boolean;
  deleted: boolean;
}

/** 业务商品编码：仅非内部 UUID 的 master_products.code 可作为快照/展示/匹配值；内部 UUID 一律为 null。 */
export function businessProductCode(code: string | null | undefined): string | null {
  if (!code) return null;
  return isInternalProductCode(code) ? null : code;
}

export interface CandidateMatch {
  products: ProductRecord[];
  reason: 'code_exact' | 'name_model_exact' | null;
}

function nullable(value: unknown): string | null {
  return value === null || value === undefined || value === '' ? null : String(value);
}

export async function loadProducts(db: Database, ownerCode?: string): Promise<ProductRecord[]> {
  const rows = ownerCode
    ? await db.all(
        `SELECT id,code,name,model,external_code,owner_code,active,source_del_flag FROM master_products WHERE owner_code=?`,
        [ownerCode],
      )
    : await db.all('SELECT id,code,name,model,external_code,owner_code,active,source_del_flag FROM master_products');
  return rows.map((row) => ({
    id: String(row.id),
    code: String(row.code),
    name: String(row.name),
    model: nullable(row.model),
    externalCode: nullable(row.external_code),
    ownerCode: String(row.owner_code),
    active: Number(row.active) === 1,
    deleted: Number(row.source_del_flag ?? 0) !== 0,
  }));
}

function isEmpty(value: string | null | undefined): boolean {
  return value === null || value === undefined || value === '';
}

/** 首次唯一候选：稳定编码精确命中优先；否则名称+规格/型号精确命中（空规格只匹配空规格）。 */
export function matchCandidateProducts(
  ownerProducts: ProductRecord[],
  fields: Record<string, string | null>,
): CandidateMatch {
  const usable = ownerProducts.filter((product) => product.active && !product.deleted);
  const code = fields.productCode;
  let codeMatches: ProductRecord[] = [];
  if (!isEmpty(code))
    codeMatches = usable.filter(
      (product) =>
        product.externalCode === code ||
        (!isInternalProductCode(product.code) && product.code === code),
    );
  const name = fields.productName;
  let nameMatches: ProductRecord[] = [];
  if (!isEmpty(name)) {
    const hasModelField = Object.prototype.hasOwnProperty.call(fields, 'model');
    const model = fields.model ?? null;
    nameMatches = usable.filter((product) => {
      if (product.name !== name) return false;
      if (!hasModelField) return true;
      if (isEmpty(model)) return isEmpty(product.model);
      return product.model === model;
    });
  }
  const byId = new Map<string, ProductRecord>();
  for (const product of codeMatches) byId.set(product.id, product);
  const codeIds = new Set(codeMatches.map((product) => product.id));
  const nameIds = new Set(nameMatches.map((product) => product.id));
  const distinctNames = [...nameIds].filter((id) => !codeIds.has(id));
  if (codeIds.size && distinctNames.length) {
    // 两种方式指向不同商品：歧义，不自动选。
    for (const product of nameMatches) byId.set(product.id, product);
    return { products: [...byId.values()], reason: null };
  }
  if (codeIds.size === 1) return { products: codeMatches, reason: 'code_exact' };
  if (codeIds.size > 1) return { products: codeMatches, reason: null };
  if (nameIds.size === 1) return { products: nameMatches, reason: 'name_model_exact' };
  if (nameIds.size > 1) return { products: nameMatches, reason: null };
  return { products: [], reason: null };
}

export interface TemplateTargetInput {
  systemProductCode?: string | null;
  externalCode: string | null;
  name: string | null;
  model: string | null;
}

export type TemplateTargetResult =
  | { ok: true; product: ProductRecord }
  | { ok: false; code: string; reason: string };

/**
 * 模板目标定位：外部编码或完整品名+规格/型号；两法同时填写须指向同一商品；
 * 空规格只精确匹配空规格商品；跨货主/停用/不存在/不唯一均分项拒绝。
 */
export function resolveTemplateTarget(
  allProducts: ProductRecord[],
  ownerCode: string,
  target: TemplateTargetInput,
): TemplateTargetResult {
  const externalCode = isEmpty(target.externalCode) ? null : target.externalCode!.trim();
  const systemProductCode = isEmpty(target.systemProductCode) ? null : target.systemProductCode!.trim();
  const name = isEmpty(target.name) ? null : target.name!.trim();
  const modelRaw = target.model === null || target.model === undefined ? null : target.model.trim();
  const model = modelRaw === '' ? null : modelRaw;
  if (!systemProductCode && !externalCode && !name)
    return {
      ok: false,
      code: 'CATALOG_TEMPLATE_TARGET_REQUIRED',
      reason: '未填写目标商品（系统商品编码、外部编码或完整品名+规格/型号）',
    };
  let bySystemCode: ProductRecord | null = null;
  if (systemProductCode) {
    const hits = allProducts.filter(
      (product) => !product.deleted && !isInternalProductCode(product.code) && product.code === systemProductCode,
    );
    const own = hits.filter((product) => product.ownerCode === ownerCode);
    const other = hits.filter((product) => product.ownerCode !== ownerCode);
    if (!own.length && other.length)
      return { ok: false, code: 'CATALOG_MAPPING_TARGET_INVALID', reason: '目标系统商品编码属于其他货主商品，不能跨货主映射' };
    if (!own.length)
      return {
        ok: false,
        code: 'CATALOG_MAPPING_TARGET_INVALID',
        reason: isInternalProductCode(systemProductCode)
          ? '系统商品编码不能使用内部标识；请填写业务商品编码'
          : `未找到系统商品编码「${systemProductCode}」的商品`,
      };
    if (own.length > 1)
      return { ok: false, code: 'CATALOG_MAPPING_TARGET_INVALID', reason: `系统商品编码「${systemProductCode}」匹配到多个商品` };
    const hit = own[0]!;
    if (!hit.active) return { ok: false, code: 'CATALOG_MAPPING_TARGET_INVALID', reason: '目标商品已停用，不能映射' };
    bySystemCode = hit;
  }
  let byCode: ProductRecord | null = null;
  if (externalCode) {
    const codeHits = allProducts.filter((product) => !product.deleted && product.externalCode === externalCode);
    const own = codeHits.filter((product) => product.ownerCode === ownerCode);
    const other = codeHits.filter((product) => product.ownerCode !== ownerCode);
    if (!own.length && other.length)
      return { ok: false, code: 'CATALOG_MAPPING_TARGET_INVALID', reason: '目标外部编码属于其他货主商品，不能跨货主映射' };
    if (!own.length) return { ok: false, code: 'CATALOG_MAPPING_TARGET_INVALID', reason: `未找到外部编码「${externalCode}」的商品` };
    if (own.length > 1)
      return { ok: false, code: 'CATALOG_MAPPING_TARGET_INVALID', reason: `外部编码「${externalCode}」匹配到多个商品` };
    const hit = own[0]!;
    if (!hit.active) return { ok: false, code: 'CATALOG_MAPPING_TARGET_INVALID', reason: '目标商品已停用，不能映射' };
    byCode = hit;
  }
  let byName: ProductRecord | null = null;
  if (name) {
    const hits = allProducts.filter((product) => {
      if (product.deleted || product.ownerCode !== ownerCode || !product.active) return false;
      if (product.name !== name) return false;
      if (model === null) return isEmpty(product.model);
      return product.model === model;
    });
    if (!hits.length)
      return {
        ok: false,
        code: 'CATALOG_MAPPING_TARGET_INVALID',
        reason: model === null ? `未找到空规格商品「${name}」` : `未找到商品「${name}」（规格/型号：${model}）`,
      };
    if (hits.length > 1)
      return {
        ok: false,
        code: 'CATALOG_MAPPING_TARGET_INVALID',
        reason: `商品「${name}」存在多个同规格商品，请补充区分信息`,
      };
    byName = hits[0]!;
  }
  const resolved = [bySystemCode, byCode, byName].filter((product): product is ProductRecord => product !== null);
  if (new Set(resolved.map((product) => product.id)).size > 1)
    return {
      ok: false,
      code: 'CATALOG_TEMPLATE_CONFLICT',
      reason: '填写的系统商品编码/外部编码/完整品名+规格型号指向不同商品',
    };
  const product = resolved[0] ?? null;
  if (!product) return { ok: false, code: 'CATALOG_MAPPING_TARGET_INVALID', reason: '目标商品不存在' };
  return { ok: true, product };
}

export function productSummary(product: ProductRecord, ownerCode: string) {
  return {
    id: product.id,
    code: businessProductCode(product.code),
    name: product.name,
    model: product.model,
    externalCode: product.externalCode,
    ownerCode,
    active: product.active,
  };
}

export function sourceFieldsForMatching(views: CatalogSourceFieldValue[]): Record<string, string | null> {
  const result: Record<string, string | null> = {};
  for (const item of views) result[item.fieldKey] = item.value;
  return result;
}
