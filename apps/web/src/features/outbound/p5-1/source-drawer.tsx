import { Descriptions, Drawer, Table, Tag, Typography } from 'antd';
import {
  pendingItemStatusLabels,
  tonnes,
  type PendingItemList,
  type TripDetail,
  type WorkList,
} from '@wms/contracts';
import { formatTime } from '../../../lib/format-time';
import type { OutboundDocument } from '../object-header';
import { p51Copy as text, P51_UI } from './copy';

type OrderLine = OutboundDocument['lines'][number];

const dispositionLabels = {
  shipped: text.dispositionShipped,
  not_shipped: text.dispositionNotShipped,
  weight_pending: text.dispositionWeightPending,
  unrecorded: text.dispositionUnrecorded,
} as const;

interface Props {
  open: boolean;
  line: OrderLine | null;
  trip: TripDetail | null;
  workList: WorkList | null;
  pending: PendingItemList | null;
  close: () => void;
}

export function LineSourceDrawer({ open, line, trip, workList, pending, close }: Props) {
  const record = trip && line ? trip.lines.find((item) => item.lineId === line.id) : undefined;
  const works =
    trip && line && workList?.session?.tripId === trip.id
      ? workList.items.filter((item) => item.lineId === line.id && item.status === 'active')
      : [];
  const pendings = pending && line ? pending.items.filter((item) => item.assignedLineId === line.id) : [];
  return (
    <Drawer open={open} width={P51_UI.modalWidth} title={text.sourceTitle} onClose={close} destroyOnHidden>
      {!line ? (
        <Typography.Text type="secondary">{text.sourceEmpty}</Typography.Text>
      ) : (
        <>
          <Typography.Title level={5}>{line.productName}</Typography.Title>
          <Descriptions
            column={2}
            size="small"
            items={[
              {
                key: 'trip',
                label: text.sourceTrip,
                children: trip ? text.tripNo(trip.tripNo) : text.noPending,
              },
              {
                key: 'disposition',
                label: text.sourceDisposition,
                children: record ? dispositionLabels[record.disposition] : text.noPending,
              },
              {
                key: 'quantity',
                label: text.recorded,
                children: record ? text.quantity(record.actualPackages ?? 0, record.actualWeightGrams ?? 0) : text.noPending,
              },
              {
                key: 'recordedBy',
                label: text.sourceRecordedBy,
                children: record ? record.updatedBy : text.noPending,
              },
              {
                key: 'recordedAt',
                label: text.sourceRecordedAt,
                children: record ? formatTime(record.updatedAt) : text.noPending,
              },
            ]}
          />
          <Typography.Title level={5}>{text.sourceWork}</Typography.Title>
          <Table
            rowKey="id"
            size="small"
            dataSource={works}
            pagination={false}
            locale={{ emptyText: text.sourceEmpty }}
            columns={[
              { title: text.sourceBarcode, render: (_, item) => item.barcode ?? '—' },
              { title: text.sourcePieces, align: 'right', dataIndex: 'pieceCount' },
              { title: text.pendingWeight, align: 'right', render: (_, item) => `${tonnes(item.weightGrams)} 吨` },
              {
                title: text.sourceStatus,
                render: (_, item) => <Tag>{item.status === 'active' ? text.sourceActive : text.sourceClosed}</Tag>,
              },
            ]}
          />
          <Typography.Title level={5}>{text.sourcePending}</Typography.Title>
          <Table
            rowKey="id"
            size="small"
            dataSource={pendings}
            pagination={false}
            locale={{ emptyText: text.sourceEmpty }}
            columns={[
              { title: text.sourceBarcode, render: (_, item) => item.barcode ?? '—' },
              { title: text.sourcePieces, align: 'right', dataIndex: 'pieces' },
              { title: text.pendingWeight, align: 'right', render: (_, item) => `${tonnes(item.weightGrams)} 吨` },
              {
                title: text.sourceStatus,
                render: (_, item) => <Tag>{pendingItemStatusLabels[item.status]}</Tag>,
              },
            ]}
          />
        </>
      )}
    </Drawer>
  );
}
