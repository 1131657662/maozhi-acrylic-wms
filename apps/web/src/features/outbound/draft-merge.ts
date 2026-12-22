import { billTypeText, type Detail } from '@wms/contracts';
import { parseValues, serializeValues, type FormDraftBaseInput } from '../../components/form-protection/draft-storage';
import { stableStringifyValue } from '../../components/form-protection/pending-submission';
import { planDraftCopy as copy } from './editor-copy';

/**
 * R02：出库编辑草稿的三方比对与显式合并（纯函数，可单测）。
 * - base：草稿保存时所依据的单据版本；draft：上次未提交的草稿；current：当前最新单据。
 * - 行一律按 lineId 对齐，不按数组下标跨版本比对。
 * - 仅草稿改（draft-only）可由用户勾选采用；双方改成不同值（conflict）必须显式勾选；
 *   仅当前改（current-only）永不列为可采用；当前新增行/已删除行草稿不应用到当前行。
 */

export const PLAN_DRAFT_HEADER_FIELDS = ['vehicleNo', 'memo', 'billType', 'containerNo', 'customFields'] as const;
export const PLAN_DRAFT_LINE_FIELDS = [
  'plannedPackages',
  'plannedWeightTonnes',
  'contractNo',
  'memo',
  'measureMode',
  'batchId',
  'grade',
  'customFields',
] as const;
export type PlanDraftHeaderField = (typeof PLAN_DRAFT_HEADER_FIELDS)[number];
export type PlanDraftLineField = (typeof PLAN_DRAFT_LINE_FIELDS)[number];

export interface PlanDraftHeaderValues {
  vehicleNo: string;
  memo: string | null;
  billType: string | null;
  containerNo: string | null;
  customFields: Record<string, unknown>;
}
export interface PlanDraftLineValues {
  plannedPackages: number | null;
  plannedWeightTonnes: number | null;
  contractNo: string | null;
  memo: string | null;
  measureMode: string | null;
  batchId: string | null;
  grade: string | null;
  customFields: Record<string, unknown>;
}
export interface PlanDraftSnapshot {
  header: PlanDraftHeaderValues;
  lines: Record<string, PlanDraftLineValues>;
  lineIds: string[];
}

export type PlanDraftDiffState = 'draft-only' | 'current-only' | 'conflict';
export interface PlanDraftDiffEntry {
  /** 稳定键：header:<field> 或 line:<lineId>:<field>。 */
  key: string;
  scope: 'header' | 'line';
  lineId?: string;
  field: string;
  /** 业务中文项目名（行字段带行号），不展示内部标识。 */
  label: string;
  value: unknown;
  draft: unknown;
  current: unknown;
  draftText: string;
  currentText: string;
  state: PlanDraftDiffState;
}
export interface PlanDraftDiffResult {
  entries: PlanDraftDiffEntry[];
  removedLineIds: string[];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}
function asText(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}
function asNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** 与编辑表单初始值同形（lineExtras 与 lines 按下标对应），用于生成 base 基线串。 */
export function planFormBaseline(order: Detail): Record<string, unknown> {
  return {
    vehicleNo: order.vehicleNo,
    memo: order.memo,
    billType: order.billType ?? undefined,
    containerNo: order.containerNo,
    customFields: order.customFields,
    lines: order.lines.map((line) => ({
      plannedPackages: line.plannedPackages,
      plannedWeightTonnes: line.plannedWeightGrams / 1_000_000,
    })),
    lineExtras: order.lines.map(({ contractNo, memo, customFields, measureMode, batchId, grade }) => ({
      contractNo,
      memo,
      customFields,
      measureMode,
      batchId,
      grade,
    })),
  };
}

/** R02：页面传给 useFormDraft 的当前单据基线。 */
export function planDraftBinding(order: Detail): FormDraftBaseInput {
  return {
    revision: order.revision,
    digest: order.digest,
    lineIds: order.lines.map((line) => line.id),
    baseValues: serializeValues(planFormBaseline(order)),
  };
}

/** 把编辑表单值（草稿/基线/当前）按给定行身份顺序归一成可比较的快照。 */
export function snapshotFromFormValues(values: Record<string, unknown>, lineIds: string[]): PlanDraftSnapshot {
  const lines = Array.isArray(values.lines) ? values.lines : [];
  const extras = Array.isArray(values.lineExtras) ? values.lineExtras : [];
  const snapshot: PlanDraftSnapshot = {
    header: {
      vehicleNo: typeof values.vehicleNo === 'string' ? values.vehicleNo : '',
      memo: asText(values.memo),
      billType: asText(values.billType),
      containerNo: asText(values.containerNo),
      customFields: asRecord(values.customFields),
    },
    lines: {},
    lineIds: [...lineIds],
  };
  lineIds.forEach((lineId, index) => {
    const line = asRecord(lines[index]);
    const extra = asRecord(extras[index]);
    snapshot.lines[lineId] = {
      plannedPackages: asNumber(line.plannedPackages),
      plannedWeightTonnes: asNumber(line.plannedWeightTonnes),
      contractNo: asText(extra.contractNo),
      memo: asText(extra.memo),
      measureMode: asText(extra.measureMode),
      batchId: asText(extra.batchId),
      grade: asText(extra.grade),
      customFields: asRecord(extra.customFields),
    };
  });
  return snapshot;
}

