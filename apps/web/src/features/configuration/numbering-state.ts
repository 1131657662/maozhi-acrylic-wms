import type { DocumentKind, NumberingRule } from '@wms/contracts';
import { friendlyError, presentationFor } from '../../api/errors';

/** 单据编号规则纯函数（P23-17，可单测）。 */

export const NUMBERING_KIND_ORDER: readonly DocumentKind[] = ['inbound', 'outbound', 'correction'];

export function sortNumberingRules(rules: readonly NumberingRule[]): NumberingRule[] {
  return [...rules].sort(
    (left, right) => NUMBERING_KIND_ORDER.indexOf(left.kind) - NUMBERING_KIND_ORDER.indexOf(right.kind),
  );
}

/** 业务日期 `YYYYMMDD` → `2026 年 12 月 17 日`；非法格式原样返回（不猜日期）。 */
export function formatBusinessDate(dateKey: string | null | undefined): string {
  if (!dateKey || !/^\d{8}$/.test(dateKey)) return dateKey ?? '';
  return `${dateKey.slice(0, 4)} 年 ${Number(dateKey.slice(4, 6))} 月 ${Number(dateKey.slice(6, 8))} 日`;
}

/**
 * 三类规则共用说明（仅当三类齐备且日期/位宽/时区完全一致时合并展示）。
 * 返回 null 表示规则不一致或不足三类，应退回逐行展示。
 */
export function sharedNumberingRules(rules: readonly NumberingRule[]): {
  dateKey: string;
  width: number;
  timeZone: string;
} | null {
  if (rules.length !== 3) return null;
  const [first] = rules;
  if (!first) return null;
  const same = rules.every(
    (rule) => rule.dateKey === first.dateKey && rule.width === first.width && rule.timeZone === first.timeZone,
  );
  return same ? { dateKey: first.dateKey, width: first.width, timeZone: first.timeZone } : null;
}

export type NumberingPreviewState = 'unreserved' | 'unavailable';

/** 预览非空 = 未占用；预览为空（previewError）= 不可预览；不把预览当承诺号码。 */
export function numberingPreviewState(rule: Pick<NumberingRule, 'preview'>): NumberingPreviewState {
  return rule.preview ? 'unreserved' : 'unavailable';
}

/** 取响应中的业务日期；三类不一致时返回 null（由页面退回逐行展示，不拼造日期）。 */
export function numberingDateKey(rules: readonly NumberingRule[]): string | null {
  if (!rules.length) return null;
  const first = rules[0]!.dateKey;
  return rules.every((rule) => rule.dateKey === first) ? first : null;
}

/**
 * R1/F25·F26：只有稳定业务码明确表示“无权限”时才展示无权限结果页，
 * 不再按 HTTP 403 或服务端原文猜测；标题与原因来自全站统一呈现。
 */
export const NUMBERING_FORBIDDEN_CODES = [
  'FORBIDDEN',
  'ROLE_NOT_ALLOWED',
  'ACCOUNT_DISABLED',
  'ORIGIN_NOT_ALLOWED',
  'CLIENT_NOT_ALLOWED',
  'PRINT_JOB_FORBIDDEN',
] as const;

export function numberingForbiddenView(error: unknown): { title: string; reason: string } | null {
  if (error == null) return null;
  const info = friendlyError(error);
  if (!(NUMBERING_FORBIDDEN_CODES as readonly string[]).includes(info.code)) return null;
  const view = presentationFor(info);
  return { title: view.title, reason: view.reason };
}
