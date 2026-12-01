import { shanghaiToday } from '@wms/contracts';

/** 截止库存的快捷截止日：今天、上月末、本月末（本月末未到达时不可用）。 */
export const AS_OF_PRESETS = ['today', 'lastMonthEnd', 'monthEnd'] as const;
export type AsOfPreset = (typeof AS_OF_PRESETS)[number];

const DAY_MS = 86_400_000;

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 上月末 = 本月 1 号的前一天。 */
export function lastMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}

/** 本月末 = 本月最后一天；月末未到来时它是未来日期，只作展示与禁用判断。 */
export function currentMonthEnd(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export function presetDate(preset: AsOfPreset, today = shanghaiToday()): string {
  if (preset === 'lastMonthEnd') return lastMonthEnd(today);
  if (preset === 'monthEnd') return currentMonthEnd(today);
  return today;
}

/** 截止日不得晚于上海今天：未来的快捷截止日不可点。 */
export function presetEnabled(preset: AsOfPreset, today = shanghaiToday()): boolean {
  return presetDate(preset, today) <= today;
}
