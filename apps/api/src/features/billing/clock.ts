import { shanghaiToday } from '@wms/contracts';

let testNow: (() => Date) | null = null;

/** 测试可注入时钟；生产请求不能覆盖。出账仍只认服务端时钟。 */
export function setBillingClockForTests(now: (() => Date) | null): void {
  testNow = now;
}

export function billingNow(): Date {
  return testNow ? new Date(testNow().getTime()) : new Date();
}

export function billingToday(): string {
  return shanghaiToday(billingNow());
}

export function billingCurrentMonth(): string {
  return billingToday().slice(0, 7);
}

export function utcNowSql(): string {
  return billingNow().toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '.000');
}
