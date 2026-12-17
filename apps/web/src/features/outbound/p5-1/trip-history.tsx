import { Button, Table, Tag, Typography } from 'antd';
import { tripStatusLabels, type Trip } from '@wms/contracts';
import { formatTime } from '../../../lib/format-time';
import { dispatchAnchor } from '../list-copy';
import { p51Copy as text, P51_UI } from './copy';
import { tripDateCopy } from './trip-date-copy';

const statusColor: Record<Trip['status'], string> = {
  loading: 'processing',
  weight_pending: 'warning',
  confirmed: 'success',
  cancelled: 'default',
};

export function TripHistory({
  trips,
  onCorrectDate,
}: {
  trips: Trip[];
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
          { title: text.businessDate, dataIndex: 'businessDate', width: 100, render: (date) => date ?? text.noPending },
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
          ...(onCorrectDate
            ? [
                {
                  title: text.actions,
                  key: 'actions',
                  width: 150,
                  render: (_: unknown, trip: Trip) =>
                    trip.status === 'confirmed' ? (
                      <Button type="link" size="small" onClick={() => onCorrectDate(trip)}>
                        {tripDateCopy.edit}
                      </Button>
                    ) : null,
                },
              ]
            : []),
        ]}
      />
    </section>
  );
}
