import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { shanghaiToday, webStockImageResultSchema, webStockQueryListSchema } from '@wms/contracts';
import { actor } from './fixture.ts';
import { newPlan, numberingFixture } from './numbering-fixture.ts';
import { pendingPlan } from './stock-pending-fixture.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { ownerCapabilityOverview, saveOwnerCapability } from '../src/features/owner-capability/service.ts';
import type { Database } from '../src/db/mysql.ts';

/**
 * P19-T2 库存查询/客户图数据接口验收：
 * - 列表 cells（命中/缺失/有效零库存）、综合搜索（NFKC/大小写/分组/字段权限）与字段权限统一；
 * - 批号/等级在全部层/实桶层真正生效，摘要/仓库条/桶层过滤同口径，聚合层 422；
 * - 客户图只读数据接口：单货主、全量分组、在库/可发、分行（含聚合未分批组）、字段集权限、可发无依据提示。
 */
async function stockList(
  context: Awaited<ReturnType<typeof numberingFixture>>,
  query: Record<string, string | number | string[] | undefined>,
) {
  const response = await context.web
    .get('/api/v1/web/lists/stock')
    .query({ scope: 'inventory', pageSize: 200, ...query })
    .expect(200);
  return webStockQueryListSchema.parse(response.body.data);
}

async function stockImage(
  context: Awaited<ReturnType<typeof numberingFixture>>,
  query: Record<string, string | number | string[] | undefined>,
) {
  const response = await context.web
    .get('/api/v1/web/stock/customer-image')
    .query(query)
    .expect(200);
  return webStockImageResultSchema.parse(response.body.data);
}

async function fingerprint(db: Database) {
  return {
    aggregate: await db.all('SELECT * FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code'),
    buckets: await db.all(
      'SELECT * FROM stock_buckets ORDER BY warehouse_code,owner_code,product_id,batch_key,grade_key,piece_weight_grams',
    ),
    journal: await db.all('SELECT * FROM stock_journal ORDER BY id'),
    audit: await db.all('SELECT id,action,target_id FROM operation_log ORDER BY id'),
  };
}

async function seedProductAttributes(db: Database) {
  await db.run(
    `INSERT INTO master_product_categories(code,name,active,created_at,updated_at)
     VALUES('CAT-A','品类甲',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
  );
  await db.run(
    `UPDATE master_products SET name='腈纶原料 · 合成样本',model='规格 169 3.3 re',external_code='EXT-032',
      category_code='CAT-A',package_color='蓝色',unit='KG',custom_fields='{"fiber_color":"黑色"}'
     WHERE code='ACR-032'`,
  );
  await db.run(
    `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,unit,decimal_places,\`required\`,
      searchable,exportable,active,created_at,updated_at)
     VALUES(UUID(),'product','fiber_color','纤维颜色','text',NULL,NULL,0,1,1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
  );
}

/** 第二个商品：WH2 有 3 包/0.9075 吨、DEMO-WH 有零库存行（有效零库存可选）。 */
async function seedSecondCell(db: Database) {
  await db.run(
    "INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag) VALUES('WH2','二号仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)",
  );
  await db.run(
    `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_model,model,
      external_code,source_del_flag,inventory_eligible,origin_kind)
     VALUES('ACR-033',UUID(),'DEMO-SUPPLIER','备用丙款',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',NULL,'规格-B','EXT-033',0,1,'legacy')`,
  );
  const product = await db.get("SELECT id FROM master_products WHERE code='ACR-033'");
  await db.run(
    `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
     VALUES('WH2','DEMO-SUPPLIER','ACR-033',?,3,'0.9075',0),
       ('DEMO-WH','DEMO-SUPPLIER','ACR-033',?,0,'0.0000',0)`,
    [String(product!.id), String(product!.id)],
  );
}

async function seedBuckets(db: Database) {
  const product = await db.get("SELECT id FROM master_products WHERE code='ACR-032'");
  const productId = String(product!.id);
  for (const batchNo of ['B1', 'B2']) {
    await db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,active,created_at,updated_at)
       VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [randomUUID(), 'DEMO-SUPPLIER', productId, batchNo],
    );
  }
  const batches = new Map(
    (await db.all("SELECT id,batch_no FROM product_batches WHERE batch_no IN ('B1','B2')")).map((row) => [
      String(row.batch_no),
      String(row.id),
    ]),
  );
  const rows: [string, string | null, number, number][] = [
    ['B1', null, 302500, 2],
    ['B1', 'A', 302500, 1],
    ['B2', 'A', 305000, 3],
  ];
  for (const [batchNo, grade, pieceWeightGrams, pieces] of rows)
    await db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,
        created_at,updated_at) VALUES('DEMO-WH','DEMO-SUPPLIER',?,?,?,?,?,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [productId, batches.get(batchNo)!, grade, String(pieceWeightGrams), String(pieces)],
    );
}

async function saveFields(
  db: Database,
  fields: { fieldKey: string; visible: boolean; searchable: boolean; exportable: boolean; sortOrder: number }[],
) {
  const overview = await ownerCapabilityOverview(db, 'DEMO-SUPPLIER');
  await saveOwnerCapability(db, {
    ownerCode: 'DEMO-SUPPLIER',
    key: randomUUID(),
    actor,
    input: {
      baseRevision: overview.revision,
      config: {
        schemaVersion: 1,
        product: {
          fields: fields.map((field) => ({ ...field, required: false })),
          search: { resultFields: ['name', 'model'] },
        },
      },
    },
  });
}

async function pendingOutbound(db: Database, packages: number, weightGrams: number) {
  return createOutboundPlan(
    db,
    {
      ...newPlan(),
      businessDate: shanghaiToday(),
      lines: [{ productCode: 'ACR-032', plannedPackages: packages, plannedWeightGrams: weightGrams }],
    },
    randomUUID(),
    actor,
  );
}

