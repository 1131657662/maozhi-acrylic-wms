import type { ReportRelated } from '@wms/contracts';
import { reportSelections } from '@wms/contracts';
import type { ListParams } from '../web-lists/keys';
import { reportRelatedCopy as copy } from './report-related-copy';

export type RelatedSourceKind =
  | 'report-details'
  | 'report-stock-summary'
  | 'report-aging'
  | 'report-turnover'
  | 'report-count-variance'
  | 'stock-journal';

export interface RelatedNotice {
  code: string;
  message: string;
}

const DETAILS_EXPRESSIBLE = new Set(['inbound', 'outbound', 'correction']);

/**
 * P20 t29 range-exact + R05 提示规则（与 T4 对齐，服务端只返回存在的目标链接）：
 * - 明细→流水：无 stock-journal 链接时，源 types 非空且去掉 reversal 后没有可表达类型（仅 reversal）
 *   用「库存流水暂不支持按撤销筛选」；其余（单方向-only、仅 types=inbound、冲突、混合等）用组合提示；
 * - 链接存在时直接使用服务端 params，不显示 t26 的「已按其余类型查看」范围变化提示；
 * - 流水→明细：无 report-details 链接（当前类型范围无法精确映射）时提示类型范围不支持；
 * - 其它来源的所有目标链接均由后端白名单产出，不手拼参数。
 */
export function relatedNotices(
  sourceKind: RelatedSourceKind | undefined,
  sourceParams: ListParams,
  related: ReportRelated | undefined,
): RelatedNotice[] {
  if (!sourceKind || !related) return [];
  const kinds = new Set(related.map((item) => item.kind));
  if (sourceKind === 'report-details' && !kinds.has('stock-journal')) {
    const rawTypes = reportSelections(sourceParams.types);
    const expressible = rawTypes.filter((value) => DETAILS_EXPRESSIBLE.has(value));
    if (rawTypes.length > 0 && expressible.length === 0)
      return [{ code: 'journal-reversal-unsupported', message: copy.journalReversalUnsupported }];
    return [{ code: 'journal-scope-unsupported', message: copy.journalScopeUnsupported }];
  }
  if (sourceKind === 'stock-journal' && !kinds.has('report-details'))
    return [{ code: 'details-scope-unsupported', message: copy.journalToDetailsUnsupported }];
  return [];
}
