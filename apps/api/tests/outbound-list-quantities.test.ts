import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  detailSchema,
  shipmentListSchema,
  webOutboundDetailSchema,
  webOutboundListSchema,
  webOutboundRowSchema,
} from '@wms/contracts';
import { shipmentFixture, version } from './multi-shipment-fixture.ts';
import { correctionInput, shipmentCorrectionFixture } from './shipment-correction-fixture.ts';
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

/**
 * P15-A 回归：CK-20261112-005 等价夹具（计划 100，先发 40 再发 60，第二次发货更正为有效 40）。
 * 旧读数把原始 100 当有效已发：预览给出 100/100/20，清点工作台与本次作业清单各自
 * planned - actualPackages 得到待发 0。修正口径 = 计划 100、有效已发 80、待发 20，
 * 且列表行、全量合计、导出与 shipments 行级有效量必须同源同值。
 */
test('P15-A 已更正出库单的 100/80/20 在列表、全量合计、导出与 shipments 同源', async () => {
  const c = await shipmentCorrectionFixture();
  try {
    await c.send(`${c.path}/corrections`, await correctionInput(c, 2, 40)).expect(200);
    const order = await c.current();
    // 更正把整单从「已发清」退回「部分发货」：待发 20 仍可继续发货，与 P15 口径一致。
    assert.equal(order.status, 'partially_shipped');
    const query = { keyword: order.orderNo };
    const list = webOutboundListSchema.parse(
      (await c.web.get('/api/v1/web/lists/outbound').query(query).expect(200)).body.data,
    );
    const row = list.items[0]!;
    // 列表行（列表“已发/待发”列、行内状态全部取自这两个字段）
    assert.deepEqual(
      [row.plannedPackages, row.actualPackages, row.remainingPackages],
      [100, 80, 20],
      '列表行必须给出计划 100、有效已发 80、待发 20',
    );
    assert.deepEqual(
      [row.plannedWeightGrams, row.actualWeightGrams, row.remainingWeightGrams],
      [30000000, 24000000, 6000000],
    );
    // 全量合计与逐行同源
    assert.deepEqual(
      [list.summary!.plannedPackages, list.summary!.actualPackages, list.summary!.remainingPackages],
      [100, 80, 20],
    );
    assert.deepEqual(
      [list.summary!.plannedWeightGrams, list.summary!.actualWeightGrams, list.summary!.remainingWeightGrams],
      [30000000, 24000000, 6000000],
    );
    // 导出沿用同一行对象
    const exported = await exportReader('outbound', query)(c.db);
    assert.deepEqual(exported.items[0], row);
    // 清点工作台 / 本次作业清单的唯一来源：shipments 行级有效量按 lineId 对齐
    const shipments = shipmentListSchema.parse((await c.web.get(`/api/v1${c.path}/shipments`).expect(200)).body.data);
    const line = shipments.lines[0]!;
    assert.equal(line.lineId, order.lines[0]!.id);
    assert.deepEqual(
      [line.plannedPackages, line.effectivePackages, line.remainingPackages],
      [100, 80, 20],
      'shipments 行级有效量必须与列表行同值',
    );
    assert.deepEqual(
      [line.plannedWeightGrams, line.effectiveWeightGrams, line.remainingWeightGrams],
      [30000000, 24000000, 6000000],
    );
    assert.deepEqual(
      [shipments.plannedPackages, shipments.effectivePackages, shipments.remainingPackages],
      [100, 80, 20],
    );
    // 详情/复核展示的有效量与此同源（corrections.effective）
    assert.deepEqual([order.corrections!.effective.packages, order.corrections!.effective.weightGrams], [80, 24000000]);
    console.log('P15A_SAMPLE corrected=100/80/20 list=summary=export=shipments=true');
  } finally {
    await c.dispose();
  }
});

/** P15-A：短关终态待发为 0，有效已发保留（不得按计划量重算成 20）。 */
test('P15-A 短关终态：有效已发保留、待发归零，列表/合计/shipments 一致', async () => {
  const c = await shipmentFixture();
  try {
    await c.ship(40);
    await c.send(`${c.path}/corrections`, await correctionInput(c, 1, 20)).expect(200);
    const current = await c.current();
    assert.equal(current.status, 'partially_shipped');
    assert.deepEqual([current.corrections!.effective.packages, current.remainingPackages], [20, 80]);
    await c.send(`${c.path}/short-close`, { ...version(current), reason: '剩余不再发货' }).expect(200);
    const query = { keyword: current.orderNo };
    const list = webOutboundListSchema.parse(
      (await c.web.get('/api/v1/web/lists/outbound').query(query).expect(200)).body.data,
    );
    assert.deepEqual(
      [list.items[0]!.plannedPackages, list.items[0]!.actualPackages, list.items[0]!.remainingPackages],
      [100, 20, 0],
    );
    assert.deepEqual(
      [list.summary!.plannedPackages, list.summary!.actualPackages, list.summary!.remainingPackages],
      [100, 20, 0],
    );
    const shipments = shipmentListSchema.parse((await c.web.get(`/api/v1${c.path}/shipments`).expect(200)).body.data);
    assert.deepEqual(
      [
        shipments.lines[0]!.plannedPackages,
        shipments.lines[0]!.effectivePackages,
        shipments.lines[0]!.remainingPackages,
      ],
      [100, 20, 0],
    );
    assert.deepEqual([shipments.remainingPackages, shipments.remainingWeightGrams], [0, 0]);
    console.log('P15A_TERMINAL short_closed=100/20/0 list=summary=shipments=true');
  } finally {
    await c.dispose();
  }
});
