import type { Analysis } from '@wms/contracts';
import { dashboardCopy as copy, dashboardLimits } from './dashboard-copy';

export type AnalysisUnit = Analysis['monthly']['unit'];

export function unitText(unit: AnalysisUnit): string {
  return unit === '克' ? copy.tonnes : unit;
}

export function tonnesValue(grams: number | null): string {
  if (grams === null) return copy.unknown;
  const value = grams / dashboardLimits.gramsPerTonne;
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
}

export function signedTonnesValue(grams: number | null): string {
  if (grams === null) return copy.unknown;
  const text = tonnesValue(grams);
  return grams > 0 ? `+${text}` : text;
}

export function periodText(fromDay: string, toDay: string): string {
  return fromDay === toDay ? fromDay : `${fromDay}${copy.periodSeparator}${toDay}`;
}

export function asOfText(value: string): string {
  return new Date(value)
    .toLocaleString('zh-CN', {
      timeZone: 'Asia/Shanghai',
      hour12: false,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    .replaceAll('/', '-');
}

export function changeText(now: number | null, previous: number | null): string {
  if (now === null || previous === null) return copy.kpi.changeUnknown;
  if (previous === 0) return copy.kpi.zeroBase;
  const percent = ((now - previous) / Math.abs(previous)) * 100;
  return `${percent >= 0 ? '+' : ''}${percent.toFixed(1)}%`;
}

export function relativeWord(now: number, previous: number): '高于' | '低于' | '持平' {
  if (now > previous) return '高于';
  if (now < previous) return '低于';
  return '持平';
}
