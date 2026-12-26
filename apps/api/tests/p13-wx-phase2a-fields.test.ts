import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Test } from 'supertest';
import {
  listSchema,
  miniappCatalogLookupSchema,
  miniappDocsInboundListSchema,
  miniappDocsOutboundListSchema,
  miniappInboundDocFieldsSchema,
  miniappOutboundBucketOptionsSchema,
  miniappOutboundDocFieldsSchema,
  miniappOutboundListSchema,
  miniappStockSchema,
  miniappStockSnapshotSchema,
  outboundBucketOptionsSchema,
} from '@wms/contracts';
import { accountOrigin as origin, loginWeb, ownerPassword, role } from './account-fixture.ts';
import { actor, fixture } from './fixture.ts';
import { createBatch } from '../src/features/batches/service.ts';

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
    searchable?: boolean;
    sortOrder?: number;
  },
) {
  await db.run(
    `INSERT INTO custom_field_defs
      (id,object_type,field_key,label,data_type,unit,decimal_places,\`required\`,searchable,exportable,
       options_json,sort_order,active,description,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,0,?,0,NULL,?,1,NULL,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [
      randomUUID(),
      input.objectType,
      input.fieldKey,
      input.label,
      input.dataType,
      input.unit ?? null,
      input.decimalPlaces ?? null,
      Number(input.searchable ?? false),
      input.sortOrder ?? 0,
    ],
  );
}

async function seedDefinitions(db: TestDb) {
  for (const input of [
    { objectType: 'product', fieldKey: 'external_code', label: '业务编码', dataType: 'text', searchable: true, sortOrder: 10 },
    { objectType: 'product', fieldKey: 'color', label: '色号', dataType: 'text', searchable: true, sortOrder: 20 },
    {
      objectType: 'product',
      fieldKey: 'weight',
      label: '克重',
      dataType: 'number',
      unit: 'kg',
      decimalPlaces: 1,
      searchable: true,
      sortOrder: 30,
    },
    { objectType: 'product', fieldKey: 'secret', label: '内部备注', dataType: 'text', sortOrder: 40 },
    { objectType: 'batch', fieldKey: 'grade_note', label: '批次附注', dataType: 'text', searchable: true, sortOrder: 10 },
    { objectType: 'owner', fieldKey: 'trade_name', label: '货主别称', dataType: 'text', searchable: true, sortOrder: 10 },
    { objectType: 'outbound_header', fieldKey: 'urgent', label: '是否加急', dataType: 'boolean', searchable: true, sortOrder: 10 },
    { objectType: 'outbound_header', fieldKey: 'remark', label: '发运备注', dataType: 'text', sortOrder: 20 },
    { objectType: 'outbound_line', fieldKey: 'line_note', label: '行备注', dataType: 'text', searchable: true, sortOrder: 10 },
    { objectType: 'outbound_line', fieldKey: 'line_flag', label: '行标记', dataType: 'boolean', sortOrder: 20 },
    { objectType: 'inbound_header', fieldKey: 'in_urgent', label: '入库加急', dataType: 'boolean', searchable: true, sortOrder: 10 },
    { objectType: 'inbound_header', fieldKey: 'in_memo', label: '入库备注', dataType: 'text', sortOrder: 20 },
    { objectType: 'inbound_line', fieldKey: 'in_note', label: '入库行注', dataType: 'text', searchable: true, sortOrder: 10 },
    { objectType: 'inbound_line', fieldKey: 'in_hidden', label: '入库内注', dataType: 'text', sortOrder: 20 },
  ] as const)
    await insertDefinition(db, input);
}

test('Phase 2a 全页字段投影：field-context/docs/outbound/bucket/catalog/stock/owner display 继承与覆盖', async () => {
  const c = await fixture();
  try {
    const web = await loginWeb(c.app, 'owner', ownerPassword);
    const miniapp = await role(c.app, 'owner', ownerPassword, 'miniapp');
    const pda = await role(c.app, 'owner', ownerPassword, 'pda');
    assert.equal(miniapp.role, 'admin');
    await seedDefinitions(c.db);

    const product = (await c.db.get("SELECT id FROM master_products WHERE code='ACR-032'"))!;
    const productId = String(product.id);
    await c.db.run('UPDATE master_products SET custom_fields=? WHERE id=?', [
      JSON.stringify({ external_code: 'EXT-1', color: '本白', weight: 2.5, secret: '内部值' }),
      productId,
    ]);
    await c.db.run('UPDATE master_owners SET custom_fields=? WHERE code=?', [
      JSON.stringify({ trade_name: '合成货主别称' }),
      'DEMO-SUPPLIER',
    ]);
    const batch = await createBatch(
      c.db,
      {
        ownerCode: 'DEMO-SUPPLIER',
        productId,
        batchNo: 'P2A-B1',
        customFields: { grade_note: 'A级附注' },
      },
      actor,
    );

    // 已确认的按件重入库：产生真实库存桶，供 bucket-options/stock bucket 行使用。
    const inboundRes = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        supplierCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        customFields: { in_urgent: true, in_memo: '入库头注' },
        lines: [
          {
            productCode: 'ACR-032',
            packages: 1,
            weightGrams: 305000,
            measureMode: 'piece_weight',
            batchId: batch.id,
            grade: '优等品',
            pieceWeightsGrams: [305000],
            customFields: { in_note: '入库行注', in_hidden: '隐藏随记' },
          },
        ],
      })
      .expect(200);
    const inboundId = String(inboundRes.body.data.id);
    await web
      .post(`/api/v1/inbound/${inboundId}/confirm`)
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({})
      .expect(200);

    const outboundRes = await web
      .post('/api/v1/outbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '苏A-P2A1',
        customFields: { urgent: true, remark: '发运头注' },
        lines: [
          {
            productCode: 'ACR-032',
            plannedPackages: 1,
            plannedWeightGrams: 305000,
            measureMode: 'piece_weight',
            batchId: batch.id,
            grade: '优等品',
            contractNo: 'P2A-CONTRACT',
            customFields: { line_note: '优先装车', line_flag: false },
          },
        ],
      })
      .expect(200);
    const outbound = outboundRes.body.data;
    const outboundId = String(outbound.id);
    const outboundNo = String(outbound.orderNo);
    const wildcardRes = await web
      .post('/api/v1/outbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '苏A-P2A2',
        lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 305000, measureMode: 'piece_weight' }],
      })
      .expect(200);
    const wildcardOutboundId = String(wildcardRes.body.data.id);

    // 全局通用显示方案：默认继承给未配置/继承的货主；externalCode 是内置键，不进入 customFields。
    const planBefore = await web.get('/api/v1/stock/display-plan').expect(200);
    await web
      .put('/api/v1/stock/display-plan')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        config: {
          viewFields: ['cf:weight', 'externalCode'],
          shareFields: [],
          groupMode: 'none',
          stockBasis: 'onHand',
          imageSplit: 'product',
        },
        baseRevision: Number(planBefore.body.data.revision),
      })
      .expect(200);

    // --- R1 已有定义端点与字段上下文渠道边界 ---
    const fieldUrl = `/api/v1/miniapp/docs/outbound/${outboundId}/fields`;
    await c.api.get(fieldUrl).expect(401);
    await web.get(fieldUrl).expect(403);
    await bearer(c.api.get(fieldUrl), pda.token!).expect(403);
    await bearer(c.api.get(`${fieldUrl}?extra=1`), miniapp.token!).expect(422);
    const missingFields = await bearer(
      c.api.get('/api/v1/miniapp/docs/outbound/NOPE/fields'),
      miniapp.token!,
    ).expect(404);
    assert.equal(missingFields.body.code, 'NOT_FOUND');

    // --- 出库 field-context：头/行自身 + product/batch/owner + 顺序 + 本地搜索 keys ---
    const outFieldsRes = await bearer(c.api.get(fieldUrl), miniapp.token!).expect(200);
    const outFields = miniappOutboundDocFieldsSchema.parse(outFieldsRes.body.data);
    assert.equal(outFields.documentType, 'outbound');
    assert.equal(outFields.documentId, outboundId);
    assert.deepEqual(outFields.header.customFields, { urgent: true, remark: '发运头注' });
    assert.deepEqual(outFields.header.customFieldsByObject, { owner: { trade_name: '合成货主别称' } });
    assert.equal(outFields.lines.length, 1);
    assert.deepEqual(outFields.lines[0]!.customFields, { line_note: '优先装车', line_flag: false });
    assert.deepEqual(outFields.lines[0]!.customFieldsByObject, {
      product: { external_code: 'EXT-1', color: '本白', weight: 2.5, secret: '内部值' },
      batch: { grade_note: 'A级附注' },
    });
    assert.deepEqual(outFields.lines[0]!.customFieldOrderByObject, {
      product: ['external_code', 'color', 'weight', 'secret'],
    });
    assert.deepEqual(outFields.lines[0]!.customFieldSearchKeysByObject, {
      outbound_line: ['line_note'],
      product: ['external_code', 'color', 'weight'],
      batch: ['grade_note'],
    });

    // --- 无批次：只省略 batch，product/order/searchKeys.product 保留 ---
    const noBatchRes = await bearer(
      c.api.get('/api/v1/miniapp/docs/outbound/DEMO-001/fields'),
      miniapp.token!,
    ).expect(200);
    const noBatch = miniappOutboundDocFieldsSchema.parse(noBatchRes.body.data);
    assert.deepEqual(noBatch.header.customFields, {});
    assert.deepEqual(noBatch.header.customFieldsByObject, { owner: { trade_name: '合成货主别称' } });
    assert.equal(noBatch.lines.length, 1);
    assert.equal('batch' in noBatch.lines[0]!.customFieldsByObject, false);
    assert.deepEqual(noBatch.lines[0]!.customFieldsByObject.product, {
      external_code: 'EXT-1',
      color: '本白',
      weight: 2.5,
      secret: '内部值',
    });
    assert.deepEqual(noBatch.lines[0]!.customFieldOrderByObject.product, [
      'external_code',
      'color',
      'weight',
      'secret',
    ]);
    assert.deepEqual(noBatch.lines[0]!.customFieldSearchKeysByObject, {
      outbound_line: [],
      product: ['external_code', 'color', 'weight'],
      batch: [],
    });

    // --- 入库 field-context ---
    const inFieldsRes = await bearer(
      c.api.get(`/api/v1/miniapp/docs/inbound/${inboundId}/fields`),
      miniapp.token!,
    ).expect(200);
    const inFields = miniappInboundDocFieldsSchema.parse(inFieldsRes.body.data);
    assert.equal(inFields.documentType, 'inbound');
    assert.equal(inFields.documentId, inboundId);
    assert.deepEqual(inFields.header.customFields, { in_urgent: true, in_memo: '入库头注' });
    assert.deepEqual(inFields.header.customFieldsByObject, { owner: { trade_name: '合成货主别称' } });
    assert.equal(inFields.lines.length, 1);
    assert.deepEqual(inFields.lines[0]!.customFields, { in_note: '入库行注', in_hidden: '隐藏随记' });
    assert.deepEqual(inFields.lines[0]!.customFieldsByObject.batch, { grade_note: 'A级附注' });
    assert.deepEqual(inFields.lines[0]!.customFieldOrderByObject.product, [
      'external_code',
      'color',
      'weight',
      'secret',
    ]);
    assert.deepEqual(inFields.lines[0]!.customFieldSearchKeysByObject, {
      inbound_line: ['in_note'],
      product: ['external_code', 'color', 'weight'],
      batch: ['grade_note'],
    });
    await bearer(c.api.get(`/api/v1/miniapp/docs/inbound/NOPE/fields`), miniapp.token!).expect(404);

    // --- docs outbound：固定字段 keyword 命中行仍返回 [] matchedFields；header/item 投影 ---
    const outDocsRes = await bearer(
      c.api.get('/api/v1/miniapp/docs/outbound').query({ keyword: 'P2A-CONTRACT' }),
      miniapp.token!,
    ).expect(200);
    const outDocs = miniappDocsOutboundListSchema.parse(outDocsRes.body.data);
    const outDocItem = outDocs.items.find((item) => item.id === outboundId);
    assert.ok(outDocItem);
    // Phase 2b：本夹具直接写入定义但无回填 job；搜索时必须提示未回填字段（不静默漏搜）。
    assert.ok(Array.isArray(outDocs.searchNotice?.unindexedFields));
    assert.ok(outDocs.searchNotice!.unindexedFields.length > 0);
    assert.deepEqual(outDocItem!.customFields, { urgent: true, remark: '发运头注' });
    assert.deepEqual(outDocItem!.customFieldsByObject, { owner: { trade_name: '合成货主别称' } });
    assert.deepEqual(outDocItem!.matchedHeaderFields, []);
    assert.equal(outDocItem!.matchedLines.length, 1);
    assert.deepEqual(outDocItem!.matchedLines[0]!.customFields, { line_note: '优先装车', line_flag: false });
    assert.deepEqual(outDocItem!.matchedLines[0]!.customFieldsByObject, {
      product: { external_code: 'EXT-1', color: '本白', weight: 2.5, secret: '内部值' },
      batch: { grade_note: 'A级附注' },
    });
    assert.deepEqual(outDocItem!.matchedLines[0]!.customFieldOrderByObject, {
      product: ['external_code', 'color', 'weight', 'secret'],
    });
    assert.deepEqual(outDocItem!.matchedLines[0]!.matchedFields, []);
    const outHeaderOnly = miniappDocsOutboundListSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/miniapp/docs/outbound').query({ keyword: outboundNo }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    assert.equal(outHeaderOnly.items[0]!.matchedLines.length, 0);
    assert.deepEqual(outHeaderOnly.items[0]!.matchedHeaderFields, []);
    // Phase 2a 不实现自定义字段搜索：字段值 keyword 不命中。
    const notSearched = miniappDocsOutboundListSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/miniapp/docs/outbound').query({ keyword: '优先装车' }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    assert.equal(notSearched.items.length, 0);

    // --- docs inbound ---
    const inDocs = miniappDocsInboundListSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/miniapp/docs/inbound').query({ keyword: 'P2A-B1' }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    const inDocItem = inDocs.items.find((item) => item.id === inboundId);
    assert.ok(inDocItem);
    assert.deepEqual(inDocItem!.customFields, { in_urgent: true, in_memo: '入库头注' });
    assert.deepEqual(inDocItem!.customFieldsByObject, { owner: { trade_name: '合成货主别称' } });
    assert.deepEqual(inDocItem!.matchedHeaderFields, []);
    assert.equal(inDocItem!.matchedLines.length, 1);
    assert.deepEqual(inDocItem!.matchedLines[0]!.customFields, { in_note: '入库行注', in_hidden: '隐藏随记' });
    assert.deepEqual(inDocItem!.matchedLines[0]!.customFieldsByObject, {
      product: { external_code: 'EXT-1', color: '本白', weight: 2.5, secret: '内部值' },
      batch: { grade_note: 'A级附注' },
    });
    assert.deepEqual(inDocItem!.matchedLines[0]!.customFieldOrderByObject, {
      product: ['external_code', 'color', 'weight', 'secret'],
    });
    assert.deepEqual(inDocItem!.matchedLines[0]!.matchedFields, []);
    assert.ok(Array.isArray(inDocs.searchNotice?.unindexedFields));
    assert.ok(inDocs.searchNotice!.unindexedFields.length > 0);

    // --- /outbound 渠道响应：miniapp 新 strict；Web/PDA legacy 不出现新字段 ---
    const listQuery = { keyword: outboundNo, withFacets: '1', pageSize: 20 };
    const miniList = miniappOutboundListSchema.parse(
      (
        await bearer(c.api.get('/api/v1/outbound').query(listQuery), miniapp.token!).expect(200)
      ).body.data,
    );
    const miniItem = miniList.items.find((item) => item.id === outboundId)!;
    assert.deepEqual(miniItem.customFields, { urgent: true, remark: '发运头注' });
    assert.deepEqual(miniItem.customFieldsByObject, { owner: { trade_name: '合成货主别称' } });
    assert.deepEqual(miniItem.matchedHeaderFields, []);
    assert.equal('lines' in miniItem, false);
    assert.equal('customFieldSearchKeysByObject' in miniItem, false);
    assert.ok(miniList.counts);
    const webRaw = (await web.get('/api/v1/outbound').query(listQuery).expect(200)).body.data;
    const webItem = listSchema.parse(webRaw).items.find((item) => item.id === outboundId)!;
    assert.equal('customFieldsByObject' in webItem, false);
    assert.equal('matchedHeaderFields' in webItem, false);
    assert.deepEqual((webRaw.items.find((item: { id: string }) => item.id === outboundId) as Record<string, unknown>), webItem);
    const pdaRaw = (
      await bearer(c.api.get('/api/v1/outbound').query(listQuery), pda.token!).expect(200)
    ).body.data;
    const pdaItem = pdaRaw.items.find((item: { id: string }) => item.id === outboundId) as Record<string, unknown>;
    assert.equal('customFieldsByObject' in pdaItem, false);
    assert.equal('matchedHeaderFields' in pdaItem, false);

    // --- bucket-options 渠道响应：miniapp 投影在 candidate 上；Web/PDA legacy 逐字段保持 ---
    const bucketUrl = `/api/v1/outbound/${outboundId}/bucket-options`;
    const miniBuckets = miniappOutboundBucketOptionsSchema.parse(
      (await bearer(c.api.get(bucketUrl), miniapp.token!).expect(200)).body.data,
    );
    assert.equal(miniBuckets.lines.length, 1);
    assert.equal(miniBuckets.lines[0]!.buckets.length, 1);
    const candidate = miniBuckets.lines[0]!.buckets[0]!;
    assert.equal(candidate.batchId, batch.id);
    assert.deepEqual(candidate.customFieldsByObject, {
      product: { external_code: 'EXT-1', color: '本白', weight: 2.5, secret: '内部值' },
      batch: { grade_note: 'A级附注' },
      owner: { trade_name: '合成货主别称' },
    });
    assert.deepEqual(candidate.customFieldOrderByObject, {
      product: ['external_code', 'color', 'weight', 'secret'],
    });
    assert.deepEqual(candidate.customFieldSearchKeysByObject, {
      product: ['external_code', 'color', 'weight'],
      batch: ['grade_note'],
    });
    // 计划行未指定批次时，候选的批次字段必须取实际桶 batchId，不得因计划行 batchId=null 省略。
    const wildcardBuckets = miniappOutboundBucketOptionsSchema.parse(
      (
        await bearer(
          c.api.get(`/api/v1/outbound/${wildcardOutboundId}/bucket-options`),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    const wildcardCandidate = wildcardBuckets.lines[0]!.buckets.find((bucket) => bucket.batchId === batch.id);
    assert.ok(wildcardCandidate, '无计划批次限制时应返回实际库存桶候选');
    assert.deepEqual(wildcardCandidate!.customFieldsByObject.batch, { grade_note: 'A级附注' });
    assert.deepEqual(wildcardCandidate!.customFieldSearchKeysByObject.batch, ['grade_note']);
    for (const legacyRes of [
      await web.get(bucketUrl).expect(200),
      await bearer(c.api.get(bucketUrl), pda.token!).expect(200),
    ]) {
      const legacy = outboundBucketOptionsSchema.parse(legacyRes.body.data);
      const legacyCandidate = legacy.lines[0]!.buckets[0] as unknown as Record<string, unknown>;
      assert.equal('customFieldsByObject' in legacyCandidate, false);
      assert.equal('customFieldOrderByObject' in legacyCandidate, false);
      assert.equal('customFieldSearchKeysByObject' in legacyCandidate, false);
      assert.equal('customFieldsByObject' in (legacy.lines[0] as unknown as Record<string, unknown>), false);
    }

    // --- stock：未配置货主继承已保存通用 display plan；bucket/owner 字段；snapshot labelMatch ---
    const readStock = async (query: Record<string, string | number> = {}) =>
      miniappStockSchema.parse(
        (
          await bearer(
            c.api.get('/api/v1/miniapp/stock').query({ owner: 'DEMO-SUPPLIER', product: 'ACR-032', pageSize: 100, ...query }),
            miniapp.token!,
          ).expect(200)
        ).body.data,
      );
    const stockInherited = await readStock();
    const stockAgg = stockInherited.aggregate.items.find((row) => row.productCode === 'ACR-032')!;
    assert.ok(stockAgg);
    assert.deepEqual(stockAgg.customFields, { weight: 2.5 });
    assert.deepEqual(stockAgg.customFieldsByObject, { owner: { trade_name: '合成货主别称' } });
    assert.deepEqual(stockAgg.display, { viewFields: ['cf:weight'] });
    assert.deepEqual(stockAgg.matchedFields, []);
    const stockBucket = stockInherited.buckets.items.find((row) => row.batchNo === 'P2A-B1')!;
    assert.ok(stockBucket);
    assert.deepEqual(stockBucket.customFields, { weight: 2.5 });
    assert.deepEqual(stockBucket.customFieldsByObject, {
      batch: { grade_note: 'A级附注' },
      owner: { trade_name: '合成货主别称' },
    });
    assert.deepEqual(stockBucket.display, { viewFields: ['cf:weight'] });
    assert.deepEqual(stockBucket.matchedFields, []);

    const snapshotRes = await bearer(
      c.api
        .get('/api/v1/miniapp/stock/snapshot')
        .query({ owner: 'DEMO-SUPPLIER', productCode: 'ACR-032', label: '优等品', pieceWeightGrams: '305000' }),
      miniapp.token!,
    ).expect(200);
    const snapshot = miniappStockSnapshotSchema.parse(snapshotRes.body.data);
    assert.equal('searchNotice' in snapshot, false);
    assert.match(snapshot.snapshotVersion, /^sha256:[0-9a-f]{64}$/);
    const snapAgg = snapshot.aggregate.items.find((row) => row.productCode === 'ACR-032')!;
    assert.deepEqual(snapAgg.customFields, { weight: 2.5 });
    assert.deepEqual(snapAgg.display, { viewFields: ['cf:weight'] });
    assert.ok(snapshot.labelMatch);
    assert.ok(snapshot.labelMatch.items.length >= 1);
    assert.deepEqual(snapshot.labelMatch.items[0]!.customFieldsByObject, {
      batch: { grade_note: 'A级附注' },
      owner: { trade_name: '合成货主别称' },
    });
    assert.deepEqual(snapshot.labelMatch.items[0]!.display, { viewFields: ['cf:weight'] });

    // --- 保存货主配置：inherit=true 仍继承通用方案 ---
    const capabilityUrl = '/api/v1/master/owners/DEMO-SUPPLIER/capability/versions';
    const saveCapability = async (config: unknown, baseRevision: number) =>
      web
        .post(capabilityUrl)
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({ config, baseRevision })
        .expect(200);
    await saveCapability({ product: { fields: [] }, display: { inherit: true } }, 0);
    const stockAfterInherit = await readStock();
    assert.deepEqual(
      stockAfterInherit.aggregate.items.find((row) => row.productCode === 'ACR-032')!.customFields,
      { weight: 2.5 },
    );
    assert.deepEqual(
      stockAfterInherit.aggregate.items.find((row) => row.productCode === 'ACR-032')!.display,
      { viewFields: ['cf:weight'] },
    );

    // --- 货主覆盖：display 用货主 viewFields、隐藏 secret、覆盖 color sortOrder=5 ---
    await saveCapability(
      {
        product: {
          fields: [
            { fieldKey: 'cf:color', visible: true, required: false, searchable: true, exportable: false, sortOrder: 5 },
            { fieldKey: 'cf:secret', visible: false, required: false, searchable: false, exportable: false, sortOrder: 40 },
          ],
          search: { resultFields: ['name', 'model'] },
        },
        display: {
          inherit: false,
          viewFields: ['cf:color'],
          shareFields: [],
          groupMode: 'none',
          stockBasis: 'onHand',
          imageSplit: 'product',
        },
      },
      1,
    );
    const stockOverridden = await readStock();
    const overriddenAgg = stockOverridden.aggregate.items.find((row) => row.productCode === 'ACR-032')!;
    assert.deepEqual(overriddenAgg.customFields, { color: '本白' });
    assert.deepEqual(overriddenAgg.customFieldsByObject, { owner: { trade_name: '合成货主别称' } });
    assert.deepEqual(overriddenAgg.display, { viewFields: ['cf:color'] });
    assert.deepEqual(overriddenAgg.matchedFields, []);

    // 覆盖后 field-context：隐藏 secret、effective sortOrder 生效（color 5 在 external_code 10 前）。
    const overriddenFields = miniappOutboundDocFieldsSchema.parse(
      (await bearer(c.api.get(fieldUrl), miniapp.token!).expect(200)).body.data,
    );
    assert.deepEqual(overriddenFields.lines[0]!.customFieldsByObject.product, {
      color: '本白',
      external_code: 'EXT-1',
      weight: 2.5,
    });
    assert.deepEqual(overriddenFields.lines[0]!.customFieldOrderByObject, {
      product: ['color', 'external_code', 'weight'],
    });
    assert.deepEqual(overriddenFields.lines[0]!.customFieldSearchKeysByObject, {
      outbound_line: ['line_note'],
      product: ['color', 'external_code', 'weight'],
      batch: ['grade_note'],
    });

    // --- catalog-lookup：仅 mapped 同 owner 返回 product/owner；order.product 为自身 customFields 例外 ---
    const catalogData = miniappCatalogLookupSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/miniapp/catalog-lookup').query({ ownerCode: 'DEMO-SUPPLIER', barcode: 'DEMO-032-11' }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    assert.equal(catalogData.found, true);
    assert.equal(catalogData.mappingStatus, 'mapped');
    assert.deepEqual(catalogData.customFields, { color: '本白', external_code: 'EXT-1', weight: 2.5 });
    assert.deepEqual(catalogData.customFieldsByObject, { owner: { trade_name: '合成货主别称' } });
    assert.deepEqual(catalogData.customFieldOrderByObject, { product: ['color', 'external_code', 'weight'] });
    const notFoundCatalog = miniappCatalogLookupSchema.parse(
      (
        await bearer(
          c.api.get('/api/v1/miniapp/catalog-lookup').query({ ownerCode: 'DEMO-SUPPLIER', barcode: 'P2A-NOT-FOUND' }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    assert.deepEqual(notFoundCatalog.customFields, {});
    assert.deepEqual(notFoundCatalog.customFieldsByObject, {});
    assert.deepEqual(notFoundCatalog.customFieldOrderByObject, { product: [] });

    // --- 缺商品/未知 owner：不返回 product；不影响真实 batch 字段；预期外 DB 错误必须 5xx ---
    await c.db.run('UPDATE master_products SET source_del_flag=1 WHERE id=?', [productId]);
    try {
      const missingProductFields = miniappOutboundDocFieldsSchema.parse(
        (await bearer(c.api.get(fieldUrl), miniapp.token!).expect(200)).body.data,
      );
      const line = missingProductFields.lines[0]!;
      assert.equal('product' in line.customFieldsByObject, false);
      assert.deepEqual(line.customFieldsByObject.batch, { grade_note: 'A级附注' });
      assert.deepEqual(line.customFieldOrderByObject, { product: [] });
      assert.deepEqual(line.customFieldSearchKeysByObject.product, []);
      assert.deepEqual(line.customFieldSearchKeysByObject.batch, ['grade_note']);
    } finally {
      await c.db.run('UPDATE master_products SET source_del_flag=0 WHERE id=?', [productId]);
    }
    await c.db.run("UPDATE master_owners SET source_del_flag=1 WHERE code='DEMO-SUPPLIER'");
    try {
      const unknownOwnerFields = miniappOutboundDocFieldsSchema.parse(
        (await bearer(c.api.get(fieldUrl), miniapp.token!).expect(200)).body.data,
      );
      assert.deepEqual(unknownOwnerFields.header.customFieldsByObject, {});
      assert.equal('product' in unknownOwnerFields.lines[0]!.customFieldsByObject, false);
      assert.deepEqual(unknownOwnerFields.lines[0]!.customFieldsByObject.batch, { grade_note: 'A级附注' });
      assert.deepEqual(unknownOwnerFields.lines[0]!.customFieldOrderByObject, { product: [] });
    } finally {
      await c.db.run("UPDATE master_owners SET source_del_flag=0 WHERE code='DEMO-SUPPLIER'");
    }
  } finally {
    await c.dispose();
  }
});

test('Phase 2a owner fallback：P53 未就绪+已保存通用方案继承 global defaults；定义表 DB 错误 5xx fail closed', async () => {
  const c = await fixture();
  try {
    const web = await loginWeb(c.app, 'owner', ownerPassword);
    const miniapp = await role(c.app, 'owner', ownerPassword, 'miniapp');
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
    const planBefore = await web.get('/api/v1/stock/display-plan').expect(200);
    await web
      .put('/api/v1/stock/display-plan')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        config: {
          viewFields: ['cf:color'],
          shareFields: [],
          groupMode: 'none',
          stockBasis: 'onHand',
          imageSplit: 'product',
        },
        baseRevision: Number(planBefore.body.data.revision),
      })
      .expect(200);

    // 模拟旧库 P53 未就绪，但 060 已保存通用方案：应继承通用方案（不是直接 defaultStockDisplayPlan）。
    await c.db.run('DROP TABLE owner_capability_heads');
    const stock = miniappStockSchema.parse(
      (
        await bearer(
          c.api
            .get('/api/v1/miniapp/stock')
            .query({ owner: 'DEMO-SUPPLIER', product: 'ACR-032', pageSize: 100 }),
          miniapp.token!,
        ).expect(200)
      ).body.data,
    );
    const row = stock.aggregate.items.find((item) => item.productCode === 'ACR-032')!;
    assert.ok(row);
    assert.deepEqual(row.customFields, { color: '本白' });
    assert.deepEqual(row.display, { viewFields: ['cf:color'] });

    // 预期外 DB 错误不能回退为空成功：删除定义表后读库存应 5xx（非 200/422）。
    await c.db.run('DROP TABLE custom_field_defs');
    const failed = await bearer(
      c.api
        .get('/api/v1/miniapp/stock')
        .query({ owner: 'DEMO-SUPPLIER', product: 'ACR-032', pageSize: 100 }),
      miniapp.token!,
    );
    assert.equal(failed.status, 500);
    assert.equal(failed.body.code, 'INTERNAL_ERROR');
  } finally {
    await c.dispose();
  }
});
