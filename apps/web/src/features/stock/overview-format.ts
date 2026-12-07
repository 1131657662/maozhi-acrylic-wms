import { listTime, tonnes } from '@wms/contracts';

/** 概览只做显示换算；数量与合计全部取服务端同一响应。 */
export function overviewTonnes(grams: number): string {
  return tonnes(grams);
}

export function overviewPercent(part: number, whole: number): string {
  if (!whole) return '—';
  return `${((part / whole) * 100).toFixed(1)}%`;
}

export function overviewTime(iso: string): string {
  return listTime(iso).slice(0, 16);
}

export function isNegative(quantity: { packages: number; weightGrams: number }): boolean {
  return quantity.packages < 0 || quantity.weightGrams < 0;
}

export function signedPackages(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}
