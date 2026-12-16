import { Button, Descriptions, Flex, Tag, Typography } from 'antd';
import { tripStatusLabels, type Trip } from '@wms/contracts';
import { formatTime } from '../../../lib/format-time';
import { p51Copy as text } from './copy';

const statusColor: Record<Trip['status'], string> = {
  loading: 'processing',
  weight_pending: 'warning',
  confirmed: 'success',
  cancelled: 'default',
};

interface Props {
  trip: Trip;
  editable: boolean;
  onChangeVehicle: () => void;
  onCancel: () => void;
}

export function CurrentTripCard({ trip, editable, onChangeVehicle, onCancel }: Props) {
  return (
    <div className="p51-current" data-testid="trip-current">
      <Flex align="center" gap="small" wrap>
        <Typography.Text strong>{text.currentTrip}</Typography.Text>
        <Tag>{text.tripNo(trip.tripNo)}</Tag>
        <Tag color={statusColor[trip.status]}>{tripStatusLabels[trip.status]}</Tag>
        {editable && (
          <Flex gap="small" className="p51-current-actions">
            <Button size="small" onClick={onChangeVehicle}>
              {text.changeVehicle}
            </Button>
            <Button size="small" danger onClick={onCancel}>
              {text.cancelTrip}
            </Button>
          </Flex>
        )}
      </Flex>
      <Descriptions
        size="small"
        column={{ xs: 1, sm: 2, md: 4 }}
        items={[
          { key: 'vehicle', label: text.vehicle, children: trip.vehicleNo || text.noPending },
          { key: 'container', label: text.container, children: trip.containerNo?.trim() || text.noPending },
          { key: 'openedAt', label: text.openedAt, children: formatTime(trip.openedAt) },
          { key: 'openedBy', label: text.openedBy, children: trip.openedBy },
          {
            key: 'recorded',
            label: text.recorded,
            children: text.quantity(trip.packages, trip.weightGrams),
          },
          {
            key: 'pending',
            label: text.pendingItems,
            children: text.pendingCount(trip.pendingItemCount),
          },
        ]}
      />
      <Typography.Text type="secondary">{text.loadHint}</Typography.Text>
    </div>
  );
}

export function EmptyTripCard({ nextTripNo, editable }: { nextTripNo: number; editable: boolean }) {
  return (
    <div className="p51-current p51-current-empty" data-testid="trip-current-empty">
      <Typography.Text strong>{text.noTrip}</Typography.Text>
      <Typography.Paragraph type="secondary">
        {editable ? text.noTripHint(nextTripNo) : text.emptyCurrentHint}
      </Typography.Paragraph>
    </div>
  );
}
