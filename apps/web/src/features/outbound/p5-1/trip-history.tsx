import { Button, Space, Table, Tag, Typography } from 'antd';
import { tripStatusLabels, type Trip } from '@wms/contracts';
import { formatTime } from '../../../lib/format-time';
import { dispatchAnchor } from '../list-copy';
import type { OutboundDocument } from '../object-header';
import { PrintPanelTrigger } from '../../print/print-panel';
import { printCopy } from '../../print/copy';
import { BusinessDateValue } from '../business-date';
import { p51Copy as text, P51_UI } from './copy';
import { tripDateCopy } from './trip-date-copy';
import { BillingFeeEntry } from '../../billing/fee-entry';

const statusColor: Record<Trip['status'], string> = {
  loading: 'processing',
  weight_pending: 'warning',
  confirmed: 'success',
  cancelled: 'default',
};

export function TripHistory({
  trips,
  order,
  onCorrectDate,
}: {
  trips: Trip[];
  order: OutboundDocument;
  onCorrectDate?: (trip: Trip) => void;
}) {
  if (!trips.length) return null;
  return (
    <section className="p51-history" aria-label={text.tripHistory} data-testid="trip-history">
      <Typography.Title level={4}>{text.tripHistory}</Typography.Title>
      <Table<Trip>
        rowKey="id"
        size="small"
        dataSource={trips}
        pagination={false}
        scroll={{ x: P51_UI.tableWidth }}
        columns={[
          { title: text.trips, width: 80, render: (_, trip) => text.tripNo(trip.tripNo) },
          { title: text.vehicle, dataIndex: 'vehicleNo', width: 110 },
          {
            title: text.container,
            dataIndex: 'containerNo',
            width: 160,
            render: (_, trip) => trip.containerNo?.trim() || text.noPending,
          },
          {
            title: text.tripStatus,
            width: 90,
            render: (_, trip) => <Tag color={statusColor[trip.status]}>{tripStatusLabels[trip.status]}</Tag>,
          },
          {
            // R1/F10：业务日期显示本趟有效值；与原值不同时悬停/聚焦标注原业务日期。
            title: text.businessDate,
            key: 'effectiveBusinessDate',
            width: 100,
            render: (_, trip) => (
              <BusinessDateValue
                effective={trip.effectiveBusinessDate ?? trip.businessDate}
                original={trip.businessDate}
                testId={`trip-effective-date-${trip.id}`}
              />
            ),
          },
          { title: text.openedAt, width: 140, render: (_, trip) => formatTime(trip.openedAt) },
          {
            title: text.closedAt,
            width: 140,
            render: (_, trip) => (trip.closedAt ? formatTime(trip.closedAt) : text.noPending),
          },
          {
            title: text.recorded,
            width: 150,
            render: (_, trip) => text.quantity(trip.packages, trip.weightGrams),
          },
          {
            title: text.shipmentRecordTitle,
            width: 110,
            render: (_, trip) =>
              trip.shipmentId ? (
                <a href={`#${dispatchAnchor}`}>{text.shipmentRecord(trip.tripNo)}</a>
              ) : (
                <Typography.Text type="secondary">
                  {trip.status === 'cancelled' ? trip.cancelReason || text.noPending : text.noPending}
                </Typography.Text>
              ),
          },
          {
            title: text.actions,
            key: 'actions',
            width: 240,
            render: (_, trip: Trip) => (
              <Space size={4}>
                {trip.status === 'confirmed' && !order.historyReadOnly && order.ownerCode && (
                  <BillingFeeEntry
                    testId={`trip-fee-entry-${trip.id}`}
                    seed={{
                      ownerCode: order.ownerCode,
                      warehouseCode: order.warehouseCode,
                      occurredOn:
                        trip.effectiveBusinessDate ?? trip.businessDate ?? order.effectiveBusinessDate ?? undefined,
                      sourceType: 'outbound_trip',
                      sourceDocumentId: order.id,
                      sourceTripId: trip.id,
                      name: '出库趟次附加费',
                      reason: `来源出库单 ${order.orderNo} 第${trip.tripNo}趟`,
                    }}
                  />
                )}
                <PrintPanelTrigger
                  buttonKey="outbound.trip.delivery-note.print"
                  label="打印本次送货单"
                  size="small"
                  testId={`trip-print-${trip.id}`}
                  placement="bottomLeft"
                  tripId={trip.id}
                  documents={[
                    {
                      id: order.id,
                      targetLabel: `${order.orderNo} 第${trip.tripNo}趟`,
                      ownerCode: order.ownerCode ?? '',
                      ownerName: order.ownerName ?? '',
                      printable: trip.status === 'confirmed' && !order.historyReadOnly,
                      reason:
                        trip.status === 'confirmed'
                          ? printCopy.panel.documentStatus
                          : printCopy.panel.tripNotConfirmed,
                    },
                  ]}
                />
                {onCorrectDate && trip.status === 'confirmed' && (
                  <Button type="link" size="small" onClick={() => onCorrectDate(trip)}>
                    {tripDateCopy.edit}
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />
    </section>
  );
}
