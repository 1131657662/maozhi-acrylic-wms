import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { shanghaiToday } from '@wms/contracts';
import { actor, fixture } from './fixture.ts';
import { newPlan, newReceipt, numberingFixture } from './numbering-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { readStockAsOf } from '../src/features/stock/as-of.ts';
import { exportStockAsOf, previewStockAsOf } from '../src/features/stock/as-of-export.ts';
import { readStockAsOfModelOptions } from '../src/features/stock/as-of-models.ts';
import { ownerCapabilityOverview, saveOwnerCapability } from '../src/features/owner-capability/service.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';
import type { Database } from '../src/db/mysql.ts';

/**
 * P19-T2 截止库存/导出后端验收：
 * 精确 productCodes/cells、range 业务化、批次/实桶来源提示、versionToken v2 全量明细与字段配置、
 * export-preview 服务端全量分组（>200 行）、model-options 型号候选、Excel 冻结/换行/合计格式。
 * 全部为只读断言（除必要夹具写入）；不新增迁移/写链。
 */
function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}
function previousMonthEnd(today: string): string {
  return shiftDay(`${today.slice(0, 7)}-01`, -1);
}

async function seedProduct(
  db: Database,
  code: string,
  name: string,
  model: string,
  externalCode: string | null,
  options: { owner?: string; categoryCode?: string } = {},
) {
  await db.run(
    `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_model,
      model,external_code,source_del_flag,inventory_eligible,origin_kind,category_code)
     VALUES(?,UUID(),?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',NULL,?,?,0,1,'legacy',?)`,
    [
      code,
      options.owner ?? 'DEMO-SUPPLIER',
      name,
      model,
      externalCode,
      options.categoryCode ?? null,
    ],
  );
}

async function inboundProduct(
  db: Database,
  businessDate: string,
  productCode: string,
  packages: number,
  weightGrams: number,
) {
  const receipt = await createInbound(
    db,
    {
      supplierCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      businessDate,
      lines: [{ productCode, packages, weightGrams }],
    },
    randomUUID(),
    actor,
  );
  await confirmInbound(db, receipt.id, randomUUID(), actor);
  return receipt;
}

async function fingerprint(db: Database) {
  return {
    aggregate: await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
    journal: await db.all('SELECT * FROM stock_journal ORDER BY id'),
    audit: await db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
  };
}

