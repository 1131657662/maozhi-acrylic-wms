import { test } from 'node:test';
import assert from 'node:assert/strict';
import { correctionFixture } from './correction-fixture.ts';
import { businessFingerprint } from './lifecycle-fixture.ts';

// R1-F08 修正（t37）：pre-016 legacy 确认行（无 outbound_shipments/shipment_lines，但已由 legacy 确认流水真实入账）
// 必须继续按既有 legacy 校正路径（shipment_line_id=NULL）成功更正；真正的未发货行/错挂/非法桶/无变化仍 422；
// 缺失现代发货证据（做过 modern confirm 但 shipment 被删）仍 409 ORIGINAL_EVIDENCE_MISSING。

test('R1-F08 legacy 确认行更正恢复：2包/600000g 读模型不变，delta=-1 扣减/流水/审计/余额正确，且链/无变化/错挂仍受校验', async () => {
  const c = await correctionFixture('outbound');
  try {
    // 仅隔离临时库：还原 pre-016 确认形态（无 modern shipment 行，审计 after_json 无 shipmentId）。
    await c.db.run('DELETE FROM outbound_shipment_lines');
    await c.db.run('DELETE FROM outbound_shipments');
    await c.db.run(
      "UPDATE operation_log SET after_json=JSON_REMOVE(after_json,'$.shipmentId') WHERE action='outbound.confirm'",
    );
    const original = (await c.detail()).body.data;
    assert.equal(original.actualPackages, 2, 'legacy 读模型实际已发 2 包');
    assert.equal(original.actualWeightGrams, 600_000, 'legacy 读模型实际已发 600000g');
    const summary = original.corrections;
    assert.equal(summary.lines.length, 1);
    assert.equal(summary.lines[0]!.original.packages, 2);
    assert.equal(summary.lines[0]!.original.weightGrams, 600_000);
    assert.equal(summary.lines[0]!.effective.packages, 2);
    const lineId = summary.lines[0]!.originalLineId;
    const stockOf = async () => {
      const row = await c.db.get(
        "SELECT packages,weight_tonnes FROM stock_aggregate WHERE warehouse_code='DEMO-WH' AND owner_code='DEMO-SUPPLIER' AND product_code='ACR-032' AND source_del_flag=0",
      );
      return { packages: Number(row?.packages ?? 0), tonnes: String(row?.weight_tonnes) };
    };
    const stockBefore = await stockOf();
    const response = await c.post(await c.input({ packages: -1, weightGrams: -300_000 })).expect(200);
    const record = response.body.data as {
      id: string;
      operationId: string;
      lines: Array<{
        originalLineId: string;
        shipmentLineId: string | null;
        before: { packages: number; weightGrams: number };
        after: { packages: number; weightGrams: number };
        delta: { packages: number; weightGrams: number };
      }>;
    };
    assert.equal(record.lines.length, 1);
    assert.equal(record.lines[0]!.originalLineId, lineId);
    assert.equal(record.lines[0]!.shipmentLineId, null, 'legacy 更正保持无现代发货归属');
    assert.deepEqual(record.lines[0]!.before, { packages: 2, weightGrams: 600_000 });
    assert.deepEqual(record.lines[0]!.after, { packages: 1, weightGrams: 300_000 });
    assert.deepEqual(record.lines[0]!.delta, { packages: -1, weightGrams: -300_000 });
    // 更正行证据：shipment_line_id NULL，delta -1/-0.3000；库存回补 1 包/0.3000 吨；余额净 +1 包。
    const correctionLine = await c.db.get(
      'SELECT shipment_line_id AS sl,packages_before AS bp,packages_after AS ba,tonnes_before AS tb,tonnes_after AS ta,packages_delta AS pd,tonnes_delta AS td FROM document_correction_lines WHERE correction_id=?',
      [record.id],
    );
    assert.equal(correctionLine?.sl, null);
    assert.deepEqual(
      [Number(correctionLine?.bp), Number(correctionLine?.ba), String(correctionLine?.tb), String(correctionLine?.ta), Number(correctionLine?.pd), String(correctionLine?.td)],
      [2, 1, '0.6000', '0.3000', -1, '-0.3000'],
    );
    const stockAfter = await stockOf();
    assert.equal(stockAfter.packages, stockBefore.packages + 1, '少发 1 包后库存回补 1 包');
    assert.equal(Number(stockAfter.tonnes), Number((Number(stockBefore.tonnes) + 0.3).toFixed(4)), '库存回补 0.3000 吨');
    const journals = await c.db.all(
      `SELECT inventory_layer AS layer,packages_delta AS pd,tonnes_delta AS td,packages_before AS pb,packages_after AS pa
       FROM stock_journal WHERE correction_id=? ORDER BY id`,
      [record.id],
    );
    assert.equal(journals.length, 1);
    assert.deepEqual(
      [String(journals[0]!.layer), Number(journals[0]!.pd), String(journals[0]!.td), Number(journals[0]!.pb), Number(journals[0]!.pa)],
      ['aggregate', 1, '0.3000', stockBefore.packages, stockBefore.packages + 1],
    );
    // 审计：outbound.correction + stock.correct 含 legacy shipmentLineId=null 与差额证据。
    const audit = await c.db.get(
      "SELECT before_json AS b,after_json AS a FROM operation_log WHERE action='stock.correct' AND target_id=?",
      [record.id],
    );
    assert.ok(audit);
    assert.match(String(audit!.a), /"shipmentLineId":null/);
    assert.match(String(audit!.a), /"packages":-1/);
    const outboundAudit = await c.db.get(
      "SELECT after_json AS a FROM operation_log WHERE action='outbound.correction' AND target_id=? ORDER BY id DESC LIMIT 1",
      [original.id],
    );
    assert.equal(JSON.parse(String(outboundAudit!.a)).status, 'partially_shipped');
    // 读模型/列表：有效实发 1 包/300000g，列表 actualPackages 同步为 1；legacy 归属仍为空。
    let current = (await c.detail()).body.data;
    assert.equal(current.status, 'partially_shipped');
    assert.equal(current.corrections.effective.packages, 1);
    assert.equal(current.corrections.effective.weightGrams, 300_000);
    assert.equal(current.corrections.lines[0]!.effective.packages, 1);
    const list = await c.web.get('/api/v1/web/lists/outbound').query({ keyword: original.orderNo }).expect(200);
    assert.equal(list.body.data.items[0].actualPackages, 1);
    // 第二次 legacy 更正（+1 回到原有效值 2/600000）成功，链连续；库存回到更正前。
    const restored = await c.post(await c.input({ packages: 1, weightGrams: 300_000 })).expect(200);
    assert.equal((restored.body.data as { lines: Array<{ shipmentLineId: string | null }> }).lines[0]!.shipmentLineId, null);
    current = (await c.detail()).body.data;
    assert.equal(current.corrections.revision, 2);
    assert.equal(current.corrections.latest?.id, restored.body.data.id);
    assert.equal(current.corrections.effective.packages, 2);
    assert.equal(current.corrections.effective.weightGrams, 600_000);
    assert.deepEqual(await stockOf(), stockBefore);
    // F08 守卫不因 legacy 放宽：真正无变化（当前有效值 2/600000 请求同值）→ 422 CORRECTION_NO_CHANGE 零写入。
    const beforeNoChange = await businessFingerprint(c.db);
    const noChange = await c.post(await c.input({ packages: 0, weightGrams: 0 }));
    assert.equal(noChange.status, 422, JSON.stringify(noChange.body));
    assert.equal(noChange.body.code, 'CORRECTION_NO_CHANGE');
    assert.deepEqual(await businessFingerprint(c.db), beforeNoChange);
    // 错挂现代发货明细到 legacy 行 → 422 SHIPMENT_LINE_INVALID，零写入。
    const wrongAttachmentBody = {
      ...(await c.input({ packages: -1, weightGrams: -300_000 })),
      lines: [
        {
          originalLineId: lineId,
          shipmentLineId: '999999999',
          packages: 1,
          weightGrams: 300_000,
        },
      ],
    };
    const wrong = await c.post(wrongAttachmentBody);
    assert.equal(wrong.status, 422, JSON.stringify(wrong.body));
    assert.equal(wrong.body.code, 'SHIPMENT_LINE_INVALID');
    assert.deepEqual(await businessFingerprint(c.db), beforeNoChange);
    // 按包/吨 legacy 行夹带桶结构 → 422 BUCKET_NOT_ALLOWED，零写入。
    const illegalBuckets = await c.post({
      ...(await c.input({ packages: -1, weightGrams: -300_000 })),
      lines: [
        {
          originalLineId: lineId,
          packages: 1,
          weightGrams: 300_000,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }],
        },
      ],
    });
    assert.equal(illegalBuckets.status, 422, JSON.stringify(illegalBuckets.body));
    assert.equal(illegalBuckets.body.code, 'BUCKET_NOT_ALLOWED');
    assert.deepEqual(await businessFingerprint(c.db), beforeNoChange);
    // t39/R38-M1：legacy 包/吨行必须与入库/现代/未发货包吨分支使用同一 hasRequestedBuckets 判据——
    // 携带 ≥1 个有效 bucketGroups（F16/F17 完整实际库存身份）同样 422 BUCKET_NOT_ALLOWED，且 businessFingerprint 零写入。
    const validGroups = [{ batchId: null, grade: null, amounts: [[300000, 1]] as Array<[number, number]> }];
    const illegalGroups = await c.post({
      ...(await c.input({ packages: -1, weightGrams: -300_000 })),
      lines: [
        {
          originalLineId: lineId,
          packages: 1,
          weightGrams: 300_000,
          bucketGroups: validGroups,
        },
      ],
    });
    assert.equal(illegalGroups.status, 422, JSON.stringify(illegalGroups.body));
    assert.equal(illegalGroups.body.code, 'BUCKET_NOT_ALLOWED');
    assert.match(String(illegalGroups.body.message), /这行按包数和吨数登记，请直接填写更正后的包数和总吨数。/);
    assert.deepEqual(await businessFingerprint(c.db), beforeNoChange);
    // buckets 与 bucketGroups 并存（两者各为合法形态）同样被统一判据拒绝为 BUCKET_NOT_ALLOWED，零写入。
    const coexist = await c.post({
      ...(await c.input({ packages: -1, weightGrams: -300_000 })),
      lines: [
        {
          originalLineId: lineId,
          packages: 1,
          weightGrams: 300_000,
          buckets: [{ batchId: null, grade: null, pieceWeightGrams: 300000, pieces: 1 }],
          bucketGroups: validGroups,
        },
      ],
    });
    assert.equal(coexist.status, 422, JSON.stringify(coexist.body));
    assert.equal(coexist.body.code, 'BUCKET_NOT_ALLOWED');
    assert.deepEqual(await businessFingerprint(c.db), beforeNoChange);
    // bucketGroups: [] 在契约层即被 bucketGroupsSchema.min(1) 拒绝（422 VALIDATION_ERROR，零写入，不会静默接受）。
    const emptyGroups = await c.post({
      ...(await c.input({ packages: -1, weightGrams: -300_000 })),
      lines: [
        {
          originalLineId: lineId,
          packages: 1,
          weightGrams: 300_000,
          bucketGroups: [],
        },
      ],
    });
    assert.equal(emptyGroups.status, 422, JSON.stringify(emptyGroups.body));
    assert.equal(emptyGroups.body.code, 'VALIDATION_ERROR');
    assert.deepEqual(await businessFingerprint(c.db), beforeNoChange);
  } finally {
    await c.dispose();
  }
});

test('R1-F08 缺失现代发货证据的现代出库单仍 409 ORIGINAL_EVIDENCE_MISSING（不被 legacy 通道误放行）', async () => {
  const c = await correctionFixture('outbound');
  try {
    await c.db.run('DELETE FROM outbound_shipment_lines');
    await c.db.run('DELETE FROM outbound_shipments');
    const before = await businessFingerprint(c.db);
    const response = await c.post(await c.input({ packages: -1, weightGrams: -300_000 }));
    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.code, 'ORIGINAL_EVIDENCE_MISSING');
    assert.deepEqual(await businessFingerprint(c.db), before);
  } finally {
    await c.dispose();
  }
});
