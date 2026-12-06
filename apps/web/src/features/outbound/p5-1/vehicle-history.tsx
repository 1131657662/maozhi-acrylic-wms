import { Table, Typography } from 'antd';
import type { TripVehicleChange } from '@wms/contracts';
import { formatTime } from '../../../lib/format-time';
import { p51Copy as text, P51_UI } from './copy';

/** 空车换车历史：原趟保留旧车号，新车号已开始下一趟。 */
export function VehicleHistory({ items }: { items: TripVehicleChange[] }) {
  if (!items.length) return null;
  return (
    <section className="p51-vehicle-history" aria-label={text.vehicleHistoryTitle} data-testid="vehicle-history">
      <Typography.Title level={4}>{text.vehicleHistoryTitle}</Typography.Title>
      <Table<TripVehicleChange>
        rowKey="id"
        size="small"
        dataSource={items}
        pagination={false}
        scroll={{ x: P51_UI.tableWidth }}
        columns={[
          { title: text.vehicleOldTrip, width: 100, render: (_, item) => text.tripNo(item.oldTripNo) },
          { title: text.vehicleOldNo, dataIndex: 'oldVehicleNo', width: 130 },
          { title: text.vehicleNewNo, dataIndex: 'newVehicleNo', width: 130 },
          {
            title: text.vehicleReason,
            render: (_, item) => item.reason || text.noPending,
          },
          { title: text.vehicleChangedBy, dataIndex: 'changedBy', width: 110 },
          { title: text.vehicleChangedAt, width: 170, render: (_, item) => formatTime(item.changedAt) },
        ]}
      />
    </section>
  );
}
