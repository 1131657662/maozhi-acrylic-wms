import {
  MASTER_OPTION_LEGACY_ACTION_MAX,
  type MasterOptionLegacyAction,
  type MasterOptionLegacyValue,
} from '@wms/contracts';
import { ApiError, errorMessage } from '../../../api/errors';

/**
 * 存量映射的纯状态（P23-02/12，可单测）：
 * - 默认动作恒为保留（不因 optionId 自动映射）；
 * - 计划只提交非保留动作（keep 不进入 actions，避免 1,000 上限被未改项占满）；
 * - 预览/应用以计划快照 + 计划指纹绑定，任何改选都使旧预览失效。
 */
export type LegacyRowAction =
  { action: 'keep' } | { action: 'map'; optionId?: string } | { action: 'create'; newName: string };

export type LegacyActionMap = Record<string, LegacyRowAction>;

export const LEGACY_PAGE_SIZE = 20;
export const DEFAULT_LEGACY_ACTION: LegacyRowAction = { action: 'keep' };

export function legacyRowKey(item: Pick<MasterOptionLegacyValue, 'type' | 'value'>): string {
  return `${item.type}\u0000${item.value}`;
}

export function legacyActionOf(
  actions: LegacyActionMap,
  item: Pick<MasterOptionLegacyValue, 'type' | 'value'>,
): LegacyRowAction {
  return actions[legacyRowKey(item)] ?? DEFAULT_LEGACY_ACTION;
}

/**
 * 只提交非保留动作：未选项（keep）不写入、不占动作数。若用户对某行选了“新建项并映射”但把名称清空，
 * 按历史值本身作为新名称（与服务端 newName ?? value 一致）。
 */
export function buildLegacyPlan(
  items: readonly MasterOptionLegacyValue[],
  actions: LegacyActionMap,
): MasterOptionLegacyAction[] {
  const plan: MasterOptionLegacyAction[] = [];
  for (const item of items) {
    const action = legacyActionOf(actions, item);
    if (action.action === 'keep') continue;
    if (action.action === 'map') {
      plan.push({
        type: item.type,
        value: item.value,
        action: 'map',
        ...(action.optionId ? { optionId: action.optionId } : {}),
      });
      continue;
    }
    const newName = action.newName.trim() || item.value;
    plan.push({ type: item.type, value: item.value, action: 'create', newName });
  }
  return plan;
}

export function legacyPlanKey(actions: readonly MasterOptionLegacyAction[]): string {
  return JSON.stringify(actions);
}

export function hasLegacyChanges(items: readonly MasterOptionLegacyValue[], actions: LegacyActionMap): boolean {
  return items.some((item) => legacyActionOf(actions, item).action !== 'keep');
}

export function legacyChangeCount(items: readonly MasterOptionLegacyValue[], actions: LegacyActionMap): number {
  return buildLegacyPlan(items, actions).length;
}

/** 存量值总项数超过动作上限：提前阻断（不自动分批）。 */
export function legacyLimitExceeded(totalItems: number): boolean {
  return totalItems > MASTER_OPTION_LEGACY_ACTION_MAX;
}

/** 把预览逐项结果映射为 `type\0value -> 原因`，供行内显示与问题行定位。 */
export function legacyIssuesFromPreview(
  preview: {
    items: readonly { type: string; value: string; valid: boolean; message?: string }[];
  } | null,
): Record<string, string> {
  const issues: Record<string, string> = {};
  if (!preview) return issues;
  for (const item of preview.items) {
    if (item.valid) continue;
    issues[`${item.type}\u0000${item.value}`] = item.message ?? '需要修正后才能应用';
  }
  return issues;
}

/** 首个问题行在完整 items 中的下标；没有则 -1（用于跨页跳转）。 */
export function firstLegacyIssueIndex(
  items: readonly MasterOptionLegacyValue[],
  issues: Record<string, string>,
): number {
  return items.findIndex((item) => Boolean(issues[legacyRowKey(item)]));
}

export type LegacyFailureKind = 'notReady' | 'conflict' | 'invalid' | 'tooLarge' | 'payload' | 'other';

export interface LegacyFailure {
  kind: LegacyFailureKind;
  message: string;
  items?: { type: string; value: string; message?: string }[];
}

/**
 * 区分 409（旧库未迁移 / 指纹冲突）、422（逐项无效 / 动作超限）、413（请求过大）与其他失败。
 * `ApiError` 不暴露响应 code，沿用仓库既有 `serverMessage` 判定模式。
 */
export function classifyLegacyFailure(error: unknown): LegacyFailure {
  if (!(error instanceof ApiError)) return { kind: 'other', message: errorMessage(error) };
  const server = error.serverMessage ?? '';
  if (error.status === 409) {
    if (/未应用|058|迁移/.test(server)) return { kind: 'notReady', message: server || error.message };
    return {
      kind: 'conflict',
      message: '影响范围已变化，请重新预览后再应用（本次未写入任何数据）。',
    };
  }
  if (error.status === 413) {
    return {
      kind: 'payload',
      message: '提交内容过大，请减少本次处理的项后重试；不会自动分批写入。',
    };
  }
  if (error.status === 422) {
    const data = error.data as
      | { items?: { type?: string; value?: string; message?: string }[]; limit?: number; totalItems?: number }
      | undefined;
    if (data && Array.isArray(data.items)) {
      return {
        kind: 'invalid',
        message: `有 ${data.items.length} 项需要修正后才能应用`,
        items: data.items.map((item) => ({
          type: String(item.type ?? ''),
          value: String(item.value ?? ''),
          message: item.message,
        })),
      };
    }
    if (data && typeof data.limit === 'number') {
      return {
        kind: 'tooLarge',
        message: `一次最多处理 ${data.limit} 项（本次 ${data.totalItems ?? '超过上限'} 项）；请减少本次处理项，不会自动分批写入。`,
      };
    }
    return { kind: 'invalid', message: server || error.message };
  }
  return { kind: 'other', message: error.message || errorMessage(error) };
}
