import { AppError } from '../../shared/errors.ts';

export function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function assertValidDate(value: string, message = '日期不是有效的自然日'): void {
  if (!isValidDate(value)) throw new AppError('BILLING_DATE_INVALID', message, 422);
}
