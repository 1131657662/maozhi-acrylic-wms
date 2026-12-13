import { analysisSearchQuery } from './initial-request';

export const ANALYSIS_PRESETS = ['currentMonth', 'previousMonth', 'currentYear', 'previousYear', 'custom'] as const;
export type AnalysisPreset = (typeof ANALYSIS_PRESETS)[number];

export function shanghaiToday(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
}

export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

export function defaultAnalysisRange(today = shanghaiToday()): [string, string] {
  return [monthStart(today), today];
}

export function resolveAnalysisRange(search: URLSearchParams, today = shanghaiToday()): [string, string] | null {
  // Date controls can still explain the selected period when a separate filter is invalid.
  // Never use this date-only projection to determine whether to request a snapshot.
  const dates = new URLSearchParams(search);
  dates.delete('owner');
  dates.delete('basis');
  const canonical = analysisSearchQuery(dates.toString(), today);
  if (!canonical) return null;
  const query = new URLSearchParams(canonical);
  return [query.get('fromDay')!, query.get('toDay')!];
}

export function rangeForPreset(preset: AnalysisPreset, today = shanghaiToday()): [string, string] | null {
  return resolveAnalysisRange(new URLSearchParams({ preset }), today);
}

export function isAnalysisPreset(value: string | null): value is AnalysisPreset {
  return ANALYSIS_PRESETS.some((preset) => preset === value);
}

export function rangePreset(fromDay: string, toDay: string, today = shanghaiToday()): AnalysisPreset {
  for (const preset of ANALYSIS_PRESETS.slice(0, -1)) {
    const range = rangeForPreset(preset, today);
    if (range?.[0] === fromDay && range[1] === toDay) return preset;
  }
  return 'custom';
}
