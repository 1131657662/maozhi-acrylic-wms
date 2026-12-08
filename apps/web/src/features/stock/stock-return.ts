export const STOCK_DETAIL_FALLBACK = '/stock/query';

const localOrigin = 'http://wms.invalid';
const allowedPaths = new Set(['/stock', '/stock/query']);
const allowedPrefixes = ['/stock/warehouses/', '/stock/products/'];

/**
 * P6-5 详情返回来源白名单：概览、库存查询、仓库详情、商品详情。
 * 保留 query 与 hash；外部地址、登录页与未登记路径一律拒绝，由调用方回查询页。
 */
export function stockReturnTarget(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u0020]/.test(value))
    return undefined;
  const url = new URL(value, localOrigin);
  if (url.origin !== localOrigin || url.pathname.startsWith('//') || url.pathname === '/user/login') return undefined;
  if (!allowedPaths.has(url.pathname) && !allowedPrefixes.some((prefix) => url.pathname.startsWith(prefix)))
    return undefined;
  return url.pathname + url.search + url.hash;
}