async function seedCloseSnapshot(db: Database, period: string, rows: [string, string, string, number, string][]) {
  await db.run(
    `INSERT INTO accounting_periods(period,status,closed_at,closed_by,version,created_at,updated_at)
     VALUES(?,?,UTC_TIMESTAMP(3),?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [period, 'closed', 'tester'],
  );
  const snapshotId = randomUUID();
  const packages = rows.reduce((sum, row) => sum + row[3], 0);
  const weight = rows.reduce((sum, row) => sum + Number(row[4]), 0).toFixed(4);
  await db.run(
    `INSERT INTO accounting_period_snapshots(id,period,snapshot_version,snapshot_at,closed_at,closed_by,
      line_count,total_packages,total_weight_tonnes)
     VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),?,?,?,?)`,
    [snapshotId, period, 'tester', rows.length, packages, weight],
  );
  for (const [warehouseCode, ownerCode, productCode, packageCount, tonnesText] of rows)
    await db.run(
      `INSERT INTO accounting_period_snapshot_lines(snapshot_id,warehouse_code,owner_code,product_code,packages,weight_tonnes)
       VALUES(?,?,?,?,?,?)`,
      [snapshotId, warehouseCode, ownerCode, productCode, packageCount, tonnesText],
    );
  return snapshotId;
}

async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Uint8Array.from(buffer).buffer);
  return book;
}

function cellKey(ownerCode: string, warehouseCode: string, productCode: string): string {
  return JSON.stringify([ownerCode, warehouseCode, productCode]);
}

test('P19/P20 截止精确商品/组合：productCodes 003≠1003、cells 命中/无余额/身份不存在/未知码 422、range 业务化、来源提示', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await seedProduct(c.db, '003', '丙款', '型号丙', 'E-丙');
    await seedProduct(c.db, '1003', '丁款', '型号丁', 'E-丁');
    await seedProduct(c.db, 'PZERO', '零款', '型号零', 'E-零');
    await seedProduct(c.db, 'PABSENT', '无库存身份款', '型号无', 'E-无');
    await inboundProduct(c.db, previousEnd, '003', 1, 302500);
    await inboundProduct(c.db, previousEnd, '1003', 1, 252500);
    // P20-24：PZERO 有合法库存主数据且有库存身份行（0 库存）→ 截止日无余额 → noBalanceCells；
    // PABSENT 只有主数据、当前库存数据集无身份（无聚合/桶行）→ absentCells。
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', productCode: 'PZERO', packages: 0, tonnes: '0.0000' });
    const before = await fingerprint(c.db);

    const all = await readStockAsOf(c.db, { date: previousEnd });
    assert.equal(all.total, 2, '基准：两笔截止行');
    // 精确商品身份：003 不得命中 1003，反之亦然。
    const only003 = await readStockAsOf(c.db, { date: previousEnd, productCodes: ['003'] });
    assert.deepEqual(
      only003.rows.map((row) => row.productCode),
      ['003'],
      'productCodes 精确身份过滤',
    );
    assert.equal(only003.total, 1);
    const only1003 = await readStockAsOf(c.db, { date: previousEnd, productCodes: ['1003'] });
    assert.deepEqual(
      only1003.rows.map((row) => row.productCode),
      ['1003'],
    );
    // 旧 product 文本模糊语义保留：'003' 同时命中 003 与 1003。
    const fuzzy = await readStockAsOf(c.db, { date: previousEnd, product: '003' });
    assert.deepEqual(fuzzy.rows.map((row) => row.productCode).sort(), ['003', '1003']);
    // P24 修正：真实业务商品编码（非内部 UUID）参与综合搜索；精确 003 不命中 1003。
    const byProductCode = await readStockAsOf(c.db, {
      date: previousEnd,
      searchText: '003',
      searchField: 'productCode',
    });
    assert.deepEqual(byProductCode.rows.map((row) => row.productCode).sort(), ['003', '1003']);
    const byProductCodeExact = await readStockAsOf(c.db, {
      date: previousEnd,
      searchText: '003',
      searchField: 'productCode',
      searchExact: true,
    });
    assert.deepEqual(
      byProductCodeExact.rows.map((row) => row.productCode),
      ['003'],
      '商品编码字段精确搜索命中 003 且不命中 1003',
    );
    // 超限 422。
    await assert.rejects(
      readStockAsOf(c.db, {
        date: previousEnd,
        productCodes: Array.from({ length: 201 }, (_, index) => `P-${index}`),
      }),
      { code: 'STOCK_AS_OF_SCOPE_INVALID' },
    );

    // 精确组合 cells：仓库+货主+商品；全部层匹配。
    const selected = [cellKey('DEMO-SUPPLIER', 'DEMO-WH', '003')];
    const byCells = await readStockAsOf(c.db, { date: previousEnd, cells: selected });
    assert.deepEqual(
      byCells.rows.map((row) => row.productCode),
      ['003'],
      'cells 精确组合过滤',
    );
    assert.deepEqual(byCells.cellsMeta, {
      requested: 1,
      matched: 1,
      absentCells: [],
      noBalanceCells: [],
      outOfScopeCells: [],
    });
    // 无余额行（库存身份存在但截止日无余额）与身份不存在（主数据合法但无库存身份）分开；
    // P20-24：未知/不可库存主数据（NO-SUCH）改为入口 422，无部分行。
    const meta = await readStockAsOf(c.db, {
      date: previousEnd,
      cells: [
        JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'PZERO']),
        JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'PABSENT']),
      ],
    });
    assert.equal(meta.rows.length, 0);
    assert.equal(meta.cellsMeta?.requested, 2);
    assert.equal(meta.cellsMeta?.matched, 0);
    assert.deepEqual(
      meta.cellsMeta?.noBalanceCells.map((cell) => cell.productCode),
      ['PZERO'],
      '有效身份但无余额行',
    );
    assert.deepEqual(
      meta.cellsMeta?.absentCells.map((cell) => cell.productCode),
      ['PABSENT'],
      '合法主数据但当前库存数据集无身份 → absentCells',
    );
    for (const unknown of [
      JSON.stringify(['NO-OWNER', 'DEMO-WH', '003']),
      JSON.stringify(['DEMO-SUPPLIER', 'NO-WH', '003']),
      JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'NO-SUCH']),
    ])
      await assert.rejects(readStockAsOf(c.db, { date: previousEnd, cells: [unknown] }), {
        code: 'STOCK_AS_OF_CELLS_INVALID',
      });
    // 未知/身份不存在组合均在入口 422，禁止导出/预览；无余额组合按实际返回行导出（不伪造 0 行）。
    await assert.rejects(
      exportStockAsOf(c.db, {
        date: previousEnd,
        cells: [JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'NO-SUCH'])],
      }),
      { code: 'STOCK_AS_OF_CELLS_INVALID' },
    );
    await assert.rejects(
      previewStockAsOf(c.db, {
        date: previousEnd,
        cells: [JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'NO-SUCH'])],
      }),
      { code: 'STOCK_AS_OF_CELLS_INVALID' },
    );
    const noBalanceExport = await exportStockAsOf(c.db, {
      date: previousEnd,
      cells: [JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'PZERO'])],
    });
    assert.ok(noBalanceExport.buffer.length > 0, '无余额组合允许导出实际返回行（0 行）');
    // 格式错误 / 超过 200 组合明确 422。
    await assert.rejects(readStockAsOf(c.db, { date: previousEnd, cells: 'not-json' }), {
      code: 'STOCK_AS_OF_CELLS_INVALID',
    });
    await assert.rejects(
      readStockAsOf(c.db, {
        date: previousEnd,
        cells: Array.from({ length: 201 }, (_, index) =>
          JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', `P-${index}`]),
        ),
      }),
      { code: 'STOCK_AS_OF_CELLS_INVALID' },
    );
    // HTTP：cells 以 JSON 字符串传入，与函数路径同结果。
    const httpCells = await c.web
      .get('/api/v1/stock/as-of')
      .query({ date: previousEnd, cells: JSON.stringify([['DEMO-SUPPLIER', 'DEMO-WH', '003']]) })
      .expect(200);
    assert.deepEqual(
      httpCells.body.data.rows.map((row: { productCode: string }) => row.productCode),
      ['003'],
    );
    // F-01：重复 query 参数恰 3 项（每项 JSON 三元组）必须解析为 3 个组合，不能误判成一个三元组。
    const threeCells = [
      JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', '003']),
      JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', '1003']),
      JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'PZERO']),
    ];
    const repeated3 = await readStockAsOf(c.db, { date: previousEnd, cells: threeCells });
    assert.deepEqual(
      repeated3.rows.map((row) => row.productCode).sort(),
      ['003', '1003'],
      '重复 3 参数命中两行而非误判为一个组合',
    );
    assert.deepEqual(repeated3.cellsMeta, {
      requested: 3,
      matched: 2,
      absentCells: [],
      noBalanceCells: [{ ownerCode: 'DEMO-SUPPLIER', warehouseCode: 'DEMO-WH', productCode: 'PZERO' }],
      outOfScopeCells: [],
    });
    const repeatedHttp = await c.web
      .get(
        `/api/v1/stock/as-of?date=${previousEnd}&${threeCells
          .map((cell) => `cells=${encodeURIComponent(cell)}`)
          .join('&')}`,
      )
      .expect(200);
    assert.deepEqual(
      repeatedHttp.body.data.rows.map((row: { productCode: string }) => row.productCode).sort(),
      ['003', '1003'],
    );
    assert.equal(repeatedHttp.body.data.cellsMeta.requested, 3);
    assert.equal(repeatedHttp.body.data.cellsMeta.matched, 2);
    // 重复参数只 1 个三元组仍按 1 个组合；JSON 二维数组 3 项等价。
    const repeatedOne = await c.web
      .get(`/api/v1/stock/as-of?date=${previousEnd}&cells=${encodeURIComponent(threeCells[0]!)}`)
      .expect(200);
    assert.deepEqual(
      repeatedOne.body.data.rows.map((row: { productCode: string }) => row.productCode),
      ['003'],
    );
    assert.equal(repeatedOne.body.data.cellsMeta.requested, 1);
    assert.equal(repeatedOne.body.data.cellsMeta.matched, 1);
    const jsonArray3 = await readStockAsOf(c.db, {
      date: previousEnd,
      cells: JSON.stringify([
        ['DEMO-SUPPLIER', 'DEMO-WH', '003'],
        ['DEMO-SUPPLIER', 'DEMO-WH', '1003'],
        ['DEMO-SUPPLIER', 'DEMO-WH', 'PZERO'],
      ]),
    });
    assert.deepEqual(jsonArray3.cellsMeta, repeated3.cellsMeta);
    // 与 productCodes/from=selection 组合：cells 仍是 3 个，productCodes 再收窄。
    const mixed = await readStockAsOf(c.db, {
      date: previousEnd,
      cells: threeCells,
      productCodes: ['003'],
      from: 'selection',
    });
    assert.deepEqual(mixed.rows.map((row) => row.productCode), ['003']);
    assert.equal(mixed.from, 'selection');
    assert.equal(mixed.cellsMeta?.requested, 3);
    assert.equal(mixed.cellsMeta?.matched, 1);
    assert.deepEqual(
      mixed.cellsMeta?.noBalanceCells.map((cell) => cell.productCode).sort(),
      ['PZERO'],
      'P20-19：PZERO 身份有效且日期范围无余额 → noBalanceCells',
    );
    assert.deepEqual(
      mixed.cellsMeta?.outOfScopeCells.map((cell) => cell.productCode).sort(),
      ['1003'],
      'P20-19：1003 有余额但被 productCodes 筛选排除 → outOfScopeCells，不得进 noBalanceCells',
    );
    // 重复参数 3 项但非 JSON（旧实现会误当三元组）→ 422 格式错误；201 项仍 422。
    await assert.rejects(readStockAsOf(c.db, { date: previousEnd, cells: ['a', 'b', 'c'] }), {
      code: 'STOCK_AS_OF_CELLS_INVALID',
    });
    await assert.rejects(
      readStockAsOf(c.db, {
        date: previousEnd,
        cells: Array.from({ length: 201 }, (_, index) =>
          JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', `R-${index}`]),
        ),
      }),
      { code: 'STOCK_AS_OF_CELLS_INVALID' },
    );

    // range 用业务名称/型号/允许的业务编码，不回显内部 code/货主编码/仓库编码。
    assert.ok(only003.range.includes('丙款'));
    assert.ok(only003.range.includes('型号丙'));
    assert.ok(only003.range.includes('E-丙'));
    for (const hidden of ['003', 'DEMO-WH', 'DEMO-SUPPLIER'])
      assert.equal(only003.range.includes(hidden), false, `range 不应回显内部定位值 ${hidden}`);
    assert.ok(byCells.range.includes('合成仓库'));
    assert.ok(byCells.range.includes('合成货主'));
    assert.ok(byCells.range.includes('丙款'));
    assert.equal(byCells.range.includes('DEMO-WH'), false);
    assert.equal(byCells.range.includes('DEMO-SUPPLIER'), false);

    // 批次/实桶/单层来源附 batchWarning 与 from；查询/已选来源不提示。
    const fromBatch = await readStockAsOf(c.db, { date: previousEnd, from: 'batch', layer: 'all' });
    assert.equal(fromBatch.from, 'batch');
    assert.ok(fromBatch.batchWarning?.includes('整款的全部库存'));
    assert.ok(fromBatch.range.includes('整款的全部库存'));
    for (const source of ['grade', 'bucket', 'layer'] as const) {
      const warned = await readStockAsOf(c.db, { date: previousEnd, from: source });
      assert.equal(warned.from, source);
    assert.ok(warned.batchWarning?.includes('整款的全部库存'), `${source} 来源提示`);
    }
    for (const source of ['query', 'selection', 'model'] as const) {
      const quiet = await readStockAsOf(c.db, { date: previousEnd, from: source });
      assert.equal(quiet.batchWarning, null, `${source} 来源不提示整款范围变化`);
    }
    assert.deepEqual(await fingerprint(c.db), before, '截止查询/预览/导出与 422 校验均零写入');
    console.log(
      `P19_ASOF_EXACT 003=${only003.total} 1003=${only1003.total} cells=${byCells.cellsMeta?.matched} noBalance=PZERO absent=PABSENT unknown=422`,
    );
  } finally {
    await c.dispose();
  }
});

test('P19 版本令牌 v2：同合计换明细 token 必变、旧 token 409、字段配置变化 409、预览也校验', async () => {
  const previousEnd = previousMonthEnd(shanghaiToday());
  const first = await fixture();
  const second = await fixture();
  try {
    await seedProduct(first.db, 'SWAP-A', '换款甲', '型号甲', 'EXT-A');
    await seedProduct(first.db, 'SWAP-B', '换款乙', '型号乙', 'EXT-B');
    await inboundProduct(first.db, previousEnd, 'SWAP-A', 1, 600000);
    await inboundProduct(first.db, previousEnd, 'SWAP-B', 2, 300000);
    const read = await readStockAsOf(first.db, { date: previousEnd });
    assert.equal(read.versionToken.length, 64);
    assert.deepEqual(read.totals, { packages: 3, weightGrams: 900000, productCount: 2 });
    const token = read.versionToken;
    // 同一快照内重复读取令牌稳定；预览同源同版。
    assert.equal((await readStockAsOf(first.db, { date: previousEnd })).versionToken, token);
    const preview = await previewStockAsOf(first.db, { date: previousEnd });
    assert.equal(preview.versionToken, token, '查询与预览同版');
    assert.equal(preview.rowCount, read.total);
    assert.equal(preview.previews.product.rowCount, 2, '服务端全量商品分组');
    assert.deepEqual(preview.previews.reconciliation.totalRow?.[3], '3', '对账合计包数来自全量');
    // 同 token 重试成功（读接口零写入）。
    await exportStockAsOf(first.db, { date: previousEnd, versionToken: token });

    // 字段权限配置（影响导出的有效字段）变化：token 必变、旧 token 409。
    const overview = await ownerCapabilityOverview(first.db, 'DEMO-SUPPLIER');
    await saveOwnerCapability(first.db, {
      ownerCode: 'DEMO-SUPPLIER',
      key: randomUUID(),
      actor,
      input: {
        baseRevision: overview.revision,
        config: {
          schemaVersion: 1,
          product: {
            fields: [
              {
                fieldKey: 'externalCode',
                visible: false,
                required: false,
                searchable: false,
                exportable: true,
                sortOrder: 30,
              },
            ],
            search: { resultFields: ['name', 'model'] },
          },
        },
      },
    });
    const afterField = await readStockAsOf(first.db, { date: previousEnd });
    assert.notEqual(afterField.versionToken, token, '字段配置变化必须改变版本令牌');
    await assert.rejects(exportStockAsOf(first.db, { date: previousEnd, versionToken: token }), {
      code: 'STOCK_AS_OF_STALE',
    });
    await assert.rejects(previewStockAsOf(first.db, { date: previousEnd, versionToken: token }), {
      code: 'STOCK_AS_OF_STALE',
    });
    await exportStockAsOf(first.db, { date: previousEnd, versionToken: afterField.versionToken });
    // 预览带当前 token 校验通过。
    const previewFresh = await previewStockAsOf(first.db, {
      date: previousEnd,
      versionToken: afterField.versionToken,
    });
    assert.equal(previewFresh.versionToken, afterField.versionToken);

    // 同合计换明细（1 包/0.6t 与 2 包/0.3t 在两个商品间互换）：合计不变、token 必变、旧 token 409。
    await seedProduct(second.db, 'SWAP-A', '换款甲', '型号甲', 'EXT-A');
    await seedProduct(second.db, 'SWAP-B', '换款乙', '型号乙', 'EXT-B');
    await inboundProduct(second.db, previousEnd, 'SWAP-A', 2, 300000);
    await inboundProduct(second.db, previousEnd, 'SWAP-B', 1, 600000);
    const swapped = await readStockAsOf(second.db, { date: previousEnd });
    assert.deepEqual(swapped.totals, read.totals, '两款合计不变');
    assert.notEqual(swapped.versionToken, token, '同合计换明细令牌必变（v2 覆盖全量明细）');
    await assert.rejects(exportStockAsOf(second.db, { date: previousEnd, versionToken: token }), {
      code: 'STOCK_AS_OF_STALE',
    });
    await assert.rejects(
      previewStockAsOf(second.db, { date: previousEnd, versionToken: token }),
      { code: 'STOCK_AS_OF_STALE' },
    );
    await exportStockAsOf(second.db, { date: previousEnd, versionToken: swapped.versionToken });
    console.log(
      `P19_ASOF_TOKEN v2=${token.slice(0, 8)} swap=${swapped.versionToken.slice(0, 8)} stale=409 previewToken=409`,
    );
  } finally {
    await first.dispose();
    await second.dispose();
  }
});

test('P19 export-preview 服务端全量分组：210 行同款进入款数/合计/预览与下载文件', async () => {
  const c = await fixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    // 210 个仓库同款：服务端全量分组（不能只按前 200 行）。
    const warehouseCodes = Array.from({ length: 210 }, (_, index) => `W${String(index + 1).padStart(3, '0')}`);
    for (let index = 0; index < warehouseCodes.length; index += 40) {
      const chunk = warehouseCodes.slice(index, index + 40);
      await c.db.run(
        `INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag) VALUES ${chunk
          .map(() => '(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)')
          .join(',')}`,
        chunk.flatMap((code) => [code, `仓_${code}`]),
      );
    }
    await seedCloseSnapshot(
      c.db,
      previousEnd.slice(0, 7),
      warehouseCodes.map((code) => [code, 'DEMO-SUPPLIER', 'ACR-032', 1, '0.1000'] as [string, string, string, number, string]),
    );
    const read = await readStockAsOf(c.db, { date: previousEnd });
    assert.equal(read.total, 210);
    assert.equal(read.totals.packages, 210);
    assert.equal(read.totals.productCount, 1);
    assert.equal(read.basis, 'close_snapshot');

    const preview = await previewStockAsOf(c.db, { date: previousEnd });
    assert.equal(preview.rowCount, 210);
    assert.equal(preview.productCount, 1);
    assert.equal(preview.ownerCount, 1);
    assert.equal(preview.warehouseCount, 210, '210 仓同款全部计入仓库数');
    assert.equal(preview.versionToken, read.versionToken);
    assert.ok(preview.bulkNotice?.includes('210 行'), '大于 5 货主/仓库给 bulkNotice');
    // 三工作表服务端全量分组：商品汇总 1 行（仓库数 210），分仓明细 210 行（前 5 行 + rowCount），对账汇总 1 行。
    assert.equal(preview.previews.product.rowCount, 1);
    assert.equal(preview.previews.product.rows.length, 1);
    assert.equal(preview.previews.product.rows[0]?.[4], '210', '商品汇总仓库数=210');
    assert.equal(preview.previews.product.rows[0]?.[5], '210', '商品汇总包数=210');
    assert.equal(preview.previews.warehouse.rowCount, 210);
    assert.equal(preview.previews.warehouse.rows.length, 5);
    assert.equal(preview.previews.warehouse.totalRow?.[5], '210');
    assert.equal(preview.previews.reconciliation.rowCount, 1);
    assert.deepEqual(preview.previews.reconciliation.totalRow, ['全筛选合计', '1', '210', '210', '21.0000', '0']);

    const file = await exportStockAsOf(c.db, { date: previousEnd });
    const book = await loadWorkbook(file.buffer);
    assert.deepEqual(book.worksheets.map((sheet) => sheet.name), ['对账汇总', '商品汇总', '分仓明细']);
    const productSheet = book.getWorksheet('商品汇总')!;
    assert.equal(productSheet.getRow(9).getCell(5).text, '210', '商品汇总仓库数服务端全量');
    assert.equal(productSheet.getRow(9).getCell(6).text, '210');
    const warehouseSheet = book.getWorksheet('分仓明细')!;
    assert.equal(warehouseSheet.rowCount, 8 + 210 + 1, '三表表头 8 行 + 210 数据行 + 合计行');
    const last = warehouseSheet.getRow(warehouseSheet.rowCount);
    assert.equal(last.getCell(1).text, '全筛选合计');
    assert.equal(last.getCell(6).text, '210');
    assert.equal(last.getCell(7).numFmt, '0.0000');
    console.log(
      `P19_PREVIEW rows=${preview.rowCount} productRows=${preview.previews.product.rowCount} warehouseRows=${preview.previews.warehouse.rowCount} fileRows=${warehouseSheet.rowCount}`,
    );
  } finally {
    await c.dispose();
  }
});

test('P19 model-options 型号候选：实际有记录商品（含仅待确认标注）、搜索与字段权限、未来日期 422、HTTP', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await c.db.run(
      `INSERT INTO master_product_categories(code,name,active,created_at,updated_at)
       VALUES('CAT-A','品类甲',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    );
    await c.db.run(
      `UPDATE master_products SET name='丙款',model='型号丙',external_code='E-丙',category_code='CAT-A'
       WHERE code='ACR-032'`,
    );
    await inboundProduct(c.db, previousEnd, 'ACR-032', 1, 302500);
    await seedProduct(c.db, '003', '丁款', '型号丁', 'E-丁');
    await inboundProduct(c.db, previousEnd, '003', 1, 200000);
    await seedProduct(c.db, 'PEND', '待入款', '型号待', 'E-待');
    await seedProduct(c.db, 'PZERO', '无记录款', '型号零', 'E-零');
    // 内部 UUID 商品编码（新商品默认 code=UUID）：不参与业务商品编码搜索。
    const internalCode = randomUUID();
    await seedProduct(c.db, internalCode, '内部编码款', '型号内', 'E-内');
    await inboundProduct(c.db, previousEnd, internalCode, 1, 150000);
    // 仅待确认（未入账）入库：不应计入截止库存，但要作为候选出现并标注 pendingOnly。
    await createInbound(
      c.db,
      {
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: 'PEND', packages: 1, weightGrams: 100000 }],
      },
      randomUUID(),
      actor,
    );
    const before = await fingerprint(c.db);

    const result = await readStockAsOfModelOptions(c.db, { date: previousEnd, owner: ['DEMO-SUPPLIER'] });
    assert.equal(result.date, previousEnd);
    assert.equal(result.basis, 'recalc');
    assert.equal(result.closeVersion, null);
    const byCode = new Map(result.options.map((option) => [option.productCode, option]));
    assert.deepEqual(
      [...byCode.keys()].sort(),
      ['003', 'ACR-032', internalCode, 'PEND'].sort(),
      '仅当前范围实际有记录 + 仅待确认',
    );
    assert.equal(byCode.has('PZERO'), false, '无记录商品不出现');
    assert.deepEqual(
      {
        productName: byCode.get('ACR-032')?.productName,
        productModel: byCode.get('ACR-032')?.productModel,
        externalCode: byCode.get('ACR-032')?.externalCode,
        ownerName: byCode.get('ACR-032')?.ownerName,
        packages: byCode.get('ACR-032')?.packages,
        weightGrams: byCode.get('ACR-032')?.weightGrams,
        warehouseCount: byCode.get('ACR-032')?.warehouseCount,
        pendingOnly: byCode.get('ACR-032')?.pendingOnly,
      },
      {
        productName: '丙款',
        productModel: '型号丙',
        externalCode: 'E-丙',
        ownerName: '合成货主',
        packages: 1,
        weightGrams: 302500,
        warehouseCount: 1,
        pendingOnly: false,
      },
    );
    const pending = byCode.get('PEND')!;
    assert.equal(pending.pendingOnly, true, '仅待确认商品明确标注');
    assert.equal(pending.packages, 0);
    assert.equal(pending.weightGrams, 0);
    assert.equal(pending.warehouseCount, 0);
    assert.equal(pending.externalCode, 'E-待');
    assert.equal(result.total, 4);

    // 关键词：与综合搜索共用归一化（NFKC/大小写/字段权限）；真实业务商品编码可搜，内部 UUID 不匹配。
    const byModel = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      keyword: '型号丙',
    });
    assert.deepEqual(byModel.options.map((option) => option.productCode), ['ACR-032']);
    const fullwidth = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      keyword: 'Ｅ－丙',
    });
    assert.deepEqual(
      fullwidth.options.map((option) => option.productCode),
      ['ACR-032'],
      'NFKC 全角外部编码可命中业务编码',
    );
    const byProductCode = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      keyword: 'ACR-032',
    });
    assert.deepEqual(
      byProductCode.options.map((option) => option.productCode),
      ['ACR-032'],
      '非内部业务商品编码可参与关键词搜索',
    );
    const by003 = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      keyword: '003',
    });
    assert.deepEqual(by003.options.map((option) => option.productCode), ['003']);
    const byInternalCode = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      keyword: internalCode,
    });
    assert.equal(byInternalCode.total, 0, '内部 UUID 商品编码不匹配');
    const byInternalName = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      keyword: '内部编码款',
    });
    assert.deepEqual(byInternalName.options.map((option) => option.productCode), [internalCode], '内部 UUID 商品仍可按品名搜索');
    // 分页：total 为全量，pageSize 生效。
    const paged = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      page: 2,
      pageSize: 1,
    });
    assert.equal(paged.total, 4);
    assert.equal(paged.options.length, 1);
    // 未来日期 422；省略日期按上海今天。
    await assert.rejects(
      readStockAsOfModelOptions(c.db, {
        date: shiftDay(shanghaiToday(), 1),
        owner: ['DEMO-SUPPLIER'],
      }),
      { code: 'STOCK_AS_OF_FUTURE' },
    );
    const todayOptions = await readStockAsOfModelOptions(c.db, { owner: ['DEMO-SUPPLIER'] });
    assert.equal(todayOptions.date, shanghaiToday());

    // HTTP：Web 会话可读；未来日期 422；匿名 401。
    const http = await c.web
      .get('/api/v1/stock/as-of/model-options')
      .query({ date: previousEnd, owner: 'DEMO-SUPPLIER' })
      .expect(200);
    assert.equal(http.body.data.total, 4);
    assert.ok(http.body.data.options.some((option: { productCode: string }) => option.productCode === 'PEND'));
    await c.web
      .get('/api/v1/stock/as-of/model-options')
      .query({ date: shiftDay(shanghaiToday(), 1), owner: 'DEMO-SUPPLIER' })
      .expect(422);
    await c.api
      .get('/api/v1/stock/as-of/model-options')
      .query({ date: previousEnd, owner: 'DEMO-SUPPLIER' })
      .expect(401);

    // 字段权限：关闭业务编码可见/可搜索后，候选不返回编码，按外部编码关键词不再命中。
    const overview = await ownerCapabilityOverview(c.db, 'DEMO-SUPPLIER');
    await saveOwnerCapability(c.db, {
      ownerCode: 'DEMO-SUPPLIER',
      key: randomUUID(),
      actor,
      input: {
        baseRevision: overview.revision,
        config: {
          schemaVersion: 1,
          product: {
            fields: [
              {
                fieldKey: 'externalCode',
                visible: false,
                required: false,
                searchable: false,
                exportable: false,
                sortOrder: 30,
              },
            ],
            search: { resultFields: ['name', 'model'] },
          },
        },
      },
    });
    const closed = await readStockAsOfModelOptions(c.db, { date: previousEnd, owner: ['DEMO-SUPPLIER'] });
    assert.ok(
      closed.options.every((option) => option.externalCode === null),
      '关闭业务编码可见后候选不返回编码',
    );
    const codeSearch = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      keyword: 'E-丙',
    });
    assert.equal(codeSearch.total, 0, '关闭业务编码搜索后不再命中');
    const nameSearch = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      keyword: '丙款',
    });
    assert.deepEqual(nameSearch.options.map((option) => option.productCode), ['ACR-032']);
    const productCodeSearch = await readStockAsOfModelOptions(c.db, {
      date: previousEnd,
      owner: ['DEMO-SUPPLIER'],
      keyword: 'ACR-032',
    });
    assert.deepEqual(
      productCodeSearch.options.map((option) => option.productCode),
      ['ACR-032'],
      '商品编码为固定业务字段，不受业务编码字段权限关闭影响',
    );
    // 除夹具待确认入库与配置版本外，候选/哈希查询不写库存或流水。
    const after = await fingerprint(c.db);
    assert.deepEqual(after.aggregate, before.aggregate, '候选查询不改库存');
    assert.deepEqual(after.journal, before.journal, '候选查询不改流水');
    console.log(
      `P19_MODEL_OPTIONS total=4 pendingOnly=1 http=200 future=422 fullwidth=1 productCode=1 internalUuid=0 externalCodeClosed=0`,
    );
  } finally {
    await c.dispose();
  }
});