test('P19 列表 cells/综合搜索/字段权限：精确命中与缺失、零库存、NFKC/大小写/分组/精确、关闭字段不可搜不可见', async () => {
  const context = await numberingFixture();
  try {
    await seedProductAttributes(context.db);
    await seedSecondCell(context.db);
    // P20-18：已有主数据但当前库存数据集不存在的商品（用于 missing 分支；未知码改为 422）。
    await context.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_model,model,
        external_code,source_del_flag,inventory_eligible,origin_kind)
       VALUES('ACR-NOSTOCK',UUID(),'DEMO-SUPPLIER','无库存款',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',
        NULL,'型号-N','EXT-N',0,1,'legacy')`,
    );
    // P24 修正：真实业务商品编码（中新 003/ACR-032）参与综合搜索；内部 UUID 商品 code 不参与。
    await context.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_model,
        model,external_code,source_del_flag,inventory_eligible,origin_kind)
       VALUES('003',UUID(),'DEMO-SUPPLIER','中新 003 腈纶',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',
        NULL,'规格 003','EXT-003',0,1,'legacy')`,
    );
    const product003 = await context.db.get("SELECT id FROM master_products WHERE code='003'");
    await context.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER','003',?,2,'0.6050',0)`,
      [String(product003!.id)],
    );
    const internalCode = randomUUID();
    await context.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_model,
        model,external_code,source_del_flag,inventory_eligible,origin_kind)
       VALUES(?,'${randomUUID()}','DEMO-SUPPLIER','内部编码商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',
        NULL,'型号-内','EXT-内',0,1,'legacy')`,
      [internalCode],
    );
    const internalProduct = await context.db.get('SELECT id FROM master_products WHERE code=?', [internalCode]);
    await context.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','DEMO-SUPPLIER',?,?,1,'0.1000',0)`,
      [internalCode, String(internalProduct!.id)],
    );
    // 第二个货主的真实业务商品编码 011：不指定货主的综合搜索也必须命中。
    await context.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES('S9002','第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    await context.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_model,
        model,external_code,source_del_flag,inventory_eligible,origin_kind)
       VALUES('011',UUID(),'S9002','第二货主 011 腈纶',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',
        NULL,'规格 011','EXT-011',0,1,'legacy')`,
    );
    const product011 = await context.db.get("SELECT id FROM master_products WHERE code='011'");
    await context.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('DEMO-WH','S9002','011',?,1,'0.3000',0)`,
      [String(product011!.id)],
    );
    const before = await fingerprint(context.db);
    // cells：精确命中（含零库存行）、当前库存数据集缺失（内部定位键）与未知码 422。
    const zeroCell = JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-033']);
    const missingCell = JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-NOSTOCK']);
    const selection = await stockList(context, { cells: JSON.stringify([zeroCell, missingCell]) });
    assert.deepEqual(
      selection.items.map((row) => [row.productCode, row.warehouseCode, row.packages, row.weightGrams]),
      [['ACR-033', 'DEMO-WH', 0, 0]],
      '精确组合只返回所选行（含有效零库存）',
    );
    assert.deepEqual(selection.selection, {
      requested: 2,
      matched: 1,
      missing: [missingCell],
      outOfScope: [],
      zeroStockCount: 1,
    });
    assert.equal(selection.total, 1, '缺失不影响其它命中');
    const single = await stockList(context, {
      cells: JSON.stringify([['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-032']]),
    });
    assert.equal(single.total, 1);
    assert.deepEqual(single.selection, {
      requested: 1,
      matched: 1,
      missing: [],
      outOfScope: [],
      zeroStockCount: 0,
    });
    // P20-18：未知货主/仓库/商品码 → 422 STOCK_CELLS_INVALID（无部分行）。
    const unknownCode = await context.web
      .get('/api/v1/web/lists/stock')
      .query({
        scope: 'inventory',
        cells: JSON.stringify([['DEMO-SUPPLIER', 'DEMO-WH', 'NO-SUCH'], zeroCell]),
      })
      .expect(422);
    assert.equal(unknownCode.body.code, 'STOCK_CELLS_INVALID');
    // F-01：重复 query 参数恰 3 项（cells=a&cells=b&cells=c）按 3 个组合解析，不能误判为一个三元组。
    const repeatedCells = [
      JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-032']),
      JSON.stringify(['DEMO-SUPPLIER', 'WH2', 'ACR-033']),
      JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-033']),
    ];
    const repeatedUrl =
      `/api/v1/web/lists/stock?scope=inventory&pageSize=200&` +
      repeatedCells.map((cell) => `cells=${encodeURIComponent(cell)}`).join('&');
    const repeated = webStockQueryListSchema.parse(
      (await context.web.get(repeatedUrl).expect(200)).body.data,
    );
    assert.deepEqual(
      repeated.items.map((row) => row.productCode).sort(),
      ['ACR-032', 'ACR-033', 'ACR-033'],
      '重复 3 参数应返回 3 行（含有效零库存）',
    );
    assert.equal(repeated.total, 3);
    assert.deepEqual(repeated.selection, {
      requested: 3,
      matched: 3,
      missing: [],
      outOfScope: [],
      zeroStockCount: 1,
    });
    // 重复参数只 1 个三元组仍为 1 个组合；JSON 二维数组 3 项等价。
    const oneRepeated = webStockQueryListSchema.parse(
      (
        await context.web
          .get(
            `/api/v1/web/lists/stock?scope=inventory&pageSize=200&cells=${encodeURIComponent(repeatedCells[0]!)}`,
          )
          .expect(200)
      ).body.data,
    );
    assert.equal(oneRepeated.total, 1);
    assert.deepEqual(oneRepeated.selection, {
      requested: 1,
      matched: 1,
      missing: [],
      outOfScope: [],
      zeroStockCount: 0,
    });
    const jsonThree = webStockQueryListSchema.parse(
      (
        await context.web
          .get('/api/v1/web/lists/stock')
          .query({
            scope: 'inventory',
            pageSize: 200,
            cells: JSON.stringify([
              ['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-032'],
              ['DEMO-SUPPLIER', 'WH2', 'ACR-033'],
              ['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-033'],
            ]),
          })
          .expect(200)
      ).body.data,
    );
    assert.deepEqual(jsonThree.selection, repeated.selection);
    // 与 productCodes 组合：cells 仍为 3 个，被当前筛选排除的 2 个进入 outOfScope（不得计 missing/失效）。
    const mixedList = await stockList(context, {
      cells: JSON.stringify([
        ['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-032'],
        ['DEMO-SUPPLIER', 'WH2', 'ACR-033'],
        ['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-033'],
      ]),
      productCodes: 'ACR-032',
    });
    assert.deepEqual(mixedList.items.map((row) => row.productCode), ['ACR-032']);
    assert.deepEqual(mixedList.selection, {
      requested: 3,
      matched: 1,
      missing: [],
      outOfScope: [repeatedCells[1]!, repeatedCells[2]!],
      zeroStockCount: 0,
    });
    // 重复参数 3 项但非 JSON（旧实现会误当三元组）→ 422 格式错误；201 项仍 422。
    const malformedRepeated = await context.web
      .get('/api/v1/web/lists/stock?scope=inventory&cells=a&cells=b&cells=c')
      .expect(422);
    assert.equal(malformedRepeated.body.code, 'STOCK_CELLS_INVALID');
    // cells 格式错误/超 200 项 → 422 STOCK_CELLS_INVALID。
    const malformed = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', cells: 'not-json' })
      .expect(422);
    assert.equal(malformed.body.code, 'STOCK_CELLS_INVALID');
    const tooMany = await context.web
      .get('/api/v1/web/lists/stock')
      .query({
        scope: 'inventory',
        cells: JSON.stringify(
          Array.from({ length: 201 }, (_, index) => ['DEMO-SUPPLIER', 'DEMO-WH', `P-${index}`]),
        ),
      })
      .expect(422);
    assert.equal(tooMany.body.code, 'STOCK_CELLS_INVALID');

    // 综合搜索：NFKC/大小写/空格 AND/字段选择/精确；受字段权限；真实业务商品编码可搜、内部 UUID 不匹配。
    assert.equal((await stockList(context, { searchText: '169 3.3' })).total, 1);
    assert.equal((await stockList(context, { searchText: '１６９　３．３' })).total, 1, '全角归一化');
    assert.equal((await stockList(context, { searchText: 'ext-032' })).total, 1, '大小写不敏感');
    assert.equal(
      (await stockList(context, { searchText: '169 3.3', searchField: 'name' })).total,
      0,
      '单字段选择器限制在指定字段',
    );
    assert.equal((await stockList(context, { searchText: '169 3.3', searchField: 'model' })).total, 1);
    assert.equal(
      (await stockList(context, { searchText: 'EXT-032', searchField: 'externalCode', searchExact: '1' })).total,
      1,
      '精确模式整字段相等',
    );
    assert.equal(
      (await stockList(context, { searchText: 'EXT', searchField: 'externalCode', searchExact: '1' })).total,
      0,
    );
    const multiField = await stockList(context, { searchText: '合成货主 丙' });
    assert.equal(multiField.total, 2, '货主+品名组合片段（跨字段 AND）');
    assert.ok(multiField.items.every((row) => row.productCode === 'ACR-033'));
    assert.equal((await stockList(context, { searchText: '品类甲' })).total, 1, '品类字段参与综合搜索');
    assert.equal((await stockList(context, { searchText: '黑色' })).total, 1, '动态属性参与综合搜索');
    assert.equal(
      (await stockList(context, { searchText: 'ACR-032' })).total,
      1,
      '真实业务商品编码（ACR-032）参与综合搜索',
    );
    assert.deepEqual(
      (await stockList(context, { searchText: 'ACR-032', searchField: 'productCode', searchExact: '1' })).items.map(
        (row) => row.productCode,
      ),
      ['ACR-032'],
      '商品编码字段精确搜索',
    );
    assert.deepEqual(
      (await stockList(context, { searchText: '003', searchField: 'productCode', searchExact: '1' })).items.map(
        (row) => row.productCode,
      ),
      ['003'],
      '中新 003 商品编码可命中（非内部 code）',
    );
    assert.equal(
      (await stockList(context, { searchText: '中新 003' })).total,
      1,
      '品名含 003 可命中',
    );
    assert.equal(
      (await stockList(context, { searchText: internalCode, searchField: 'productCode' })).total,
      0,
      '内部 UUID 商品 code 不匹配（含片段/整串）',
    );
    assert.equal(
      (await stockList(context, { searchText: internalCode })).total,
      0,
      '综合搜索不匹配内部 UUID',
    );
    assert.equal(
      (await stockList(context, { searchText: '内部编码商品' })).total,
      1,
      '内部 UUID 商品仍可按品名搜索',
    );
    assert.equal(
      (await stockList(context, { searchText: 'DEMO-SUPPLIER' })).total,
      0,
      '不匹配货主编码',
    );
    assert.deepEqual(
      (await stockList(context, { searchText: '011', searchField: 'productCode', searchExact: '1' })).items.map(
        (row) => [row.ownerCode, row.productCode],
      ),
      [['S9002', '011']],
      '未指定货主时综合搜索命中其他货主的真实业务商品编码',
    );
    assert.deepEqual(
      (await stockList(context, { owner: 'DEMO-SUPPLIER', searchText: '011', searchField: 'productCode' })).total,
      0,
      '指定其他货主时按原货主过滤生效',
    );
    const fieldList = await stockList(context, { productCode: 'ACR-032' });
    assert.equal(fieldList.items.length, 1);
    assert.deepEqual(
      {
        externalCode: fieldList.items[0]!.externalCode,
        categoryCode: fieldList.items[0]!.categoryCode,
        categoryName: fieldList.items[0]!.categoryName,
        packageColor: fieldList.items[0]!.packageColor,
        unit: fieldList.items[0]!.unit,
        customFields: fieldList.items[0]!.customFields,
      },
      {
        externalCode: 'EXT-032',
        categoryCode: 'CAT-A',
        categoryName: '品类甲',
        packageColor: '蓝色',
        unit: 'KG',
        customFields: { fiber_color: '黑色' },
      },
      '列表按有效可见字段补充品类/包装颜色/单位/动态属性',
    );

    // 字段权限统一：关闭业务编码搜索、隐藏品类/单位/动态属性。
    await saveFields(context.db, [
      { fieldKey: 'externalCode', visible: true, searchable: false, exportable: true, sortOrder: 30 },
      { fieldKey: 'categoryCode', visible: false, searchable: false, exportable: false, sortOrder: 40 },
      { fieldKey: 'unit', visible: false, searchable: false, exportable: false, sortOrder: 80 },
      { fieldKey: 'cf:fiber_color', visible: false, searchable: false, exportable: false, sortOrder: 200 },
    ]);
    assert.equal(
      (await stockList(context, { searchText: 'ext-032' })).total,
      0,
      '关闭业务编码搜索后综合搜索不命中外部编码',
    );
    assert.equal(
      (await stockList(context, { keyword: 'EXT-032' })).total,
      0,
      '旧 keyword 搜索同样受字段权限约束',
    );
    const deniedFilter = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', externalCode: 'EXT-032' })
      .expect(422);
    assert.equal(deniedFilter.body.code, 'OWNER_FIELD_NOT_SEARCHABLE');
    const deniedCategory = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', categoryCodes: 'CAT-A' })
      .expect(422);
    assert.equal(deniedCategory.body.code, 'OWNER_FIELD_NOT_SEARCHABLE');
    const deniedSearchField = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', searchText: 'EXT', searchField: 'externalCode' })
      .expect(422);
    assert.equal(deniedSearchField.body.code, 'OWNER_FIELD_NOT_SEARCHABLE');
    assert.equal((await stockList(context, { searchText: '黑色' })).total, 0, '隐藏的动态属性不可搜');
    const closed = await stockList(context, { productCode: 'ACR-032' });
    const closedRow = closed.items[0]!;
    assert.equal(closedRow.externalCode, 'EXT-032', 'visible=true 仍显示业务编码（仅搜索关闭）');
    assert.equal(closedRow.categoryName, undefined, '隐藏品类不返回');
    assert.equal(closedRow.unit, undefined, '隐藏单位不返回');
    assert.equal(closedRow.customFields, undefined, '隐藏的动态属性不返回');
    assert.equal(closedRow.packageColor, '蓝色', '未关闭字段仍返回');
    assert.equal((await stockList(context, { searchText: '169 3.3' })).total, 1, '名称/型号仍可搜');
    assert.equal(
      (await stockList(context, { searchText: 'ACR-032', searchField: 'productCode' })).total,
      1,
      '商品编码为固定业务字段，不受货主字段权限关闭影响',
    );
    const after = await fingerprint(context.db);
    assert.deepEqual(after.aggregate, before.aggregate, '查询/搜索/cells 不改库存');
    assert.deepEqual(after.buckets, before.buckets, '查询/搜索/cells 不改实桶');
    assert.deepEqual(after.journal, before.journal, '查询/搜索/cells 不改流水');
    console.log(
      `P19_LIST cells matched=1 missing=1 zero=1 search169=1 fullwidth=1 case=1 exact=1 denied=422 productCode003=1 internalUuid=0`,
    );
  } finally {
    await context.dispose();
  }
});

