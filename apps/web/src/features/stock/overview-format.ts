import { listTime, tonnes } from '@wms/contracts';
import { overviewCopy } from './overview-copy';

/** 概览只做显示换算；数量与合计全部取服务端同一响应。 */
export function overviewTonnes(grams: number): string {
  return tonnes(grams);
}

export function overviewPercent(part: number, whole: number): string {
  if (!whole) return '—';
  return `${((part / whole) * 100).toFixed(1)}%`;
}

/** 构成占比由服务端给千分比，页面只做显示换算，不重算占比。 */
export function overviewPermille(sharePermille: number): string {
  return `${(sharePermille / 10).toFixed(1)}%`;
}

export function overviewTime(iso: string): string {
  return listTime(iso).slice(0, 16);
}

export function overviewClock(iso: string): string {
  return listTime(iso).slice(11, 16);
}

export function isNegative(quantity: { packages: number; weightGrams: number }): boolean {
  return quantity.packages < 0 || quantity.weightGrams < 0;
}

export function signedPackages(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/** 差额可能是负值：服务端返回 signed 数量，页面只加符号与单位。 */
export function signedTonnes(grams: number): string {
  return `${grams > 0 ? '+' : ''}${tonnes(grams)}`;
}

export function reconciliationBasis(basis: 'close_snapshot' | 'recalc', closeVersion: number | null): string {
  if (basis === 'close_snapshot')
    return closeVersion ? overviewCopy.reconciliationClose(closeVersion) : overviewCopy.reconciliationRecalc;
  return overviewCopy.reconciliationRecalc;
}
