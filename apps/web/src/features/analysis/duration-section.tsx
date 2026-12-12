import { useState } from 'react';
import { Button, Modal, Table } from 'antd';
import type { Analysis } from '@wms/contracts';
import { AnalysisSection, blockMeta } from './analysis-section';
import { dashboardCopy as copy } from './dashboard-copy';
import { analysisCopy as labels } from './analysis-copy';
import { asOfText } from './dashboard-format';
import { durationText } from './duration-text';

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="an-duration-item">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export function DurationSection({ block, asOf }: { block: Analysis['duration']; asOf: string }) {
  const [open, setOpen] = useState(false);
  return (
    <AnalysisSection title={copy.duration} block={block} inline>
      {(data) => {
        const pending = data.longestPending,
          rows = data.exclusions.filter((row) => row.count > 0 || row.undatedCount > 0);
        return (
          <>
            <div className="an-duration-grid">
              <Metric
                label={copy.averageInbound}
                value={data.inboundCompleted ? durationText(data.inboundAverageHours) : labels.noSamples}
              />
              <Metric label={copy.inboundCompleted} value={copy.exclusionsCount(data.inboundCompleted)} />
              <Metric
                label={copy.averageOutbound}
                value={data.outboundCompleted ? durationText(data.outboundAverageHours) : labels.noSamples}
              />
              <Metric label={copy.outboundCompleted} value={copy.exclusionsCount(data.outboundCompleted)} />
            </div>
            <div className="an-panel-row an-panel-total">
              <span>
                {labels.current}
                {copy.longestPending}　
                {pending
                  ? [
                      pending.kind === 'inbound' ? copy.pendingInbound : copy.pendingOutbound,
                      pending.number,
                      durationText(pending.elapsedHours),
                    ].join(copy.basisJoin)
                  : copy.noPending}
                　{labels.snapshot} {asOfText(asOf)}
              </span>
              <Button type="link" size="small" onClick={() => setOpen(true)}>
                {copy.exclusions}
              </Button>
            </div>
            <Modal title={labels.durationModal} open={open} onCancel={() => setOpen(false)} footer={null}>
              <p>{blockMeta(block)}</p>
              {rows.length ? (
                <Table
                  dataSource={data.exclusions}
                  rowKey={(row) => row.kind + row.reason}
                  size="small"
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                  columns={[
                    {
                      title: labels.durationKind,
                      render: (_, row) => (row.kind === 'inbound' ? copy.exclusionInbound : copy.exclusionOutbound),
                    },
                    { title: labels.durationReason, dataIndex: 'reason' },
                    {
                      title: labels.durationCount,
                      align: 'right',
                      render: (_, row) => copy.exclusionsCount(row.count),
                    },
                    {
                      title: labels.durationUndated,
                      align: 'right',
                      render: (_, row) => copy.exclusionsCount(row.undatedCount),
                    },
                  ]}
                />
              ) : (
                copy.noExclusions
              )}
            </Modal>
          </>
        );
      }}
    </AnalysisSection>
  );
}
