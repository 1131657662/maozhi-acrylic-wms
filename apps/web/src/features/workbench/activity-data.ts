import { auditObjectNames, type AuditRow, type Workbench } from '@wms/contracts';
import { text, viewLimits } from './display';

const SYSTEM_TYPES = new Set(['account', 'auth', 'message', 'maintenance'].map((key) => auditObjectNames[key]));
const OPERATION_TYPES = new Set(
  [
    'inbound',
    'outbound',
    'stocktake',
    'correction',
    'inventory_operation',
    'stock',
    'master',
    'master.customers',
    'master.owners',
    'master.suppliers',
    'master.warehouses',
    'master.products',
    'master.categories',
    'contact',
    'vehicle',
    'catalog',
    'handoff',
    'export',
    'batch',
  ].map((key) => auditObjectNames[key]),
);

export type RecentTabKey = 'operations' | 'system';

/**
 * 最近操作按安全投影的事件类型分两签；未归入两签的事件只参与「双签全空」判断，
 * 不单独成签、也不写跨签长句（P13-17）。
 */
export function groupRecent(rows: AuditRow[]) {
  const operations: AuditRow[] = [];
  const system: AuditRow[] = [];
  const other: AuditRow[] = [];
  for (const row of rows) {
    if (OPERATION_TYPES.has(row.objectType)) operations.push(row);
    else if (SYSTEM_TYPES.has(row.objectType)) system.push(row);
    else other.push(row);
  }
  return { operations, system, other };
}

export function recentRows(rows: AuditRow[], tab: RecentTabKey): AuditRow[] {
  return groupRecent(rows)[tab];
}

/**
 * 空签只写本签一句（作业/系统），不写跨签长句；
 * 双签与未归入事件都为空时写契约键「暂无操作记录」（P13-28 全局例外）。
 */
export function recentEmptyText(rows: AuditRow[], tab: RecentTabKey): string {
  const groups = groupRecent(rows);
  if (!groups.operations.length && !groups.system.length && !groups.other.length) return text.emptyRecent;
  return tab === 'operations' ? text.emptyOperations : text.emptySystem;
}

/** 每签最多展示 5 条；页脚计数仍用该签全量。 */
export function recentVisible(rows: AuditRow[]): AuditRow[] {
  return rows.slice(0, viewLimits.activity);
}

export type ShortcutKind = 'inbound' | 'outbound' | 'stocktake' | 'catalog' | 'default';

/** 快捷入口按目标地址选图标，不依赖可改的 tile 文案。 */
export function shortcutKind(href: string): ShortcutKind {
  switch (href) {
    case '/inbound/new':
      return 'inbound';
    case '/outbound/new':
      return 'outbound';
    case '/stocktakes/new':
      return 'stocktake';
    case '/catalog':
      return 'catalog';
    default:
      return 'default';
  }
}

export interface QuietBlocks {
  vehicles: Workbench['vehicleOrders'];
  catalog: Workbench['catalogHealth'];
  handoff: Workbench['handoffEvidence'];
}

/** 折叠摘要只列异常与缺省；没有异常时返回空数组，不写「无异常」。 */
export function quietWarnings({ vehicles, catalog, handoff }: QuietBlocks): string[] {
  const warnings: string[] = [];
  if (catalog.data?.expired) warnings.push(text.catalogExpired);
  const conflicts = handoff.data?.conflicts.value;
  if (conflicts !== null && conflicts !== undefined && conflicts > 0) warnings.push(text.conflictAttempts(conflicts));
  if (vehicles.data === null || catalog.data === null || handoff.data === null) warnings.push(text.partialUnavailable);
  return warnings;
}