test('P19 批号/等级筛选生效：全部层/实桶层行与摘要/仓库条同口径，聚合层 422、无匹配不退回全量', async () => {
  const context = await numberingFixture();
  try {
    await seedBuckets(context.db);
    const before = await fingerprint(context.db);
    const plain = await stockList(context, { owner: 'DEMO-SUPPLIER' });
    assert.ok(plain.total >= 1);
    // 全部层按批次：匹配含该批次的库存单元；摘要/仓库条与明细同一筛选范围。
    const batchB1 = await stockList(context, { owner: 'DEMO-SUPPLIER', batchNo: 'B1' });
    assert.equal(batchB1.total, plain.total, '唯一单元含 B1 → 同一范围');
    assert.deepEqual(batchB1.summary, plain.summary, '摘要与列表同口径');
    assert.deepEqual(batchB1.warehouseFacets, plain.warehouseFacets, '仓库条与列表同口径');
    const byBatchGrade = await stockList(context, { owner: 'DEMO-SUPPLIER', batchNo: 'B1', grade: 'A' });
    assert.equal(byBatchGrade.total, 1);
    const noMatch = await stockList(context, { owner: 'DEMO-SUPPLIER', batchNo: 'NOPE' });
    assert.equal(noMatch.total, 0, '无匹配返回 0 不退回全量');
    assert.deepEqual(noMatch.summary.onHand, { packages: 0, weightGrams: 0 });
    assert.deepEqual(noMatch.warehouseFacets, []);
    assert.equal(
      (await stockList(context, { owner: 'DEMO-SUPPLIER', batchNo: 'B1', grade: 'Z' })).total,
      0,
    );
    // 实桶层：批次/等级直接过滤桶维度（B1 = 2+1 件/907.5kg；B1+等级 A = 1 件/302.5kg）。
    const bucketB1 = await stockList(context, { owner: 'DEMO-SUPPLIER', layer: 'bucket', batchNo: 'B1' });
    assert.deepEqual(
      bucketB1.items.map((row) => [row.productCode, row.packages, row.weightGrams]),
      [['ACR-032', 3, 907500]],
      '实桶层按批次只汇总匹配桶',
    );
    assert.deepEqual(bucketB1.bucketSubtotal, { packages: 3, weightGrams: 907500 });
    assert.deepEqual(bucketB1.summary.onHand, { packages: 3, weightGrams: 907500 }, '实桶层摘要同口径');
    assert.deepEqual(
      bucketB1.warehouseFacets.map((facet) => [facet.packages, facet.weightGrams]),
      [[3, 907500]],
      '实桶层仓库条同口径',
    );
    const bucketB1A = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      layer: 'bucket',
      batchNo: 'B1',
      grade: 'A',
    });
    assert.deepEqual(bucketB1A.bucketSubtotal, { packages: 1, weightGrams: 302500 });
    assert.deepEqual(bucketB1A.summary.onHand, { packages: 1, weightGrams: 302500 });
    // 聚合层不支持批次/等级：明确 422；等级必须带批次。
    const aggregateInvalid = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', layer: 'aggregate', owner: 'DEMO-SUPPLIER', batchNo: 'B1' })
      .expect(422);
    assert.equal(aggregateInvalid.body.code, 'STOCK_QUERY_INVALID');
    const gradeOnly = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', owner: 'DEMO-SUPPLIER', grade: 'A' })
      .expect(422);
    assert.equal(gradeOnly.body.code, 'STOCK_QUERY_INVALID');
    // P19：分行不再限单货主单商品（多商品/未指定货主可分行）。
    const multiScope = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', split: 'batch' })
      .expect(200);
    assert.equal(multiScope.body.data.split, 'batch');
    assert.ok(multiScope.body.data.items.length > 0);
    assert.deepEqual(await fingerprint(context.db), before, '筛选/分行读操作零写入');
    console.log(
      `P19_BATCH all=${batchB1.total} bucketB1=${bucketB1.bucketSubtotal.packages}/${bucketB1.bucketSubtotal.weightGrams} bucketB1A=${bucketB1A.bucketSubtotal.packages} noMatch=0 aggregate=422`,
    );
  } finally {
    await context.dispose();
  }
});

