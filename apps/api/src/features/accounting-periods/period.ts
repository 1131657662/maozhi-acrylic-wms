import { accountingPeriodSchema, accountingPeriodText, periodOf, shanghaiToday } from '@wms/contracts';
import { AppError } from '../../shared/errors.ts';

/** 路径里的月份参数：非法格式/年份给明确中文 422，而不是通用校验信封。 */
export function parseAccountingPeriod(value: unknown): string {
  const parsed = accountingPeriodSchema.safeParse(value);
  if (!parsed.success) throw new AppError('ACCOUNTING_PERIOD_INVALID', accountingPeriodText.invalid, 422);
  return parsed.data;
}

/** 不允许关账上海当前月之后的月份；已过去的月份（含当前月）只要无待确认单据即可关。 */
export function assertCloseable(period: string): void {
  if (period > periodOf(shanghaiToday())) throw new AppError('ACCOUNTING_PERIOD_FUTURE', accountingPeriodText.future, 422);
}
