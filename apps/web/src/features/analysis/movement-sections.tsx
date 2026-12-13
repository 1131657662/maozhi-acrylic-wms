import { useMemo, useState } from 'react';
import { Button, Modal, Segmented, Table, theme } from 'antd';
import { Link } from '@umijs/max';
import type { Analysis } from '@wms/contracts';
import { AnalysisSection, blockMeta } from './analysis-section';
import { AnalysisPlot } from './analysis-plot';
import { dashboardCopy as copy } from './dashboard-copy';
import { analysisCopy as labels, chartLimits } from './analysis-copy';
import {
  monthlyRows,
  monthlyTotal,
  trendOption,
  trendText,
  trendUnit,
  type MonthRow,
  type TrendUnit,
} from './movement-chart-options';
import { chartCopy } from '../reports/chart-copy';
import { openReport } from '../reports/navigation';
import { analysisLink } from './drilldown';

export function TrendSection({ block }: { block: Analysis['monthly'] }) {
  const { token } = theme.useToken(),
    [unit, setUnit] = useState<TrendUnit>('grams'),
    [open, setOpen] = useState(false);
  const option = useMemo(() => (block.data ? trendOption(block.data, token, unit) : null), [block.data, unit, token]);
  const rows = block.data ? monthlyRows(block.data, unit) : [],
    label = trendUnit(unit);
  const hasValues = rows.some((row) => [row.inbound, row.outbound].some((n) => n !== null && n !== 0));
  const incoming = monthlyTotal(rows, 'inbound'),
    outgoing = monthlyTotal(rows, 'outbound');
  const incomplete = incoming === null || outgoing === null;
  const meta = blockMeta(block, label);
  return (
    <AnalysisSection
      title={copy.trend}
      block={block}
      meta={meta}
      extra={
        <Segmented
          aria-label={copy.trendUnit}
          size="small"
          value={unit}
          onChange={setUnit}
          options={[
            { value: 'grams', label: chartCopy.quantity },
            { value: 'packages', label: chartCopy.packages },
          ]}
        />
      }
    >
      {() => (
        <>
          <AnalysisPlot
            block={block}
            option={option}
            onPointClick={(event) => openReport(analysisLink('monthly', block, event.name))}
            description={labels.trendDescription(label)}
            height={chartLimits.height}
            hasVisibleData={hasValues}
            presentation={
              hasValues
                ? undefined
                : incomplete
                  ? { state: 'unverifiable', message: labels.trendUnknown }
                  : { state: 'empty', message: labels.trendEmpty }
            }
          />
          <div className="an-panel-row an-panel-total">
            <span>
              {copy.trendTotal}　{chartCopy.inbound} <strong>{trendText(incoming, unit)}</strong> {label}　
              {chartCopy.outbound} <strong>{trendText(outgoing, unit)}</strong> {label}
            </span>
            <Button type="link" size="small" onClick={() => setOpen(true)}>
              {labels.monthDetail}
            </Button>
          </div>
          <Modal
            open={open}
            onCancel={() => setOpen(false)}
            title={labels.monthModal}
            width={chartLimits.modalWidth}
            footer={null}
          >
            <p>{meta}</p>
            <Table<MonthRow>
              dataSource={rows}
              size="small"
              pagination={false}
              rowKey="month"
              scroll={{ x: 'max-content' }}
              columns={[
                { title: labels.month, dataIndex: 'month' },
                ...(['inbound', 'outbound', 'net'] as const).map((key) => ({
                  title: key === 'net' ? labels.net : chartCopy[key],
                  align: 'right' as const,
                  render: (_: unknown, row: MonthRow) => trendText(row[key], unit),
                })),
                { render: (_, row) => <Link to={analysisLink('monthly', block, row.month)}>{labels.link}</Link> },
              ]}
            />
          </Modal>
        </>
      )}
    </AnalysisSection>
  );
}