test('P19 Excel 格式：三表冻结表头第 8 行、长型号换行/行高、表头/合计加粗底纹、无公式、legacy 冻结第 1 行', async () => {
  const c = await fixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    const longModel = '长型号规格-LongModel-'.repeat(8);
    await c.db.run(
      `UPDATE master_products SET model=?,external_code='EXT-长型号' WHERE code='ACR-032'`,
      [longModel],
    );
    await inboundProduct(c.db, previousEnd, 'ACR-032', 2, 605000);
    const file = await exportStockAsOf(c.db, { date: previousEnd });
    const book = await loadWorkbook(file.buffer);
    const noFormula = (sheet: ExcelJS.Worksheet) => {
      sheet.eachRow((row) =>
        row.eachCell((cell) => {
          const value = cell.value;
          if (value && typeof value === 'object' && 'formula' in value)
            assert.fail(`${sheet.name} 不应包含公式`);
        }),
      );
    };
    for (const name of ['对账汇总', '商品汇总', '分仓明细']) {
      const sheet = book.getWorksheet(name)!;
      assert.equal(sheet.views[0]?.state, 'frozen', `${name} 冻结表头`);
      assert.equal((sheet.views[0] as { ySplit?: number } | undefined)?.ySplit, 8, `${name} 冻结第 8 行`);
      const header = sheet.getRow(8);
      assert.equal(header.getCell(1).font?.bold, true, `${name} 表头加粗`);
      assert.equal(header.getCell(1).fill?.type, 'pattern', `${name} 表头底纹`);
      const total = sheet.getRow(sheet.rowCount);
      assert.equal(total.getCell(1).text, '全筛选合计');
      assert.equal(total.getCell(1).font?.bold, true, `${name} 合计加粗`);
      assert.equal(total.getCell(1).fill?.type, 'pattern', `${name} 合计底纹`);
      noFormula(sheet);
    }
    // 商品汇总：长型号换行 + 行高；业务编码文本/包数整数/吨数四位保持不变。
    const productSheet = book.getWorksheet('商品汇总')!;
    const productRow = productSheet.getRow(9);
    assert.equal(productRow.getCell(4).text, longModel);
    assert.equal(productRow.getCell(4).alignment?.wrapText, true, '长型号自动换行');
    assert.ok((productRow.height ?? 0) > 15, '长型号行高增加');
    assert.equal(productRow.getCell(2).numFmt, '@', '业务编码文本');
    assert.equal(productRow.getCell(5).numFmt, '0', '仓库数整数');
    assert.equal(productRow.getCell(6).numFmt, '0', '包数整数');
    assert.equal(productRow.getCell(7).numFmt, '0.0000', '吨数四位小数');
    const warehouseSheet = book.getWorksheet('分仓明细')!;
    const warehouseRow = warehouseSheet.getRow(9);
    assert.equal(warehouseRow.getCell(4).text, longModel);
    assert.equal(warehouseRow.getCell(4).alignment?.wrapText, true, '分仓明细长型号换行');
    assert.ok((warehouseRow.height ?? 0) > 15);
    assert.equal(warehouseRow.getCell(7).numFmt, '0.0000');
    // 无 Excel 表对象。
    for (const sheet of book.worksheets)
      assert.equal(Object.keys((sheet as unknown as { tables?: Record<string, unknown> }).tables ?? {}).length, 0);
    // L-01：有效范围/说明等说明区为长文本时，三表均合并值区并换行、按内容增行高；
    // 不改变第 8 行表头、冻结、静态值、四位小数与合计结构。
    const longRangeFile = await exportStockAsOf(c.db, { date: previousEnd, productCodes: ['ACR-032'] });
    const longRangeBook = await loadWorkbook(longRangeFile.buffer);
    for (const name of ['对账汇总', '商品汇总', '分仓明细']) {
      const sheet = longRangeBook.getWorksheet(name)!;
      const rangeRow = sheet.getRow(3);
      assert.ok(rangeRow.getCell(2).text.includes(longModel), `${name} 有效范围含长型号`);
      assert.equal(rangeRow.getCell(2).alignment?.wrapText, true, `${name} 有效范围行换行`);
      assert.ok((rangeRow.height ?? 0) > 15, `${name} 有效范围长文本行高增加`);
      const noteRow = sheet.getRow(7);
      assert.equal(noteRow.getCell(2).alignment?.wrapText, true, `${name} 说明行换行`);
      assert.ok((noteRow.height ?? 0) >= 15, `${name} 说明行高可读`);
      assert.equal((sheet.views[0] as { ySplit?: number } | undefined)?.ySplit, 8, `${name} 冻结第 8 行保持`);
      assert.equal(sheet.getRow(8).getCell(1).font?.bold, true, `${name} 表头第 8 行保持`);
      assert.equal(sheet.getRow(sheet.rowCount).getCell(1).text, '全筛选合计');
      noFormula(sheet);
    }
    const longRangeProduct = longRangeBook.getWorksheet('商品汇总')!;
    assert.equal(longRangeProduct.getRow(9).getCell(7).numFmt, '0.0000', '说明区换行不改吨数四位小数');

    // legacy：表头第 1 行冻结、8 列结构/行数不变、长型号换行、合计加粗底纹。
    const legacy = await exportStockAsOf(c.db, { date: previousEnd, layout: 'legacy' });
    const legacyBook = await loadWorkbook(legacy.buffer);
    assert.deepEqual(legacyBook.worksheets.map((sheet) => sheet.name), ['截止库存']);
    const legacySheet = legacyBook.getWorksheet('截止库存')!;
    assert.equal(legacySheet.rowCount, 3, 'legacy 表头+数据+合计');
    assert.equal(legacySheet.views[0]?.state, 'frozen');
    assert.equal((legacySheet.views[0] as { ySplit?: number } | undefined)?.ySplit, 1);
    assert.equal(legacySheet.getRow(1).getCell(1).font?.bold, true);
    assert.equal(legacySheet.getRow(1).getCell(1).fill?.type, 'pattern');
    const legacyData = legacySheet.getRow(2);
    assert.equal(legacyData.getCell(4).text, longModel);
    assert.equal(legacyData.getCell(4).alignment?.wrapText, true);
    assert.ok((legacyData.height ?? 0) > 15);
    const legacyTotal = legacySheet.getRow(3);
    assert.equal(legacyTotal.getCell(1).text, '合计');
    assert.equal(legacyTotal.getCell(1).font?.bold, true);
    assert.equal(legacyTotal.getCell(1).fill?.type, 'pattern');
    noFormula(legacySheet);
    console.log(
      `P19_EXCEL sheets=3 frozenY=8 legacyFrozenY=1 longModelWrap=true rowHeight=${productRow.height} totalFill=pattern formula=0`,
    );
  } finally {
    await c.dispose();
  }
});

