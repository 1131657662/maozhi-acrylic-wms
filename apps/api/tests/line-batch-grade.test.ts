import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { actor, fixture } from './fixture.ts';
import { createBatch, updateBatch } from '../src/features/batches/service.ts';
import { createMasterItem } from '../src/features/master-data/service.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { getInbound } from '../src/features/inbound/repository.ts';
import { createOutboundPlan, editOutboundPlan } from '../src/features/outbound/plans.ts';
import { resolveLineBatch } from '../src/features/document-lines/measure.ts';
import type { CreateInbound } from '@wms/contracts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

async function productRow(db: Database, code: string) {
  return (await db.get('SELECT id,owner_code FROM master_products WHERE code=? AND source_del_flag=0', [code]))!;
}

async function batchFor(
  db: Database,
  input: { batchNo: string; productCode?: string; ownerCode?: string; active?: boolean },
) {
  const product = await productRow(db, input.productCode ?? 'ACR-032');
  const batch = await createBatch(
    db,
    {
      ownerCode: input.ownerCode ?? String(product.owner_code),
      productId: String(product.id),
      batchNo: input.batchNo,
    },
    actor,
  );
  if (input.active === false) await updateBatch(db, batch.id, { active: false }, actor);
  return batch;
}

/** 另一货主 + 另一商品：用于证明批次必须属于单据货主与当前行商品。 */
async function otherOwnerProduct(db: Database) {
  const owner = await createMasterItem(db, 'owners', { name: '另一合成货主' }, actor);
  const product = await createMasterItem(
    db,
    'products',
    { ownerCode: owner.code, name: '另一货主商品', model: '规格二' },
    actor,
  );
  return { ownerCode: String(owner.code), productCode: String(product.code), productId: String(product.id) };
}

async function documentFingerprint(db: Database) {
  return {
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await db.all(
      'SELECT id,operation_id,warehouse_code,product_code,packages_delta,tonnes_delta FROM stock_journal ORDER BY id',
    ),
  };
}

function inbound(lines: CreateInbound['lines'], receiptNo: string): CreateInbound {
  return { receiptNo, supplierCode: 'DEMO-SUPPLIER', warehouseCode: 'DEMO-WH', lines };
}

test('入库行落批次/等级/计量模式/件重并返回批号快照；待确认建单不改库存与流水', async () => {
  const { db, dispose } = await fixture();
  try {
    const first = await batchFor(db, { batchNo: 'B-3A-001' });
    const second = await batchFor(db, { batchNo: 'B-3A-002' });
    const before = await documentFingerprint(db);
    const key = randomUUID();
    const receipt = await createInbound(
      db,
      inbound(
        [
          {
            productCode: 'ACR-032',
            packages: 3,
            weightGrams: 900000,
            measureMode: 'package_tonne',
            batchId: first.id,
            grade: '优等品',
          },
          {
            productCode: 'ACR-032',
            packages: 2,
            weightGrams: 600000,
            measureMode: 'piece_weight',
            batchId: second.id,
            grade: '   ',
            pieceWeightsGrams: [302500, 297500],
          },
        ],
        'IN-3A-001',
      ),
      key,
      actor,
    );
    assert.equal(receipt.lines[0]!.measureMode, 'package_tonne');
    assert.equal(receipt.lines[0]!.batchId, first.id);
    assert.equal(receipt.lines[0]!.batchNo, 'B-3A-001');
    assert.equal(receipt.lines[0]!.grade, '优等品');
    assert.deepEqual(receipt.lines[0]!.pieceWeightsGrams, []);
    assert.equal(receipt.lines[1]!.measureMode, 'piece_weight');
    assert.equal(receipt.lines[1]!.batchId, second.id);
    assert.equal(receipt.lines[1]!.batchNo, 'B-3A-002');
    // 空串等级归一为「未分级」。
    assert.equal(receipt.lines[1]!.grade, null);
    assert.deepEqual(receipt.lines[1]!.pieceWeightsGrams, [302500, 297500]);
    // 幂等重放含新字段：同 key 返回同一单据。
    assert.deepEqual(
      await createInbound(
        db,
        inbound(
          [
            {
              productCode: 'ACR-032',
              packages: 3,
              weightGrams: 900000,
              measureMode: 'package_tonne',
              batchId: first.id,
              grade: '优等品',
            },
            {
              productCode: 'ACR-032',
              packages: 2,
              weightGrams: 600000,
              measureMode: 'piece_weight',
              batchId: second.id,
              grade: '   ',
              pieceWeightsGrams: [302500, 297500],
            },
          ],
          'IN-3A-001',
        ),
        key,
        actor,
      ),
      receipt,
    );
    const row = await db.get(
      'SELECT measure_mode,batch_id,batch_no_snapshot,grade,piece_weights_json FROM inbound_lines WHERE id=?',
      [receipt.lines[1]!.id],
    );
    assert.equal(row?.measure_mode, 'piece_weight');
    assert.equal(row?.batch_id, second.id);
    assert.equal(row?.batch_no_snapshot, 'B-3A-002');
    assert.equal(row?.grade, null);
    const pieces = typeof row?.piece_weights_json === 'string' ? JSON.parse(row.piece_weights_json) : row?.piece_weights_json;
    assert.deepEqual(pieces, [302500, 297500]);
    assert.deepEqual(await getInbound(db, receipt.id), receipt);
    assert.deepEqual(await documentFingerprint(db), before);
  } finally {
    await dispose();
  }
});

