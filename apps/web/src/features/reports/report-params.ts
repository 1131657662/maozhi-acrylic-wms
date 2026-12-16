import {
  reportMovementLabels,
  reportSelections,
  reportTypeLabels,
  stockJournalLayerSchema,
  stockJournalTypeSchema,
} from '@wms/contracts';
import type { ListParams } from '../web-lists/keys';
import { reportInteractionCopy as copy } from './interaction-copy';

export type ReportPageKind =
  | 'report-details'
  | 'report-stock-summary'
  | 'report-aging'
  | 'report-turnover'
  | 'report-count-variance'
  | 'stock-journal';

export interface ReportNotice {
  code: string;
  message: string;
}

export interface NormalizedReportState {
  params: ListParams;
  patch: ListParams;
  notices: ReportNotice[];
}

const PAGE_KEYS = ['fromDay', 'toDay', 'basis', 'asOf', 'source', 'scope', 'owner', 'warehouse', 'product', 'warehouseCodes', 'productCode', 'page', 'pageSize', 'sortBy', 'direction'] as const;

const ALLOWED: Record<ReportPageKind, ReadonlySet<string>> = {
  'report-details': new Set([...PAGE_KEYS, 'movement', 'movements', 'types']),
  'report-stock-summary': new Set([
    ...PAGE_KEYS,
    'groupBy',
    'activity',
    'trendMonths',
  ]),
  'report-aging': new Set([...PAGE_KEYS, 'cutoffDay', 'band', 'quick']),
  'report-turnover': new Set([...PAGE_KEYS, 'category']),
  'report-count-variance': new Set([
    'fromDay',
    'toDay',
    'owner',
    'warehouse',
    'product',
    'scope',
    'direction',
    'sortBy',
    'sortDirection',
    'page',
    'pageSize',
  ]),
  'stock-journal': new Set([
    'fromDay',
    'toDay',
    'owner',
    'warehouse',
    'product',
    'warehouseCodes',
    'productCode',
    'layer',
    'types',
    'sourceNo',
    'page',
    'pageSize',
    'sortBy',
    'direction',
    'asOf',
  ]),
};

/** 参数 -> 业务中文：用于「已忽略本页不支持的条件」提示，禁止展示库值。 */
export const REPORT_DROP_LABELS: Record<string, string> = {
  basis: '统计方式',
  cutoffDay: '库龄截止日',
  movement: '方向',
  movements: '方向',
  types: '类型',
  warehouseCode: '仓库编码',
  ownerCode: '货主编码',
  warehouseCodes: '仓库多选',
  productCode: '商品编码',
  groupBy: '分组方式',
  source: '数据来源',
  drilldown: '下钻来源',
  sourceMovement: '下钻来源',
  scope: '库存范围',
  band: '库龄分段',
  quick: '库龄快捷筛选',
  activity: '本期是否有变动',
  trendMonths: '趋势月数',
  category: '周转分类',
  layer: '库存层',
  sourceNo: '来源单号',
  sortDirection: '排序方向',
  sortBy: '排序依据',
  asOf: '固定数据时点',
  direction: '方向',
  warehouse: '仓库',
  product: '商品',
  owner: '货主',
  pageSize: '每页条数',
  page: '页码',
};

const SORT_FIELDS: Record<string, readonly string[]> = {
  'report-details': ['postedAt', 'period', 'productCode', 'warehouseCode'],
  'report-stock-summary': [
    'postedAt',
    'period',
    'productCode',
    'warehouseCode',
    'ownerName',
    'activity',
    'closingGrams',
    'inboundGrams',
    'outboundGrams',
    'adjustmentGrams',
  ],
  'report-aging': ['warehouseCode', 'productCode'],
  'report-turnover': ['warehouseCode', 'productCode', 'risk', 'turnoverDays', 'averageInventory', 'netOutboundGrams'],
  'report-count-variance': ['countDate', 'documentNo', 'warehouseCode', 'productCode'],
  'stock-journal': ['createdAt', 'id'],
};

const hasOwn = (value: ListParams, key: string) => Object.prototype.hasOwnProperty.call(value, key);

/** 明细生效方向：与后端 selectedMovement 同口径，movements（即使为空）优先于 movement。 */
export function effectiveDetailDirections(params: ListParams): string[] {
  if (hasOwn(params, 'movements')) return reportSelections(params.movements);
  return params.movement && params.movement !== 'all' ? [params.movement] : [];
}

/** 明细快捷方向表单的回显值：单一方向回显该方向；无方向/双向回显全部（覆盖全部行）。 */
export function detailMovementValue(params: ListParams): 'all' | 'inbound' | 'outbound' {
  const selected = effectiveDetailDirections(params).filter(
    (value) => value === 'inbound' || value === 'outbound',
  );
  return selected.length === 1 ? (selected[0] as 'inbound' | 'outbound') : 'all';
}

/** 设置一个互斥方向时同时清掉另一参数（KPI/表格方向链使用）。 */
export function detailDirectionParams(direction: 'all' | 'inbound' | 'outbound'): ListParams {
  // 「全部方向」等同不带方向条件：清除两个互斥参数，不写 movement=all 造成误导性回显。
  return direction === 'all' ? { movement: '', movements: '' } : { movement: direction, movements: '' };
}