test('P19 客户图只读数据：单货主全量分组、在库/可发、分行（含未分批组）、字段集权限与校验', async () => {
  const context = await numberingFixture();
  try {
    await seedProductAttributes(context.db);
    await pendingOutbound(context.db, 2, 600000);
    const before = await fingerprint(context.db);
    const listRow = (await stockList(context, { owner: 'DEMO-SUPPLIER', productCode: 'ACR-032' })).items[0]!;

    // 按商品汇总（在库/可发）+ 字段集。
    const onHand = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'product',
      stockBasis: 'onHand',
      fields: 'externalCode,categoryCode,packageColor,unit,cf:fiber_color',
    });
    assert.equal(onHand.owner.ownerCode, 'DEMO-SUPPLIER');
    assert.equal(onHand.owner.ownerName, '合成货主');
    assert.equal(onHand.layer, 'all');
    assert.equal(onHand.split, 'product');
    assert.equal(onHand.stockBasis, 'onHand');
    assert.equal(onHand.truncated, false, '显式不截断');
    assert.equal(onHand.total, onHand.rowCount);
    assert.match(onHand.watermark, /^[a-f0-9]{64}$/);
    assert.ok(!Number.isNaN(Date.parse(onHand.asOf)));
    assert.deepEqual(onHand.fields, ['externalCode', 'categoryCode', 'packageColor', 'unit', 'cf:fiber_color']);
    assert.equal(onHand.rows.length, 1);
    const productRow = onHand.rows[0]!;
    assert.deepEqual(
      {
        productName: productRow.productName,
        productModel: productRow.productModel,
        warehouseCode: productRow.warehouseCode,
        onHand: productRow.onHand,
        pending: productRow.pending,
        available: productRow.available,
        packages: productRow.packages,
        weightGrams: productRow.weightGrams,
        zeroStock: productRow.zeroStock,
        hasGap: productRow.hasGap,
        fields: productRow.fields,
      },
      {
        productName: '腈纶原料 · 合成样本',
        productModel: '规格 169 3.3 re',
        warehouseCode: null,
        onHand: listRow.onHand,
        pending: listRow.pending,
        available: listRow.available,
        packages: listRow.onHand.packages,
        weightGrams: listRow.onHand.weightGrams,
        zeroStock: false,
        hasGap: listRow.hasGap,
        fields: {
          externalCode: 'EXT-032',
          categoryCode: '品类甲',
          packageColor: '蓝色',
          unit: 'KG',
          'cf:fiber_color': '黑色',
        },
      },
      '客户图按商品汇总行与列表余额同口径；字段集按业务展示口径返回',
    );
    assert.deepEqual(onHand.rows[0]!.onHand, { packages: 6, weightGrams: 1_800_000 });
    // 夹具内置 3 张 open 出库单（各 2 包/0.6 吨）＋本用例新增 1 张 → 待发 8 包/2.4 吨；可发允许负数并标计划缺口。
    assert.deepEqual(onHand.rows[0]!.pending, { packages: 8, weightGrams: 2_400_000 });
    assert.deepEqual(onHand.rows[0]!.available, { packages: -2, weightGrams: -600_000 });

    const available = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'product',
      stockBasis: 'available',
    });
    assert.equal(available.rows[0]!.packages, -2, '可发口径展示数量（计划缺口允许负数）');
    assert.equal(available.rows[0]!.weightGrams, -600_000);
    assert.equal(available.rows[0]!.hasGap, true, '可发为负标识计划缺口');
    assert.deepEqual(available.rows[0]!.fields, {}, '未请求字段时不返回附加字段');

    const byWarehouse = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'warehouse',
      fields: 'externalCode',
    });
    assert.equal(byWarehouse.rows.length, 1);
    assert.deepEqual(
      [byWarehouse.rows[0]!.warehouseCode, byWarehouse.rows[0]!.warehouseName, byWarehouse.rows[0]!.packages],
      ['DEMO-WH', '合成仓库', 6],
    );
    // 精确组合/商品编码过滤沿用列表谓词。
    const filtered = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      productCodes: 'NOPE',
    });
    assert.equal(filtered.rowCount, 0);
    assert.equal(filtered.total, 0);
    const byCells = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      cells: JSON.stringify([['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-032']]),
    });
    assert.equal(byCells.rowCount, 1);

    // 字段权限：显式请求关闭（visible/exportable 任一不满足）字段 → 422；未请求时不泄露。
    await saveFields(context.db, [
      { fieldKey: 'externalCode', visible: false, searchable: false, exportable: false, sortOrder: 30 },
      { fieldKey: 'categoryCode', visible: true, searchable: true, exportable: false, sortOrder: 40 },
    ]);
    const closedCode = await context.web
      .get('/api/v1/web/stock/customer-image')
      .query({ owner: 'DEMO-SUPPLIER', fields: 'externalCode' })
      .expect(422);
    assert.equal(closedCode.body.code, 'OWNER_FIELD_NOT_EXPORTABLE');
    const closedExport = await context.web
      .get('/api/v1/web/stock/customer-image')
      .query({ owner: 'DEMO-SUPPLIER', fields: 'categoryCode' })
      .expect(422);
    assert.equal(closedExport.body.code, 'OWNER_FIELD_NOT_EXPORTABLE');
    const allowedUnit = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      fields: 'unit,cf:fiber_color',
    });
    assert.deepEqual(allowedUnit.rows[0]!.fields, { unit: 'KG', 'cf:fiber_color': '黑色' });
    const unknownField = await context.web
      .get('/api/v1/web/stock/customer-image')
      .query({ owner: 'DEMO-SUPPLIER', fields: 'id' })
      .expect(422);
    assert.equal(unknownField.body.code, 'STOCK_QUERY_INVALID');

    // 分行：按批号（实桶）+ 聚合层无批次行单独成组；按可发无逐批依据时不伪造可发。
    await seedBuckets(context.db);
    const byBatch = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'batch',
      stockBasis: 'onHand',
      fields: 'unit',
    });
    const batchRows = byBatch.rows.map((row) => [
      row.inventoryLayer,
      row.batchNo,
      row.packages,
      row.weightGrams,
      row.available,
      row.pendingAllocation ?? null,
    ]);
    assert.deepEqual(batchRows, [
      ['aggregate', null, 6, 1_800_000, null, 'unallocated'],
      ['bucket', 'B1', 3, 907_500, null, 'unallocated'],
      ['bucket', 'B2', 3, 915_000, null, 'unallocated'],
    ]);
    assert.equal(byBatch.rows[0]!.fields.unit, 'KG');
    const availableBatch = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'batch',
      stockBasis: 'available',
    });
  assert.ok(
    availableBatch.batchWarning?.includes('按批号、等级或单件重量暂无法确定可发数量'),
    '按批可发无依据时提示',
  );
    assert.ok(availableBatch.rows.every((row) => row.available === null));
    assert.ok(availableBatch.rows.every((row) => row.pendingAllocation === 'unallocated'));
    const aggregateSplit = await context.web
      .get('/api/v1/web/stock/customer-image')
      .query({ owner: 'DEMO-SUPPLIER', split: 'batch', layer: 'aggregate' })
      .expect(422);
    assert.equal(aggregateSplit.body.code, 'STOCK_SPLIT_SCOPE_INVALID');
    // 单货主/参数校验：缺失 owner 422、未知货主 422、匿名 401。
    await context.web.get('/api/v1/web/stock/customer-image').query({ owner: 'NO-SUCH' }).expect(422);
    await context.web.get('/api/v1/web/stock/customer-image').expect(422);
    await context.api.get('/api/v1/web/stock/customer-image').query({ owner: 'DEMO-SUPPLIER' }).expect(401);
    const after = await fingerprint(context.db);
    assert.deepEqual(after.aggregate, before.aggregate, '客户图取数不改库存');
    assert.deepEqual(after.journal, before.journal, '客户图取数不改流水');
    console.log(
      `P19_IMAGE rows=${onHand.rowCount} fields=5 available=${available.rows[0]!.packages} batchSplit=${byBatch.rowCount} closedExport=422 warning=true`,
    );
  } finally {
    await context.dispose();
  }
});

