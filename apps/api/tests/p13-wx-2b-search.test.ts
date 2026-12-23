import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Test } from 'supertest';
import {
  listSchema,
  miniappDocsInboundListSchema,
  miniappDocsOutboundListSchema,
  miniappOutboundListSchema,
  miniappStockSchema,
  miniappStockSnapshotSchema,
} from '@wms/contracts';
import { accountOrigin as origin, loginWeb, ownerPassword, role } from './account-fixture.ts';
import { actor, fixture } from './fixture.ts';
import { createBatch } from '../src/features/batches/service.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { syncCustomFieldIndex } from '../src/features/custom-fields/index-store.ts';
import { miniappStockSnapshotVersion } from '../src/features/miniapp/stock.ts';
import {
  loadMiniappIndexRows,
  type MiniappSearchRuntime,
} from '../src/features/miniapp/custom-field-search.ts';
import { insertStockCell } from '../../../scripts/stock-fixture.ts';

type TestDb = import('../src/db/mysql.ts').Database;

function bearer(req: Test, token: string): Test {
  return req.auth(token, { type: 'bearer' });
}

async function insertDefinition(
  db: TestDb,
  input: {
    objectType: string;
    fieldKey: string;
    label: string;
    dataType: string;
    unit?: string;
    decimalPlaces?: number;
    options?: readonly string[];
    searchable?: boolean;
    sortOrder?: number;
  },
) {
  await db.run(
    `INSERT INTO custom_field_defs
      (id,object_type,field_key,label,data_type,unit,decimal_places,\`required\`,searchable,exportable,
       options_json,sort_order,active,description,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,0,?,0,?,?,1,NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [
      randomUUID(),
      input.objectType,
      input.fieldKey,
      input.label,
      input.dataType,
      input.unit ?? null,
      input.decimalPlaces ?? null,
      Number(input.searchable ?? false),
      input.options ? JSON.stringify(input.options) : null,
      input.sortOrder ?? 0,
    ],
  );
}

async function insertJob(db: TestDb, objectType: string, fieldKey: string, status: string) {
  await db.run(
    `INSERT INTO custom_field_index_jobs
      (id,object_type,field_key,status,total,processed,attempts,error,requested_by,created_at,started_at,finished_at,updated_at)
     VALUES(?,?,?,?,0,0,1,NULL,NULL,UTC_TIMESTAMP(3),NULL,NULL,UTC_TIMESTAMP(3))`,
    [randomUUID(), objectType, fieldKey, status],
  );
}

async function createProduct(
  db: TestDb,
  input: { id: string; code: string; ownerCode: string; name: string; model: string; externalCode: string | null },
) {
  await db.run(
    `INSERT INTO master_products
      (code,id,owner_code,name,model,external_code,active,created_at,updated_at,source_kind,source_del_flag,origin_kind,inventory_eligible)
     VALUES(?,?,?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,'legacy',1)`,
    [input.code, input.id, input.ownerCode, input.name, input.model, input.externalCode],
  );
}

test('Phase 2b 服务端搜索：docs/inbound/stock/outbound 表头字段命中、typed/转义/回填、owner 能力、UUID 排除、notice 与渠道隔离', async () => {
  const c = await fixture();
  try {
    const web = await loginWeb(c.app, 'owner', ownerPassword);
    const miniapp = await role(c.app, 'owner', ownerPassword, 'miniapp');
    const pda = await role(c.app, 'owner', ownerPassword, 'pda');
    const ownerA = 'DEMO-SUPPLIER';
    const ownerB = 'S9P2B';

    // ---------- 定义（七类；active+searchable 字段按 job 状态决定是否可搜索） ----------
    for (const input of [
      { objectType: 'product', fieldKey: 'color', label: '色号', dataType: 'text', searchable: true, sortOrder: 10 },
      { objectType: 'product', fieldKey: 'weight', label: '克重', dataType: 'number', unit: 'kg', decimalPlaces: 2, searchable: true, sortOrder: 20 },
      { objectType: 'product', fieldKey: 'secret', label: '内部机密', dataType: 'text', searchable: true, sortOrder: 30 },
      { objectType: 'product', fieldKey: 'pending_note', label: '待回填产品字段', dataType: 'text', searchable: true, sortOrder: 40 },
      { objectType: 'product', fieldKey: 'owner_only_muted', label: '货主禁用字段', dataType: 'text', searchable: true, sortOrder: 50 },
      { objectType: 'outbound_header', fieldKey: 'urgent', label: '是否加急', dataType: 'boolean', searchable: true, sortOrder: 10 },
      { objectType: 'outbound_header', fieldKey: 'header_note', label: '发运备注', dataType: 'text', searchable: true, sortOrder: 20 },
      { objectType: 'outbound_header', fieldKey: 'h_pending', label: '待回填报', dataType: 'text', searchable: true, sortOrder: 30 },
      { objectType: 'outbound_header', fieldKey: 'h_queued', label: '排队回填', dataType: 'text', searchable: true, sortOrder: 40 },
      { objectType: 'outbound_header', fieldKey: 'h_running', label: '回填中', dataType: 'text', searchable: true, sortOrder: 50 },
      { objectType: 'outbound_header', fieldKey: 'h_failed', label: '失败字段', dataType: 'text', searchable: true, sortOrder: 60 },
      { objectType: 'outbound_header', fieldKey: 'h_muted', label: '不可搜表头', dataType: 'text', searchable: false, sortOrder: 70 },
      { objectType: 'outbound_line', fieldKey: 'line_note', label: '行备注', dataType: 'text', searchable: true, sortOrder: 10 },
      { objectType: 'outbound_line', fieldKey: 'line_num', label: '行数量', dataType: 'number', unit: 'kg', decimalPlaces: 2, searchable: true, sortOrder: 20 },
      { objectType: 'outbound_line', fieldKey: 'line_date', label: '行日期', dataType: 'date', searchable: true, sortOrder: 30 },
      { objectType: 'outbound_line', fieldKey: 'line_flag', label: '行标记', dataType: 'boolean', searchable: true, sortOrder: 40 },
      { objectType: 'outbound_line', fieldKey: 'line_select', label: '行选项', dataType: 'select', options: ['甲等', '乙等'], searchable: true, sortOrder: 50 },
      { objectType: 'outbound_line', fieldKey: 'line_muted', label: '不可搜行', dataType: 'text', searchable: false, sortOrder: 60 },
      { objectType: 'inbound_header', fieldKey: 'i_urgent', label: '入库加急', dataType: 'boolean', searchable: true, sortOrder: 10 },
      { objectType: 'inbound_header', fieldKey: 'i_note', label: '入库备注', dataType: 'text', searchable: true, sortOrder: 20 },
      { objectType: 'inbound_header', fieldKey: 'i_pending', label: '入库待回填', dataType: 'text', searchable: true, sortOrder: 30 },
      { objectType: 'inbound_header', fieldKey: 'i_muted', label: '入库不可搜', dataType: 'text', searchable: false, sortOrder: 40 },
      { objectType: 'inbound_line', fieldKey: 'in_line_note', label: '入库行备注', dataType: 'text', searchable: true, sortOrder: 10 },
      { objectType: 'inbound_line', fieldKey: 'in_line_num', label: '入库行数量', dataType: 'number', unit: 'kg', decimalPlaces: 2, searchable: true, sortOrder: 20 },
      { objectType: 'inbound_line', fieldKey: 'in_line_date', label: '入库行日期', dataType: 'date', searchable: true, sortOrder: 30 },
      { objectType: 'inbound_line', fieldKey: 'in_line_flag', label: '入库行标记', dataType: 'boolean', searchable: true, sortOrder: 40 },
      { objectType: 'inbound_line', fieldKey: 'in_muted', label: '入库不可搜行', dataType: 'text', searchable: false, sortOrder: 50 },
      { objectType: 'batch', fieldKey: 'grade_note', label: '批次附注', dataType: 'text', searchable: true, sortOrder: 10 },
      { objectType: 'owner', fieldKey: 'trade_name', label: '货主别称', dataType: 'text', searchable: true, sortOrder: 10 },
    ] as const)
      await insertDefinition(c.db, input);

    for (const [objectType, fieldKey] of [
      ['product', 'color'],
      ['product', 'weight'],
      ['outbound_header', 'urgent'],
      ['outbound_header', 'header_note'],
      ['outbound_line', 'line_note'],
      ['outbound_line', 'line_num'],
      ['outbound_line', 'line_date'],
      ['outbound_line', 'line_flag'],
      ['outbound_line', 'line_select'],
      ['inbound_header', 'i_urgent'],
      ['inbound_header', 'i_note'],
      ['inbound_line', 'in_line_note'],
      ['inbound_line', 'in_line_num'],
      ['inbound_line', 'in_line_date'],
      ['inbound_line', 'in_line_flag'],
      ['batch', 'grade_note'],
      ['owner', 'trade_name'],
    ] as const)
      await insertJob(c.db, objectType, fieldKey, 'succeeded');
    await insertJob(c.db, 'outbound_header', 'h_queued', 'queued');
    await insertJob(c.db, 'outbound_header', 'h_running', 'running');
    await insertJob(c.db, 'outbound_header', 'h_failed', 'failed');

    // ---------- 第二货主与商品（真实码 002/003 + 内部 UUID 商品 + external_code） ----------
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
       VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
      [ownerB, 'B货主测试'],
    );
    const product002Id = randomUUID();
    const product003Id = randomUUID();
    const productUuid = randomUUID();
    await createProduct(c.db, { id: product002Id, code: '002', ownerCode: ownerA, name: '短纤002测试', model: 'H815B1.7RE64', externalCode: 'EXT-A-002' });
    await createProduct(c.db, { id: product003Id, code: '003', ownerCode: ownerB, name: '短纤003测试', model: 'H815B1.7RE38', externalCode: 'EXT-B-003' });
    await createProduct(c.db, { id: productUuid, code: productUuid, ownerCode: ownerA, name: '内部UUID商品', model: 'H815-INTERNAL', externalCode: 'EXT-UUID-1' });

    const productValues = new Map<string, Record<string, string | number | boolean>>([
      [product002Id, { color: '本白', weight: 3.5, secret: '绝密暗号A', pending_note: '待回填产品ALPHA', owner_only_muted: '货主关闭ALPHA' }],
      [product003Id, { color: '湖蓝', weight: 7, secret: '绝密暗号B', pending_note: '待回填产品BETA', owner_only_muted: '货主关闭BETA' }],
    ]);
    for (const [productId, values] of productValues) {
      await c.db.run('UPDATE master_products SET custom_fields=? WHERE id=?', [JSON.stringify(values), productId]);
      await syncCustomFieldIndex(c.db, 'product', productId, values);
    }
    await c.db.run('UPDATE master_owners SET custom_fields=? WHERE code=?', [
      JSON.stringify({ trade_name: '合成货主别称' }),
      ownerA,
    ]);
    await syncCustomFieldIndex(c.db, 'owner', ownerA, { trade_name: '合成货主别称' });
    await c.db.run('UPDATE master_owners SET custom_fields=? WHERE code=?', [
      JSON.stringify({ trade_name: 'B货主别称' }),
      ownerB,
    ]);
    await syncCustomFieldIndex(c.db, 'owner', ownerB, { trade_name: 'B货主别称' });

    // 库存聚合：002（A，可搜 color）、003（B，可搜 weight）、UUID 商品（A，仅 external_code 可搜）。
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', ownerCode: ownerA, productCode: '002', packages: 10, tonnes: '3.0000' });
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', ownerCode: ownerB, productCode: '003', packages: 5, tonnes: '1.5000' });
    await insertStockCell(c.db, { warehouseCode: 'DEMO-WH', ownerCode: ownerA, productCode: productUuid, packages: 2, tonnes: '0.6000' });

    const batchA = await createBatch(
      c.db,
      { ownerCode: ownerA, productId: product002Id, batchNo: 'P2B-A1', customFields: { grade_note: 'A级附注' } },
      actor,
    );
    const batchB = await createBatch(
      c.db,
      { ownerCode: ownerB, productId: product003Id, batchNo: 'P2B-B1', customFields: { grade_note: 'B级附注' } },
      actor,
    );
    // 为 owner B 的 003 建一个件重桶（用于 stock bucket / snapshot labelMatch 同口径）。
    const bucketReceipt = await createInbound(
      c.db,
      {
        receiptNo: `P2B-BUCKET-${randomUUID().slice(0, 8)}`,
        supplierCode: ownerB,
        warehouseCode: 'DEMO-WH',
        lines: [
          {
            productCode: '003',
            packages: 1,
            weightGrams: 250000,
            measureMode: 'piece_weight',
            batchId: batchB.id,
            grade: 'B级',
            pieceWeightsGrams: [250000],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, bucketReceipt.id, randomUUID(), actor);
    // UUID 编码商品同样有真实件重桶：用于库存 group→明细 productCode 内部定位回归（F-01）。
    const batchUuid = await createBatch(
      c.db,
      { ownerCode: ownerA, productId: productUuid, batchNo: 'P2B-U1' },
      actor,
    );
    const uuidBucketReceipt = await createInbound(
      c.db,
      {
        receiptNo: `P2B-UUID-BUCKET-${randomUUID().slice(0, 8)}`,
        supplierCode: ownerA,
        warehouseCode: 'DEMO-WH',
        lines: [
          {
            productCode: productUuid,
            packages: 1,
            weightGrams: 300000,
            measureMode: 'piece_weight',
            batchId: batchUuid.id,
            grade: 'U级',
            pieceWeightsGrams: [300000],
          },
        ],
      },
      randomUUID(),
      actor,
    );
    await confirmInbound(c.db, uuidBucketReceipt.id, randomUUID(), actor);

    // ---------- owner capability：A color 可搜/weight 不可搜；B 相反且关闭 externalCode；隐藏/不可搜字段不泄露 ----------
    const saveCapability = async (ownerCode: string, fields: unknown[]) =>
      web
        .post(`/api/v1/master/owners/${ownerCode}/capability/versions`)
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({ config: { product: { fields } }, baseRevision: 0 })
        .expect(200);
    await saveCapability(ownerA, [
      { fieldKey: 'cf:color', visible: true, required: false, searchable: true, exportable: false, sortOrder: 10 },
      { fieldKey: 'cf:weight', visible: true, required: false, searchable: false, exportable: false, sortOrder: 20 },
      { fieldKey: 'cf:secret', visible: false, required: false, searchable: true, exportable: false, sortOrder: 30 },
      { fieldKey: 'cf:pending_note', visible: true, required: false, searchable: true, exportable: false, sortOrder: 40 },
      { fieldKey: 'cf:owner_only_muted', visible: true, required: false, searchable: false, exportable: false, sortOrder: 50 },
    ]);
    await saveCapability(ownerB, [
      { fieldKey: 'cf:color', visible: true, required: false, searchable: false, exportable: false, sortOrder: 10 },
      { fieldKey: 'cf:weight', visible: true, required: false, searchable: true, exportable: false, sortOrder: 20 },
      { fieldKey: 'cf:secret', visible: false, required: false, searchable: true, exportable: false, sortOrder: 30 },
      { fieldKey: 'cf:pending_note', visible: true, required: false, searchable: true, exportable: false, sortOrder: 40 },
      { fieldKey: 'cf:owner_only_muted', visible: true, required: false, searchable: false, exportable: false, sortOrder: 50 },
      { fieldKey: 'externalCode', visible: true, required: false, searchable: false, exportable: true, sortOrder: 25 },
    ]);

    // ---------- 单据：两单 A（表头/行/商品/批次/owner 可命中）、一单 B（owner 能力差异）、一单 UUID ----------
    const postOutbound = async (body: Record<string, unknown>) =>
      (
        await web
          .post('/api/v1/outbound')
          .set('Origin', origin)
          .set('Idempotency-Key', randomUUID())
          .send(body)
          .expect(200)
      ).body.data;
    const outA1 = await postOutbound({
      customerCode: 'DEMO-CUST-1',
      ownerCode: ownerA,
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P2B-A1车',
      customFields: {
        urgent: true,
        header_note: '加急装车说明 100%_A!B 中文 UrgentMixCase',
        h_pending: '待回填报值',
        h_failed: '失败字段值',
        h_muted: '不可搜表头值',
      },
      lines: [
        {
          productCode: '002',
          plannedPackages: 2,
          plannedWeightGrams: 600000,
          measureMode: 'package_tonne',
          batchId: batchA.id,
          grade: 'A级',
          contractNo: 'P2B-C1',
          customFields: {
            line_note: '优先装车行注',
            line_num: 12.5,
            line_date: '2026-12-25',
            line_flag: false,
            line_select: '甲等',
            line_muted: '不可搜行值',
          },
        },
      ],
    });
    const outA2 = await postOutbound({
      customerCode: 'DEMO-CUST-1',
      ownerCode: ownerA,
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P2B-A2车',
      customFields: { header_note: '第二个加急装车说明' },
      lines: [{ productCode: '002', plannedPackages: 1, plannedWeightGrams: 300000, measureMode: 'package_tonne' }],
    });
    const outB1 = await postOutbound({
      customerCode: 'DEMO-CUST-2',
      ownerCode: ownerB,
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P2B-B1车',
      customFields: { header_note: 'B普通表头' },
      lines: [
        {
          productCode: '003',
          plannedPackages: 1,
          plannedWeightGrams: 250000,
          measureMode: 'package_tonne',
          batchId: batchB.id,
          grade: 'B级',
        },
      ],
    });
    const outUuid = await postOutbound({
      customerCode: 'DEMO-CUST-1',
      ownerCode: ownerA,
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P2B-U车',
      customFields: { header_note: 'UUID表头命中词' },
      lines: [{ productCode: productUuid, plannedPackages: 1, plannedWeightGrams: 300000, measureMode: 'package_tonne' }],
    });
    const inboundRes = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        supplierCode: ownerA,
        warehouseCode: 'DEMO-WH',
        customFields: { i_urgent: true, i_note: '入库表头说明', i_pending: '入库待回填值', i_muted: '入库不可搜值' },
        lines: [
          {
            productCode: '002',
            packages: 2,
            weightGrams: 600000,
            measureMode: 'package_tonne',
            batchId: batchA.id,
            grade: 'A级',
            customFields: {
              in_line_note: '入库行说明',
              in_line_num: 25,
              in_line_date: '2026-12-26',
              in_line_flag: true,
              in_muted: '入库不可搜行值',
            },
          },
        ],
      })
      .expect(200);
    const inboundDocId = String(inboundRes.body.data.id);
    assert.equal(outA1.id !== outA2.id && outA2.id !== outUuid.id, true);

    // ---------- helpers ----------
    const docsOut = async (query: Record<string, string | number>) =>
      miniappDocsOutboundListSchema.parse(
        (await bearer(c.api.get('/api/v1/miniapp/docs/outbound').query(query), miniapp.token!).expect(200)).body.data,
      );
    const docsIn = async (query: Record<string, string | number>) =>
      miniappDocsInboundListSchema.parse(
        (await bearer(c.api.get('/api/v1/miniapp/docs/inbound').query(query), miniapp.token!).expect(200)).body.data,
      );
    const stock = async (query: Record<string, string | number>) =>
      miniappStockSchema.parse(
        (
          await bearer(
            c.api.get('/api/v1/miniapp/stock').query({ pageSize: 100, ...query }),
            miniapp.token!,
          ).expect(200)
        ).body.data,
      );
    const snapshot = async (query: Record<string, string | number>) =>
      miniappStockSnapshotSchema.parse(
        (await bearer(c.api.get('/api/v1/miniapp/stock/snapshot').query(query), miniapp.token!).expect(200)).body.data,
      );
    const miniList = async (query: Record<string, string | number>) =>
      miniappOutboundListSchema.parse(
        (await bearer(c.api.get('/api/v1/outbound').query(query), miniapp.token!).expect(200)).body.data,
      );
    const noticeKeys = (notice: { unindexedFields: { objectType: string; label: string; state: string }[] } | undefined) =>
      notice?.unindexedFields.map((field) => `${field.objectType}:${field.label}:${field.state}`) ?? [];
    const lineMatched = (list: ReturnType<typeof miniappDocsOutboundListSchema.parse>, id: string) =>
      list.items.find((item) => item.id === id)?.matchedLines ?? [];
    const headerMatched = (list: ReturnType<typeof miniappDocsOutboundListSchema.parse>, id: string) =>
      list.items.find((item) => item.id === id)?.matchedHeaderFields ?? [];
    const measureSelects = async <T>(run: () => Promise<T>) => {
      let count = 0;
      const original = c.db.withConnection.bind(c.db);
      c.db.withConnection = async (work) =>
        original(async (db) => {
          const all = db.all.bind(db);
          db.all = async (sql, values) => {
            if (/^\s*SELECT\b/i.test(sql)) count += 1;
            return all(sql, values);
          };
          return work(db);
        });
      try {
        return { result: await run(), count };
      } finally {
        c.db.withConnection = original;
      }
    };

    // ================= docs outbound =================
    const outBase = await docsOut({ owner: ownerA, pageSize: 50 });
    assert.equal('searchNotice' in outBase, false);
    const outBaselineFacets = outBase.facets;

    const phrase = await docsOut({ owner: ownerA, keyword: '加急装车说明', pageSize: 50 });
    assert.equal(phrase.total, 2);
    assert.deepEqual(noticeKeys(phrase.searchNotice), [
      'outbound_header:待回填报:pending',
      'outbound_header:排队回填:queued',
      'outbound_header:回填中:running',
      'outbound_header:失败字段:failed',
      'product:待回填产品字段:pending',
    ]);
    assert.ok(phrase.searchNotice?.unindexedFields.every((field) => !('fieldKey' in field) && !('id' in field)));
    assert.deepEqual(headerMatched(phrase, outA1.id), [
      { objectType: 'outbound_header', fieldKey: 'header_note', label: '发运备注', valueText: '加急装车说明 100%_A!B 中文 UrgentMixCase' },
    ]);
    assert.deepEqual(headerMatched(phrase, outA2.id), [
      { objectType: 'outbound_header', fieldKey: 'header_note', label: '发运备注', valueText: '第二个加急装车说明' },
    ]);
    assert.deepEqual(lineMatched(phrase, outA1.id), []);
    assert.deepEqual(phrase.facets, outBaselineFacets, 'docs facets 保持全局不随 keyword 过滤');
    assert.ok(!JSON.stringify(phrase).includes('内部机密'));
    assert.ok(!JSON.stringify(phrase).includes('货主禁用字段'));

    const page1 = await docsOut({ owner: ownerA, keyword: '加急装车说明', page: 1, pageSize: 1 });
    const page2 = await docsOut({ owner: ownerA, keyword: '加急装车说明', page: 2, pageSize: 1 });
    assert.equal(page1.total, 2);
    assert.equal(page1.items.length, 1);
    assert.equal(page2.items.length, 1);
    assert.notEqual(page1.items[0]!.id, page2.items[0]!.id);

    // 转义/大小写：字面 % _ !；% 不作通配；ASCII 大小写不敏感。
    const special = await docsOut({ owner: ownerA, keyword: '100%_A!B' });
    assert.equal(special.total, 1);
    assert.equal(special.items[0]!.id, outA1.id);
    assert.equal(headerMatched(special, outA1.id)[0]!.valueText, '加急装车说明 100%_A!B 中文 UrgentMixCase');
    assert.equal((await docsOut({ owner: ownerA, keyword: '100%A' })).total, 0);
    const caseInsensitive = await docsOut({ owner: ownerA, keyword: 'urgentmixcase' });
    assert.equal(caseInsensitive.total, 1);
    assert.equal(caseInsensitive.items[0]!.id, outA1.id);

    // 行自身字段（text/number/date/boolean/select）+ 命中 label + canonical valueText。
    const lineNote = await docsOut({ owner: ownerA, keyword: '优先装车行注' });
    assert.equal(lineNote.items.find((item) => item.id === outA1.id)!.matchedHeaderFields.length, 0);
    assert.deepEqual(lineMatched(lineNote, outA1.id)[0]!.matchedFields, [
      { objectType: 'outbound_line', fieldKey: 'line_note', label: '行备注', valueText: '优先装车行注' },
    ]);
    const lineNum = await docsOut({ owner: ownerA, keyword: '12.5' });
    assert.deepEqual(lineMatched(lineNum, outA1.id)[0]!.matchedFields, [
      { objectType: 'outbound_line', fieldKey: 'line_num', label: '行数量', valueText: '12.50 kg' },
    ]);
    const lineDate = await docsOut({ owner: ownerA, keyword: '2026-12-25' });
    assert.deepEqual(lineMatched(lineDate, outA1.id)[0]!.matchedFields, [
      { objectType: 'outbound_line', fieldKey: 'line_date', label: '行日期', valueText: '2026-12-25' },
    ]);
    const lineBool = await docsOut({ owner: ownerA, keyword: 'false' });
    assert.deepEqual(lineMatched(lineBool, outA1.id)[0]!.matchedFields, [
      { objectType: 'outbound_line', fieldKey: 'line_flag', label: '行标记', valueText: '否' },
    ]);
    assert.equal((await docsOut({ owner: ownerA, keyword: '否' })).items.some((item) => item.id === outA1.id), true);
    const lineSelect = await docsOut({ owner: ownerA, keyword: '甲等' });
    assert.deepEqual(lineMatched(lineSelect, outA1.id)[0]!.matchedFields, [
      { objectType: 'outbound_line', fieldKey: 'line_select', label: '行选项', valueText: '甲等' },
    ]);
    const headerBool = await docsOut({ owner: ownerA, keyword: 'true' });
    assert.deepEqual(headerMatched(headerBool, outA1.id), [
      { objectType: 'outbound_header', fieldKey: 'urgent', label: '是否加急', valueText: '是' },
    ]);

    // 关联 product/batch/owner（owner 只进表头命中，不进 matchedLines）。
    const productColor = await docsOut({ owner: ownerA, keyword: '本白' });
    assert.deepEqual(lineMatched(productColor, outA1.id)[0]!.matchedFields, [
      { objectType: 'product', fieldKey: 'color', label: '色号', valueText: '本白' },
    ]);
    assert.equal(productColor.items.some((item) => item.id === outUuid.id), false, '无 product 值的 UUID 商品行不因本白命中');
    const batchHit = await docsOut({ owner: ownerA, keyword: 'A级附注' });
    assert.deepEqual(lineMatched(batchHit, outA1.id)[0]!.matchedFields, [
      { objectType: 'batch', fieldKey: 'grade_note', label: '批次附注', valueText: 'A级附注' },
    ]);
    assert.equal(lineMatched(batchHit, outA2.id).length, 0);
    const ownerHit = await docsOut({ owner: ownerA, keyword: '合成货主别称' });
    assert.ok(ownerHit.items.some((item) => item.id === outA1.id));
    assert.ok(ownerHit.items.some((item) => item.id === outA2.id));
    assert.deepEqual(headerMatched(ownerHit, outA1.id), [
      { objectType: 'owner', fieldKey: 'trade_name', label: '货主别称', valueText: '合成货主别称' },
    ]);
    assert.deepEqual(lineMatched(ownerHit, outA1.id), []);

    // owner 能力：A 的 weight searchable=false → 3.50 不命中；B 的 weight 可搜、color 不可搜。
    assert.equal((await docsOut({ owner: ownerA, keyword: '3.50' })).total, 0);
    const bWeight = await docsOut({ owner: ownerB, keyword: '7.00' });
    assert.equal(bWeight.items.find((item) => item.id === outB1.id)!.matchedHeaderFields.length, 0);
    assert.deepEqual(lineMatched(bWeight, outB1.id)[0]!.matchedFields, [
      { objectType: 'product', fieldKey: 'weight', label: '克重', valueText: '7.00 kg' },
    ]);
    assert.equal((await docsOut({ owner: ownerB, keyword: '湖蓝' })).total, 0);

    // 未回填/失败/不可搜/隐藏不命中；但可见可搜未回填通过 searchNotice 提示且不泄露隐藏 label。
    for (const hiddenKeyword of ['待回填产品ALPHA', '待回填报值', '失败字段值', '不可搜表头值', '不可搜行值', '绝密暗号A', '货主关闭ALPHA'])
      assert.equal((await docsOut({ owner: ownerA, keyword: hiddenKeyword })).total, 0, `${hiddenKeyword} not matched`);
    // external_code 仅 stock：docs 不搜索。
    assert.equal((await docsOut({ owner: ownerA, keyword: 'EXT-A-002' })).total, 0);

    // 旧固定字段 + 真实商品编码 002 仍命中；命中行 matchedFields 为 []（固定字段不写入）。
    const fixedCode = await docsOut({ owner: ownerA, keyword: '002' });
    assert.ok(fixedCode.items.some((item) => item.id === outA1.id));
    assert.deepEqual(lineMatched(fixedCode, outA1.id)[0]!.matchedFields, []);

    // UUID：旧 keyword 编码分支排除；表头字段命中 UUID 单时 matchedLines=[]（UUID 行不因表头命中入库）。
    const uuidStr = productUuid;
    assert.equal((await docsOut({ owner: ownerA, keyword: uuidStr })).items.some((item) => item.id === outUuid.id), false);
    const uuidHeader = await docsOut({ owner: ownerA, keyword: 'UUID表头命中词' });
    assert.equal(uuidHeader.items[0]!.id, outUuid.id);
    assert.deepEqual(uuidHeader.items[0]!.matchedHeaderFields, [
      { objectType: 'outbound_header', fieldKey: 'header_note', label: '发运备注', valueText: 'UUID表头命中词' },
    ]);
    assert.deepEqual(uuidHeader.items[0]!.matchedLines, []);

    // ================= docs inbound =================
    const inBase = await docsIn({ owner: ownerA, pageSize: 50 });
    assert.equal('searchNotice' in inBase, false);
    const inFacetsBaseline = inBase.facets;
    const inHeader = await docsIn({ owner: ownerA, keyword: '入库表头说明' });
    const inItem = inHeader.items.find((item) => item.id === inboundDocId)!;
    assert.ok(inItem);
    assert.deepEqual(inItem.matchedHeaderFields, [
      { objectType: 'inbound_header', fieldKey: 'i_note', label: '入库备注', valueText: '入库表头说明' },
    ]);
    assert.deepEqual(inItem.matchedLines, []);
    assert.deepEqual(noticeKeys(inHeader.searchNotice), [
      'inbound_header:入库待回填:pending',
      'product:待回填产品字段:pending',
    ]);
    assert.deepEqual(inHeader.facets, inFacetsBaseline);
    for (const [keyword, expected] of [
      ['入库行说明', [{ objectType: 'inbound_line', fieldKey: 'in_line_note', label: '入库行备注', valueText: '入库行说明' }]],
      ['25', [{ objectType: 'inbound_line', fieldKey: 'in_line_num', label: '入库行数量', valueText: '25.00 kg' }]],
      ['2026-12-26', [{ objectType: 'inbound_line', fieldKey: 'in_line_date', label: '入库行日期', valueText: '2026-12-26' }]],
      ['本白', [{ objectType: 'product', fieldKey: 'color', label: '色号', valueText: '本白' }]],
      ['A级附注', [{ objectType: 'batch', fieldKey: 'grade_note', label: '批次附注', valueText: 'A级附注' }]],
    ] as const) {
      const hit = await docsIn({ owner: ownerA, keyword });
      const row = hit.items.find((item) => item.id === inboundDocId);
      assert.ok(row, `inbound keyword ${keyword} hit`);
      assert.deepEqual(row.matchedLines[0]!.matchedFields, expected);
    }
    const inBool = await docsIn({ owner: ownerA, keyword: 'true' });
    const inBoolItem = inBool.items.find((item) => item.id === inboundDocId)!;
    assert.deepEqual(inBoolItem.matchedHeaderFields, [
      { objectType: 'inbound_header', fieldKey: 'i_urgent', label: '入库加急', valueText: '是' },
    ]);
    assert.deepEqual(inBoolItem.matchedLines[0]!.matchedFields, [
      { objectType: 'inbound_line', fieldKey: 'in_line_flag', label: '入库行标记', valueText: '是' },
    ]);
    const inOwner = await docsIn({ owner: ownerA, keyword: '合成货主别称' });
    assert.deepEqual(inOwner.items.find((item) => item.id === inboundDocId)!.matchedHeaderFields, [
      { objectType: 'owner', fieldKey: 'trade_name', label: '货主别称', valueText: '合成货主别称' },
    ]);
    for (const hiddenKeyword of ['待回填产品ALPHA', '入库待回填值', '入库不可搜值', '入库不可搜行值', '绝密暗号A'])
      assert.equal((await docsIn({ owner: ownerA, keyword: hiddenKeyword })).total, 0, `${hiddenKeyword} inbound not matched`);
    assert.equal((await docsIn({ owner: ownerA, keyword: 'EXT-A-002' })).total, 0);

    // ================= stock =================
    const stockNoKeyword = await stock({ owner: ownerA });
    assert.equal('searchNotice' in stockNoKeyword, false);
    const stockA = await stock({ owner: ownerA, keyword: '本白' });
    const aggA = stockA.aggregate.items.find((row) => row.productCode === '002')!;
    assert.ok(aggA);
    assert.equal(stockA.aggregate.total, 1);
    assert.deepEqual(aggA.matchedFields, [{ objectType: 'product', fieldKey: 'color', label: '色号', valueText: '本白' }]);
    assert.deepEqual(aggA.customFields, {}, '非搜索态 display.viewFields 不因命中自动加入行显示值');
    assert.deepEqual(noticeKeys(stockA.searchNotice), ['product:待回填产品字段:pending']);
    assert.equal(stockA.buckets.total, 0);
    assert.ok(!JSON.stringify(stockA).includes('内部机密'));
    assert.ok(!JSON.stringify(stockA).includes('货主禁用字段'));

    assert.equal((await stock({ owner: ownerA, keyword: '3.50' })).aggregate.total, 0, 'A weight searchable=false');
    assert.equal((await stock({ owner: ownerB, keyword: '湖蓝' })).aggregate.total, 0, 'B color searchable=false');
    assert.equal((await stock({ owner: ownerB, keyword: '湖蓝' })).buckets.total, 0);
    const stockB = await stock({ owner: ownerB, keyword: '7.00' });
    const aggB = stockB.aggregate.items.find((row) => row.productCode === '003')!;
    const bucketB = stockB.buckets.items.find((row) => row.batchNo === 'P2B-B1')!;
    assert.ok(aggB && bucketB);
    assert.equal(stockB.aggregate.total, 1);
    assert.equal(stockB.buckets.total, 1);
    assert.deepEqual(aggB.matchedFields, [{ objectType: 'product', fieldKey: 'weight', label: '克重', valueText: '7.00 kg' }]);
    assert.deepEqual(bucketB.matchedFields, [{ objectType: 'product', fieldKey: 'weight', label: '克重', valueText: '7.00 kg' }]);
    assert.deepEqual(noticeKeys(stockB.searchNotice), ['product:待回填产品字段:pending']);
    assert.equal(stockB.searchNotice?.unindexedFields.some((field) => field.label === '色号'), false);

    // external_code 仅 stock 按 owner 能力；UUID 商品的 external_code 不被 UUID 规则排除；固定字段命中不进 matchedFields。
    const stockAExt = await stock({ owner: ownerA, keyword: 'EXT-A-002' });
    assert.equal(stockAExt.aggregate.total, 1);
    assert.equal(stockAExt.aggregate.items[0]!.productCode, '002');
    assert.deepEqual(stockAExt.aggregate.items[0]!.matchedFields, []);
    assert.equal((await stock({ owner: ownerB, keyword: 'EXT-B-003' })).aggregate.total, 0, 'B externalCode searchable=false');
    const stockUuidExt = await stock({ owner: ownerA, keyword: 'EXT-UUID-1' });
    assert.equal(stockUuidExt.aggregate.total, 1);
    assert.equal(stockUuidExt.aggregate.items[0]!.productCode, uuidStr);
    assert.deepEqual(stockUuidExt.aggregate.items[0]!.matchedFields, []);

    // UUID 用户搜索入口排除：keyword / product 参数；真实码 002、003 仍命中。
    const uuidKeyword = await stock({ keyword: uuidStr, owner: ownerA });
    assert.equal(uuidKeyword.aggregate.total, 0);
    assert.equal(uuidKeyword.buckets.total, 0);
    assert.equal((await stock({ keyword: uuidStr })).aggregate.total, 0);
    const uuidProductParam = await stock({ product: uuidStr });
    assert.equal(uuidProductParam.aggregate.total, 0);
    assert.equal(uuidProductParam.buckets.total, 0);
    assert.equal((await stock({ product: '002', owner: ownerA })).aggregate.total, 1);
    assert.equal((await snapshot({ productCode: '002' })).aggregate.total, 1);
    assert.equal((await stock({ keyword: '002', owner: ownerA })).aggregate.total, 1);

    // F-01：productCode 是库存内部定位参数，内部 UUID 编码也必须可精确定位聚合/桶层；
    // 仍叠加 owner/warehouse/keyword 条件（不匹配条件不命中）。
    const uuidSnap = await snapshot({ productCode: uuidStr });
    assert.equal(uuidSnap.aggregate.total, 1);
    assert.equal(uuidSnap.buckets.total, 1);
    assert.equal(uuidSnap.aggregate.items[0]!.productCode, uuidStr);
    assert.ok(uuidSnap.buckets.items.some((row) => row.productCode === uuidStr && row.batchNo === 'P2B-U1'));
    assert.equal((await snapshot({ productCode: uuidStr, owner: ownerB })).aggregate.total, 0);
    assert.equal((await snapshot({ productCode: uuidStr, ownerCode: ownerB })).buckets.total, 0);
    assert.equal((await snapshot({ productCode: uuidStr, warehouseCode: 'DEMO-NO-SUCH' })).aggregate.total, 0);
    assert.equal((await snapshot({ productCode: uuidStr, keyword: 'P2BZ-NO-MATCH' })).buckets.total, 0);

    // 库存列表分组保留 raw UUID（页面内部定位）→ 用 group 的 productCode 发明细窄查询可定位。
    const uuidList = await stock({ owner: ownerA, pageSize: 100 });
    const uuidAggGroup = uuidList.aggregate.items.find((row) => row.productCode === uuidStr);
    const uuidBucketGroup = uuidList.buckets.items.find((row) => row.productCode === uuidStr);
    assert.ok(uuidAggGroup, 'UUID 商品聚合分组保留 raw UUID productCode 供内部定位');
    assert.ok(uuidBucketGroup, 'UUID 商品桶分组保留 raw UUID productCode 供内部定位');
    assert.equal(uuidBucketGroup!.batchNo, 'P2B-U1');
    const uuidAggDetail = await snapshot({
      ownerCode: uuidAggGroup!.ownerCode,
      warehouseCode: uuidAggGroup!.warehouseCode,
      productCode: uuidAggGroup!.productCode,
    });
    assert.equal(uuidAggDetail.aggregate.total, 1);
    assert.ok(uuidAggDetail.aggregate.items.some((row) => row.key === uuidAggGroup!.key));
    assert.equal(uuidAggDetail.buckets.total, 1);
    assert.ok(uuidAggDetail.buckets.items.some((row) => row.key === uuidBucketGroup!.key));
    const uuidBucketLabel = await snapshot({
      ownerCode: uuidBucketGroup!.ownerCode,
      warehouseCode: uuidBucketGroup!.warehouseCode,
      productCode: uuidBucketGroup!.productCode,
      label: 'P2B-U1',
      pieceWeightGrams: '300000',
    });
    assert.equal(uuidBucketLabel.aggregate.total, 1);
    assert.equal(uuidBucketLabel.buckets.total, 1);
    assert.equal(uuidBucketLabel.labelMatch?.items.length, 1);
    assert.equal(uuidBucketLabel.labelMatch?.items[0]!.key, uuidBucketGroup!.key);

    // 未回填/隐藏/不可搜不命中；external_code 仅 stock。
    for (const hiddenKeyword of ['待回填产品ALPHA', '绝密暗号A', '货主关闭ALPHA'])
      assert.equal((await stock({ owner: ownerA, keyword: hiddenKeyword })).aggregate.total, 0);
    assert.equal((await stock({ owner: ownerB, keyword: '绝密暗号B' })).aggregate.total, 0);
    assert.equal((await stock({ owner: ownerA, keyword: 'EXT-UUID-2' })).aggregate.total, 0);

    // legacy 与 snapshot 同 matcher/同 total/summary/keys；labelMatch 同样带 matchedFields；snapshotVersion 排除 notice。
    const stockB2 = await stock({ owner: ownerB, keyword: '7.00' });
    const snapB = await snapshot({ owner: ownerB, keyword: '7.00' });
    assert.equal(snapB.complete, true);
    assert.equal(snapB.aggregate.total, stockB2.aggregate.total);
    assert.deepEqual(snapB.aggregate.summary, stockB2.aggregate.summary);
    assert.deepEqual(
      snapB.aggregate.items.map((row) => row.key).sort(),
      stockB2.aggregate.items.map((row) => row.key).sort(),
    );
    assert.equal(snapB.buckets.total, stockB2.buckets.total);
    assert.deepEqual(snapB.buckets.summary, stockB2.buckets.summary);
    assert.deepEqual(
      snapB.buckets.items.map((row) => row.key).sort(),
      stockB2.buckets.items.map((row) => row.key).sort(),
    );
    assert.deepEqual(snapB.aggregate.items[0]!.matchedFields, aggB.matchedFields);
    assert.deepEqual(snapB.buckets.items[0]!.matchedFields, bucketB.matchedFields);
    assert.deepEqual(noticeKeys(snapB.searchNotice), ['product:待回填产品字段:pending']);
    const snapLabel = await snapshot({
      owner: ownerB,
      keyword: '7.00',
      label: 'B级',
      pieceWeightGrams: '250000',
    });
    assert.ok(snapLabel.labelMatch);
    assert.equal(snapLabel.labelMatch.items.length, 1);
    assert.equal(snapLabel.labelMatch.items[0]!.batchNo, 'P2B-B1');
    assert.deepEqual(snapLabel.labelMatch.items[0]!.matchedFields, [
      { objectType: 'product', fieldKey: 'weight', label: '克重', valueText: '7.00 kg' },
    ]);
    assert.match(snapB.snapshotVersion, /^sha256:[0-9a-f]{64}$/);
    assert.equal(
      snapB.snapshotVersion,
      miniappStockSnapshotVersion({
        complete: snapB.complete,
        limits: snapB.limits,
        aggregate: snapB.aggregate,
        buckets: snapB.buckets,
        labelMatch: snapB.labelMatch,
      }),
      'snapshotVersion 覆盖含 matchedFields 的 layers，且不含根 searchNotice',
    );
    const snapNoKeyword = await snapshot({ owner: ownerB, productCode: '003' });
    assert.notEqual(snapB.snapshotVersion, snapNoKeyword.snapshotVersion);
    const snapBSameWithoutNotice = await snapshot({ owner: ownerB, keyword: '7.00' });
    delete (snapBSameWithoutNotice as Record<string, unknown>).searchNotice;
    assert.equal(snapB.snapshotVersion, snapBSameWithoutNotice.snapshotVersion, 'searchNotice 不参与 snapshotVersion');
    assert.equal(snapNoKeyword.complete, true);
    assert.equal('searchNotice' in snapNoKeyword, false);

    // ================= outbound miniapp 分支 =================
    const outListBase = await miniList({});
    assert.equal('searchNotice' in outListBase, false);
    const outSearch = await miniList({ search: '加急装车说明', withFacets: '1', pageSize: 50 });
    assert.equal(outSearch.total, 2);
    assert.equal(outSearch.counts?.all, 2);
    assert.deepEqual(
      outSearch.items.map((item) => item.id).sort(),
      [outA1.id, outA2.id].sort(),
    );
    assert.deepEqual(outSearch.items.find((item) => item.id === outA1.id)!.matchedHeaderFields, [
      { objectType: 'outbound_header', fieldKey: 'header_note', label: '发运备注', valueText: '加急装车说明 100%_A!B 中文 UrgentMixCase' },
    ]);
    assert.deepEqual(noticeKeys(outSearch.searchNotice), [
      'outbound_header:待回填报:pending',
      'outbound_header:排队回填:queued',
      'outbound_header:回填中:running',
      'outbound_header:失败字段:failed',
    ]);
    const outPage1 = await miniList({ search: '加急装车说明', page: 1, pageSize: 1 });
    const outPage2 = await miniList({ search: '加急装车说明', page: 2, pageSize: 1 });
    assert.equal(outPage1.total, 2);
    assert.equal(outPage1.items.length, 1);
    assert.equal(outPage2.items.length, 1);
    assert.notEqual(outPage1.items[0]!.id, outPage2.items[0]!.id);

    // 只搜 outbound_header：行/商品/batch/owner 字段命中不返回订单；旧 keyword 单号前缀保留；固定字段命中 matchedHeaderFields=[]。
    for (const notHeader of ['本白', '12.50 kg', 'A级附注', '合成货主别称', '3.50', '湖蓝', 'EXT-A-002'])
      assert.equal((await miniList({ search: notHeader })).total, 0, `outbound search must not search ${notHeader}`);
    assert.equal((await miniList({ search: '待回填报值' })).total, 0);
    assert.equal((await miniList({ search: '失败字段值' })).total, 0);
    assert.equal((await miniList({ search: '不可搜表头值' })).total, 0);
    const fixedSearch = await miniList({ search: 'P2B-A1车', withFacets: '1' });
    assert.equal(fixedSearch.total, 1);
    assert.equal(fixedSearch.items[0]!.id, outA1.id);
    assert.deepEqual(fixedSearch.items[0]!.matchedHeaderFields, []);
    assert.ok('searchNotice' in fixedSearch, 'search 非空时未回填字段仍提示');
    const keywordPrefix = await miniList({ keyword: outA1.orderNo });
    assert.equal(keywordPrefix.items.some((item) => item.id === outA1.id), true);
    assert.equal('searchNotice' in keywordPrefix, false, '旧 keyword 前缀不触发表头自定义字段搜索/notice');
    assert.deepEqual(keywordPrefix.items.find((item) => item.id === outA1.id)!.matchedHeaderFields, []);

    // Web / PDA 旧搜索语义与响应逐字不变：不因 header/line/商品字段命中，无新字段/searchNotice。
    for (const token of ['web', 'pda'] as const) {
      const request =
        token === 'web'
          ? await web.get('/api/v1/outbound').query({ search: '加急装车说明', withFacets: '1' }).expect(200)
          : await bearer(
              c.api.get('/api/v1/outbound').query({ search: '加急装车说明', withFacets: '1' }),
              pda.token!,
            ).expect(200);
      const raw = request.body.data as Record<string, unknown>;
      assert.equal(raw.total, 0, `${token} must not match header custom field`);
      assert.equal('searchNotice' in raw, false);
      const parsed = listSchema.parse(raw);
      assert.equal(parsed.total, 0);
    }
    // Web 固定字段 search 仍命中且无新字段；PDA exposePlans 投影仍无新字段。
    const webFixed = (await web.get('/api/v1/outbound').query({ search: 'P2B-A1车' }).expect(200)).body.data;
    const webFixedRawItem = webFixed.items.find((item: { id: string }) => item.id === outA1.id) as Record<string, unknown>;
    assert.ok(webFixedRawItem);
    assert.equal('customFieldsByObject' in webFixedRawItem, false);
    assert.equal('matchedHeaderFields' in webFixedRawItem, false);
    assert.equal('searchNotice' in webFixed, false);
    const pdaFixed = (
      await bearer(c.api.get('/api/v1/outbound').query({ search: 'P2B-A1车' }), pda.token!).expect(200)
    ).body.data as Record<string, unknown>;
    assert.equal('searchNotice' in pdaFixed, false);
    const pdaFixedItem = (pdaFixed.items as Record<string, unknown>[]).find((item) => item.id === outA1.id)!;
    assert.equal('customFieldsByObject' in pdaFixedItem, false);
    assert.equal('matchedHeaderFields' in pdaFixedItem, false);

    // 查询数结构断言：批量读索引/字段关联，不随页内行数线性增长（完整性能/EXPLAIN 门 B 另测）。
    const docsManyRows = await measureSelects(() => docsOut({ owner: ownerA, keyword: '加急装车说明', pageSize: 50 }));
    const docsOneRow = await measureSelects(() => docsOut({ owner: ownerA, keyword: '加急装车说明', pageSize: 1 }));
    assert.ok(
      docsManyRows.count - docsOneRow.count <= 2,
      'docs SELECT 差异仅来自 distinct 关联对象（如批次）查询，不随页内命中行数线性增长',
    );
    assert.ok(docsManyRows.count <= 35, `docs SELECT count ${docsManyRows.count} within budget`);
    const outboundSearchCount = await measureSelects(() => miniList({ search: '加急装车说明', pageSize: 50 }));
    assert.ok(outboundSearchCount.count <= 25, `outbound SELECT count ${outboundSearchCount.count} within budget`);
    const stockManyRows = await measureSelects(() => stock({ owner: ownerB, keyword: '7.00', pageSize: 100 }));
    const stockOneRow = await measureSelects(() => stock({ owner: ownerB, keyword: '7.00', pageSize: 1 }));
    assert.ok(
      Math.abs(stockManyRows.count - stockOneRow.count) <= 2,
      'stock SELECT 次数保持固定上界（批量投影/索引；差异仅来自 distinct 关联/缓存）',
    );
    assert.ok(stockManyRows.count <= 40, `stock SELECT count ${stockManyRows.count} within budget`);
  } finally {
    await c.dispose();
  }
});

test('Phase 2b 索引命中行批量加载：100 个对象一次 SQL（无逐行 N+1）', async () => {
  let calls = 0;
  const fakeDb = {
    all: async (sql: string, values: unknown[]) => {
      calls += 1;
      assert.match(sql, /object_id IN \(/);
      assert.equal(values[0], 'product');
      assert.equal(values.length, 101);
      return [];
    },
  } as unknown as TestDb;
  const runtime: MiniappSearchRuntime = {
    indexReady: true,
    jobStates: new Map(),
    succeededKeys: {
      inbound_header: new Set(),
      inbound_line: new Set(),
      outbound_header: new Set(),
      outbound_line: new Set(),
      product: new Set(['color']),
      batch: new Set(),
      owner: new Set(),
    },
  };
  const productIds = Array.from({ length: 100 }, (_, index) => `product-${index}`);
  const rows = await loadMiniappIndexRows(fakeDb, runtime, { product: productIds });
  assert.equal(calls, 1);
  assert.equal(rows.size, 0);
});

test('Phase 2b 搜索库缺 index/jobs 表：旧固定字段仍可搜、notice 全 pending、不 500、不扫 JSON 回退', async () => {
  const c = await fixture();
  try {
    const miniapp = await role(c.app, 'owner', ownerPassword, 'miniapp');
    // 仅建 product 定义 + 值，但删除 038 索引/任务表模拟旧库（只动临时测试库）。
    await insertDefinition(c.db, {
      objectType: 'product',
      fieldKey: 'color',
      label: '色号',
      dataType: 'text',
      searchable: true,
      sortOrder: 10,
    });
    const product = (await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'"))!;
    await c.db.run('UPDATE master_products SET custom_fields=? WHERE id=?', [
      JSON.stringify({ color: '本白' }),
      String(product.id),
    ]);
    await syncCustomFieldIndex(c.db, 'product', String(product.id), { color: '本白' });
    await insertJob(c.db, 'product', 'color', 'succeeded');
    // P53 能力表未就绪（owner 存在）：搜索仍按 global defaults 收紧/参与，不 500。
    await c.db.run('DROP TABLE owner_capability_heads');
    const fallback = miniappStockSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/miniapp/stock').query({ owner: 'DEMO-SUPPLIER', keyword: '本白', pageSize: 100 }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    assert.equal(fallback.aggregate.total, 1);
    assert.deepEqual(fallback.aggregate.items[0]!.matchedFields, [
      { objectType: 'product', fieldKey: 'color', label: '色号', valueText: '本白' },
    ]);
    assert.equal('searchNotice' in fallback, false);
    await c.db.run('DROP TABLE custom_field_index_jobs');
    await c.db.run('DROP TABLE custom_field_index');
    const stock = miniappStockSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/miniapp/stock').query({ owner: 'DEMO-SUPPLIER', keyword: '本白', pageSize: 100 }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    assert.equal(stock.aggregate.total, 0, '缺索引时不回退 raw JSON 宽匹配');
    assert.deepEqual(
      stock.searchNotice?.unindexedFields.map((field) => `${field.objectType}:${field.label}:${field.state}`),
      ['product:色号:pending'],
    );
    const fixed = miniappStockSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/miniapp/stock').query({ owner: 'DEMO-SUPPLIER', keyword: 'ACR-032', pageSize: 100 }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    assert.equal(fixed.aggregate.total, 1, '旧固定字段仍可搜');
    assert.ok('searchNotice' in fixed);
    const docs = miniappDocsOutboundListSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/miniapp/docs/outbound').query({ keyword: 'acr-032', pageSize: 50 }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    assert.ok(docs.total >= 1);
    assert.equal(
      docs.searchNotice?.unindexedFields.some((field) => field.objectType === 'product' && field.label === '色号'),
      true,
    );
  } finally {
    await c.dispose();
  }
});
