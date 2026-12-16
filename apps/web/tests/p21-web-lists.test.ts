import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { OutboundTripBrief, ShipmentList } from '@wms/contracts';
import { outboundTripDisplay, shipmentTripBriefs } from '../src/features/outbound/trip-summary';

const trip = (
  tripNo: number,
  status: OutboundTripBrief['status'],
  vehicleNo: string,
  containerNo: string | null,
): OutboundTripBrief => ({ tripNo, status, vehicleNo, containerNo });

test('P21 出库车号/柜号列摘要：有效趟（非取消）去重计数，取消趟不计', () => {
  const trips = [
    trip(3, 'cancelled', 'V3', 'C3'),
    trip(1, 'confirmed', 'V1', 'C1'),
    trip(2, 'confirmed', 'V2', 'C1'),
  ];
  assert.equal(outboundTripDisplay(trips, 'vehicleNo', 'PLAN-V'), 'V1 等2辆');
  assert.equal(outboundTripDisplay(trips, 'containerNo', 'PLAN-C'), 'C1');
});

test('P21 出库摘要回退与空值：无有效趟回退表头，有有效趟无柜号显示 —，单趟不加等N', () => {
  const cancelledOnly = [trip(1, 'cancelled', 'V1', 'C1')];
  assert.equal(outboundTripDisplay([], 'containerNo', 'PLAN-C'), 'PLAN-C');
  assert.equal(outboundTripDisplay(cancelledOnly, 'containerNo', 'PLAN-C'), 'PLAN-C');
  assert.equal(outboundTripDisplay(cancelledOnly, 'vehicleNo', ' PLAN-V '), 'PLAN-V');
  const noContainer = [trip(1, 'confirmed', 'V1', null), trip(2, 'confirmed', 'V2', '  ')];
  assert.equal(outboundTripDisplay(noContainer, 'containerNo', 'PLAN-C'), '—');
  assert.equal(outboundTripDisplay(noContainer, 'containerNo', null), '—');
  assert.equal(outboundTripDisplay([trip(1, 'loading', 'V1', 'C1')], 'containerNo', 'PLAN-C'), 'C1');
  assert.equal(outboundTripDisplay([trip(1, 'confirmed', 'V1', '  C1  ')], 'containerNo', 'PLAN-C'), 'C1');
  const sameValues = [trip(1, 'confirmed', 'V1', 'C1'), trip(2, 'weight_pending', 'V1', 'C1')];
  assert.equal(outboundTripDisplay(sameValues, 'containerNo', 'PLAN-C'), 'C1');
  assert.equal(outboundTripDisplay(sameValues, 'vehicleNo', 'PLAN-V'), 'V1');
});

test('P21 历史只读摘要输入：从 shipments.items 派生（confirmed 趟、柜号 null 保持 null，不用计划值）', () => {
  const trips = shipmentTripBriefs([
    { seq: 2, tripNo: null, tripStatus: null, vehicleNo: 'V1', containerNo: null },
    { seq: 1, tripNo: 1, tripStatus: 'confirmed', vehicleNo: 'V0', containerNo: 'C0' },
  ] as unknown as ShipmentList['items']);
  assert.deepEqual(trips, [
    { tripNo: 1, status: 'confirmed', vehicleNo: 'V0', containerNo: 'C0' },
    { tripNo: 2, status: 'confirmed', vehicleNo: 'V1', containerNo: null },
  ]);
  assert.equal(outboundTripDisplay(trips, 'containerNo', 'PLAN-C'), 'C0');
  assert.equal(outboundTripDisplay(trips, 'vehicleNo', 'PLAN-V'), 'V0 等2辆');
});