test('P20 S01/S09/N03 精确 cells 身份：层/批号/等级/件重精确裁剪，split=batch 只选 B1，重叠去重且旧 cells 兼容', async () => {
  const context = await numberingFixture();
  try {
    await seedBuckets(context.db);
    const before = await fingerprint(context.db);
    const cell = (extra: Record<string, unknown> = {}) =>
      JSON.stringify({
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        productCode: 'ACR-032',
        ...extra,
      });
    // 精确选择 B1 桶层：只含 B1（3 件/907.5kg），不含聚合层 6 包、不含 B2。
    const b1 = await stockList(context, { cells: JSON.stringify([cell({ inventoryLayer: 'bucket', batchNo: 'B1' })]) });
    assert.equal(b1.total, 1);
    assert.deepEqual(
      [b1.items[0]!.inventoryLayer, b1.items[0]!.batchNo, b1.items[0]!.packages, b1.items[0]!.weightGrams],
      ['bucket', 'B1', 3, 907_500],
    );
    assert.equal(b1.items[0]!.pendingUnknown, true, '精确桶选择无法归因待发 → 显式 unknown');
    assert.equal(b1.items[0]!.availableUnknown, true);
    assert.equal(b1.items[0]!.pendingAllocation, 'unallocated');
    assert.equal(b1.items[0]!.identityKey?.includes('B1'), true, '行契约含底层桶身份键');
    assert.deepEqual(b1.selection, {
      requested: 1,
      matched: 1,
      missing: [],
      outOfScope: [],
      zeroStockCount: 0,
    });
    // 等级/具体件重精确到桶行。
    const b1a = await stockList(context, { cells: JSON.stringify([cell({ batchNo: 'B1', grade: 'A' })]) });
    assert.deepEqual(
      [b1a.items[0]!.batchNo, b1a.items[0]!.grade, b1a.items[0]!.packages, b1a.items[0]!.weightGrams],
      ['B1', 'A', 1, 302_500],
    );
    const b2pw = await stockList(context, {
      cells: JSON.stringify([cell({ grade: 'A', pieceWeightGrams: 305_000 })]),
    });
    assert.deepEqual(
      [b2pw.items[0]!.batchNo, b2pw.items[0]!.grade, b2pw.items[0]!.pieceWeightGrams, b2pw.items[0]!.packages],
      [undefined, 'A', 305_000, 3],
      '未选的批号不臆造，只返回精确件重/等级裁剪后的数量',
    );
    // split=batch + 只选 B1：只返回 B1 行，不静默带出 B2/聚合整款。
    const splitB1 = await stockList(context, {
      split: 'batch',
      cells: JSON.stringify([cell({ inventoryLayer: 'bucket', batchNo: 'B1' })]),
    });
    assert.equal(splitB1.total, 1);
    assert.deepEqual(
      splitB1.items.map((row) => [row.inventoryLayer, row.batchNo, row.packages]),
      [['bucket', 'B1', 3]],
    );
    // 实桶层 + 等级 A：B1A 1 + B2A 3 = 4 件/1,217,500g。
    const bucketGrade = await stockList(context, { layer: 'bucket', cells: JSON.stringify([cell({ grade: 'A' })]) });
    assert.deepEqual(
      [bucketGrade.items[0]!.packages, bucketGrade.items[0]!.weightGrams, bucketGrade.items[0]!.grade],
      [4, 1_217_500, 'A'],
    );
    // 旧三元组 cells 兼容：整格（聚合 6 包/1.8t + 实桶 6 件/1.8225t = 12 包/3.6225t）。
    const legacy = await stockList(context, {
      cells: JSON.stringify([['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-032']]),
    });
    assert.deepEqual(
      [legacy.total, legacy.items[0]!.packages, legacy.items[0]!.weightGrams],
      [1, 12, 3_622_500],
    );
    assert.equal(legacy.items[0]!.pendingUnknown, undefined, '整格待发仍为已知');
    // 跨模式/层重叠去重：整格 + B1 → 只返回整格一次（不重复累加 B1）。
    const dedupWhole = await stockList(context, {
      cells: JSON.stringify([JSON.stringify(['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-032']), cell({ batchNo: 'B1' })]),
    });
    assert.equal(dedupWhole.total, 1);
    assert.equal(dedupWhole.items[0]!.packages, 12, '重叠选择去重后不重复累计');
    assert.equal(dedupWhole.selection?.matched, 2);
    // B1 覆盖 B1+等级A：只返回 B1 一次（3 件，不是 4 件）。
    const dedupBucket = await stockList(context, {
      cells: JSON.stringify([cell({ batchNo: 'B1' }), cell({ batchNo: 'B1', grade: 'A' })]),
    });
    assert.equal(dedupBucket.total, 1);
    assert.equal(dedupBucket.items[0]!.packages, 3);
    assert.equal(dedupBucket.selection?.matched, 2);
    // 层与精确身份矛盾：显式 422 阻止，不静默改层。
    const aggConflict = await context.web
      .get('/api/v1/web/lists/stock')
      .query({ scope: 'inventory', layer: 'aggregate', cells: JSON.stringify([cell({ batchNo: 'B1' })]) })
      .expect(422);
    assert.equal(aggConflict.body.code, 'STOCK_QUERY_INVALID');
    const bucketConflict = await context.web
      .get('/api/v1/web/lists/stock')
      .query({
        scope: 'inventory',
        layer: 'bucket',
        cells: JSON.stringify([cell({ inventoryLayer: 'aggregate' })]),
      })
      .expect(422);
    assert.equal(bucketConflict.body.code, 'STOCK_QUERY_INVALID');
    // 客户图：split=batch 只选 B1 只出 B1；split=product 也不按整款聚合（保留所选桶身份）。
    const imgBatch = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'batch',
      stockBasis: 'onHand',
      cells: JSON.stringify([cell({ batchNo: 'B1' })]),
    });
    assert.deepEqual(
      imgBatch.rows.map((row) => [row.inventoryLayer, row.batchNo, row.packages, row.available]),
      [['bucket', 'B1', 3, null]],
    );
    assert.equal(imgBatch.selection?.matched, 1);
    const imgProduct = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'product',
      stockBasis: 'available',
      cells: JSON.stringify([cell({ batchNo: 'B1' })]),
    });
    assert.equal(imgProduct.rowCount, 1);
    assert.deepEqual(
      [
        imgProduct.rows[0]!.batchNo,
        imgProduct.rows[0]!.identityKey?.includes('B1'),
        imgProduct.rows[0]!.packages,
        imgProduct.rows[0]!.pending,
        imgProduct.rows[0]!.available,
        imgProduct.rows[0]!.pendingAllocation,
      ],
      ['B1', true, 3, null, null, 'unallocated'],
      '客户图精确选择保留底层桶身份且未知可发不伪造',
    );
    assert.equal(imgProduct.blocked, true, '待发未知的可发客户图必须拦截');
    assert.match(imgProduct.blockReason ?? '', /未知/);
    // N09：客户图 selected/list 保留 layer（layer=aggregate 不回退为 all），旧 cells 兼容。
    const imgAggregate = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'product',
      layer: 'aggregate',
      cells: JSON.stringify([['DEMO-SUPPLIER', 'DEMO-WH', 'ACR-032']]),
    });
    assert.equal(imgAggregate.layer, 'aggregate');
    assert.equal(imgAggregate.rows[0]!.packages, 6, '聚合层只返回聚合 6 包，不混入实桶层');
    assert.equal(imgAggregate.selection?.matched, 1);
    assert.deepEqual(await fingerprint(context.db), before, '精确选择/客户图读操作零写入');
    console.log(
      'P20_PRECISE_SELECT b1=3/907500 b1a=1/302500 b2pw=3/915000 splitB1=1 bucketGrade=4 legacy=12 dedup=12/3 imageBatch=1 blockedUnknown=true',
    );
  } finally {
    await context.dispose();
  }
});

