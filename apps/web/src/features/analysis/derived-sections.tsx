import { useMemo } from 'react';
import { theme } from 'antd';
import type { Analysis } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { AnalysisPlot } from './analysis-plot';
import { CompactSection, AnalysisSection } from './analysis-section';
import { dashboardCopy as copy } from './dashboard-copy';
import { chartCopy } from '../reports/chart-copy';
import { SummaryValue } from './analysis-summaries';
import { chartTonnes } from '../reports/chart-options';
import { agingOption, turnoverOption } from './derived-chart-options';
import { openReport } from '../reports/navigation';
import { analysisLink, reportEntry } from './drilldown';

const agingBands = [
  'age0To30Grams',
  'age31To90Grams',
  'age91To180Grams',
  'age181To365Grams',
  'ageOver365Grams',
  'unagedGrams',
] as const;

const derivedHeight = 200;

export function AgingSection({ block }: { block: Analysis['aging'] }) {
  const { token } = theme.useToken(),
    option = useMemo(() => (block.data ? agingOption(block.data, token) : null), [block.data, token]),
    hasData = Boolean(
      block.data && [...block.data.buckets, block.data.unagedGrams].some((value) => value !== null && value > 0),
    ),
    values = (
      <>
        <SummaryValue label={copy.closing} value={chartTonnes(block.data?.closingGrams ?? null)} unit={copy.tonnes} />
        <SummaryValue label={copy.unaged} value={chartTonnes(block.data?.unagedGrams ?? null)} unit={copy.tonnes} />
      </>
    );
  if (block.verification !== 'verified')
    return (
      <CompactSection
        title={copy.aging}
        block={block}
        values={values}
        message={copy.agingCompact}
        href={reportEntry('aging', block)}
      />
    );
  return (
    <AnalysisSection title={copy.aging} block={block}>
      {() => (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[16], marginBottom: spacing[8] }}>
            {values}
          </div>
          <AnalysisPlot
            block={block}
            option={option}
            description={copy.chartDescription.aging}
            onPointClick={(event) => openReport(analysisLink('aging', block, agingBands[event.dataIndex ?? 0]!))}
            hasVisibleData={hasData}
            height={derivedHeight}
          />
        </>
      )}
    </AnalysisSection>
  );
}

export function TurnoverSection({ block }: { block: Analysis['turnover'] }) {
  const { token } = theme.useToken(),
    option = useMemo(() => (block.data ? turnoverOption(block.data, token) : null), [block.data, token]),
    latest = block.data?.at(-1),
    hasData = Boolean(block.data?.some((point) => point.turns !== null || point.turnoverDays !== null)),
    values = (
      <>
        <strong>{latest?.month ?? copy.unknown}</strong>
        <SummaryValue label={chartCopy.turnoverTurns} value={latest?.turns ?? copy.unknown} />
        <SummaryValue label={chartCopy.turnoverDays} value={latest?.turnoverDays ?? copy.unknown} />
      </>
    );
  if (block.verification !== 'verified' || !hasData)
    return (
      <CompactSection
        title={copy.turnover}
        block={block}
        values={values}
        message={copy.turnoverCompact}
        href={reportEntry('turnover', block)}
      />
    );
  return (
    <AnalysisSection title={copy.turnover} block={block}>
      {() => (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[16], marginBottom: spacing[8] }}>
            {values}
          </div>
          <AnalysisPlot
            block={block}
            option={option}
            description={copy.chartDescription.turnover}
            onPointClick={(event) => openReport(analysisLink('turnover', block, event.name))}
            hasVisibleData={hasData}
            height={derivedHeight}
          />
        </>
      )}
    </AnalysisSection>
  );
}
