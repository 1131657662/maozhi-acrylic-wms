import type { PlanChangeLine } from '@wms/contracts';
import type { OutboundDocument } from '../object-header';
import { gramsToTonnes, tonnesToGrams } from '../../../lib/weight-input';
import { p51Copy as text } from './copy';
import { effectiveShipped, type LineLoad } from './loads';

export type PlanMode = 'keep' | 'increase' | 'decrease' | 'end';

export interface PlanRowState {
  mode: PlanMode;
  packages: number | null;
  weightTonnes: number | null;
}

export interface AddedLineState {
  key: string;
  productCode: string | null;
  packages: number | null;
  weightTonnes: number | null;
  contractNo: string;
  memo: string;
}

export function initialRows(order: OutboundDocument): Record<string, PlanRowState> {
  const rows: Record<string, PlanRowState> = {};
  for (const line of order.lines)
    rows[line.id] = {
      mode: 'keep',
      packages: line.plannedPackages,
      weightTonnes: gramsToTonnes(line.plannedWeightGrams),
    };
  return rows;
}

export function emptyAddedLine(): AddedLineState {
  return { key: crypto.randomUUID(), productCode: null, packages: null, weightTonnes: null, contractNo: '', memo: '' };
}

/** OVR-5：计划变更抽屉是否有未保存编辑（行方式/数量、新增行、原因任一变化）。 */
export function planChangeDirty(
  order: OutboundDocument,
  rows: Record<string, PlanRowState>,
  added: AddedLineState[],
  reason: string,
): boolean {
  if (reason.trim() || added.length) return true;
  const initial = initialRows(order);
  const lineIds = new Set([...Object.keys(initial), ...Object.keys(rows)]);
  for (const lineId of lineIds) {
    const before = initial[lineId];
    const after = rows[lineId];
    if (!before || !after) return true;
    if (before.mode !== after.mode || before.packages !== after.packages || before.weightTonnes !== after.weightTonnes)
      return true;
  }
  return false;
}

function grams(weightTonnes: number | null): number | null {
  if (weightTonnes == null) return null;
  try {
    return tonnesToGrams(weightTonnes);
  } catch {
    return null;
  }
}

export interface PlanChangeDraft {
  changes: PlanChangeLine[];
  issues: string[];
}

/** 前端预检只做提示；服务端仍按已发/已装与权限重新判定，失败零写入。 */
export function buildPlanChange(
  order: OutboundDocument,
  rows: Record<string, PlanRowState>,
  added: AddedLineState[],
  reason: string,
  loads: Map<string, LineLoad>,
): PlanChangeDraft {
  const changes: PlanChangeLine[] = [];
  const issues: string[] = [];
  if (!reason.trim()) issues.push(text.planReasonRequired);
  for (const line of order.lines) {
    const row = rows[line.id];
    if (!row || row.mode === 'keep') continue;
    if (row.mode === 'end') {
      const load = loads.get(line.id) ?? { packages: 0, weightGrams: 0 };
      if (load.packages > 0 || load.weightGrams > 0) issues.push(`${line.productName}：${text.endLoadedBlocked}`);
      changes.push({ kind: 'end_pending', lineId: line.id });
      continue;
    }
    const weightGrams = grams(row.weightTonnes);
    if (!row.packages || !weightGrams) {
      issues.push(`${line.productName}：${text.planPackagesRequired}`);
      continue;
    }
    const shipped = effectiveShipped(order, line);
    if (row.packages < shipped.packages || weightGrams < shipped.weightGrams)
      issues.push(`${line.productName}：${text.planBelowShipped}`);
    const load = loads.get(line.id) ?? { packages: 0, weightGrams: 0 };
    if (row.packages < load.packages || weightGrams < load.weightGrams)
      issues.push(`${line.productName}：${text.planBelowLoaded}`);
    const unchanged = row.packages === line.plannedPackages && weightGrams === line.plannedWeightGrams;
    if (unchanged) {
      issues.push(`${line.productName}：${text.planUnchanged}`);
      continue;
    }
    changes.push({
      kind: row.mode === 'increase' ? 'increase_line' : 'decrease_line',
      lineId: line.id,
      plannedPackages: row.packages,
      plannedWeightGrams: weightGrams,
    });
  }
  for (const row of added) {
    if (!row.productCode) {
      issues.push(text.planProductRequired);
      continue;
    }
    const weightGrams = grams(row.weightTonnes);
    if (!row.packages || !weightGrams) {
      issues.push(`${text.planAddLine}：${text.planPackagesRequired}`);
      continue;
    }
    changes.push({
      kind: 'add_line',
      productCode: row.productCode,
      plannedPackages: row.packages,
      plannedWeightGrams: weightGrams,
      contractNo: row.contractNo.trim() || null,
      memo: row.memo.trim() || null,
    });
  }
  if (!changes.length && !issues.length) issues.push(text.planEmpty);
  const remainingLines = order.lines.filter(
    (line) => line.remainingPackages > 0 || line.remainingWeightGrams > 0,
  );
  if (
    added.length === 0 &&
    remainingLines.length > 0 &&
    remainingLines.every((line) => rows[line.id]?.mode === 'end') &&
    !issues.includes(text.endLastLine)
  )
    issues.push(text.endLastLine);
  return { changes, issues };
}
