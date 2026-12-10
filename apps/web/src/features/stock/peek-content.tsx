import { Link } from '@umijs/max';
import { Button, Spin, Table, Space } from 'antd';
import type { StockPeekRow } from '@wms/contracts';
import { EmptyState } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { JournalTypeTag } from '../../components/JournalTypeTag';
import { formatTime } from '../../lib/format-time';
import { movementCopy as copy } from './movement-copy';
import { layerDelta, layerLabel } from './layer-display';
import { stockLedgerEvidenceHref } from './overview-movements';

export function PeekContent(props: {
  rows?: StockPeekRow[];
  error: Error | null;
  retry: () => unknown;
  open: () => void;
}) {
  return (
    <Space orientation="vertical" style={{ width: '100%' }} data-testid="stock-peek">
      {props.error ? (
        <RequestError error={props.error} retry={props.retry} />
      ) : !props.rows ? (
        <Spin aria-label={copy.loading} />
      ) : (
        <Table<StockPeekRow>
          rowKey="id"
          size="small"
          pagination={false}
          dataSource={props.rows}
          locale={{ emptyText: <EmptyState description={copy.empty} /> }}
          columns={[
            { title: copy.time, render: (_, row) => formatTime(row.createdAt) },
            { title: copy.layer, render: (_, row) => layerLabel(row) },
            { title: copy.type, render: (_, row) => <JournalTypeTag type={row.type} /> },
            {
              title: copy.packages,
              render: (_, row) => `${layerDelta(row).packages} ${layerDelta(row).unit}`,
              align: 'right',
            },
            { title: copy.weight, render: (_, row) => layerDelta(row).weight, align: 'right' },
            {
              title: copy.evidence,
              render: (_, row) => (
                <Link to={stockLedgerEvidenceHref(row.evidence.href)} state={{ entryId: row.id }}>
                  {copy.evidenceLink}
                </Link>
              ),
            },
          ]}
        />
      )}
      <Button type="link" onClick={props.open}>
        {copy.open}
      </Button>
    </Space>
  );
}
