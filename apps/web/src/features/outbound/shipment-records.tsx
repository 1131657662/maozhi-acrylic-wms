import { Button, Descriptions, Table, Tag, Tooltip, Typography } from 'antd';
import type { ShipmentList } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { gramsToKilograms } from '../document-lines/measure-format';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';
import { objectCopy as object } from './object-copy';

type ShipmentLine = ShipmentList['items'][number]['lines'][number];

/** F-03：发货桶明细行键使用完整实际桶键（batchId + grade + 具体件重），同重不同批/级不串行。 */
export function shipmentBucketKey(
  bucket: Pick<ShipmentLine['buckets'][number], 'batchId' | 'grade' | 'pieceWeightGrams'>,
): string {
  return JSON.stringify([bucket.batchId ?? null, bucket.grade ?? null, bucket.pieceWeightGrams]);
}

function BucketDetail({ line }: { line: ShipmentLine }) {
  return (
    <Table
      size="small"
      rowKey={(bucket) => shipmentBucketKey(bucket)}
      dataSource={line.buckets}
      pagination={false}
      data-testid="shipment-bucket-table"
      columns={[
        { title: text.bucketBatch, render: (_, bucket) => bucket.batchNo || text.empty },
        { title: text.bucketGrade, render: (_, bucket) => bucket.grade || text.empty },
        {
          title: text.bucketPieceWeight,
          align: 'right',
          render: (_, bucket) => `${gramsToKilograms(bucket.pieceWeightGrams)} ${text.kilogramUnit}`,
        },
        {
          title: text.packages,
          align: 'right',
          render: (_, bucket) => text.bucketRecord(bucket.pieces, bucket.weightGrams),
        },
        {
          title: text.effective,
          align: 'right',
          render: (_, bucket) => text.bucketRecord(bucket.effectivePieces, bucket.effectiveWeightGrams),
        },
      ]}
    />
  );
}

export function ShipmentRecords({ data }: { data: ShipmentList }) {
  return (
    <section className="outbound-batches">
      <div className="receipt-audit-heading">
        <h2>{text.records}</h2>
        <Tooltip trigger={['hover', 'focus']} title={text.printUnavailable}>
          <span tabIndex={0}>
            <Button disabled>{text.print}</Button>
          </span>
        </Tooltip>
      </div>
      <Table
        rowKey="id"
        dataSource={data.items}
        pagination={false}
        scroll={{ x: ui.recordWidth }}
        expandable={{
          expandedRowRender: (batch) => (
            <div>
              <dl className="object-meta">
                {[
                  [text.sequence, text.batch(batch.seq)],
                  [text.vehicle, batch.vehicleNo],
                  [text.container, batch.containerNo?.trim() || '—'],
                  [object.tripShippedAt, formatTime(batch.shippedAt)],
                  [text.operator, batch.operator],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <Table
                aria-label={text.history}
                size="small"
                rowKey="shipmentLineId"
                dataSource={batch.lines}
                pagination={false}
                expandable={{
                  expandedRowKeys: batch.lines
                    .filter((line) => line.buckets.length > 0)
                    .map((line) => line.shipmentLineId),
                  showExpandColumn: false,
                  expandedRowRender: (line) => <BucketDetail line={line} />,
                }}
                columns={[
                  {
                    title: text.product,
                    render: (_, line) => (
                      <div>
                        <div>
                          {line.productName}{' '}
                          {line.lineDisposition === 'not_shipped' && (
                            <Tag data-testid="shipment-not-shipped">{text.notShipped}</Tag>
                          )}
                        </div>
                        {line.buckets.length > 0 && (
                          <Typography.Text type="secondary">
                            {text.bucketBreakdown(
                              line.buckets
                                .map(
                                  (bucket) =>
                                    `${gramsToKilograms(bucket.pieceWeightGrams)} ${text.kilogramUnit} × ${bucket.pieces} ${text.pieceUnit}`,
                                )
                                .join('、'),
                            )}
                          </Typography.Text>
                        )}
                      </div>
                    ),
                  },
                  {
                    title: text.original,
                    align: 'right',
                    render: (_, line) =>
                      line.lineDisposition === 'not_shipped'
                        ? text.blank
                        : text.quantity(line.packages, line.weightGrams),
                  },
                  {
                    title: text.effective,
                    align: 'right',
                    render: (_, line) =>
                      line.lineDisposition === 'not_shipped'
                        ? text.blank
                        : text.quantity(line.effectivePackages, line.effectiveWeightGrams),
                  },
                  {
                    title: text.reason,
                    render: (_, line) =>
                      line.lineDisposition === 'not_shipped'
                        ? line.notShippedReason || text.notShippedNoReason
                        : line.overageReason || text.empty,
                  },
                ]}
              />
            </div>
          ),
        }}
        locale={{ emptyText: text.recordEmpty }}
        data-testid="shipment-records"
        columns={[
          { title: text.sequence, dataIndex: 'seq', render: (seq: number) => text.batch(seq) },
          { title: text.vehicle, dataIndex: 'vehicleNo' },
          {
            title: text.container,
            dataIndex: 'containerNo',
            render: (value: string | null) => value?.trim() || '—',
          },
          { title: object.tripShippedAt, dataIndex: 'shippedAt', render: (date: string) => formatTime(date) },
          { title: text.original, align: 'right', render: (_, row) => text.quantity(row.packages, row.weightGrams) },
          {
            title: text.effective,
            align: 'right',
            render: (_, row) => text.quantity(row.effectivePackages, row.effectiveWeightGrams),
          },
          { title: text.operator, dataIndex: 'operator' },
        ]}
      />
    </section>
  );
}
export function ClosureEvidence({ data }: { data: ShipmentList }) {
  const closed = data.shortClosure;
  if (!data.completedAt && !closed) return null;
  return (
    <Descriptions
      column={1}
      items={[
        ...(data.completedAt
          ? [{ key: 'completed', label: object.completeTime, children: formatTime(data.completedAt) }]
          : []),
        ...(closed
          ? [
              { key: 'reason', label: text.shortReason, children: closed.reason },
              { key: 'closed', label: text.closedTime, children: formatTime(closed.at) },
              {
                key: 'remaining',
                label: text.closedAmount,
                children: text.quantity(closed.packages, closed.weightGrams),
              },
            ]
          : []),
      ]}
    />
  );
}
