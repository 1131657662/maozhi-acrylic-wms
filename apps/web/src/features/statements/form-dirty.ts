import type { Dayjs } from 'dayjs';

export interface StatementGenerateDraftValues {
  period?: Dayjs;
  batch?: boolean;
  ownerCode?: string;
}

export interface StatementGenerateBaseline {
  period: string;
  batch: boolean;
  ownerCode: string;
}

/** 生成月单弹窗的关闭脏检查：条件与打开时（或上次成功生成时）一致则视为无未保存输入。 */
export function generateFormDirty(values: StatementGenerateDraftValues, baseline: StatementGenerateBaseline): boolean {
  const period = values.period ? values.period.format('YYYY-MM') : null;
  return (
    period !== baseline.period ||
    Boolean(values.batch) !== baseline.batch ||
    (values.ownerCode ?? '') !== baseline.ownerCode
  );
}

/** 成功提交后以本次条件为新基线：结果仍展示在弹窗内时直接关闭，不再误报“未保存”。 */
export function generateBaseline(values: {
  period: Dayjs;
  batch?: boolean;
  ownerCode?: string;
}): StatementGenerateBaseline {
  return { period: values.period.format('YYYY-MM'), batch: Boolean(values.batch), ownerCode: values.ownerCode ?? '' };
}

/** 更正版弹窗只有原因输入：仅当已填写非空原因时关闭前确认。 */
export function correctionFormDirty(values: { reason?: string } | undefined): boolean {
  return Boolean(values?.reason?.trim());
}
