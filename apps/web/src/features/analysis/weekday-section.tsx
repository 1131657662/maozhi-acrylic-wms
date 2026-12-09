import { useMemo, useState } from 'react';
import { Button, theme, Typography } from 'antd';
import { DownOutlined, UpOutlined } from '@ant-design/icons';
import type { Analysis } from '@wms/contracts';
import { AnalysisPlot } from './analysis-plot';
import { AnalysisSection } from './analysis-section';
import { MovementSummary } from './analysis-summaries';
import { dashboardCopy as copy } from './dashboard-copy';
import { tonnesValue } from './dashboard-format';
import { weekdayLoad } from './weekday';
import { heatmapWindow } from './heatmap-window';
import { heatmapOption, weekdayOption } from './derived-chart-options';
import { openReport } from '../reports/navigation';
import { analysisLink } from './drilldown';

const weekdayHeight = 190,
  heatmapHeight = 260;

function weekdaySummary(load: ReturnType<typeof weekdayLoad>) {
  const text: string[] = [];
  if (load.overall !== null && load.overall > 0 && load.busiest !== null && load.averages[load.busiest] !== null)
    text.push(
      `${copy.weekdayBusiest} ${copy.weekdayLabels[load.busiest]} ${tonnesValue(load.averages[load.busiest] ?? null)} ${copy.tonnes}`,
    );
  if (load.overall !== null && load.overall > 0 && load.quietest !== null && load.averages[load.quietest] !== null)
    text.push(
      `${copy.weekdayQuietest} ${copy.weekdayLabels[load.quietest]} ${tonnesValue(load.averages[load.quietest] ?? null)} ${copy.tonnes}`,
    );
  if (load.overall !== null) text.push(`${copy.weekdayAverage} ${tonnesValue(load.overall)} ${copy.tonnes}`);
  text.push(copy.weekdayVerified(load.verified, load.total));
  return text;
}

export function WeekdaySection({ block }: { block: Analysis['heatmap'] }) {
  const { token } = theme.useToken(),
    [open, setOpen] = useState(false),
    view = useMemo(() => heatmapWindow(block), [block]),
    heatmap = useMemo(() => heatmapOption(view, token), [view, token]),
    load = useMemo(() => weekdayLoad(block.data?.days ?? []), [block.data]),
    option = useMemo(() => weekdayOption(load, token), [load, token]),
    message =
      view.state === 'empty' ? (view.partial ? copy.heatmapPartial : copy.heatmapEmpty) : (block.reason ?? undefined),
    presentation =
      load.verified === 0
        ? { state: 'unverifiable' as const, message: copy.weekdayUnavailable }
        : view.state === 'unverifiable'
          ? { state: 'unverifiable' as const, message: block.reason ?? copy.heatmapUnavailable }
          : undefined;
  return (
    <AnalysisSection
      title={copy.weekday}
      block={block}
      scope={copy.scope.estimated}
      extra={
        <Button
          type="link"
          size="small"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          icon={open ? <UpOutlined /> : <DownOutlined />}
        >
          {open ? copy.weekdayClose : copy.weekdayOpen}
        </Button>
      }
    >
      {() => (
        <div className="an-weekday">
          <AnalysisPlot
            block={block}
            option={option}
            description={copy.chartDescription.weekday}
            hasVisibleData={load.hasData}
            height={weekdayHeight}
            presentation={presentation}
          />
          <div className="an-weekday-summary">
            {weekdaySummary(load).map((item) => (
              <Typography.Text type="secondary" key={item}>
                {item}
              </Typography.Text>
            ))}
            <Typography.Text type="secondary">{copy.weekdayThreshold}</Typography.Text>
          </div>
          {open && (
            <div className="an-heatmap" data-testid="analysis-heatmap">
              <MovementSummary points={block.data?.days ?? []} label={copy.scope.estimated} />
              <AnalysisPlot
                block={block}
                option={heatmap}
                description={copy.chartDescription.heatmap}
                onPointClick={({ name }) => {
                  if (name) openReport(analysisLink('day', block, name));
                }}
                hasVisibleData={view.state === 'ready'}
                height={heatmapHeight}
                presentation={
                  view.state === 'unverifiable'
                    ? { state: 'unverifiable', message: block.reason ?? copy.heatmapUnavailable }
                    : undefined
                }
              />
              {view.state === 'empty' && <Typography.Text type="secondary">{message}</Typography.Text>}
            </div>
          )}
        </div>
      )}
    </AnalysisSection>
  );
}
