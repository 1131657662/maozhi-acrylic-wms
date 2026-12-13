import { stockDetailCopy } from './stock-detail-copy';

/**
 * P17 详情计数状态（§5.8 / §2-24）：
 * 行数/总数读取失败时 `total=null`，只能显示「总数暂不可用」+ 重试；
 * 不得用当前页行数或任何推算值充当总数，也不能据此阻塞翻页与已加载数据。
 */
export interface DetailCounts {
  status: 'ok' | 'unavailable';
  total: number | null;
  retryable: boolean;
}

export function countKnown(counts: DetailCounts | undefined): counts is DetailCounts & { total: number } {
  return Boolean(counts && counts.status === 'ok' && typeof counts.total === 'number');
}

export function countTotal(counts: DetailCounts | undefined): number | undefined {
  return countKnown(counts) ? counts.total : undefined;
}

/** 已知时给「共 N 行」，未知时只给中文状态，不给任何推算数字。 */
export function countLabel(counts: DetailCounts | undefined): string {
  return countKnown(counts) ? stockDetailCopy.totalRows(counts.total) : stockDetailCopy.totalUnknown;
}

export function pageLabel(rows: number): string {
  return stockDetailCopy.pageRows(rows);
}

/** 计数未知时仍允许「下一页」：只有当前页已满才可能出现更多行，不推断具体总数。 */
export function hasNextPage(rows: number, pageSize: number): boolean {
  return rows > 0 && rows >= pageSize;
}
