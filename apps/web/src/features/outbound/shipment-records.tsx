import { Descriptions, Table, Tag, Typography } from 'antd';
import type { ReactNode } from 'react';
import type { ShipmentList } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { gramsToKilograms } from '../document-lines/measure-format';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';
import { objectCopy as object } from './object-copy';
import { bucketBatchLabel, bucketGradeLabel } from './bucket-picker';
import type { OutboundDocument } from './object-header';
import { PrintPanelTrigger } from '../print/print-panel';
import { printCopy } from '../print/copy';
import { BusinessDateValue, OriginalBusinessDateNote } from './business-date';

type ShipmentLine = ShipmentList['items'][number]['lines'][number];

function BucketDetail({ line }: { line: ShipmentLine }) {
  return (
    <Table
      size="small"
      rowKey={(bucket) => `${bucket.batchId ?? ''}:${bucket.grade ?? ''}:${bucket.pieceWeightGrams}`}
      dataSource={line.buckets}
      pagination={false}
      data-testid="shipment-bucket-table"
      columns={[
        // R1-15：实际桶自己的批号/等级（同一件重不同批号/等级各占一行，不合并）。
        { title: text.bucketBatch, render: (_, bucket) => bucketBatchLabel(bucket) },
        { title: text.bucketGrade, render: (_, bucket) => bucketGradeLabel(bucket) },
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

export function ShipmentRecords({ data, order }: { data: ShipmentList; order: OutboundDocument }) {
  return (
    <section className="outbound-batches">
      <div className="receipt-audit-heading">
        <h2>{text.records}</h2>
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
                {([
                  [text.sequence, text.batch(batch.seq)],
                  [text.vehicle, batch.vehicleNo],
                  [text.container, batch.containerNo?.trim() || '—'],
                  [
                    text.businessDate,
                    <span key="business-date">
                      <BusinessDateValue
                        effective={batch.effectiveBusinessDate ?? batch.businessDate}
                        original={batch.businessDate}
                        testId={`shipment-effective-date-${batch.id}`}
                      />{' '}
                      <OriginalBusinessDateNote
                        effective={batch.effectiveBusinessDate ?? batch.businessDate}
                        original={batch.businessDate}
                        testId={`shipment-original-date-${batch.id}`}
                      />
                    </span>,
                  ],
                  [object.tripShippedAt, formatTime(batch.shippedAt)],
                  [text.operator, batch.operator],
                ] as [string, ReactNode][]).map(([label, value]) => (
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
                                    `${bucketBatchLabel(bucket)} · ${bucketGradeLabel(bucket)} · ${gramsToKilograms(bucket.pieceWeightGrams)} ${text.kilogramUnit} × ${bucket.pieces} ${text.pieceUnit}`,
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
          {
            // R1/F10：发货记录业务日期显示本趟有效值；与原值不同时悬停/聚焦标注原业务日期。
            title: text.businessDate,
            key: 'effectiveBusinessDate',
            width: 120,
            render: (_, row) => (
              <BusinessDateValue
                effective={row.effectiveBusinessDate ?? row.businessDate}
                original={row.businessDate}
                testId={`shipment-row-date-${row.id}`}
              />
            ),
          },
          { title: text.original, align: 'right', render: (_, row) => text.quantity(row.packages, row.weightGrams) },
          {
            title: text.effective,
            align: 'right',
            render: (_, row) => text.quantity(row.effectivePackages, row.effectiveWeightGrams),
          },
          { title: text.operator, dataIndex: 'operator' },
          {
            title: text.actions,
            key: 'actions',
            width: 150,
            render: (_, row) => {
              if (!row.tripId)
                return <Typography.Text type="secondary">{text.empty}</Typography.Text>;
              const confirmed = row.tripStatus === 'confirmed';
              return (
                <PrintPanelTrigger
                  buttonKey="outbound.trip.delivery-note.print"
                  label="打印本次送货单"
                  size="small"
                  testId={`shipment-print-${row.tripId}`}
                  placement="bottomLeft"
                  tripId={row.tripId}
                  documents={[
                    {
                      id: order.id,
                      targetLabel: `${order.orderNo} 第${row.tripNo ?? 0}趟`,
                      ownerCode: order.ownerCode ?? '',
                      ownerName: order.ownerName ?? '',
                      printable: !order.historyReadOnly && confirmed,
                      reason: confirmed ? printCopy.panel.documentStatus : printCopy.panel.tripNotConfirmed,
                    },
                  ]}
                />
              );
            },
          },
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