test('P19 T26 截止 ownerProducts：货主+商品成对过滤、同款跨货主/不同款、与旧条件 AND、token/范围/预览/导出', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    const ownerA = 'DEMO-SUPPLIER';
    const ownerB = 'OWNER-B';
    const productA = { code: '003', name: '丙款T26', model: '型号丙T26', externalCode: 'EXT-甲T26' };
    const productB = { code: '006', name: '丁款T26', model: '型号丁T26', externalCode: 'EXT-乙T26' };
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at)
       VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [ownerB, '第二货主'],
    );
    await seedProduct(c.db, productA.code, productA.name, productA.model, productA.externalCode);
    await seedProduct(c.db, productB.code, productB.name, productB.model, productB.externalCode, { owner: ownerB });
    await inboundProduct(c.db, previousEnd, productA.code, 1, 302500);
    const receipt = await createInbound(
      c.db,
      {
        ...newReceipt(),
        supplierCode: ownerB,
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: productB.code, packages: 1, weightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, receipt.id, randomUUID(), actor);
    // 历史同码跨货主：044 前遗留聚合流水（product_id 为空）仍可只读；本测试不改写链。
    await c.db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
        created_at,effective_date,effective_date_source)
       VALUES('DEMO-WH',?,?,1,'0.3025',UTC_TIMESTAMP(3),?,'business_date')`,
      [ownerB, productA.code, previousEnd],
    );
    // 反向同码遗留：A/006（006 商品主数据属 B），用于验证同合计换货主组合也会换 token。
    await c.db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,
        created_at,effective_date,effective_date_source)
       VALUES('DEMO-WH',?,?,1,'0.3025',UTC_TIMESTAMP(3),?,'business_date')`,
      [ownerA, productB.code, previousEnd],
    );
    const pair = (ownerCode: string, productCode: string) => JSON.stringify([ownerCode, productCode]);
    const keys = (data: Awaited<ReturnType<typeof readStockAsOf>>) =>
      data.rows.map((row) => `${row.ownerCode}/${row.productCode}`).sort();
    const ownerAName = String((await c.db.get('SELECT name FROM master_owners WHERE code=?', [ownerA]))!.name);
    const ownerBName = String((await c.db.get('SELECT name FROM master_owners WHERE code=?', [ownerB]))!.name);
    const a003 = pair(ownerA, productA.code);
    const b003 = pair(ownerB, productA.code);
    const b006 = pair(ownerB, productB.code);
    const a006 = pair(ownerA, productB.code);

    // 基线：旧 owners×productCodes 会产生笛卡尔（把 B/003 带入）；仅作对照。
    const baseline = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerCodes: [ownerA, ownerB],
      productCodes: [productA.code, productB.code],
    });
    assert.deepEqual(
      keys(baseline),
      [
        `${ownerA}/${productA.code}`,
        `${ownerA}/${productB.code}`,
        `${ownerB}/${productA.code}`,
        `${ownerB}/${productB.code}`,
      ].sort(),
    );
    // ownerProducts 成对：A/003 + B/006 只含这两行，不带 B/003、不产生笛卡尔。
    const selected = await readStockAsOf(c.db, { date: previousEnd, ownerProducts: [a003, b006] });
    assert.deepEqual(keys(selected), [`${ownerA}/${productA.code}`, `${ownerB}/${productB.code}`].sort());
    assert.equal(selected.total, 2);
    assert.equal(selected.cellsMeta, null);
    // 同款跨货主：A/003 + B/003 都命中（同一 productCode 跨货主不折叠），不混入 B/006。
    const sameCode = await readStockAsOf(c.db, { date: previousEnd, ownerProducts: [a003, b003] });
    assert.deepEqual(keys(sameCode), [`${ownerA}/${productA.code}`, `${ownerB}/${productA.code}`].sort());
    assert.equal(sameCode.rows.find((row) => row.ownerCode === ownerB)?.ownerName, '第二货主');
    // 与 ownerCodes 组合为 AND（不扩大）；无交集为空。
    const onlyB = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003, b006],
      ownerCodes: [ownerB],
    });
    assert.deepEqual(keys(onlyB), [`${ownerB}/${productB.code}`]);
    const noIntersection = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003],
      ownerCodes: [ownerB],
    });
    assert.equal(noIntersection.total, 0);
    // 与 productCodes/cells/productModel/warehouseCodes/layer/basis 组合均 AND。
    const withProducts = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003, b006],
      productCodes: [productA.code],
    });
    assert.deepEqual(keys(withProducts), [`${ownerA}/${productA.code}`]);
    const cellB006 = JSON.stringify([ownerB, 'DEMO-WH', productB.code]);
    const withCells = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003, b006],
      cells: JSON.stringify([cellB006]),
    });
    assert.deepEqual(keys(withCells), [`${ownerB}/${productB.code}`]);
    assert.deepEqual(withCells.cellsMeta, {
      requested: 1,
      matched: 1,
      absentCells: [],
      noBalanceCells: [],
      outOfScopeCells: [],
    });
    const withModel = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003, b006],
      productModel: [productB.model],
    });
    assert.deepEqual(keys(withModel), [`${ownerB}/${productB.code}`]);
    const withFilters = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003, b006],
      ownerCodes: [ownerB],
      warehouseCodes: ['DEMO-WH'],
      layer: 'aggregate',
      basis: 'recalc',
    });
    assert.deepEqual(keys(withFilters), [`${ownerB}/${productB.code}`]);
    assert.equal(withFilters.basis, 'recalc');
    // 旧 product 模糊语义保留。
    const legacyProduct = await readStockAsOf(c.db, { date: previousEnd, product: productB.name });
    assert.deepEqual(
      keys(legacyProduct),
      [`${ownerA}/${productB.code}`, `${ownerB}/${productB.code}`].sort(),
      '旧 product 模糊仍按商品身份命中同码两货主，不受 ownerProducts 影响',
    );
    // 待确认 Tabs 同口径：ownerProducts 成对过滤入库/出库待确认单（单头货主+明细商品）。
    const pendingA = await createInbound(
      c.db,
      {
        ...newReceipt(),
        supplierCode: ownerA,
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: productA.code, packages: 1, weightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    const pendingB = await createInbound(
      c.db,
      {
        ...newReceipt(),
        supplierCode: ownerB,
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: productB.code, packages: 1, weightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    const planA = await createOutboundPlan(
      c.db,
      {
        ...newPlan(),
        ownerCode: ownerA,
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: productA.code, plannedPackages: 1, plannedWeightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    const planB = await createOutboundPlan(
      c.db,
      {
        ...newPlan(),
        ownerCode: ownerB,
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: productB.code, plannedPackages: 1, plannedWeightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    const orderNoA = String(
      (await c.db.get('SELECT order_no FROM outbound_orders WHERE id=?', [planA.id]))!.order_no,
    );
    const orderNoB = String(
      (await c.db.get('SELECT order_no FROM outbound_orders WHERE id=?', [planB.id]))!.order_no,
    );
    const pendingSelected = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003, b006],
    });
    const pendingInbound = pendingSelected.pending.inbound.items.map((item) => item.documentNo);
    assert.ok(pendingInbound.includes(pendingA.receiptNo));
    assert.ok(pendingInbound.includes(pendingB.receiptNo));
    const pendingOutbound = pendingSelected.pending.outbound.items.map((item) => item.documentNo);
    assert.ok(pendingOutbound.includes(orderNoA));
    assert.ok(pendingOutbound.includes(orderNoB));
    const pendingOnlyA = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003],
    });
    const inboundOnlyA = pendingOnlyA.pending.inbound.items.map((item) => item.documentNo);
    assert.ok(inboundOnlyA.includes(pendingA.receiptNo));
    assert.equal(inboundOnlyA.includes(pendingB.receiptNo), false, '待确认入库同样按成对过滤');
    const outboundOnlyA = pendingOnlyA.pending.outbound.items.map((item) => item.documentNo);
    assert.ok(outboundOnlyA.includes(orderNoA));
    assert.equal(outboundOnlyA.includes(orderNoB), false, '待确认出库同样按成对过滤');
    // 范围文本：业务名称/型号/业务编码，不回显内部 code/ownerCode。
    assert.ok(selected.range.includes('货主+商品'));
    for (const expected of [
      ownerAName,
      ownerBName,
      productA.name,
      productA.model,
      productA.externalCode,
      productB.name,
      productB.model,
      productB.externalCode,
    ])
      assert.ok(selected.range.includes(expected), `范围缺少 ${expected}`);
    for (const forbidden of [productA.code, productB.code, ownerA, ownerB])
      assert.equal(selected.range.includes(forbidden), false, `范围不得回显内部定位值 ${forbidden}`);
    // 令牌：相同查询稳定；同合计但换货主组合 token 必变；ownerProducts 参与 contentKey。
    const repeat = await readStockAsOf(c.db, { date: previousEnd, ownerProducts: [a003, b006] });
    assert.equal(repeat.versionToken, selected.versionToken);
    const sameTotalsChangedPair = await readStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [b003, a006],
    });
    assert.deepEqual(sameTotalsChangedPair.totals, selected.totals);
    assert.notEqual(sameTotalsChangedPair.versionToken, selected.versionToken);
    assert.notEqual(baseline.versionToken, selected.versionToken);
    // 预览/导出：同 token、同 range、同全量行；导出只含所选两行/两商品。
    const preview = await previewStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003, b006],
      versionToken: selected.versionToken,
    });
    assert.equal(preview.versionToken, selected.versionToken);
    assert.equal(preview.rowCount, selected.total);
    assert.equal(preview.range, selected.range);
    assert.deepEqual(preview.owners.map((entry) => entry.ownerCode).sort(), [ownerA, ownerB].sort());
    assert.equal(preview.productCount, 2);
    await assert.rejects(
      previewStockAsOf(c.db, {
        date: previousEnd,
        ownerProducts: [b003, a006],
        versionToken: selected.versionToken,
      }),
      { code: 'STOCK_AS_OF_STALE' },
    );
    await assert.rejects(
      exportStockAsOf(c.db, {
        date: previousEnd,
        ownerProducts: [b003, a006],
        versionToken: selected.versionToken,
      }),
      { code: 'STOCK_AS_OF_STALE' },
    );
    const file = await exportStockAsOf(c.db, {
      date: previousEnd,
      ownerProducts: [a003, b006],
      versionToken: selected.versionToken,
    });
    const book = await loadWorkbook(file.buffer);
    const productSheet = book.getWorksheet('商品汇总')!;
    const exportedCodes: string[] = [];
    for (let rowIndex = 9; rowIndex < productSheet.rowCount; rowIndex += 1)
      exportedCodes.push(productSheet.getRow(rowIndex).getCell(2).text);
    assert.deepEqual(exportedCodes.sort(), [productA.externalCode, productB.externalCode].sort());
    assert.equal(productSheet.getRow(3).getCell(2).text, selected.range);
    // HTTP：JSON 二维数组与重复参数（3 个成对）均解析为多个成对；格式非法 422；201 项 422。
    const httpJson = await c.web
      .get('/api/v1/stock/as-of')
      .query({
        date: previousEnd,
        ownerProducts: JSON.stringify([
          [ownerA, productA.code],
          [ownerB, productB.code],
        ]),
      })
      .expect(200);
    assert.deepEqual(
      httpJson.body.data.rows
        .map((row: { ownerCode: string; productCode: string }) => `${row.ownerCode}/${row.productCode}`)
        .sort(),
      [`${ownerA}/${productA.code}`, `${ownerB}/${productB.code}`].sort(),
    );
    const repeatedUrl =
      `/api/v1/stock/as-of?date=${previousEnd}&` +
      [a003, b003, b006].map((value) => `ownerProducts=${encodeURIComponent(value)}`).join('&');
    const httpRepeated = await c.web.get(repeatedUrl).expect(200);
    assert.deepEqual(
      httpRepeated.body.data.rows
        .map((row: { ownerCode: string; productCode: string }) => `${row.ownerCode}/${row.productCode}`)
        .sort(),
      [`${ownerA}/${productA.code}`, `${ownerB}/${productA.code}`, `${ownerB}/${productB.code}`].sort(),
    );
    const httpMalformed = await c.web
      .get(`/api/v1/stock/as-of?date=${previousEnd}&ownerProducts=a&ownerProducts=b&ownerProducts=c`)
      .expect(422);
    assert.equal(httpMalformed.body.code, 'STOCK_AS_OF_SCOPE_INVALID');
    await assert.rejects(
      readStockAsOf(c.db, {
        date: previousEnd,
        ownerProducts: Array.from({ length: 201 }, (_, index) =>
          JSON.stringify([ownerA, `P-${index}`]),
        ),
      }),
      { code: 'STOCK_AS_OF_SCOPE_INVALID' },
    );
    await assert.rejects(
      readStockAsOf(c.db, { date: previousEnd, ownerProducts: 'not-json' }),
      { code: 'STOCK_AS_OF_SCOPE_INVALID' },
    );
    await assert.rejects(
      readStockAsOf(c.db, {
        date: previousEnd,
        ownerProducts: JSON.stringify([['A', '003', 'extra']]),
      }),
      { code: 'STOCK_AS_OF_SCOPE_INVALID' },
    );
    await assert.rejects(
      readStockAsOf(c.db, { date: previousEnd, ownerProducts: ['a', 'b', 'c'] }),
      { code: 'STOCK_AS_OF_SCOPE_INVALID' },
    );
    // basis=close 快照同样按成对过滤（AND）：三行快照只取 A/003+B/006。
    await seedCloseSnapshot(c.db, previousEnd.slice(0, 7), [
      ['DEMO-WH', ownerA, productA.code, 1, '0.3025'],
      ['DEMO-WH', ownerB, productA.code, 1, '0.3025'],
      ['DEMO-WH', ownerB, productB.code, 1, '0.3025'],
    ]);
    const close = await readStockAsOf(c.db, {
      date: previousEnd,
      basis: 'close',
      ownerProducts: [a003, b006],
    });
    assert.equal(close.basis, 'close_snapshot');
    assert.deepEqual(keys(close), [`${ownerA}/${productA.code}`, `${ownerB}/${productB.code}`].sort());
    console.log(
      'P19_OWNER_PRODUCTS pairs=2 sameCode=2 noCartesian=true tokenChanged=true preview=equal export=2 close=2',
    );
  } finally {
    await c.dispose();
  }
});

