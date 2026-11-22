import { Button, Descriptions, Table, Tooltip } from 'antd';
import type { ShipmentList } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { shipmentCopy as text, SHIPMENT_UI as ui } from './shipment-copy';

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
                  [text.date, formatTime(batch.shippedAt)],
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
                columns={[
                  { title: text.product, dataIndex: 'productName' },
                  {
                    title: text.original,
                    align: 'right',
                    render: (_, line) => text.quantity(line.packages, line.weightGrams),
                  },
                  {
                    title: text.effective,
                    align: 'right',
                    render: (_, line) => text.quantity(line.effectivePackages, line.effectiveWeightGrams),
                  },
                  { title: text.reason, render: (_, line) => line.overageReason || text.empty },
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
          { title: text.date, dataIndex: 'shippedAt', render: (date: string) => formatTime(date) },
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
          ? [{ key: 'completed', label: text.completeTime, children: formatTime(data.completedAt) }]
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