test('批次跨货主/跨商品/不存在/已停用一律拒绝，且零写入', async () => {
  const { db, dispose } = await fixture();
  try {
    const other = await otherOwnerProduct(db);
    const otherBatch = await batchFor(db, {
      batchNo: 'B-OTHER-1',
      productCode: other.productCode,
      ownerCode: other.ownerCode,
    });
    const ownSecondProduct = await createMasterItem(
      db,
      'products',
      { ownerCode: 'DEMO-SUPPLIER', name: '同货主第二商品', model: '规格三' },
      actor,
    );
    const secondProductBatch = await batchFor(db, {
      batchNo: 'B-SECOND-1',
      productCode: String(ownSecondProduct.code),
    });
    const inactive = await batchFor(db, { batchNo: 'B-INACTIVE-1', active: false });
    const cases: Array<{ batchId: string; code: string }> = [
      { batchId: otherBatch.id, code: 'LINE_BATCH_OWNER_MISMATCH' },
      { batchId: secondProductBatch.id, code: 'LINE_BATCH_PRODUCT_MISMATCH' },
      { batchId: randomUUID(), code: 'LINE_BATCH_NOT_FOUND' },
      { batchId: inactive.id, code: 'LINE_BATCH_INACTIVE' },
    ];
    for (const [index, item] of cases.entries()) {
      const before = await documentFingerprint(db);
      await assert.rejects(
        createInbound(
          db,
          inbound(
            [{ productCode: 'ACR-032', packages: 1, weightGrams: 100000, batchId: item.batchId }],
            `IN-3A-REJECT-${index}`,
          ),
          randomUUID(),
          actor,
        ),
        { code: item.code },
      );
      assert.deepEqual(await documentFingerprint(db), before);
      assert.equal(await db.get('SELECT id FROM inbound_receipts WHERE receipt_no=?', [`IN-3A-REJECT-${index}`]), undefined);
    }
    // 同一批号可以跨货主存在，但选批仍必须匹配本单货主与商品。
    assert.equal(
      Number((await db.get('SELECT COUNT(*) AS n FROM product_batches WHERE batch_no IN (?,?)', ['B-OTHER-1', 'B-SECOND-1']))?.n),
      2,
    );
  } finally {
    await dispose();
  }
});

