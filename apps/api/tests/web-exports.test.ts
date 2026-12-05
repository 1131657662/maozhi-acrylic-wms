import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { exportFixture, exportInput, waitExport, workbook, evidence } from './export-fixture.ts';
import { actor } from './fixture.ts';
import type { WebListKind } from '@wms/contracts';

test('入出库单号移动后 CSV 在单号列标合计，保留首列包数', async () => {
  const f = await exportFixture(2);
  try {
    for (const kind of ['inbound', 'outbound'] as const) {
      const { input } = await exportInput(f, kind);
      const packages = kind === 'inbound' ? 'packages' : 'plannedPackages';
      const number = kind === 'inbound' ? 'receiptNo' : 'orderNo';
      await assert.rejects(f.service.create({ ...input, columns: [packages] }, actor), { code: 'EXPORT_COLUMNS' });
      const job = await f.service.create({
        ...input, requestId: randomUUID(), format: 'csv', columns: [packages, number],
      }, actor);
      const end = await waitExport(f, job.id);
      assert.equal(end.state, 'ready', end.error ?? '');
      const csv = await readFile((await f.service.download(job.id)).path, 'utf8');
      assert.equal(csv.trimEnd().split('\r\n').at(-1), '4,合计（2 条）');
    }
  } finally {
    await f.dispose();
  }
});

for (const kind of ['inbound', 'outbound', 'stock', 'audit'] as WebListKind[]) {
  test(`B1b2 ${kind}: all/page/selected export exact records and typed cells`, async () => {
    const f = await exportFixture();
    try {
      for (const scope of ['all', 'page', 'selected'] as const) {
        const { input, page } = await exportInput(f, kind, scope);
        if (scope === 'selected')
          input.selected = [page.items[0], page.items[3]].map((row) => ({
            id: String(row.id),
            token: page.rowTokens[String(row.id)],
          }));
        const result = await f.api
          .post('/api/v1/web/exports')
          .set('Cookie', f.cookie)
          .set('Origin', 'http://localhost:5173')
          .send(input)
          .expect(202);
        const job = await waitExport(f, result.body.data.id);
        assert.equal(job.state, 'ready', job.error ?? '');
        const { sheet } = await workbook(f, job.id);
        const count = scope === 'all' ? 240 : scope === 'page' ? 20 : 2;
        assert.equal(job.total, count);
        assert.equal(sheet.rowCount, count + 2);
        assert.deepEqual(
          (sheet.getRow(1).values as unknown[]).slice(1),
          job.columns.map((c) => c.label),
        );
        const first = scope === 'all' ? '000000' : '000020';
        const idColumn = kind === 'stock' || kind === 'audit' ? 2 : 1;
        if (kind === 'audit') {
          assert.equal(sheet.getCell(2, idColumn).value, '未记录');
          assert.equal(sheet.getCell(2, 4).value, '未识别');
          assert.equal(sheet.getCell(2, 3).value, 'owner');
          assert.equal(
            job.columns.some((column) => column.key === 'traceId'),
            false,
          );
          assert.equal(JSON.stringify(sheet.getSheetValues()).includes('WL-TRACE-'), false);
        } else assert.match(String(sheet.getCell(2, idColumn).value), new RegExp(first + '$'));
        if (kind === 'inbound' || kind === 'outbound') {
          const i = input.columns.indexOf('createdAt') + 1;
          assert.ok(sheet.getCell(2, i).value instanceof Date);
          assert.equal(sheet.getColumn(i).numFmt, 'yyyy-mm-dd hh:mm:ss');
        }
        if (kind !== 'audit') {
          const key = kind === 'outbound' ? 'plannedWeightGrams' : 'weightGrams';
          const i = input.columns.indexOf(key) + 1;
          assert.equal(sheet.getCell(2, i).value, 0.6);
          assert.equal(sheet.getColumn(i).numFmt, '0.0000');
          assert.equal(Number(job.totals[key]), count * 0.6);
        }
        await evidence('B1B2_SCOPE', {
          kind,
          scope,
          rows: count,
          last: String(sheet.getCell(count + 1, idColumn).value),
          totals: job.totals,
          sha256: job.sha256,
        });
      }
    } finally {
      await f.dispose();
    }
  });
}
test('B1b2 stale selected rows reject, unauthorized channels cannot export', async () => {
  const f = await exportFixture();
  try {
    const { input, page } = await exportInput(f, 'stock', 'selected');
    input.selected = [{ id: page.items[0].id, token: page.rowTokens[page.items[0].id] }];
    await f.db.run("UPDATE stock_aggregate SET packages=3 WHERE product_code='WL-P000020'");
    const fresh = await f.api.get('/api/v1/web/lists/stock').query(input.query).set('Cookie', f.cookie);
    input.viewToken = fresh.body.data.viewToken;
    const job = await f.service.create(input, actor);
    const end = await waitExport(f, job.id);
    assert.equal(end.errorCode, 'EXPORT_VIEW_CHANGED');
    await assert.rejects(f.service.download(job.id));
    await f.api.post('/api/v1/web/exports').send(input).expect(401);
    for (const channel of ['pda', 'miniapp']) {
      const login = await f.api
        .post('/api/v1/auth/login')
        .send({ username: 'owner', password: 'test-only-password', channel });
      await f.api
        .post('/api/v1/web/exports')
        .set('Authorization', `Bearer ${login.body.data.token}`)
        .send({ ...input, requestId: randomUUID() })
        .expect(403);
    }
    await evidence('B1B2_STALE', { code: end.errorCode, partialDownload: false, anonymous: 401, mobile: 403 });
  } finally {
    await f.dispose();
  }
});

test('P3-3b2b-2 T4-F4 layer=all 库存导出列名标「合计」，聚合层导出保持原列名', async () => {
  const f = await exportFixture(30);
  try {
    const all = await exportInput(f, 'stock');
    const allJob = await f.service.create(all.input, actor);
    const allReady = await waitExport(f, allJob.id);
    assert.equal(allReady.state, 'ready', allReady.error ?? '');
    const allSheets = await workbook(f, allJob.id);
    const allHeader = (allSheets.sheet.getRow(1).values as unknown[]).slice(1).map(String);
    assert.ok(allHeader.includes('库存包数（合计）'), JSON.stringify(allHeader));
    assert.ok(allHeader.includes('库存重量（吨，合计）'), JSON.stringify(allHeader));

    const query = { ...all.input.query, layer: 'aggregate' };
    const list = await f.api.get('/api/v1/web/lists/stock').query(query).set('Cookie', f.cookie).expect(200);
    const aggregate = await f.service.create(
      { ...all.input, requestId: randomUUID(), query, viewToken: list.body.data.viewToken },
      actor,
    );
    const aggregateReady = await waitExport(f, aggregate.id);
    assert.equal(aggregateReady.state, 'ready', aggregateReady.error ?? '');
    const aggregateSheets = await workbook(f, aggregate.id);
    const aggregateHeader = (aggregateSheets.sheet.getRow(1).values as unknown[]).slice(1).map(String);
    assert.ok(aggregateHeader.includes('库存包数'), JSON.stringify(aggregateHeader));
    assert.ok(!aggregateHeader.includes('库存包数（合计）'), JSON.stringify(aggregateHeader));
  } finally {
    await f.dispose();
  }
});
