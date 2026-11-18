import { init, use, type ComposeOption } from 'echarts/core';
import {
  LineChart,
  BarChart,
  HeatmapChart,
  CustomChart,
  type CustomSeriesOption,
  type LineSeriesOption,
  type BarSeriesOption,
  type HeatmapSeriesOption,
} from 'echarts/charts';
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CalendarComponent,
  VisualMapComponent,
  TitleComponent,
  type TitleComponentOption,
  type GridComponentOption,
  type TooltipComponentOption,
  type LegendComponentOption,
  type CalendarComponentOption,
  type VisualMapComponentOption,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

use([
  LineChart,
  BarChart,
  HeatmapChart,
  CustomChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  CalendarComponent,
  VisualMapComponent,
  TitleComponent,
  CanvasRenderer,
]);
export { init };
export type ChartOption = ComposeOption<
  | LineSeriesOption
  | BarSeriesOption
  | HeatmapSeriesOption
  | CustomSeriesOption
  | TitleComponentOption
  | GridComponentOption
  | TooltipComponentOption
  | LegendComponentOption
  | CalendarComponentOption
  | VisualMapComponentOption
>;