test('按件重口径：缺件重/件数不符/合计不符/按包吨带件重全部拒绝', async () => {
  const { db, dispose } = await fixture();
  try {
    const batch = await batchFor(db, { batchNo: 'B-3A-RULES' });
    const base: CreateInbound['lines'][number] = {
      productCode: 'ACR-032',
      packages: 2,
      weightGrams: 600000,
      batchId: batch.id,
      measureMode: 'piece_weight',
    };
    const invalid: Array<{ line: CreateInbound['lines'][number]; message: RegExp }> = [
      { line: base, message: /件重明细/ },
      { line: { ...base, pieceWeightsGrams: [600000] }, message: /件数/ },
      { line: { ...base, pieceWeightsGrams: [300000, 250000] }, message: /合计/ },
      {
        line: { ...base, measureMode: 'package_tonne', pieceWeightsGrams: [300000, 300000] },
        message: /按包\/吨行不能填写件重明细/,
      },
    ];
    for (const [index, item] of invalid.entries()) {
      const before = await documentFingerprint(db);
      await assert.rejects(
        createInbound(db, inbound([item.line], `IN-3A-RULE-${index}`), randomUUID(), actor),
        (error: unknown) =>
          typeof error === 'object' && error !== null && (error as { code?: string }).code === 'LINE_MEASURE_INVALID' &&
          item.message.test(String((error as { message?: string }).message)),
      );
      assert.deepEqual(await documentFingerprint(db), before);
    }
    // 契约层值域：件重必须是 100 克整数倍、等级 ≤32 字符（Zod 层拒绝，不写库）。
    await assert.rejects(
      createInbound(
        db,
        inbound(
          [{ ...base, pieceWeightsGrams: [300050, 299950] }],
          'IN-3A-RULE-GRAMS',
        ),
        randomUUID(),
        actor,
      ),
      { name: 'ZodError' },
    );
    await assert.rejects(
      createInbound(
        db,
        inbound(
          [{ ...base, grade: '等'.repeat(33), pieceWeightsGrams: [300000, 300000] }],
          'IN-3A-RULE-GRADE',
        ),
        randomUUID(),
        actor,
      ),
      { name: 'ZodError' },
    );
    assert.equal(await db.get('SELECT id FROM inbound_receipts WHERE receipt_no IN (?,?)', ['IN-3A-RULE-GRAMS', 'IN-3A-RULE-GRADE']), undefined);
  } finally {
    await dispose();
  }
});

