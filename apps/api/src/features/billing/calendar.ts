import { BILLING_FIRST_MONTH, BILLING_OPENING_DATE, billingMonthSchema } from '@wms/contracts';
import { AppError } from '../../shared/errors.ts';

export function monthIndex(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return y! * 12 + (m! - 1);
}
export function monthFromIndex(index: number): string {
  const y = Math.floor(index / 12);
  return `${String(y).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
}
export function monthRange(fromMonth: string, toMonth: string): string[] {
  const from = monthIndex(fromMonth);
  const to = monthIndex(toMonth);
  const months: string[] = [];
  for (let index = from; index <= to; index += 1) months.push(monthFromIndex(index));
  return months;
}
export function monthStart(month: string): string {
  return `${month}-01`;
}
export function monthLastDate(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const day = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, '0')}`;
}
export function datesOfMonth(month: string): string[] {
  const [y, m] = month.split('-').map(Number);
  const days = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}
export function nextDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
export function previousDate(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
export function monthOf(date: string): string {
  return date.slice(0, 7);
}
export function assertMonth(value: string): string {
  try {
    return billingMonthSchema.parse(value);
  } catch {
    throw new AppError('BILLING_MONTH_INVALID', '月份格式不正确，请使用 YYYY-MM', 422);
  }
}
export function assertOpeningMonth(month: string): void {
  if (month < BILLING_FIRST_MONTH) throw new AppError('BILLING_BEFORE_OPENING', '早于首个计费月 2027-01 的月份不能正式计费', 422);
}
export function assertCompleteMonths(fromMonth: string, toMonth: string, todayMonth: string): void {
  assertMonth(fromMonth);
  assertMonth(toMonth);
  if (toMonth < fromMonth) throw new AppError('BILLING_RANGE_INVALID', '结束月份不能早于开始月份', 422);
  assertOpeningMonth(fromMonth);
  if (toMonth >= todayMonth) throw new AppError('BILLING_MONTH_NOT_ENDED', '尚未结束的完整自然月不能正式出账', 422);
}
export function assertOpeningDate(date: string): void {
  if (date < BILLING_OPENING_DATE || !date.endsWith('-01'))
    throw new AppError('BILLING_BASELINE_DATE_INVALID', '开账基线生效日必须为不早于 2027-01-01 的自然月首日', 422);
}