test('P20 N08 截止 cellsMeta：筛选排除 → outOfScope、无余额 → noBalance、无库存身份 → absent、未知码/扩展维度/格式非法 422', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await seedProduct(c.db, '003', '丙款', '型号丙', 'E-丙');
    await seedProduct(c.db, '1003', '丁款', '型号丁', 'E-丁');
    await seedProduct(c.db, 'PZERO', '零款', '型号零', 'E-零');
    await seedProduct(c.db, 'PABSENT', '无库存身份款', '型号无', 'E-无');
    await inboundProduct(c.db, previousEnd, '003', 1, 302500);
    await inboundProduct(c.db, previousEnd, '1003', 1, 252500);
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', productCode: 'PZERO', packages: 0, tonnes: '0.0000' });
    const cell = (productCode: string) =>
      JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', productCode]);
    const cells = [cell('003'), cell('1003'), cell('PZERO'), cell('PABSENT')];
    // 筛选排除：综合搜索只命中 003；1003 有余额但被搜索排除 → outOfScope，不得进 noBalance。
    const searched = await readStockAsOf(c.db, {
      date: previousEnd,
      cells,
      searchText: '丙款',
    });
    assert.deepEqual(searched.rows.map((row) => row.productCode), ['003']);
    assert.deepEqual(
      {
        requested: searched.cellsMeta?.requested,
        matched: searched.cellsMeta?.matched,
        noBalance: searched.cellsMeta?.noBalanceCells.map((item) => item.productCode),
        outOfScope: searched.cellsMeta?.outOfScopeCells.map((item) => item.productCode),
        absent: searched.cellsMeta?.absentCells.map((item) => item.productCode),
      },
      { requested: 4, matched: 1, noBalance: ['PZERO'], outOfScope: ['1003'], absent: ['PABSENT'] },
    );
    // 仅负库存：有余额但被排除 → outOfScope。
    const negative = await readStockAsOf(c.db, {
      date: previousEnd,
      cells,
      negativeOnly: true,
    });
    assert.equal(negative.cellsMeta?.matched, 0);
    assert.deepEqual(
      negative.cellsMeta?.outOfScopeCells.map((item) => item.productCode).sort(),
      ['003', '1003'],
    );
    assert.deepEqual(
      negative.cellsMeta?.noBalanceCells.map((item) => item.productCode),
      ['PZERO'],
    );
    // 数量范围：有余额但包数不满足 → outOfScope。
    const ranged = await readStockAsOf(c.db, {
      date: previousEnd,
      cells,
      packagesMin: 2,
    });
    assert.equal(ranged.cellsMeta?.matched, 0);
    assert.deepEqual(
      ranged.cellsMeta?.outOfScopeCells.map((item) => item.productCode).sort(),
      ['003', '1003'],
    );
    // P20-24：未知/不可库存主数据（owner/warehouse/product）入口 422 无部分行；不再 200 absentCells。
    for (const unknown of [
      JSON.stringify(['NO-OWNER', 'DEMO-WH', '003']),
      JSON.stringify(['DEMO-SUPPLIER', 'NO-WH', '003']),
      JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'NO-SUCH']),
    ])
      await assert.rejects(readStockAsOf(c.db, { date: previousEnd, cells: [unknown] }), {
        code: 'STOCK_AS_OF_CELLS_INVALID',
      });
    // P20-24（F-02）：as-of cells 仅 owner+warehouse+product；任意扩展维度 422，不静默忽略。
    const extended = (extra: Record<string, unknown>) =>
      JSON.stringify({
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        productCode: '003',
        ...extra,
      });
    for (const payload of [
      [extended({ inventoryLayer: 'aggregate' })],
      [extended({ inventoryLayer: 'bucket' })],
      [extended({ batchNo: 'B1' })],
      [extended({ grade: 'A' })],
      [extended({ pieceWeightGrams: 302_500 })],
      [extended({ batchNo: null })],
      // 跨字段矛盾同样 422（as-of 错误码）。
      [extended({ inventoryLayer: 'aggregate', batchNo: 'B1' })],
    ])
      await assert.rejects(
        readStockAsOf(c.db, { date: previousEnd, cells: JSON.stringify(payload) }),
        { code: 'STOCK_AS_OF_CELLS_INVALID' },
      );
    // 格式非法仍 422。
    await assert.rejects(readStockAsOf(c.db, { date: previousEnd, cells: 'not-json' }), {
      code: 'STOCK_AS_OF_CELLS_INVALID',
    });
    console.log('P20_N08 cellsMeta outOfScope=search/negative/range noBalance=PZERO absent=PABSENT unknown=422 extendedDims=422 invalid=422');
  } finally {
    await c.dispose();
  }
});