test('等级依附批次：无批号不能填等级；批号可无等级；件重允许无批次', async () => {
  const { db, dispose } = await fixture();
  try {
    const batch = await batchFor(db, { batchNo: 'B-3A-GRADE-1' });
    const receiptsBefore = Number((await db.get('SELECT COUNT(*) AS n FROM inbound_receipts'))?.n);
    // 无批号 + 无等级：允许（含按件重；件重不依赖批次）。
    const plain = await createInbound(
      db,
      inbound(
        [
          {
            productCode: 'ACR-032',
            packages: 2,
            weightGrams: 611500,
            measureMode: 'piece_weight',
            pieceWeightsGrams: [305500, 306000],
          },
        ],
        'IN-3A-NO-BATCH',
      ),
      randomUUID(),
      actor,
    );
    assert.equal(plain.lines[0]!.batchId, null);
    assert.equal(plain.lines[0]!.grade, null);
    // 具体件重逐项保留（305.5kg、306.0kg），不做区间/档位。
    assert.deepEqual(plain.lines[0]!.pieceWeightsGrams, [305500, 306000]);
    assert.equal((await confirmInbound(db, plain.id, randomUUID(), actor)).postingState, 'confirmed');
    // 无批号 + 有等级：两种计量模式都 422，零写入。
    const invalidLines = [
      { productCode: 'ACR-032', packages: 1, weightGrams: 300000, grade: '协议品' },
      {
        productCode: 'ACR-032',
        packages: 2,
        weightGrams: 611500,
        measureMode: 'piece_weight' as const,
        grade: '协议品',
        pieceWeightsGrams: [305500, 306000],
      },
    ];
    for (const [index, line] of invalidLines.entries())
      await assert.rejects(
        createInbound(db, inbound([line], `IN-3A-GRADE-NO-BATCH-${index}`), randomUUID(), actor),
        { code: 'LINE_GRADE_REQUIRES_BATCH' },
      );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM inbound_receipts'))?.n), receiptsBefore + 1);
    // 有批号 + 无等级：允许；有批号 + 有等级：允许。
    const batchOnly = await createInbound(
      db,
      inbound([{ productCode: 'ACR-032', packages: 1, weightGrams: 300000, batchId: batch.id }], 'IN-3A-BATCH-ONLY'),
      randomUUID(),
      actor,
    );
    assert.equal(batchOnly.lines[0]!.grade, null);
    const withGrade = await createInbound(
      db,
      inbound(
        [{ productCode: 'ACR-032', packages: 1, weightGrams: 300000, batchId: batch.id, grade: '优等品' }],
        'IN-3A-BATCH-GRADE',
      ),
      randomUUID(),
      actor,
    );
    assert.equal(withGrade.lines[0]!.grade, '优等品');
    // P13-WX D3：出库计划行允许“仅指定等级”（无批号 + 等级），批次留空=批次不限；
    // 入库无批号 + 等级仍 422（上方已断言），入库约束不变。
    const gradeOnly = await createOutboundPlan(
      db,
      {
        orderNo: 'OUT-3A-GRADE-ONLY',
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '测试车辆 3A4',
        lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 300000, grade: '协议品' }],
      },
      randomUUID(),
      actor,
    );
    assert.equal(gradeOnly.lines[0]!.batchId, null);
    assert.equal(gradeOnly.lines[0]!.batchNo, null);
    assert.equal(gradeOnly.lines[0]!.grade, '协议品');
    const gradeOnlyRow = await db.get(
      'SELECT batch_id AS batchId,batch_no_snapshot AS batchNo,grade FROM outbound_lines WHERE id=?',
      [gradeOnly.lines[0]!.id],
    );
    assert.deepEqual(gradeOnlyRow, { batchId: null, batchNo: null, grade: '协议品' });
    const plan = await createOutboundPlan(
      db,
      {
        orderNo: 'OUT-3A-GRADE-OK',
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '测试车辆 3A5',
        lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 300000, batchId: batch.id }],
      },
      randomUUID(),
      actor,
    );
    assert.equal(plan.lines[0]!.grade, null);
    // 编辑：清空批次但保留旧等级 → 允许（D3 仅指定等级，批次不限）；再同时清空批次与等级 → 允许。
    const graded = await createOutboundPlan(
      db,
      {
        orderNo: 'OUT-3A-GRADE-EDIT',
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '测试车辆 3A6',
        lines: [
          { productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 300000, batchId: batch.id, grade: '合格品' },
        ],
      },
      randomUUID(),
      actor,
    );
    const lineSelect = 'SELECT id,batch_id,grade,measure_mode FROM outbound_lines WHERE order_id=? ORDER BY id';
    const gradeOnlyEdit = await editOutboundPlan(
      db,
      graded.id,
      {
        revision: graded.revision,
        digest: graded.digest,
        plan: { vehicleNo: graded.vehicleNo, lines: [{ id: graded.lines[0]!.id, batchId: null }] },
      },
      randomUUID(),
      actor,
    );
    assert.equal(gradeOnlyEdit.lines[0]!.batchId, null);
    assert.equal(gradeOnlyEdit.lines[0]!.batchNo, null);
    assert.equal(gradeOnlyEdit.lines[0]!.grade, '合格品');
    assert.deepEqual(await db.all(lineSelect, [graded.id]), [
      { id: graded.lines[0]!.id, batch_id: null, grade: '合格品', measure_mode: 'package_tonne' },
    ]);
    const cleared = await editOutboundPlan(
      db,
      graded.id,
      {
        revision: gradeOnlyEdit.revision,
        digest: gradeOnlyEdit.digest,
        plan: { vehicleNo: graded.vehicleNo, lines: [{ id: graded.lines[0]!.id, batchId: null, grade: null }] },
      },
      randomUUID(),
      actor,
    );
    assert.equal(cleared.lines[0]!.batchId, null);
    assert.equal(cleared.lines[0]!.grade, null);
  } finally {
    await dispose();
  }
});

