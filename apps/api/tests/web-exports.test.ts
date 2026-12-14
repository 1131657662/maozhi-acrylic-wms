import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { exportFixture, exportInput, exportQueries, waitExport, workbook, evidence } from './export-fixture.ts';
import { stockExportFields } from '@wms/contracts';
import { stockCellText } from '../src/features/web-exports/stock-cells.ts';
import { ownerCapabilityOverview, saveOwnerCapability } from '../src/features/owner-capability/service.ts';
import { actor } from './fixture.ts';
import type ExcelJS from 'exceljs';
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
        } else if (kind === 'stock') {
          // F-09：库存导出以业务编码替代内部商品编码；首列商品名仍按原排序断言，业务编码缺失写「未记录」。
          assert.match(String(sheet.getCell(2, 1).value), new RegExp(first));
          assert.equal(typeof sheet.getCell(2, 2).value, 'string');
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

test('P17-T11 F-09/F-10 库存导出：业务编码替代内部 productCode，未分配待发不写 0', async () => {
  // 契约字段集：不再含内部 productCode，改为业务编码 externalCode。
  const keys = stockExportFields('all').map((field) => field.key);
  assert.equal(keys.includes('productCode'), false);
  assert.ok(keys.includes('externalCode'));
  // 单元格文案：缺失业务编码写「未记录」；分行/未分配待发写「未按批分配」。
  const codeField = { key: 'externalCode', label: '业务编码', width: 32, type: 'text' as const };
  assert.equal(stockCellText('stock', codeField, { externalCode: null }), '未记录');
  assert.equal(stockCellText('stock', codeField, { externalCode: 'EXT-1' }), 'EXT-1');
  const pendingField = { key: 'pending', label: '待发', width: 32, type: 'text' as const };
  assert.equal(
    stockCellText('stock', pendingField, { pendingAllocation: 'unallocated', pending: { packages: 0, weightGrams: 0 } }),
    '未按批分配',
  );
  // 真实导出：job 列与表头用「业务编码」，不出现内部商品编码列。
  const f = await exportFixture(2);
  try {
    const { input } = await exportInput(f, 'stock');
    const job = await f.service.create({ ...input, requestId: randomUUID() }, actor);
    const ready = await waitExport(f, job.id);
    assert.equal(ready.state, 'ready', ready.error ?? '');
    assert.equal(ready.columns.some((column) => column.key === 'productCode'), false);
    assert.ok(ready.columns.some((column) => column.key === 'externalCode' && column.label === '业务编码'));
    const { sheet } = await workbook(f, job.id);
    const header = (sheet.getRow(1).values as unknown[]).map(String);
    assert.ok(header.includes('业务编码'));
    assert.equal(header.includes('商品编码'), false);
    console.log('P17_F09_F10 export_fields=externalCode/unallocated');
  } finally {
    await f.dispose();
  }
});

test('P17-T36 F-08R2 字段配置矩阵（stock）：visible 控列表、exportable 控导出列，互不代偿', async () => {
  const f = await exportFixture(2);
  try {
    const ownerCode = 'DEMO-SUPPLIER';
    // 给种子商品补真实业务编码，便于断言「导出真实值」而不是「未记录」。
    await f.db.run("UPDATE master_products SET external_code=CONCAT('EXT-',code) WHERE code LIKE 'WL-P%'");
    const save = async (visible: boolean, exportable: boolean) => {
      const overview = await ownerCapabilityOverview(f.db, ownerCode);
      await saveOwnerCapability(f.db, {
        ownerCode,
        key: randomUUID(),
        actor,
        input: {
          baseRevision: overview.revision,
          config: {
            schemaVersion: 1,
            product: {
              fields: [
                { fieldKey: 'externalCode', visible, required: false, searchable: false, exportable, sortOrder: 30 },
              ],
              search: { resultFields: ['name', 'model'] },
            },
          },
        },
      });
    };
    const listCodes = async (): Promise<(string | null)[]> =>
      (
        await f.api.get('/api/v1/web/lists/stock').query(exportQueries.stock).set('Cookie', f.cookie).expect(200)
      ).body.data.items.map((row: { externalCode: string | null }) => row.externalCode);
    const exportOnce = async () => {
      const { input } = await exportInput(f, 'stock');
      const job = await f.service.create({ ...input, requestId: randomUUID() }, actor);
      const ready = await waitExport(f, job.id);
      assert.equal(ready.state, 'ready', ready.error ?? '');
      const { sheet } = await workbook(f, job.id);
      return { ready, sheet };
    };
    const exportWithoutCode = async () => {
      const { input } = await exportInput(f, 'stock');
      const job = await f.service.create(
        {
          ...input,
          columns: input.columns.filter((key) => key !== 'externalCode' && key !== 'productCode'),
          requestId: randomUUID(),
        },
        actor,
      );
      const ready = await waitExport(f, job.id);
      assert.equal(ready.state, 'ready', ready.error ?? '');
      const { sheet } = await workbook(f, job.id);
      return { ready, sheet };
    };
    const sheetText = (sheet: ExcelJS.Worksheet) => JSON.stringify(sheet.getSheetValues());
    const header = (sheet: ExcelJS.Worksheet) => (sheet.getRow(1).values as unknown[]).map(String);

    // T/T：列表与导出都显示真实业务编码（默认能力，未配置）。
    assert.ok((await listCodes()).every((code) => typeof code === 'string' && code.startsWith('EXT-')));
    const both = await exportOnce();
    assert.ok(both.ready.columns.some((column) => column.key === 'externalCode'));
    assert.ok(header(both.sheet).includes('业务编码'));
    const codeColumn = both.ready.columns.findIndex((column) => column.key === 'externalCode') + 1;
    assert.match(String(both.sheet.getCell(2, codeColumn).value), /^EXT-WL-P/);

    // F/T：列表不显示（null），但导出仍写真实业务编码（不得写「未记录」）。
    await save(false, true);
    assert.ok((await listCodes()).every((code) => code === null), 'visible=false 列表不显示');
    const hiddenButExportable = await exportOnce();
    assert.ok(hiddenButExportable.ready.columns.some((column) => column.key === 'externalCode'));
    assert.ok(header(hiddenButExportable.sheet).includes('业务编码'));
    const codeColumn2 = hiddenButExportable.ready.columns.findIndex((column) => column.key === 'externalCode') + 1;
    assert.match(String(hiddenButExportable.sheet.getCell(2, codeColumn2).value), /^EXT-WL-P/);
    assert.equal(sheetText(hiddenButExportable.sheet).includes('未记录'), false);

    // T/F（P19）：列表显示真实业务编码；显式请求已关闭的导出列 → 422（不再静默删列）；
    // 移除该列后导出成功且不出现业务编码列/值。
    await save(true, false);
    assert.ok((await listCodes()).every((code) => typeof code === 'string' && code.startsWith('EXT-')));
    const closedInput = (await exportInput(f, 'stock')).input;
    await assert.rejects(f.service.create({ ...closedInput, requestId: randomUUID() }, actor), {
      code: 'OWNER_FIELD_NOT_EXPORTABLE',
    });
    const visibleButClosed = await exportWithoutCode();
    assert.equal(visibleButClosed.ready.columns.some((column) => column.key === 'externalCode'), false);
    assert.equal(header(visibleButClosed.sheet).includes('业务编码'), false);
    assert.equal(sheetText(visibleButClosed.sheet).includes('EXT-WL-P'), false);

    // F/F：列表不显示；显式导出仍 422，移除该列后导出不含业务编码列/值。
    await save(false, false);
    assert.ok((await listCodes()).every((code) => code === null));
    const closedInput2 = (await exportInput(f, 'stock')).input;
    await assert.rejects(f.service.create({ ...closedInput2, requestId: randomUUID() }, actor), {
      code: 'OWNER_FIELD_NOT_EXPORTABLE',
    });
    const closed = await exportWithoutCode();
    assert.equal(closed.ready.columns.some((column) => column.key === 'externalCode'), false);
    assert.equal(sheetText(closed.sheet).includes('EXT-WL-P'), false);
    console.log('P17_F08R2/P19 TT=both FT=exportReal TF=explicit422+withoutColumn FF=explicit422+withoutColumn');
  } finally {
    await f.dispose();
  }
});
