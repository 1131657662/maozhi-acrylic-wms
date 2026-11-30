import { lazy, Suspense } from 'react';
import { componentSize } from '../../theme/design-tokens';
import { AfterPaint } from '../workbench/after-paint';
import { chartCopy } from '../reports/chart-copy';
import { ChartLoading } from '../../components/ui/chart-loading';
import { chartState, type AnalysisBlock } from './analysis-section';
import type { ChartOption } from '../../components/ui/chart-runtime';

const Chart = lazy(() => import('../../components/ui/Chart').then((module) => ({ default: module.Chart })));

export function AnalysisPlot({
  block,
  option,
  description,
  hasVisibleData,
  onPointClick,
  presentation,
}: {
  block: AnalysisBlock<unknown>;
  option: ChartOption | null;
  description: string;
  hasVisibleData: boolean;
  presentation?: { state: ReturnType<typeof chartState>; message: string };
  onPointClick?: (event: { name: string; seriesIndex?: number; dataIndex?: number }) => void;
}) {
  const state = presentation?.state ?? chartState(block, hasVisibleData),
    message = presentation?.message ?? (state === 'ready' ? '' : chartCopy[state]),
    height = state === 'ready' ? componentSize.reportChart : componentSize.compactEmpty;
  return (
    <AfterPaint>
      <Suspense fallback={<ChartLoading height={height} message={chartCopy.loading} />}>
        <Chart
          option={option}
          state={state}
          message={message}
          description={description}
          height={height}
          onPointClick={onPointClick}
        />
      </Suspense>
    </AfterPaint>
  );
}
