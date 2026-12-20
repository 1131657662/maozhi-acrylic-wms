import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import {
  detailSchema,
  exportJobSchema,
  tripListSchema,
  type ExportRequest,
  type WebOutboundRow,
} from '@wms/contracts';
import { fixture, actor } from './fixture.ts';
import { login } from '../src/features/auth/service.ts';
import { webExports } from '../src/features/web-exports/service.ts';
import ExcelJS from 'exceljs';

async function setup() {
  const f = await fixture();
  await f.db.run(
    "UPDATE stock_aggregate SET packages=400,weight_tonnes='120.0000' WHERE product_code='ACR-032'",
  );
  const web = request.agent(f.app);
  await web
    .post('/api/v1/auth/login')
    .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
    .expect(200);
  const session = await login(
    f.db,
    { username: 'owner', password: 'test-only-password', channel: 'web' },
    { username: 'owner', traceId: 'p21-export' },
  );
  const service = await webExports(f.db);
  const send = (path: string, input: object, method: 'post' | 'patch' = 'post', key = randomUUID()) => {
    const body = method === 'post' && /\/confirm$/.test(path) && input && !('containerType' in input)
      ? { ...input, containerType: 'large' } : input;
    return web[method](`/api/v1${path}`).set('Origin', 'http://127.0.0.1:5173').set('Idempotency-Key', key).send(body);
  };
  const order = (id: string) =>
    web.get(`/api/v1/outbound/${id}`).expect(200).then((r) => detailSchema.parse(r.body.data));
  const tripsOf = async (id: string) =>
    tripListSchema.parse((await web.get(`/api/v1/outbound/${id}/trips`).expect(200)).body.data);
  const createOrder = async (orderNo: string, planContainerNo?: string, vehicleNo = 'P21EXP-VH') => {
    const res = await send('/outbound', {
      orderNo,
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo,
      ...(planContainerNo === undefined ? {} : { containerNo: planContainerNo }),
      lines: [{ productCode: 'ACR-032', plannedPackages: 20, plannedWeightGrams: 6000000 }],
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return detailSchema.parse(res.body.data);
  };
  const start = async (orderId: string, options: { vehicleNo?: string; containerNo?: string | null } = {}) => {
    const d = await order(orderId);
    return tripListSchema.parse(
      (
        await send(`/outbound/${orderId}/trips`, { revision: d.revision, digest: d.digest, ...options }).expect(200)
      ).body.data,
    );
  };
  const confirm = async (orderId: string, tripId: string, packages = 5) => {
    const t = await tripsOf(orderId);
    const d = await order(orderId);
    const res = await send(`/outbound/${orderId}/confirm`, {
      revision: t.revision,
      digest: t.digest,
      tripId,
      lines: [{ lineId: d.lines[0]!.id, actualPackages: packages, actualWeightGrams: packages * 300000 }],
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  };
  const cancel = async (orderId: string, tripId: string) => {
    const t = await tripsOf(orderId);
    await send(`/outbound/${orderId}/trips/${tripId}/cancel`, {
      revision: t.revision,
      digest: t.digest,
      reason: '空车取消',
    }).expect(200);
  };
  return { ...f, web, service, cookie: `wms_session=${session.token}`, send, order, tripsOf, createOrder, start, confirm, cancel };
}

async function waitJob(service: Awaited<ReturnType<typeof webExports>>, id: string) {
  for (let i = 0; i < 1000; i++) {
    const job = exportJobSchema.parse(await service.get(id));
    if (job.state !== 'running' && !(await service.current())) return job;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('export timeout');
}

async function downloadSheet(service: Awaited<ReturnType<typeof webExports>>, id: string) {
  const file = await service.download(id);
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file.path);
  return book.worksheets[0]!;
}

test('P21 导出：出库一行一单、有效趟次完整对应文本（单趟无前缀/多趟第N趟/全空逐趟 —/无有效趟回退计划）、柜号空值 —、数量不重复', async () => {
  const c = await setup();
  try {
    // A：2 有效趟，V1/C1 + V2/空（柜号默认空）。
    const a = await c.createOrder('P21EXP-A', 'PE-C0');
    const a1 = await c.start(a.id, { vehicleNo: 'V1', containerNo: 'C1' });
    await c.confirm(a.id, a1.current!.id);
    const a2 = await c.start(a.id, { vehicleNo: 'V2' });
    await c.confirm(a.id, a2.current!.id);
    // B：3 有效趟同车同柜。
    const b = await c.createOrder('P21EXP-B', 'PE-B0');
    for (let i = 0; i < 3; i++) {
      const started = await c.start(b.id, { vehicleNo: 'VB', containerNo: 'CB' });
      await c.confirm(b.id, started.current!.id);
    }
    // C：2 有效趟均无柜号、计划柜号非空。
    const cc = await c.createOrder('P21EXP-C', 'PE-C0');
    const c1 = await c.start(cc.id, { vehicleNo: 'VC1', containerNo: null });
    await c.confirm(cc.id, c1.current!.id);
    const c2 = await c.start(cc.id, { vehicleNo: 'VC2' });
    await c.confirm(cc.id, c2.current!.id);
    // D：1 有效趟无柜号（单趟无前缀，柜号 — 不回退计划）。
    const d = await c.createOrder('P21EXP-D', 'PE-D0');
    const d1 = await c.start(d.id, { vehicleNo: 'VD1', containerNo: null });
    await c.confirm(d.id, d1.current!.id);
    // E：无趟次 → 回退表头车号/计划柜号。
    await c.createOrder('P21EXP-E', 'PE-E0', 'P21EXP-VE');
    // F：仅取消趟 → 无有效趟 → 回退表头车号/计划柜号。
    const f = await c.createOrder('P21EXP-F', 'PE-F0', 'P21EXP-VF');
    const f1 = await c.start(f.id, { containerNo: 'PF-C' });
    await c.cancel(f.id, f1.current!.id);

    const query = { keyword: 'P21EXP', sortBy: 'orderNo', direction: 'asc', page: '1', pageSize: '50' };
    const list = await c.web.get('/api/v1/web/lists/outbound').query(query).expect(200);
    assert.equal(list.body.data.items.length, 6);
    const input: ExportRequest = {
      requestId: randomUUID(),
      kind: 'outbound',
      scope: 'all',
      query,
      columns: ['orderNo', 'vehicleNo', 'containerNo', 'plannedPackages'],
      viewToken: list.body.data.viewToken,
      selected: [],
    };
    const job = await c.service.create(input, actor);
    const end = await waitJob(c.service, job.id);
    assert.equal(end.state, 'ready', end.error ?? '');
    assert.equal(end.total, 6);
    assert.equal(end.processed, 6);
    const sheet = await downloadSheet(c.service, job.id);
    assert.deepEqual((sheet.getRow(1).values as unknown[]).slice(1), ['出库单号', '车号', '柜号', '计划包数']);
    const rows = new Map<string, [string, string, number]>();
    for (let r = 2; r <= 7; r++) {
      const row = sheet.getRow(r);
      rows.set(String(row.getCell(1).value), [
        String(row.getCell(2).value),
        String(row.getCell(3).value),
        Number(row.getCell(4).value),
      ]);
    }
    assert.deepEqual(rows.get('P21EXP-A'), ['第1趟 V1；第2趟 V2', '第1趟 C1；第2趟 —', 20]);
    assert.deepEqual(rows.get('P21EXP-B'), [
      '第1趟 VB；第2趟 VB；第3趟 VB',
      '第1趟 CB；第2趟 CB；第3趟 CB',
      20,
    ]);
    assert.deepEqual(rows.get('P21EXP-C'), ['第1趟 VC1；第2趟 VC2', '第1趟 —；第2趟 —', 20]);
    assert.deepEqual(rows.get('P21EXP-D'), ['VD1', '—', 20]);
    assert.deepEqual(rows.get('P21EXP-E'), ['P21EXP-VE', 'PE-E0', 20]);
    assert.deepEqual(rows.get('P21EXP-F'), ['P21EXP-VF', 'PE-F0', 20]);
    // 行数与列表一致（一单一行）；列表行 trips[] 长度不影响导出行数。
    const byNo = new Map((list.body.data.items as WebOutboundRow[]).map((row) => [row.orderNo, row]));
    assert.equal((byNo.get('P21EXP-B') as WebOutboundRow).trips.length, 3);
    assert.equal((byNo.get('P21EXP-A') as WebOutboundRow).tripContainerSummary, 'C1');
    assert.equal((byNo.get('P21EXP-C') as WebOutboundRow).tripContainerSummary, '—');
    assert.equal((byNo.get('P21EXP-E') as WebOutboundRow).tripContainerSummary, null);
    assert.equal((byNo.get('P21EXP-F') as WebOutboundRow).tripContainerSummary, null);
    console.log('P21_ExportOutbound rows=6 one_per_order=yes text=ok all_empty_by_trip=ok fallback_plan=yes planned_once=20');
  } finally {
    await c.dispose();
  }
});

test('P21 导出：入库柜号列输出值/空值 —；标签车号/柜号', async () => {
  const c = await setup();
  try {
    const createInbound = async (receiptNo: string, containerNo?: string) => {
      const res = await c.send('/inbound', {
        receiptNo,
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: 'P21IN-V',
        ...(containerNo === undefined ? {} : { containerNo }),
        lines: [{ productCode: 'ACR-032', packages: 2, weightGrams: 600000 }],
      });
      assert.equal(res.status, 200, JSON.stringify(res.body));
    };
    await createInbound('P21IN-A', 'IN-EXP-1');
    await createInbound('P21IN-B');
    const query = { keyword: 'P21IN', sortBy: 'receiptNo', direction: 'asc', page: '1', pageSize: '50' };
    const list = await c.web.get('/api/v1/web/lists/inbound').query(query).expect(200);
    assert.equal(list.body.data.items.length, 2);
    const input: ExportRequest = {
      requestId: randomUUID(),
      kind: 'inbound',
      scope: 'all',
      query,
      columns: ['receiptNo', 'vehicleNo', 'containerNo'],
      viewToken: list.body.data.viewToken,
      selected: [],
    };
    const job = await c.service.create(input, actor);
    const end = await waitJob(c.service, job.id);
    assert.equal(end.state, 'ready', end.error ?? '');
    const sheet = await downloadSheet(c.service, job.id);
    assert.deepEqual((sheet.getRow(1).values as unknown[]).slice(1), ['入库单号', '车号', '柜号']);
    const rows = new Map<string, [string, string]>();
    for (let r = 2; r <= 3; r++) {
      const row = sheet.getRow(r);
      rows.set(String(row.getCell(1).value), [String(row.getCell(2).value), String(row.getCell(3).value)]);
    }
    assert.deepEqual(rows.get('P21IN-A'), ['P21IN-V', 'IN-EXP-1']);
    assert.deepEqual(rows.get('P21IN-B'), ['P21IN-V', '—']);
    console.log('P21_ExportInbound header=车号/柜号 value=ok empty=—');
  } finally {
    await c.dispose();
  }
});
