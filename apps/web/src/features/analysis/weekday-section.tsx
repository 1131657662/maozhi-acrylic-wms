import { useMemo, useRef, useState } from 'react';
import { Button, Modal, theme } from 'antd';
import { Link } from '@umijs/max';
import type { Analysis } from '@wms/contracts';
import { AnalysisPlot } from './analysis-plot';
import { AnalysisSection, blockMeta } from './analysis-section';
import { dashboardCopy as copy, dashboardLimits } from './dashboard-copy';
import { analysisCopy as labels, chartLimits } from './analysis-copy';
import { weekdayLoad } from './weekday';
import { heatmapWindow } from './heatmap-window';
import { heatmapOption, heatBounds, weekdayOption } from './derived-chart-options';
import { analysisLink } from './drilldown';
import { tonnesValue as chartTonnes } from './dashboard-format';
import { chartCopy } from '../reports/chart-copy';

const steps: Record<string, number> = {
  ArrowUp: -1,
  ArrowDown: 1,
  ArrowLeft: -chartLimits.daysPerWeek,
  ArrowRight: chartLimits.daysPerWeek,
};

function HeatmapDialog({ block, open, onClose }: { block: Analysis['heatmap']; open: boolean; onClose: () => void }) {
  const { token } = theme.useToken(),
    view = useMemo(() => heatmapWindow(block), [block]),
    option = useMemo(() => heatmapOption(view, token), [view, token]);
  const days = view.days,
    refs = useRef<Array<HTMLButtonElement | null>>([]);
  const [selected, setSelected] = useState(() =>
    days.reduce((best, day, i) => ((day.throughputGrams ?? -1) > (days[best]?.throughputGrams ?? -1) ? i : best), 0),
  );
  const selectedDay = days[selected],
    first = days[0];
  const offset = first ? (new Date(first.day).getUTCDay() + 6) % 7 : 0;
  const columns = Math.ceil((days.length + offset) / 7);
  const description =
    view.state === 'empty'
      ? view.partial
        ? copy.heatmapPartial
        : copy.heatmapEmpty
      : (block.reason ?? copy.heatmapUnavailable);
  return (
    <Modal
      open={open}
      destroyOnHidden
      title={labels.heatmapModal}
      onCancel={onClose}
      footer={null}
      width={chartLimits.modalWidth}
    >
      <div data-testid="analysis-heatmap">
        <p>{blockMeta(block, copy.heatmapIntensity)}</p>
        <div className="an-calendar-wrap">
          <div className={option ? 'an-calendar' : 'an-calendar-empty'}>
            <AnalysisPlot
              block={block}
              option={option}
              description={copy.chartDescription.heatmap}
              hasVisibleData={!!option}
              height={chartLimits.heatHeight}
              presentation={
                !option ? { state: view.state === 'empty' ? 'empty' : 'unverifiable', message: description } : undefined
              }
            />
            {option && (
              <div
                className="an-calendar-controls"
                style={{ ...heatBounds, gridTemplateColumns: `repeat(${columns},minmax(0,1fr))` }}
                aria-label={labels.heatmapModal}
                role="group"
              >
                {days.map((day, index) => (
                  <button
                    key={day.day}
                    ref={(element) => {
                      refs.current[index] = element;
                    }}
                    type="button"
                    aria-current={selected === index ? 'date' : 'false'}
                    aria-label={`${day.day} ${copy.heatmapThroughput} ${chartTonnes(day.throughputGrams)} ${copy.tonnes}`}
                    tabIndex={selected === index ? 0 : -1}
                    style={{ gridRow: ((index + offset) % 7) + 1, gridColumn: Math.floor((index + offset) / 7) + 1 }}
                    onFocus={() => setSelected(index)}
                    onMouseEnter={() => setSelected(index)}
                    onClick={() => setSelected(index)}
                    onKeyDown={(event) => {
                      const change = steps[event.key];
                      if (change === undefined) return;
                      event.preventDefault();
                      refs.current[Math.max(0, Math.min(days.length - 1, index + change))]?.focus();
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
        {option && selectedDay && (
          <>
            <div className="an-inspection" aria-live="polite">
              <strong>{selectedDay.day}</strong>
              <span>
                {copy.heatmapThroughput} {chartTonnes(selectedDay.throughputGrams)} {copy.tonnes}
              </span>
              <span>
                {chartCopy.inbound} {chartTonnes(selectedDay.inboundGrams)} {copy.tonnes}
              </span>
              <span>
                {chartCopy.outbound} {chartTonnes(selectedDay.outboundGrams)} {copy.tonnes}
              </span>
              <span>
                {labels.net} {chartTonnes(selectedDay.netGrams)} {copy.tonnes}
              </span>
              {selectedDay.throughputGrams === null && <span>{view.unknownReason}</span>}
            </div>
            <p className="an-panel-meta">{labels.keyboardHelp}</p>
            <Link to={analysisLink('day', block, selectedDay.day)}>{labels.heatmapLink}</Link>
          </>
        )}
      </div>
    </Modal>
  );
}

export function WeekdaySection({ block }: { block: Analysis['heatmap'] }) {
  const { token } = theme.useToken(),
    [open, setOpen] = useState(false),
    load = useMemo(() => weekdayLoad(block.data?.days ?? []), [block.data]),
    option = useMemo(() => weekdayOption(load, token), [load, token]);
  const total = dashboardLimits.weekdayWeeks * chartLimits.daysPerWeek;
  const meta = [
    labels.weekdayMeta,
    copy.weekdayVerified(load.verified, total),
    block.basis === 'posted' ? copy.basisPosted : copy.basisRestated,
  ].join(copy.basisJoin);
  const samples = load.averages.map((value, i) =>
    [copy.weekdayLabels[i], chartTonnes(value), copy.tonnes, labels.sampleCount(load.samples[i]!)].join(' '),
  );
  return (
    <AnalysisSection
      title={labels.weekdayTitle}
      block={block}
      meta={meta}
      extra={
        <Button type="link" size="small" onClick={() => setOpen(true)}>
          {labels.heatmapOpen}
        </Button>
      }
    >
      {() => (
        <>
          <AnalysisPlot
            block={block}
            option={option}
            description={[labels.weekdayMeta, ...samples].join(copy.basisJoin)}
            hasVisibleData={load.hasData}
            height={chartLimits.height}
            presentation={
              load.verified === 0
                ? { state: 'unverifiable', message: copy.weekdayUnavailable }
                : !load.hasData
                  ? { state: 'empty', message: copy.weekdayEmpty }
                  : undefined
            }
          />
          {load.hasData && (
            <div className="an-panel-row an-panel-total">
              {load.busiest !== null && (
                <span>
                  {copy.weekdayBusiest} <strong>{copy.weekdayLabels[load.busiest]}</strong>
                </span>
              )}
              {load.overall !== null && (
                <span>
                  {copy.weekdayAverage} <strong>{chartTonnes(load.overall)}</strong> {copy.tonnes}
                </span>
              )}
              {load.quietest !== null && (
                <span>
                  {copy.weekdayQuietest} <strong>{copy.weekdayLabels[load.quietest]}</strong>
                </span>
              )}
            </div>
          )}
          <HeatmapDialog block={block} open={open} onClose={() => setOpen(false)} />
        </>
      )}
    </AnalysisSection>
  );
}
