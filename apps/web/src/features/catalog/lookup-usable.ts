import type { CatalogLookupResult } from '@wms/contracts';

/**
 * P24 未映射门禁（`P24_SPEC` §10.2）：未映射条码仅资料，不能作为有效扫码项。
 * 已映射条目在任何发布态（参考资料/商品扫码可用）都可作为有效扫码项；
 * 只有完整命中且归属为已映射商品（有商品快照）才可用，其他情况一律不可用。
 */
export type CatalogLookupUsability = 'usable' | 'unmapped' | 'unavailable' | 'not-found';

export function catalogLookupUsability(
  data: CatalogLookupResult | null | undefined,
): CatalogLookupUsability {
  if (!data) return 'unavailable';
  if (!data.found) return 'not-found';
  const mappingStatus = data.mappingStatus ?? data.entry.mappingStatus;
  if (mappingStatus && mappingStatus !== 'mapped')
    return mappingStatus === 'unmapped' ? 'unmapped' : 'unavailable';
  if (data.attribution === 'unmapped') return 'unmapped';
  if (!data.product) return 'unavailable';
  return 'usable';
}

/** 只有已映射商品条目才形成成功扫码项；未映射/歧义/失效/未找到都不成功。 */
export function catalogLookupUsable(data: CatalogLookupResult | null | undefined): boolean {
  return catalogLookupUsability(data) === 'usable';
}
