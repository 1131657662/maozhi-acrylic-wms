import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detailSchema, webOutboundDetailSchema, webOutboundRowSchema } from '@wms/contracts';
import { shipmentFixture, version } from './multi-shipment-fixture.ts';
import { exportReader } from '../src/features/web-exports/read.ts';

test('U05 逐行包克、建单证据与短关回执在列表、详情、导出一致', async () => {
  const c = await shipmentFixture();
  try {
    const line = { productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 };
    const created = await c
      .send('/outbound', {
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '余量核对',
        lines: [line, line],
      })
      .expect(200);
    const order = detailSchema.parse(created.body.data);
    const path = '/outbound/' + order.id;
    const detail = webOutboundDetailSchema.parse((await c.web.get('/api/v1' + path).expect(200)).body.data);
    assert.equal(detail.createdBy, 'owner');
    assert.equal(detail.historyReadOnly, false);
    const shipped = await c
      .send(path + '/shipments', {
        ...version(order),
        lines: [
          { lineId: order.lines[0]!.id, actualPackages: 12, actualWeightGrams: 2000000, overageReason: '多装两包' },
          { lineId: order.lines[1]!.id, actualPackages: 6, actualWeightGrams: 4000000, overageReason: '该行超重' },
        ],
      })
      .expect(200);
    const read = async (packages: number, grams: number) => {
      const query = { keyword: order.orderNo };
      const row = webOutboundRowSchema.parse(
        (await c.web.get('/api/v1/web/lists/outbound').query(query).expect(200)).body.data.items[0],
      );
      const metrics = (await c.web.get('/api/v1' + path + '/shipments').expect(200)).body.data;
      const exported = await exportReader('outbound', query)(c.db);
      assert.equal(row.createdBy, detail.createdBy);
      assert.deepEqual(
        [row.actualPackages, row.actualWeightGrams, row.remainingPackages, row.remainingWeightGrams],
        [18, 6000000, packages, grams],
      );
      assert.deepEqual(
        [
          metrics.effectivePackages,
          metrics.effectiveWeightGrams,
          metrics.remainingPackages,
          metrics.remainingWeightGrams,
        ],
        [18, 6000000, packages, grams],
      );
      assert.deepEqual(exported.items[0], row);
    };
    await read(4, 1000000);
    await c
      .send(path + '/short-close', { ...version(detailSchema.parse(shipped.body.data)), reason: '剩余不再发货' })
      .expect(200);
    await read(0, 0);
  } finally {
    await c.dispose();
  }
});