test('P24 F-06 待确认子列表综合搜索：productCode 非内部 UUID 可命中，内部 UUID/货主编码不匹配', async () => {
  const c = await numberingFixture();
  try {
    const previousEnd = previousMonthEnd(shanghaiToday());
    await seedProduct(c.db, '003', '中新 003 腈纶', '型号003', 'E-003');
    await seedProduct(c.db, '1003', '另一款 1003', '型号1003', 'E-1003');
    const internalCode = randomUUID();
    await seedProduct(c.db, internalCode, '内部编码款', '型号内', 'E-内');
    const inbound003 = await createInbound(
      c.db,
      {
        ...newReceipt(),
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: '003', packages: 1, weightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    const inbound1003 = await createInbound(
      c.db,
      {
        ...newReceipt(),
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: '1003', packages: 1, weightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    const inboundInternal = await createInbound(
      c.db,
      {
        ...newReceipt(),
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: internalCode, packages: 1, weightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    const plan003 = await createOutboundPlan(
      c.db,
      {
        ...newPlan(),
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: '003', plannedPackages: 1, plannedWeightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    const planInternal = await createOutboundPlan(
      c.db,
      {
        ...newPlan(),
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        businessDate: previousEnd,
        lines: [{ productCode: internalCode, plannedPackages: 1, plannedWeightGrams: 302500 }],
      },
      randomUUID(),
      actor,
    );
    const orderNo003 = String(
      (await c.db.get('SELECT order_no FROM outbound_orders WHERE id=?', [plan003.id]))!.order_no,
    );
    const orderNoInternal = String(
      (await c.db.get('SELECT order_no FROM outbound_orders WHERE id=?', [planInternal.id]))!.order_no,
    );
    const docs = (result: Awaited<ReturnType<typeof readStockAsOf>>) => ({
      inbound: result.pending.inbound.items.map((item) => item.documentNo),
      outbound: result.pending.outbound.items.map((item) => item.documentNo),
    });
    // 显式 productCode 精确：待确认入库/出库只命中 003，不命中 1003 与内部 UUID 商品。
    const exact = docs(
      await readStockAsOf(c.db, {
        date: previousEnd,
        searchText: '003',
        searchField: 'productCode',
        searchExact: true,
      }),
    );
    assert.ok(exact.inbound.includes(inbound003.receiptNo));
    assert.equal(exact.inbound.includes(inbound1003.receiptNo), false);
    assert.equal(exact.inbound.includes(inboundInternal.receiptNo), false);
    assert.ok(exact.outbound.includes(orderNo003));
    assert.equal(exact.outbound.includes(orderNoInternal), false);
    // 模糊/包含语义与主列表一致：003 命中 003 与 1003。
    const fuzzy = docs(
      await readStockAsOf(c.db, { date: previousEnd, searchText: '003', searchField: 'productCode' }),
    );
    assert.ok(fuzzy.inbound.includes(inbound003.receiptNo));
    assert.ok(fuzzy.inbound.includes(inbound1003.receiptNo));
    assert.equal(fuzzy.inbound.includes(inboundInternal.receiptNo), false);
    // all 综合搜索纳入 productCode。
    const all = docs(await readStockAsOf(c.db, { date: previousEnd, searchText: '003' }));
    assert.ok(all.inbound.includes(inbound003.receiptNo));
    assert.equal(all.inbound.includes(inboundInternal.receiptNo), false);
    // NFKC 全角 ００３ 精确命中 003；大小写不敏感（编码 003 无大小写，用名称验证原语义仍保留）。
    const fullwidth = docs(
      await readStockAsOf(c.db, {
        date: previousEnd,
        searchText: '００３',
        searchField: 'productCode',
        searchExact: true,
      }),
    );
    assert.ok(fullwidth.inbound.includes(inbound003.receiptNo));
    assert.equal(fullwidth.inbound.includes(inbound1003.receiptNo), false);
    // 内部 UUID 商品 code 不匹配（显式与 all 均不命中）；按品名仍可命中。
    for (const searchField of ['productCode', undefined] as const) {
      const result = docs(
        await readStockAsOf(c.db, {
          date: previousEnd,
          searchText: internalCode,
          ...(searchField ? { searchField } : {}),
        }),
      );
      assert.equal(result.inbound.includes(inboundInternal.receiptNo), false, '内部 UUID 不匹配待确认入库');
      assert.equal(result.outbound.includes(orderNoInternal), false, '内部 UUID 不匹配待确认出库');
    }
    const byName = docs(await readStockAsOf(c.db, { date: previousEnd, searchText: '内部编码款' }));
    assert.ok(byName.inbound.includes(inboundInternal.receiptNo));
    assert.ok(byName.outbound.includes(orderNoInternal));
    // 货主编码不匹配待确认子列表。
    const byOwnerCode = docs(await readStockAsOf(c.db, { date: previousEnd, searchText: 'DEMO-SUPPLIER' }));
    assert.equal(byOwnerCode.inbound.length, 0);
    assert.equal(byOwnerCode.outbound.length, 0);
    console.log('P24_F06_PENDING_SEARCH productCodeExact=003/only productCodeFuzzy=003+1003 all=003 uuidNegative=ok ownerCodeNegative=ok');
  } finally {
    await c.dispose();
  }
});
