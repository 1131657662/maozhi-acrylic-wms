import type { GlobalToken } from 'antd';
import type { CustomSeriesOption, HeatmapSeriesOption } from 'echarts/charts';
import { chartTheme } from '../reports/chart-theme';
import { dashboardCopy as copy } from './dashboard-copy';
import type { HeatmapWindow } from './heatmap-window';

export const exactTonnes = (grams: number) =>
  (grams / 1_000_000).toLocaleString('zh-CN', { maximumFractionDigits: 6, useGrouping: false });
const stripes = (color: string) => ({ symbol: 'rect', dashArrayY: [1, 3], rotation: -Math.PI / 4, color });

function unknownSeries(view: HeatmapWindow, token: GlobalToken): CustomSeriesOption {
  const decal = stripes(token.colorTextSecondary);
  return {
    type: 'custom',
    name: copy.heatmapUnknown,
    coordinateSystem: 'calendar',
    itemStyle: { color: token.colorFillAlter, decal },
    dimensions: [{ name: 'day', type: 'time' }],
    encode: { time: 0 },
    data: view.days.filter((point) => point.grams === null).map(({ day }) => ({ name: day, value: [day] })),
    renderItem: (_params, api) => {
      const layout = api.layout?.([api.value(0)]);
      const shape = layout?.contentRect ?? layout?.rect;
      if (!shape) return;
      return { type: 'rect', shape, style: { fill: token.colorFillAlter, decal } };
    },
  };
}

export function heatmapSeries(view: HeatmapWindow, token: GlobalToken) {
  const shades = chartTheme(token).ages;
  const categories = [
    {
      name: copy.heatmapDecrease,
      color: token.colorText,
      decal: stripes(token.colorBgContainer),
      piece: { lt: 0 },
      matches: (grams: number) => grams < 0,
    },
    {
      name: copy.heatmapZero,
      color: token.colorFillSecondary,
      piece: { value: 0 },
      matches: (grams: number) => grams === 0,
    },
    ...view.bands.map(({ lower, upper }, index) => ({
      name: `(${exactTonnes(lower)}, ${exactTonnes(upper)}] ${copy.tonnes}`,
      color:
        shades[
          view.bands.length === 1
            ? shades.length - 1
            : Math.round((index * (shades.length - 1)) / (view.bands.length - 1))
        ]!,
      piece: { gt: lower, lte: upper },
      matches: (grams: number) => lower < grams && grams <= upper,
    })),
  ];
  const known = categories.flatMap((category) => {
    const data = view.days.flatMap(({ day, grams }) =>
      grams !== null && category.matches(grams) ? [{ name: day, value: [day, grams] }] : [],
    );
    if (!data.length) return [];
    const series: HeatmapSeriesOption = {
      type: 'heatmap',
      name: category.name,
      coordinateSystem: 'calendar',
      data,
      itemStyle: 'decal' in category ? { color: category.color, decal: category.decal } : { color: category.color },
    };
    return [{ series, piece: { ...category.piece, color: category.color } }];
  });
  return {
    series: [...known.map(({ series }) => series), ...(view.partial ? [unknownSeries(view, token)] : [])],
    visualMap: {
      type: 'piecewise' as const,
      show: false,
      dimension: 1,
      seriesIndex: known.map((_, index) => index),
      pieces: known.map(({ piece }) => piece),
    },
  };
}