test('P20 S02 客户图跨仓一缺一余：按仓×品格保留缺口、不抵销，可发客户图被拦截', async () => {
  const context = await numberingFixture();
  try {
    await pendingOutbound(context.db, 2, 600_000);
    await context.db.run(
      "INSERT INTO master_warehouses(code,name,active,created_at,updated_at,source_del_flag) VALUES('WH2','二号仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0)",
    );
    const product = await context.db.get("SELECT id FROM master_products WHERE code='ACR-032'");
    await context.db.run(
      `INSERT INTO stock_aggregate(warehouse_code,owner_code,product_code,product_id,packages,weight_tonnes,source_del_flag)
       VALUES('WH2','DEMO-SUPPLIER','ACR-032',?,10,'3.0250',0)`,
      [String(product!.id)],
    );
    // 聚合层：DEMO-WH 6 包/1.8t 待发 8 包/2.4t（缺口 2 包/0.6t），WH2 10 包/3.025t 无待发 → 净可发 +8 包。
    const onHand = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'product',
      stockBasis: 'onHand',
      layer: 'aggregate',
      productCodes: 'ACR-032',
    });
    assert.equal(onHand.rowCount, 1);
    const row = onHand.rows[0]!;
    assert.deepEqual([row.packages, row.pending?.packages, row.available?.packages], [16, 8, 8]);
    assert.equal(row.hasGap, true, '跨仓净额为正仍保留单仓缺口');
    assert.deepEqual(row.gap, { packages: 2, weightGrams: 600_000 });
    assert.equal(row.gapWarehouseCount, 1);
    assert.equal(onHand.hasGap, true);
    assert.deepEqual(onHand.gap, {
      hasGap: true,
      warehouseCount: 1,
      cellCount: 1,
      packages: 2,
      weightGrams: 600_000,
    });
    assert.equal(onHand.blocked, false, '在库口径内部核对可展示但必须明确缺口');
    // 可发口径：任一仓×品格缺口必须拦截“可发”客户图，不以仅标 N 仓有缺口替代。
    const available = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'product',
      stockBasis: 'available',
      layer: 'aggregate',
      productCodes: 'ACR-032',
    });
    assert.equal(available.blocked, true);
    assert.match(available.blockReason ?? '', /缺口/);
    assert.equal(available.hasGap, true);
    assert.equal(available.gap.warehouseCount, 1);
    // 分仓行各自保留缺口。
    const byWarehouse = await stockImage(context, {
      owner: 'DEMO-SUPPLIER',
      split: 'warehouse',
      stockBasis: 'onHand',
      layer: 'aggregate',
      productCodes: 'ACR-032',
    });
    const dem = byWarehouse.rows.find((item) => item.warehouseCode === 'DEMO-WH')!;
    const wh2 = byWarehouse.rows.find((item) => item.warehouseCode === 'WH2')!;
    assert.deepEqual([dem.hasGap, dem.gap?.packages, dem.gapWarehouseCount], [true, 2, 1]);
    assert.deepEqual([wh2.hasGap, wh2.gap?.packages, wh2.available?.packages], [false, 0, 10]);
    assert.equal(byWarehouse.blocked, false);
    console.log(
      `P20_CROSS_WAREHOUSE_GAP onHand=16 pending=8 available=8 gap=2/600000 warehouses=1 blockedAvailable=${available.blocked}`,
    );
  } finally {
    await context.dispose();
  }
});