export function snapshotFromSerialized(text: string, lineIds: string[]): PlanDraftSnapshot {
  return snapshotFromFormValues(parseValues(text), lineIds);
}

function sameValue(left: unknown, right: unknown): boolean {
  return stableStringifyValue(left) === stableStringifyValue(right);
}

function displayValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return copy.emptyValue;
  if (field === 'customFields') {
    const count = Object.keys(asRecord(value)).length;
    return count ? copy.customCount(count) : copy.emptyValue;
  }
  if (field === 'billType') return billTypeText('outbound', String(value));
  if (field === 'measureMode')
    return value === 'piece_weight'
      ? copy.measurePieceWeight
      : value === 'package_tonne'
        ? copy.measurePackageTonne
        : String(value);
  if (field === 'batchId') return value ? copy.batchSelected : copy.batchUnselected;
  return String(value);
}

function classify(baseValue: unknown, draftValue: unknown, currentValue: unknown): PlanDraftDiffState | null {
  const draftChanged = !sameValue(draftValue, baseValue);
  const currentChanged = !sameValue(currentValue, baseValue);
  if (!draftChanged && !currentChanged) return null;
  if (draftChanged && !currentChanged) return 'draft-only';
  if (!draftChanged && currentChanged) return 'current-only';
  // 双方都改了：改成相同值不算差异；不同值才是需要显式选择的冲突。
  return sameValue(draftValue, currentValue) ? null : 'conflict';
}

/**
 * 三方比对。返回的 entries 不含双方相同的字段；行按 current.lineIds 对齐。
 * 草稿中已不存在于当前单据的行列入 removedLineIds（不得应用）。
 */
export function diffPlanDraft(base: PlanDraftSnapshot, draft: PlanDraftSnapshot, current: PlanDraftSnapshot): PlanDraftDiffResult {
  const entries: PlanDraftDiffEntry[] = [];
  for (const field of PLAN_DRAFT_HEADER_FIELDS) {
    const baseValue = base.header[field];
    const draftValue = draft.header[field];
    const currentValue = current.header[field];
    const state = classify(baseValue, draftValue, currentValue);
    if (!state) continue;
    const label = copy.headerLabels[field];
    entries.push({
      key: `header:${field}`,
      scope: 'header',
      field,
      label,
      value: draftValue,
      draft: draftValue,
      current: currentValue,
      draftText: displayValue(field, draftValue),
      currentText: displayValue(field, currentValue),
      state,
    });
  }
  const currentIds = new Set(current.lineIds);
  const removedLineIds = base.lineIds.filter((lineId) => !currentIds.has(lineId) && draft.lines[lineId] !== undefined);
  current.lineIds.forEach((lineId, index) => {
    const baseLine = base.lines[lineId];
    const draftLine = draft.lines[lineId];
    const currentLine = current.lines[lineId];
    if (!baseLine || !draftLine || !currentLine) return;
    for (const field of PLAN_DRAFT_LINE_FIELDS) {
      const state = classify(baseLine[field], draftLine[field], currentLine[field]);
      if (!state) continue;
      const label = copy.rowLabel(index + 1, copy.lineLabels[field]);
      entries.push({
        key: `line:${lineId}:${field}`,
        scope: 'line',
        lineId,
        field,
        label,
        value: draftLine[field],
        draft: draftLine[field],
        current: currentLine[field],
        draftText: displayValue(field, draftLine[field]),
        currentText: displayValue(field, currentLine[field]),
        state,
      });
    }
  });
  return { entries, removedLineIds };
}

/**
 * 以当前表单值为起点，仅把用户勾选且允许采用的草稿字段（draft-only / conflict）按 lineId 覆盖进去。
 * 未勾选字段、仅当前修改（current-only）、当前新增行、已删除行草稿一律保持当前值。
 */
export function mergePlanDraft(
  currentValues: Record<string, unknown>,
  base: PlanDraftSnapshot,
  draft: PlanDraftSnapshot,
  current: PlanDraftSnapshot,
  selectedKeys: string[],
): Record<string, unknown> {
  const merged = JSON.parse(JSON.stringify(currentValues)) as Record<string, unknown>;
  const diff = diffPlanDraft(base, draft, current);
  const allowed = new Map(
    diff.entries.filter((entry) => entry.state === 'draft-only' || entry.state === 'conflict').map((entry) => [entry.key, entry]),
  );
  const lines = Array.isArray(merged.lines) ? [...merged.lines] : [];
  const extras = Array.isArray(merged.lineExtras) ? [...merged.lineExtras] : [];
  let touchedLines = false;
  for (const key of selectedKeys) {
    const entry = allowed.get(key);
    if (!entry) continue;
    if (entry.scope === 'header') {
      const field = entry.field as PlanDraftHeaderField;
      merged[field] = draft.header[field];
      continue;
    }
    const lineId = entry.lineId;
    const index = lineId ? current.lineIds.indexOf(lineId) : -1;
    const line = lineId ? draft.lines[lineId] : undefined;
    if (index < 0 || !line) continue;
    const field = entry.field as PlanDraftLineField;
    if (field === 'plannedPackages' || field === 'plannedWeightTonnes') {
      lines[index] = { ...asRecord(lines[index]), [field]: line[field] };
    } else {
      extras[index] = { ...asRecord(extras[index]), [field]: line[field] };
    }
    touchedLines = true;
  }
  if (touchedLines) {
    merged.lines = lines;
    merged.lineExtras = extras;
  }
  return merged;
}
