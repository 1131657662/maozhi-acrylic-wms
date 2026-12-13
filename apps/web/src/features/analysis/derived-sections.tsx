import { useMemo, useState } from 'react';
import { Button, Modal, Table, theme } from 'antd';
import { Link } from '@umijs/max';
import type { Analysis } from '@wms/contracts';
import { AnalysisPlot } from './analysis-plot';
import { AnalysisSection, blockMeta } from './analysis-section';
import { dashboardCopy as copy } from './dashboard-copy';
import { analysisCopy as labels, chartLimits } from './analysis-copy';
import { chartCopy } from '../reports/chart-copy';
import { tonnesValue as chartTonnes } from './dashboard-format';
import { agingOption, turnoverOption } from './derived-chart-options';
import { openReport } from '../reports/navigation';
import { analysisLink, reportEntry } from './drilldown';
import { stockEvidence } from './dashboard-evidence';

const agingBands = [
  'age0To30Grams',
  'age31To90Grams',
  'age91To180Grams',
  'age181To365Grams',
  'ageOver365Grams',
  'unagedGrams',
] as const;

export function AgingSection({ block }: { block: Analysis['aging'] }) {
  const { token } = theme.useToken(),
    [open, setOpen] = useState(false);
  const { closing, unaged, over90 } = stockEvidence(block);
  const option = useMemo(
    () =>
      block.data && block.verification === 'verified' && block.data.buckets.some((value) => value !== null && value > 0)
        ? agingOption(block.data, token)
        : null,
    [block, token],
  );
  const report = reportEntry('aging', block);
  return (
    <AnalysisSection
      title={copy.aging}
      block={block}
      compact={!option}
      extra={
        option && (
          <Button type="link" size="small" onClick={() => setOpen(true)}>
            {labels.agingCheck}
          </Button>
        )
      }
    >
      {(data) => {
        const rows = [...data.buckets, data.unagedGrams].map((value, index) => ({
          value,
          label: chartCopy.buckets[index] ?? copy.unaged,
          band: agingBands[index]!,
        }));
        return (
          <>
            <div className="an-panel-row an-panel-total">
              <span>
                {copy.closing} <strong>{chartTonnes(closing)}</strong> {copy.tonnes}　{copy.unaged}{' '}
                <strong>{chartTonnes(unaged)}</strong> {copy.tonnes}　{chartCopy.over90} {over90 ?? copy.unknown}
              </span>
              <Link to={report}>{labels.agingReport}</Link>
            </div>
            {option && (
              <AnalysisPlot
                block={block}
                option={option}
                description={copy.chartDescription.aging}
                hasVisibleData
                height={chartLimits.height}
                onPointClick={(event) => {
                  const row = rows[event.dataIndex ?? -1];
                  if (row) openReport(analysisLink('aging', block, row.band));
                }}
              />
            )}
            <Modal open={open} title={labels.agingTitle} onCancel={() => setOpen(false)} footer={null}>
              <p>{blockMeta(block, copy.tonnes)}</p>
              <Table
                size="small"
                dataSource={rows}
                pagination={false}
                rowKey="band"
                columns={[
                  { title: labels.band, dataIndex: 'label' },
                  { title: copy.tonnes, align: 'right', render: (_, row) => chartTonnes(row.value) },
                  { render: (_, row) => <Link to={analysisLink('aging', block, row.band)}>{copy.viewReport}</Link> },
                ]}
              />
            </Modal>
          </>
        );
      }}
    </AnalysisSection>
  );
}

export function TurnoverSection({ block }: { block: Analysis['turnover'] }) {
  const { token } = theme.useToken(),
    [open, setOpen] = useState(false),
    latest = block.data?.at(-1);
  const option = useMemo(
    () =>
      block.verification === 'verified' &&
      block.data?.some((point) => point.turns !== null || point.turnoverDays !== null)
        ? turnoverOption(block.data, token)
        : null,
    [block, token],
  );
  return (
    <AnalysisSection
      title={copy.turnover}
      block={block}
      compact={!option}
      meta={[chartCopy.recent6, blockMeta(block)].join(copy.basisJoin)}
      extra={
        option && (
          <Button type="link" size="small" onClick={() => setOpen(true)}>
            {labels.turnoverCheck}
          </Button>
        )
      }
    >
      {(rows) => (
        <>
          <div className="an-panel-row an-panel-total">
            <span>
              {latest?.month}　{chartCopy.turnoverTurns} {latest?.turns ?? copy.unknown}　{chartCopy.turnoverDays}{' '}
              {latest?.turnoverDays ?? copy.unknown}
            </span>
            <Link to={reportEntry('turnover', block)}>{labels.turnoverReport}</Link>
          </div>
          {option && (
            <AnalysisPlot
              block={block}
              option={option}
              description={copy.chartDescription.turnover}
              hasVisibleData
              height={chartLimits.height}
              onPointClick={(event) => openReport(analysisLink('turnover', block, event.name))}
            />
          )}
          <Modal open={open} title={labels.turnoverTitle} onCancel={() => setOpen(false)} footer={null}>
            <p>{blockMeta(block)}</p>
            <Table
              size="small"
              dataSource={rows}
              pagination={false}
              rowKey="month"
              scroll={{ x: 'max-content' }}
              columns={[
                { title: labels.month, dataIndex: 'month' },
                { title: chartCopy.turnoverTurns, align: 'right', render: (_, row) => row.turns ?? copy.unknown },
                { title: chartCopy.turnoverDays, align: 'right', render: (_, row) => row.turnoverDays ?? copy.unknown },
                { render: (_, row) => <Link to={analysisLink('turnover', block, row.month)}>{copy.viewReport}</Link> },
              ]}
            />
          </Modal>
        </>
      )}
    </AnalysisSection>
  );
}