test('P20 S03/N02 待发未知不伪造；layer × view × 衍生筛选按当前层计算', async () => {
  const context = await numberingFixture();
  try {
    await seedBuckets(context.db);
    // S03：分行行没有按批/逐桶待发分配 → 显式 unknown 标记，旧数值仅兼容占位。
    const split = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      split: 'batch',
    });
    assert.ok(split.items.length >= 2);
    for (const row of split.items) {
      assert.equal(row.pendingUnknown, true, `分行行待发未知：${String(row.batchNo)}`);
      assert.equal(row.availableUnknown, true);
      assert.equal(row.pendingAllocation, 'unallocated');
    }
    // 夹具待发均为聚合层（package_tonne）；实桶层不存在待发/缺口。
    const bucketHasPending = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      layer: 'bucket',
      hasPending: 'true',
    });
    assert.equal(bucketHasPending.total, 0, '实桶层待发只看桶层，不混入聚合层待发');
    const aggregateHasPending = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      layer: 'aggregate',
      hasPending: 'true',
    });
    assert.equal(aggregateHasPending.total, 1);
    const bucketPlain = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      layer: 'bucket',
    });
    assert.deepEqual(bucketPlain.items[0]!.pending, { packages: 0, weightGrams: 0 });
    assert.deepEqual(bucketPlain.summary.pending, { packages: 0, weightGrams: 0 });
    // 增加一张按件重计量的待发单：只进入实桶层待发。
    const pieceOrder = await pendingPlan(context.db, { product: 'ACR-032', packages: 1, tonnes: '0.3025' });
    await context.db.run("UPDATE outbound_lines SET measure_mode='piece_weight' WHERE id=?", [pieceOrder]);
    const bucketPending = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      layer: 'bucket',
    });
    assert.deepEqual(bucketPending.items[0]!.pending, { packages: 1, weightGrams: 302_500 });
    assert.deepEqual(bucketPending.summary.pending, { packages: 1, weightGrams: 302_500 });
    const aggregatePending = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      layer: 'aggregate',
    });
    assert.deepEqual(aggregatePending.items[0]!.pending, { packages: 6, weightGrams: 1_800_000 });
    // 分组视图按当前层累加待发（旧实现无条件累加两层）。
    const byProductAgg = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      layer: 'aggregate',
      view: 'by-product',
    });
    assert.deepEqual(byProductAgg.items[0]!.pending, { packages: 6, weightGrams: 1_800_000 });
    const byProductBucket = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      layer: 'bucket',
      view: 'by-product',
    });
    assert.deepEqual(byProductBucket.items[0]!.pending, { packages: 1, weightGrams: 302_500 });
    assert.deepEqual(byProductBucket.items[0]!.layers.aggregate.pending, { packages: 0, weightGrams: 0 });
    // 再生效一张聚合层待发（2 包/0.6t）→ 聚合层缺口（8>6），实桶层仍无缺口（1<=6）。
    await pendingPlan(context.db, { product: 'ACR-032', packages: 2, tonnes: '0.6000' });
    const aggregateGap = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      layer: 'aggregate',
      planGap: 'true',
    });
    assert.equal(aggregateGap.total, 1);
    assert.equal(aggregateGap.items[0]!.hasGap, true);
    assert.deepEqual(aggregateGap.items[0]!.gap, { packages: 2, weightGrams: 600_000 });
    const bucketGap = await stockList(context, {
      owner: 'DEMO-SUPPLIER',
      productCode: 'ACR-032',
      layer: 'bucket',
      planGap: 'true',
    });
    assert.equal(bucketGap.total, 0, '实桶层缺口只看桶层，不被聚合层缺口污染');
    console.log(
      'P20_LAYER_DERIVED splitUnknown=true bucketHasPending=0 aggregateHasPending=1 bucketPending=1/302500 aggPending=6/1800000 groupLayer=true gapLayer=true',
    );
  } finally {
    await context.dispose();
  }
});