test('按件重入库确认只写件重桶层，聚合层不重复计入（P3-3b1）', async () => {
  const { db, dispose } = await fixture();
  try {
    const batch = await batchFor(db, { batchNo: 'B-3A-CONFIRM' });
    const receipt = await createInbound(
      db,
      inbound(
        [
          {
            productCode: 'ACR-032',
            packages: 2,
            weightGrams: 600000,
            measureMode: 'piece_weight',
            batchId: batch.id,
            grade: '合格品',
            pieceWeightsGrams: [302500, 297500],
          },
        ],
        'IN-3A-CONFIRM',
      ),
      randomUUID(),
      actor,
    );
    const stockBefore = await db.get('SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code=?', ['ACR-032']);
    const confirmed = await confirmInbound(db, receipt.id, randomUUID(), actor);
    assert.equal(confirmed.status, 'confirmed');
    assert.deepEqual(
      await db.get('SELECT packages,weight_tonnes FROM stock_aggregate WHERE product_code=?', ['ACR-032']),
      { packages: Number(stockBefore?.packages), weight_tonnes: String(stockBefore?.weight_tonnes) },
    );
    const journals = await db.all('SELECT * FROM stock_journal WHERE inbound_receipt_id=?', [receipt.id]);
    assert.equal(journals.length, 2);
    // 件重行只写桶层：聚合 delta 恒 0，真实增减看 pieces*。
    assert.deepEqual(
      journals.map((row) => [
        row.inventory_layer,
        Number(row.packages_delta),
        String(row.tonnes_delta),
        Number(row.pieces_delta),
        Number(row.piece_weight_grams),
      ]),
      [
        ['bucket', 0, '0.0000', 1, 297500],
        ['bucket', 0, '0.0000', 1, 302500],
      ],
    );
    assert.equal(
      Number(
        (
          await db.get(
            `SELECT SUM(pieces) AS pieces FROM stock_buckets WHERE is_shadow=0 AND batch_id=? AND grade='合格品'`,
            [batch.id],
          )
        )?.pieces,
      ),
      2,
    );
  } finally {
    await dispose();
  }
});

