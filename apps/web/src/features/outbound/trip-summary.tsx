import { Popover, Table, Typography } from 'antd';
import {
  summarizeOutboundTrips,
  tripStatusLabels,
  type OutboundTripBrief,
  type ShipmentList,
  type WebOutboundRow,
} from '@wms/contracts';
import { p51Copy } from './p5-1/copy';
import { outboundListCopy } from './list-copy';

function sortedTrips(trips: readonly OutboundTripBrief[]): OutboundTripBrief[] {
  return [...trips].sort((left, right) => left.tripNo - right.tripNo);
}

/**
 * P21 §6.2：历史只读详情不依赖可编辑的 `/trips` 查询时，从只读 `/shipments` 已加载的逐趟记录
 * 派生同一份摘要输入（发货记录一一对应已确认趟；旧记录 tripStatus/tripNo 可缺省）。
 */
export function shipmentTripBriefs(items: ShipmentList['items']): OutboundTripBrief[] {
  return [...items]
    .map((item) => ({
      tripNo: item.tripNo ?? item.seq,
      status: item.tripStatus ?? ('confirmed' as const),
      vehicleNo: item.vehicleNo,
      containerNo: item.containerNo,
    }))
    .sort((left, right) => left.tripNo - right.tripNo);
}

function valueText(value: string | null | undefined): string {
  const trimmed = value?.trim();
  return trimmed || '—';
}

/** P21 §6.2：有效趟次（非取消）摘要；无有效趟回退表头值；有效趟无值显示 `—`。 */
export function outboundTripDisplay(
  trips: readonly OutboundTripBrief[],
  field: 'vehicleNo' | 'containerNo',
  fallback: string | null | undefined,
): string {
  const summary = summarizeOutboundTrips(trips);
  if (!summary.hasEffectiveTrips) return valueText(fallback);
  return valueText(field === 'vehicleNo' ? summary.vehicleSummary : summary.containerSummary);
}

function tripLine(trip: OutboundTripBrief): string {
  return `第${trip.tripNo}趟 · 车号 ${valueText(trip.vehicleNo)} · 柜号 ${valueText(trip.containerNo)} · ${
    tripStatusLabels[trip.status]
  }`;
}

function tripAria(trips: readonly OutboundTripBrief[]): string {
  return trips
    .map(
      (trip) =>
        `第${trip.tripNo}趟 车号 ${valueText(trip.vehicleNo)} 柜号 ${valueText(trip.containerNo)} ${
          tripStatusLabels[trip.status]
        }`,
    )
    .join('；');
}

function TripPopoverList({ trips }: { trips: readonly OutboundTripBrief[] }) {
  return (
    <div className="outbound-trip-popover" data-testid="outbound-trip-popover">
      <div className="outbound-trip-popover-title">{outboundListCopy.previewTrips}</div>
      <ul className="outbound-trip-list">
        {trips.map((trip) => (
          <li key={trip.tripNo} data-testid={`outbound-trip-row-${trip.tripNo}`}>
            {tripLine(trip)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * P21 §6.3：车号/柜号列单元格。摘要由共享 helper 派生（行字段仍是表头计划/当前值），
 * 有任意趟次（含仅取消/单趟）时提供 Popover 完整查看；无趟次不显示空浮层。
 */
export function OutboundTripSummary({
  row,
  field,
}: {
  row: WebOutboundRow;
  field: 'vehicleNo' | 'containerNo';
}) {
  const trips = sortedTrips(row.trips);
  const text = outboundTripDisplay(trips, field, field === 'vehicleNo' ? row.vehicleNo : row.containerNo);
  if (!trips.length) return <>{text}</>;
  return (
    <Popover
      trigger={['hover', 'focus', 'click']}
      placement="bottomLeft"
      title={outboundListCopy.previewTrips}
      content={<TripPopoverList trips={trips} />}
    >
      <button
        type="button"
        className="outbound-trip-trigger"
        data-testid={`outbound-trip-summary-${field}-${row.id}`}
        aria-label={`${field === 'vehicleNo' ? '车号' : '柜号'} ${text}；${tripAria(trips)}`}
      >
        {text}
      </button>
    </Popover>
  );
}

/** P21 §6.5：出库预览的「发货趟次」全量区块（含取消/当前，按 tripNo 升序，空柜号 `—`）。 */
export function OutboundTripsBlock({ trips }: { trips: readonly OutboundTripBrief[] }) {
  const rows = sortedTrips(trips);
  return (
    <section className="outbound-preview-trips" aria-label={outboundListCopy.previewTrips} data-testid="outbound-preview-trips">
      <h3 className="business-preview-section-title">{outboundListCopy.previewTrips}</h3>
      {rows.length ? (
        <Table<OutboundTripBrief>
          size="small"
          rowKey="tripNo"
          pagination={false}
          dataSource={rows}
          columns={[
            { title: p51Copy.trips, width: 80, render: (_, trip) => `第${trip.tripNo}趟` },
            { title: p51Copy.vehicle, width: 140, render: (_, trip) => valueText(trip.vehicleNo) },
            { title: p51Copy.container, width: 180, render: (_, trip) => valueText(trip.containerNo) },
            { title: p51Copy.tripStatus, width: 100, render: (_, trip) => tripStatusLabels[trip.status] },
          ]}
          scroll={{ x: 'max-content' }}
        />
      ) : (
        <Typography.Text type="secondary">{outboundListCopy.previewTripsEmpty}</Typography.Text>
      )}
    </section>
  );
}