test('P20-24 N07 cells 对象严格校验：跨字段层/桶矛盾、件重上限、码长度、未知额外键、类型错误 → 422 STOCK_CELLS_INVALID', async () => {
  const context = await numberingFixture();
  try {
    const base = {
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      productCode: 'ACR-032',
    };
    const invalidPayloads: Record<string, unknown>[] = [
      { ...base, inventoryLayer: 'aggregate', batchNo: 'B1' },
      { ...base, inventoryLayer: 'aggregate', grade: 'A' },
      { ...base, inventoryLayer: 'aggregate', pieceWeightGrams: 302_500 },
      { ...base, inventoryLayer: 'all', batchNo: 'B1' },
      { ...base, pieceWeightGrams: 10_000_000_000 },
      { ...base, pieceWeightGrams: '302500' },
      { ...base, ownerCode: 'O'.repeat(81) },
      { ...base, warehouseCode: 'W'.repeat(81) },
      { ...base, productCode: 'P'.repeat(81) },
      { ...base, unexpectedField: 'x' },
      { ...base, batchNo: 'B'.repeat(65) },
      { ...base, grade: 'G'.repeat(33) },
    ];
    for (const payload of invalidPayloads) {
      const listResponse = await context.web
        .get('/api/v1/web/lists/stock')
        .query({ scope: 'inventory', cells: JSON.stringify([payload]) })
        .expect(422);
      assert.equal(
        listResponse.body.code,
        'STOCK_CELLS_INVALID',
        `list 应拒绝非法对象 cells：${JSON.stringify(payload)}`,
      );
      const imageResponse = await context.web
        .get('/api/v1/web/stock/customer-image')
        .query({ owner: 'DEMO-SUPPLIER', cells: JSON.stringify([payload]) })
        .expect(422);
      assert.equal(
        imageResponse.body.code,
        'STOCK_CELLS_INVALID',
        `客户图应拒绝非法对象 cells：${JSON.stringify(payload)}`,
      );
    }
    // 不落 missing/被接受为 200：即使商品/仓库存在且为合法组合，也只是 422。
    const contradictory = await context.web
      .get('/api/v1/web/lists/stock')
      .query({
        scope: 'inventory',
        cells: JSON.stringify([{ ...base, inventoryLayer: 'aggregate', batchNo: 'B1' }]),
      })
      .expect(422);
    assert.equal(contradictory.body.code, 'STOCK_CELLS_INVALID');
    // 对照：合法桶维度（与层兼容）仍 200。
    await context.web
      .get('/api/v1/web/lists/stock')
      .query({
        scope: 'inventory',
        cells: JSON.stringify([{ ...base, inventoryLayer: 'bucket', batchNo: 'B1' }]),
      })
      .expect(200);
    console.log(
      `P20_N07_CELLS_VALIDATION invalid=${invalidPayloads.length} codes=422 list+image contradictoryNoMissing=true validBucket=200`,
    );
  } finally {
    await context.dispose();
  }
});
