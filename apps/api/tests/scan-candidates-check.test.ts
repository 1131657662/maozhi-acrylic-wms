import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  PAYLOAD_TOO_LARGE_MESSAGE,
  scanCheckReasonText,
  type ScanCandidateCheckItem,
} from '@wms/contracts';
import { countingFixture } from './scan-workbench-fixture.ts';
import { addV1Fixture } from './catalog-fixture.ts';

const path = '/api/v1/outbound/DEMO-001/scan-candidates/check';

async function snapshot(c: Awaited<ReturnType<typeof countingFixture>>) {
  return {
    facts: Number((await c.db.get('SELECT COUNT(*) n FROM scan_facts'))?.n),
    log: Number((await c.db.get("SELECT COUNT(*) n FROM operation_log WHERE action LIKE 'scan.%'"))?.n),
    stock: (await c.db.all('SELECT * FROM stock_aggregate')).map((row) => JSON.stringify(row)).sort(),
  };
}

test('F11 batch candidate check: per-row reasons equal per-barcode GET, read-only, no merge/loss', async () => {
  const c = await countingFixture();
  try {
    for (const [barcode, product] of [
      ['CHECK-AVAIL', 'ACR-032'],
      ['CHECK-OTHER', 'SECOND'],
      ['CHECK-NOMAPPED', 'SPEC-UNKNOWN'],
      ['AB', 'ACR-032'],
    ] as const)
      await addV1Fixture(c.db, { barcode, product, tonnes: '0.3000' });
    await c.post({ barcode: 'DEMO-032-11', productCode: 'ACR-032', source: 'manual' }).expect(200);
    const revoked = await c
      .post({ barcode: 'DEMO-032-12', productCode: 'ACR-032', source: 'manual' })
      .expect(200);
    await c.web
      .delete(`/api/v1/outbound/DEMO-001/scan-records/${revoked.body.data.recordId}`)
      .set('Origin', 'http://127.0.0.1:5173')
      .set('Idempotency-Key', randomUUID())
      .expect(200);
    const before = await snapshot(c);
    const barcodes = [
      'CHECK-AVAIL',
      'DEMO-032-11',
      'DEMO-032-12',
      'CHECK-OTHER',
      'CHECK-NOMAPPED',
      'MISSING-X',
      'AB',
      'bad format!',
      'CHECK-AVAIL',
      'bad format!',
    ];
    const checked = await c.web.post(path).send({ productCode: 'ACR-032', barcodes }).expect(200);
    const items: ScanCandidateCheckItem[] = checked.body.data.items;
    assert.deepEqual(
      items.map((item) => item.barcode),
      barcodes,
    );
    assert.deepEqual(
      items.map((item) => item.reasonCode),
      [
        'available',
        'already_recorded',
        'already_recorded',
        'not_in_order',
        'unmapped',
        'not_in_order',
        'available',
        'bad_format',
        'duplicate_in_request',
        'duplicate_in_request',
      ],
    );
    assert.ok(items.every((item) => item.reason === scanCheckReasonText[item.reasonCode]));
    assert.ok(items.every((item) => item.acceptable === (item.reasonCode === 'available')));
    // 与旧逐条 GET 的精确命中结果逐条比较；格式非法与请求内重复走旧客户端的本地判定，不发请求。
    const statusMap = { available: 'available', recorded: 'already_recorded', revoked: 'already_recorded' } as const;
    for (const item of items.filter(
      (entry) => entry.reasonCode !== 'bad_format' && entry.reasonCode !== 'duplicate_in_request',
    )) {
      if (item.reasonCode === 'unmapped') {
        // P24：未映射条码不进入有效候选列表（可查资料但不能作为有效扫码项）。
        const response = await c.web
          .get(`/api/v1/outbound/DEMO-001/scan-candidates?query=${encodeURIComponent(item.barcode)}&productCode=ACR-032`)
          .expect(200);
        assert.equal(
          response.body.data.items.find((candidate: { barcode: string }) => candidate.barcode === item.barcode),
          undefined,
          item.barcode,
        );
        continue;
      }
      const response = await c.web
        .get(`/api/v1/outbound/DEMO-001/scan-candidates?query=${encodeURIComponent(item.barcode)}&productCode=ACR-032`)
        .expect(200);
      const found = response.body.data.items.find(
        (candidate: { barcode: string }) => candidate.barcode === item.barcode,
      );
      const expected = found
        ? statusMap[found.status as keyof typeof statusMap]
        : 'not_in_order';
      assert.equal(item.reasonCode, expected, item.barcode);
    }
    assert.deepEqual(await snapshot(c), before);
    console.log('F11_CHECK equivalence=ok reasons=5 read_only=true');
  } finally {
    await c.dispose();
  }
});

test('F11 batch candidate check: 100 cap, default 10 KiB limit, product guard, Web read auth', async () => {
  const c = await countingFixture();
  try {
    const hundred = Array.from({ length: 100 }, (_, index) => `BULK-${index}`);
    const accepted = await c.web.post(path).send({ productCode: 'ACR-032', barcodes: hundred }).expect(200);
    assert.equal(accepted.body.data.items.length, 100);
    assert.deepEqual(
      accepted.body.data.items.map((item: ScanCandidateCheckItem) => item.barcode),
      hundred,
    );
    const over = await c.web
      .post(path)
      .send({ productCode: 'ACR-032', barcodes: [...hundred, 'BULK-100'] })
      .expect(422);
    assert.equal(over.body.code, 'VALIDATION_ERROR');
    await c.web.post(path).send({ productCode: 'ACR-032', barcodes: [] }).expect(422);
    await c.web.post(path).send({ productCode: 'ACR-032', barcodes: ['BULK-0'], extra: 1 }).expect(422);
    await c.web
      .post('/api/v1/outbound/NO-SUCH-ORDER/scan-candidates/check')
      .send({ productCode: 'ACR-032', barcodes: ['BULK-0'] })
      .expect(404);
    const mismatch = await c.web
      .post(path)
      .send({ productCode: 'OUTSIDE', barcodes: ['BULK-0'] })
      .expect(422);
    assert.equal(mismatch.body.code, 'PRODUCT_MISMATCH');
    assert.equal(mismatch.body.data.products.length, 2);
    const oversized = Array.from({ length: 100 }, (_, index) => `BULK-${index}-${'X'.repeat(200)}`);
    const tooLarge = await c.web
      .post(path)
      .send({ productCode: 'ACR-032', barcodes: oversized })
      .expect(413);
    assert.equal(tooLarge.body.code, 'PAYLOAD_TOO_LARGE');
    assert.equal(tooLarge.body.message, PAYLOAD_TOO_LARGE_MESSAGE);
    await c.api.post(path).send({ productCode: 'ACR-032', barcodes: ['BULK-0'] }).expect(401);
    const pda = await c.api
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'pda' })
      .expect(200);
    await c.api
      .post(path)
      .set('Authorization', `Bearer ${pda.body.data.token}`)
      .send({ productCode: 'ACR-032', barcodes: ['BULK-0'] })
      .expect(403);
    const web = await c.api
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    assert.equal(web.body.data.token, undefined);
    // 只读接口：登录 Web 会话无需同源写校验（与逐条 GET 一致）。
    await c.web.post(path).send({ productCode: 'ACR-032', barcodes: ['BULK-0'] }).expect(200);
    console.log('F11_CHECK cap=100 limit_10KiB=413 auth=web-read');
  } finally {
    await c.dispose();
  }
});
