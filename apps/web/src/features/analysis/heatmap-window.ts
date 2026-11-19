import type { Analysis } from '@wms/contracts';
import { dashboardCopy as copy } from './dashboard-copy';

type HeatmapBlock = Analysis['heatmap'];
type Day = NonNullable<HeatmapBlock['data']>['days'][number];
const percentiles = [20, 40, 60, 80] as const;

function signedDay(day: Day) {
  const { inboundGrams, outboundGrams, value } = day;
  const grams = inboundGrams === null || outboundGrams === null ? null : value;
  return { ...day, grams };
}

function positiveBands(values: number[]) {
  const ordered = values.filter((value) => value > 0).sort((left, right) => left - right);
  const maximum = ordered.at(-1);
  if (maximum === undefined) return { single: false, mergeNote: null, bands: [] };
  const single = new Set(ordered).size < 5;
  const cuts = single
    ? []
    : percentiles.map((percent) => ordered[Math.ceil((ordered.length * percent) / 100) - 1]!);
  const bounds = [...new Set([0, ...cuts, maximum])];
  const bands = bounds.slice(1).map((upper, index) => ({ lower: bounds[index]!, upper }));
  return {
    single,
    mergeNote: single ? copy.heatmapSingle : bands.length < 5 ? copy.heatmapMerged(bands.length) : null,
    bands,
  };
}

export function heatmapWindow(block: HeatmapBlock) {
  const days = (block.data?.days ?? []).map(signedDay);
  const values = days.flatMap(({ grams }) => (grams === null ? [] : [grams]));
  const state =
    block.verification === 'failed'
      ? 'error'
      : !values.length
        ? 'unverifiable'
        : values.some((value) => value !== 0)
          ? 'ready'
          : 'empty';
  return {
    days,
    state,
    partial: values.length < days.length,
    unknownReason: block.reason ?? copy.heatmapMissingDay,
    ...positiveBands(values),
  } as const;
}

export type HeatmapWindow = ReturnType<typeof heatmapWindow>;