test('出库计划行接受批次/等级/计量模式；编辑保留未提交字段，切换批次重新校验归属', async () => {
  const { db, dispose } = await fixture();
  try {
    const first = await batchFor(db, { batchNo: 'B-3A-OUT-1' });
    const second = await batchFor(db, { batchNo: 'B-3A-OUT-2' });
    const other = await otherOwnerProduct(db);
    const otherBatch = await batchFor(db, {
      batchNo: 'B-3A-OUT-OTHER',
      productCode: other.productCode,
      ownerCode: other.ownerCode,
    });
    const before = await documentFingerprint(db);
    const key = randomUUID();
    const plan = {
      orderNo: 'OUT-3A-001',
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: '测试车辆 3A',
      lines: [
        {
          productCode: 'ACR-032',
          plannedPackages: 1,
          plannedWeightGrams: 302500,
          measureMode: 'piece_weight' as const,
          batchId: first.id,
          grade: '合格品',
        },
      ],
    };
    const created = await createOutboundPlan(db, plan, key, actor);
    assert.equal(created.lines[0]!.measureMode, 'piece_weight');
    assert.equal(created.lines[0]!.batchId, first.id);
    assert.equal(created.lines[0]!.batchNo, 'B-3A-OUT-1');
    assert.equal(created.lines[0]!.grade, '合格品');
    // 幂等重放包含行批次/等级/计量模式。
    assert.deepEqual(await createOutboundPlan(db, plan, key, actor), created);
    // 只改备注：计量相关字段保持原值。
    const memoOnly = await editOutboundPlan(
      db,
      created.id,
      { revision: created.revision, digest: created.digest, plan: { vehicleNo: plan.vehicleNo, memo: '仅改备注' } },
      randomUUID(),
      actor,
    );
    assert.deepEqual(
      {
        measureMode: memoOnly.lines[0]!.measureMode,
        batchId: memoOnly.lines[0]!.batchId,
        grade: memoOnly.lines[0]!.grade,
      },
      { measureMode: 'piece_weight', batchId: first.id, grade: '合格品' },
    );
    // 改等级 + 换批次 + 换计量模式：批号快照随后更新。
    const changed = await editOutboundPlan(
      db,
      created.id,
      {
        revision: memoOnly.revision,
        digest: memoOnly.digest,
        plan: {
          vehicleNo: plan.vehicleNo,
          lines: [{ id: created.lines[0]!.id, measureMode: 'package_tonne', batchId: second.id, grade: '等外' }],
        },
      },
      randomUUID(),
      actor,
    );
    assert.deepEqual(
      {
        measureMode: changed.lines[0]!.measureMode,
        batchId: changed.lines[0]!.batchId,
        batchNo: changed.lines[0]!.batchNo,
        grade: changed.lines[0]!.grade,
      },
      { measureMode: 'package_tonne', batchId: second.id, batchNo: 'B-3A-OUT-2', grade: '等外' },
    );
    // P13-WX D3：清空批次但保留旧等级 → 允许（仅指定等级，批次不限）；随后同时清空批次与等级仍允许。
    const gradeOnlyEdited = await editOutboundPlan(
      db,
      created.id,
      {
        revision: changed.revision,
        digest: changed.digest,
        plan: {
          vehicleNo: plan.vehicleNo,
          lines: [{ id: created.lines[0]!.id, measureMode: 'piece_weight', batchId: null }],
        },
      },
      randomUUID(),
      actor,
    );
    assert.deepEqual(
      {
        measureMode: gradeOnlyEdited.lines[0]!.measureMode,
        batchId: gradeOnlyEdited.lines[0]!.batchId,
        batchNo: gradeOnlyEdited.lines[0]!.batchNo,
        grade: gradeOnlyEdited.lines[0]!.grade,
      },
      { measureMode: 'piece_weight', batchId: null, batchNo: null, grade: '等外' },
    );
    const optional = await editOutboundPlan(
      db,
      created.id,
      {
        revision: gradeOnlyEdited.revision,
        digest: gradeOnlyEdited.digest,
        plan: {
          vehicleNo: plan.vehicleNo,
          lines: [{ id: created.lines[0]!.id, measureMode: 'piece_weight', batchId: null, grade: null }],
        },
      },
      randomUUID(),
      actor,
    );
    assert.deepEqual(
      {
        measureMode: optional.lines[0]!.measureMode,
        batchId: optional.lines[0]!.batchId,
        batchNo: optional.lines[0]!.batchNo,
        grade: optional.lines[0]!.grade,
      },
      { measureMode: 'piece_weight', batchId: null, batchNo: null, grade: null },
    );
    // 跨货主批次不得选入。
    await assert.rejects(
      editOutboundPlan(
        db,
        created.id,
        {
          revision: optional.revision,
          digest: optional.digest,
          plan: { vehicleNo: plan.vehicleNo, lines: [{ id: created.lines[0]!.id, batchId: otherBatch.id }] },
        },
        randomUUID(),
        actor,
      ),
      { code: 'LINE_BATCH_OWNER_MISMATCH' },
    );
    // 创建时同样拒绝跨商品批次。
    await assert.rejects(
      createOutboundPlan(
        db,
        {
          ...plan,
          orderNo: 'OUT-3A-REJECT',
          lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 302500, batchId: otherBatch.id }],
        },
        randomUUID(),
        actor,
      ),
      { code: 'LINE_BATCH_OWNER_MISMATCH' },
    );
    assert.equal(await db.get('SELECT id FROM outbound_orders WHERE order_no=?', ['OUT-3A-REJECT']), undefined);
    assert.deepEqual(await documentFingerprint(db), before);
  } finally {
    await dispose();
  }
});