function valueLabel(key: string): string {
  return REPORT_DROP_LABELS[key] ?? key;
}

function uniqueNotices(notices: ReportNotice[]): ReportNotice[] {
  const seen = new Set<string>();
  return notices.filter((notice) => {
    const key = `${notice.code}\u0000${notice.message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function mergeNotices(previous: readonly ReportNotice[], next: readonly ReportNotice[]): ReportNotice[] {
  const merged = [...previous];
  for (const notice of next) {
    if (!merged.some((item) => item.code === notice.code && item.message === notice.message)) merged.push(notice);
  }
  return merged;
}

function sanitizeCommon(kind: ReportPageKind, source: ListParams, dropped: Set<string>): void {
  const sortFields = SORT_FIELDS[kind] ?? [];
  if (source.sortBy !== undefined && !sortFields.includes(source.sortBy)) {
    dropped.add('sortBy');
    delete source.sortBy;
  }
  if (kind !== 'report-count-variance') {
    if (source.direction !== undefined && !['asc', 'desc'].includes(source.direction)) {
      dropped.add('direction');
      delete source.direction;
    }
  }
  if (source.page !== undefined && !/^\d+$/.test(source.page)) {
    dropped.add('page');
    delete source.page;
  }
  if (source.pageSize !== undefined && !['20', '50', '100', '200'].includes(source.pageSize)) {
    dropped.add('pageSize');
    delete source.pageSize;
  }
}

/**
 * P20 报表 URL/请求参数归一化（纯函数，供 hook 与单测共享）：
 * - 每页只保留目标 schema 支持的键；不支持的条件从请求/生效筛选中剔除并给出中文提示；
 * - R02：详情 movements 生效时清除互斥的 movement；方向回显使用生效值；
 * - R05：旧流水 URL 的 types=reversal 不发送、提示并规范化；旧 warehouseCode/ownerCode 归一化为精确参数；
 * - R06：汇总移除 movement/movements/types 并提示「已忽略该条件」；
 * - N11：盘点差异 sortBy/sortDirection 与 direction 分离，旧 direction=asc|desc 迁移为 sortDirection；
 * - 返回 patch 供 hook 写回 URL / 默认视图 correction。
 */
export function normalizeReportState(kind: ReportPageKind, input: ListParams): NormalizedReportState {
  const raw: ListParams = { ...input };
  const source: ListParams = { ...input };
  const notices: ReportNotice[] = [];
  const handled = new Set<string>();
  const dropped = new Set<string>();

  if (kind === 'report-details') {
    const rawMovement = raw.movement;
    if (hasOwn(raw, 'movements')) {
      const rawMovements = reportSelections(raw.movements);
      const cleanMovements = rawMovements.filter((value) => Object.hasOwn(reportMovementLabels, value));
      if (
        rawMovement &&
        rawMovement !== 'all' &&
        cleanMovements.length &&
        !(cleanMovements.length === 1 && cleanMovements[0] === rawMovement)
      )
        notices.push({
          code: 'direction-normalized',
          message: '明细方向同时存在 movement 与 movements，已按生效的 movements 方向归一化。',
        });
      delete source.movement;
      handled.add('movement');
      handled.add('movements');
      if (cleanMovements.length) source.movements = cleanMovements.join(',');
      else delete source.movements;
    } else if (rawMovement !== undefined) {
      if (rawMovement === 'all') delete source.movement;
      else if (!Object.hasOwn(reportMovementLabels, rawMovement)) {
        dropped.add('movement');
        delete source.movement;
      }
    }
    if (source.types !== undefined) {
      const parts = reportSelections(source.types);
      const valid = parts.filter((value) => Object.hasOwn(reportTypeLabels, value));
      if (valid.length !== parts.length) dropped.add('types');
      if (valid.length) source.types = valid.join(',');
      else delete source.types;
    }
    sanitizeCommon(kind, source, dropped);
  }

  if (kind === 'report-stock-summary') {
    const legacy =
      Boolean(raw.movement && raw.movement !== 'all') ||
      reportSelections(raw.movements).length > 0 ||
      reportSelections(raw.types).length > 0;
    if (legacy)
      notices.push({
        code: 'summary-legacy',
        message: '收发存汇总不支持按方向/类型筛选，已忽略该条件',
      });
    for (const key of ['movement', 'movements', 'types'] as const) {
      if (hasOwn(raw, key)) {
        handled.add(key);
        delete source[key];
      }
    }
    sanitizeCommon(kind, source, dropped);
  }

  if (kind === 'report-aging') {
    if (source.quick === 'all') delete source.quick;
    if (source.band === 'all') delete source.band;
    if (source.quick && source.band) delete source.band;
    sanitizeCommon(kind, source, dropped);
  }

  if (kind === 'report-turnover') sanitizeCommon(kind, source, dropped);

  if (kind === 'report-count-variance') {
    if (raw.direction === 'asc' || raw.direction === 'desc') {
      if (!raw.sortDirection) source.sortDirection = raw.direction;
      source.direction = 'all';
      handled.add('direction');
      notices.push({
        code: 'variance-sort-normalized',
        message: '旧排序条件已归一化：表头排序方向改用 sortDirection，差异方向保持独立。',
      });
    }
    if (source.direction !== undefined && !['all', 'surplus', 'shortage'].includes(source.direction)) {
      dropped.add('direction');
      source.direction = 'all';
    }
    if (source.sortDirection !== undefined && !['asc', 'desc'].includes(source.sortDirection)) {
      dropped.add('sortDirection');
      delete source.sortDirection;
    }
    if (!source.sortDirection) source.sortDirection = 'desc';
    if (!source.sortBy) source.sortBy = 'countDate';
    if (!['countDate', 'documentNo', 'warehouseCode', 'productCode'].includes(source.sortBy)) {
      dropped.add('sortBy');
      source.sortBy = 'countDate';
    }
    if (source.scope !== undefined && !['diff', 'all'].includes(source.scope)) source.scope = 'diff';
    if (source.direction === undefined) source.direction = 'all';
  }

  if (kind === 'stock-journal') {
    const mapped: string[] = [];
    if (raw.warehouseCode !== undefined) {
      if (raw.warehouseCode && !raw.warehouseCodes) {
        source.warehouseCodes = raw.warehouseCode;
        mapped.push('仓库');
      }
      handled.add('warehouseCode');
      delete source.warehouseCode;
    }
    if (raw.ownerCode !== undefined) {
      if (raw.ownerCode && !raw.owner) {
        source.owner = raw.ownerCode;
        mapped.push('货主');
      }
      handled.add('ownerCode');
      delete source.ownerCode;
    }
    if (mapped.length)
      notices.push({
        code: 'ledger-legacy-normalized',
        message: `旧流水链接的${mapped.join('、')}条件已归一化为精确筛选。`,
      });
    if (hasOwn(raw, 'types')) {
      const parts = reportSelections(raw.types);
      const validValues = stockJournalTypeSchema.options as readonly string[];
      const valid = parts.filter((value) => validValues.includes(value));
      if (parts.includes('reversal'))
        notices.push({
          code: 'ledger-reversal-unsupported',
          message: '库存流水暂不支持按撤销筛选（历史流水无法准确区分撤销），已忽略该条件',
        });
      if (parts.some((value) => value !== 'reversal' && !valid.includes(value)))
        notices.push({ code: 'ledger-invalid-types', message: '已忽略库存流水不支持的类型值' });
      if (valid.length) source.types = valid.join(',');
      else delete source.types;
      handled.add('types');
    }
    if (source.layer !== undefined) {
      if (source.layer === 'all') delete source.layer;
      else if (!(stockJournalLayerSchema.options as readonly string[]).includes(source.layer)) {
        dropped.add('layer');
        delete source.layer;
      }
    }
    sanitizeCommon(kind, source, dropped);
  }

  const allowed = ALLOWED[kind];
  const params: ListParams = {};
  for (const [key, value] of Object.entries(source)) {
    if (value === undefined || value === '') continue;
    if (!allowed.has(key)) continue;
    params[key] = value;
  }

  const droppedKeys = new Set<string>(dropped);
  for (const key of Object.keys(raw)) {
    const value = raw[key];
    if (value === undefined || value === '') continue;
    if (allowed.has(key) || handled.has(key)) continue;
    droppedKeys.add(key);
  }
  const labels = [...new Set([...droppedKeys].map(valueLabel))];
  if (labels.length)
    notices.push({
      code: 'ignored-conditions',
      message: `${copy.ledgerDroppedPrefix}${labels.join('、')}${copy.ledgerDroppedSuffix}`,
    });

  const patch: ListParams = {};
  for (const key of new Set([...Object.keys(raw), ...Object.keys(params)])) {
    const before = raw[key] ?? '';
    const after = params[key] ?? '';
    if (before !== after) patch[key] = after;
  }

  return { params, patch, notices: uniqueNotices(notices) };
}

/**
 * 挂载/入参归一化写回的目标 URL（仅非默认视图态；默认视图态由 ignoreConditions 处理）。
 * 计算口径与 BusinessList `useListState.change(patch)` 非默认态一致（合并当前生效参数、
 * `status` 以外空值整键去掉、URL 未显式带排序且 patch 未指定时不写默认排序），但调用方必须
 * 用 `setSearch(target, { replace: true })` 替换当前历史项，不新增历史项；正常用户筛选/
 * 翻页/重置仍走 `state.change`/`searchFor`（保持原有 push 与返回语义）。
 */
export function normalizedReportWriteTarget(
  params: ListParams,
  search: URLSearchParams,
  patch: ListParams,
  defaultActive: boolean,
): URLSearchParams | null {
  if (defaultActive || !Object.keys(patch).length) return null;
  const next: ListParams = { ...params, ...patch };
  if (!search.has('sortBy') && !('sortBy' in patch)) {
    delete next.sortBy;
    if (!search.has('direction') && !('direction' in patch)) delete next.direction;
  }
  return new URLSearchParams(Object.entries(next).filter(([key, value]) => key === 'status' || value !== ''));
}
