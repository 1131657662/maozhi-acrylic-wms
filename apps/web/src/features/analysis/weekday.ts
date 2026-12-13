import type { Analysis } from '@wms/contracts';
import { dashboardLimits } from './dashboard-copy';

type HeatmapDay = NonNullable<Analysis['heatmap']['data']>['days'][number];

export interface WeekdayLoad {
  averages: (number | null)[];
  samples: number[];
  verified: number;
  total: number;
  overall: number | null;
  busiest: number | null;
  quietest: number | null;
  hasData: boolean;
}

function weekdayIndex(day: string): number {
  const value = new Date(`${day}T00:00:00Z`).getUTCDay();
  return (value + 6) % 7;
}

/** 近 N 周按星期平均吞吐量；不可核验日不参与均值，也不补 0。 */
export function weekdayLoad(days: HeatmapDay[], weeks: number = dashboardLimits.weekdayWeeks): WeekdayLoad {
  const recent = days.slice(-weeks * 7),
    sums = Array.from({ length: 7 }, () => ({ sum: 0, count: 0 }));
  for (const day of recent) {
    if (day.throughputGrams === null) continue;
    const bucket = sums[weekdayIndex(day.day)]!;
    bucket.sum += day.throughputGrams;
    bucket.count += 1;
  }
  const averages = sums.map((bucket) => (bucket.count ? bucket.sum / bucket.count : null)),
    samples = sums.map((bucket) => bucket.count),
    verified = recent.filter((day) => day.throughputGrams !== null).length,
    known = averages.filter((value): value is number => value !== null),
    overall =
      recent.length === weeks * 7 && verified === recent.length && known.length === 7
        ? known.reduce((sum, value) => sum + value, 0) / known.length
        : null;
  let busiest: number | null = null,
    quietest: number | null = null;
  averages.forEach((value, index) => {
    if (value === null) return;
    if (busiest === null || value > averages[busiest]!) busiest = index;
    if (quietest === null || value < averages[quietest]!) quietest = index;
  });
  return {
    averages,
    samples,
    verified,
    total: recent.length,
    overall,
    busiest,
    quietest,
    hasData: averages.some((value) => value !== null && value > 0),
  };
}