test('HTTP 契约：行字段进入详情响应，非法组合返回 422 且零写入', async () => {
  const context = await fixture();
  try {
    const batch = await batchFor(context.db, { batchNo: 'B-3A-HTTP' });
    const web = request.agent(context.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const created = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(
        inbound(
          [
            {
              productCode: 'ACR-032',
              packages: 2,
              weightGrams: 600000,
              measureMode: 'piece_weight',
              batchId: batch.id,
              grade: '一等品',
              pieceWeightsGrams: [300000, 300000],
            },
          ],
          'IN-3A-HTTP',
        ),
      )
      .expect(200);
    const line = created.body.data.lines[0];
    assert.equal(line.measureMode, 'piece_weight');
    assert.equal(line.batchId, batch.id);
    assert.equal(line.batchNo, 'B-3A-HTTP');
    assert.equal(line.grade, '一等品');
    assert.deepEqual(line.pieceWeightsGrams, [300000, 300000]);
    const detail = await web.get(`/api/v1/inbound/${created.body.data.id}`).expect(200);
    assert.deepEqual(detail.body.data.lines[0], line);
    // 件重非 100 克整数倍：契约层 422。
    const invalid = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(
        inbound(
          [
            {
              productCode: 'ACR-032',
              packages: 2,
              weightGrams: 600000,
              measureMode: 'piece_weight',
              batchId: batch.id,
              pieceWeightsGrams: [300050, 299950],
            },
          ],
          'IN-3A-HTTP-BAD',
        ),
      )
      .expect(422);
    assert.equal(invalid.body.code, 'VALIDATION_ERROR');
    assert.equal(
      await context.db.get('SELECT id FROM inbound_receipts WHERE receipt_no=?', ['IN-3A-HTTP-BAD']),
      undefined,
    );
  } finally {
    await context.dispose();
  }
});

test('B 收口：编辑不可改单头货主/行商品，保留旧批次不重验；失败请求整笔回滚（同事务）', async () => {
  const { db, dispose } = await fixture();
  try {
    const batch = await batchFor(db, { batchNo: 'B-3A-EDIT-LOCK' });
    const other = await otherOwnerProduct(db);
    const otherBatch = await batchFor(db, {
      batchNo: 'B-3A-EDIT-OTHER',
      productCode: other.productCode,
      ownerCode: other.ownerCode,
    });
    const plan = await createOutboundPlan(
      db,
      {
        orderNo: 'OUT-3A-EDIT-LOCK',
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '测试车辆 3A-EDIT',
        lines: [
          {
            productCode: 'ACR-032',
            plannedPackages: 1,
            plannedWeightGrams: 302500,
            measureMode: 'piece_weight',
            batchId: batch.id,
            grade: '合格品',
          },
        ],
      },
      randomUUID(),
      actor,
    );
    const line = plan.lines[0]!;
    const lineRows = () =>
      db.all(
        `SELECT id,batch_id,batch_no_snapshot,grade,measure_mode,contract_no,memo
        FROM outbound_lines WHERE order_id=? ORDER BY id`,
        [plan.id],
      );
    const before = await lineRows();
    // 1) 改单头货主 → 422，且与行写入同事务：整笔零写入。
    await assert.rejects(
      editOutboundPlan(
        db,
        plan.id,
        {
          revision: plan.revision,
          digest: plan.digest,
          plan: {
            vehicleNo: plan.vehicleNo,
            ownerCode: 'DEMO-OTHER',
            lines: [{ id: line.id, memo: '不应写入' }],
          },
        },
        randomUUID(),
        actor,
      ),
      { code: 'OWNER_NOT_EDITABLE' },
    );
    assert.deepEqual(await lineRows(), before);
    // 2) 改行商品（严格契约不接受 productCode）→ 422，零写入。
    await assert.rejects(
      editOutboundPlan(
        db,
        plan.id,
        {
          revision: plan.revision,
          digest: plan.digest,
          plan: { vehicleNo: plan.vehicleNo, lines: [{ id: line.id, productCode: other.productCode }] },
        },
        randomUUID(),
        actor,
      ),
      { name: 'ZodError' },
    );
    assert.deepEqual(await lineRows(), before);
    // 3) 换跨货主批次且同时改备注 → 422 且整笔回滚（备注不部分写入、旧批次不清 NULL）。
    await assert.rejects(
      editOutboundPlan(
        db,
        plan.id,
        {
          revision: plan.revision,
          digest: plan.digest,
          plan: {
            vehicleNo: plan.vehicleNo,
            lines: [{ id: line.id, memo: '不应写入', batchId: otherBatch.id }],
          },
        },
        randomUUID(),
        actor,
      ),
      { code: 'LINE_BATCH_OWNER_MISMATCH' },
    );
    assert.deepEqual(await lineRows(), before);
    // 4) 单头/行商品不可改，所以保留旧批次时无需重验归属；批次停用后仍可只改备注（不重验启用）。
    await updateBatch(db, batch.id, { active: false }, actor);
    const edited = await editOutboundPlan(
      db,
      plan.id,
      {
        revision: plan.revision,
        digest: plan.digest,
        plan: { vehicleNo: plan.vehicleNo, lines: [{ id: line.id, memo: '仅改备注' }] },
      },
      randomUUID(),
      actor,
    );
    assert.equal(edited.lines[0]!.memo, '仅改备注');
    assert.deepEqual(
      {
        batchId: edited.lines[0]!.batchId,
        batchNo: edited.lines[0]!.batchNo,
        grade: edited.lines[0]!.grade,
        measureMode: edited.lines[0]!.measureMode,
      },
      { batchId: batch.id, batchNo: 'B-3A-EDIT-LOCK', grade: '合格品', measureMode: 'piece_weight' },
    );
    // 5) 「行商品不能唯一定位」由共享校验（函数/服务层）显式拒绝（软删后 0 条可定位记录），不猜、不清批次。
    //    HTTP 建单路径会先被主数据校验拦成 409 MASTER_DATA_INACTIVE（见下一个用例），两层分别验收。
    const softDeleted = await createMasterItem(
      db,
      'products',
      { ownerCode: 'DEMO-SUPPLIER', name: '软删商品', model: '规格软删' },
      actor,
    );
    await db.run('UPDATE master_products SET source_del_flag=1 WHERE code=?', [String(softDeleted.code)]);
    await assert.rejects(
      resolveLineBatch(db, {
        ownerCode: 'DEMO-SUPPLIER',
        productCode: String(softDeleted.code),
        batchId: batch.id,
      }),
      { code: 'LINE_PRODUCT_NOT_UNIQUE' },
    );
  } finally {
    await dispose();
  }
});

test('HTTP 软删商品 + 原批次建单：入库/出库都先被主数据校验拦为 409 MASTER_DATA_INACTIVE（零写入）', async () => {
  const context = await fixture();
  try {
    const product = await createMasterItem(
      context.db,
      'products',
      { ownerCode: 'DEMO-SUPPLIER', name: '软删批次商品', model: '规格软删2' },
      actor,
    );
    const batch = await batchFor(context.db, { batchNo: 'B-SOFT-HTTP', productCode: String(product.code) });
    await context.db.run('UPDATE master_products SET source_del_flag=1 WHERE code=?', [String(product.code)]);
    const before = await documentFingerprint(context.db);
    const counts = () =>
      context.db.get(`SELECT
        (SELECT COUNT(*) FROM inbound_receipts) inbound_docs,
        (SELECT COUNT(*) FROM outbound_orders) outbound_docs`);
    const docsBefore = await counts();
    const web = request.agent(context.app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const inboundResponse = await web
      .post('/api/v1/inbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send(
        inbound(
          [{ productCode: String(product.code), packages: 1, weightGrams: 100000, batchId: batch.id }],
          'IN-3A-SOFT',
        ),
      )
      .expect(409);
    assert.equal(inboundResponse.body.code, 'MASTER_DATA_INACTIVE');
    const outboundResponse = await web
      .post('/api/v1/outbound')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({
        ownerCode: 'DEMO-SUPPLIER',
        customerCode: 'DEMO-CUST-1',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '测试车辆 3A-SOFT',
        lines: [
          { productCode: String(product.code), plannedPackages: 1, plannedWeightGrams: 100000, batchId: batch.id },
        ],
      })
      .expect(409);
    assert.equal(outboundResponse.body.code, 'MASTER_DATA_INACTIVE');
    assert.deepEqual(await counts(), docsBefore);
    assert.deepEqual(await documentFingerprint(context.db), before);
    assert.equal(
      await context.db.get('SELECT id FROM inbound_receipts WHERE receipt_no=?', ['IN-3A-SOFT']),
      undefined,
    );
  } finally {
    await context.dispose();
  }
});
