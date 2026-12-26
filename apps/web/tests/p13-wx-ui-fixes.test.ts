import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { ShipmentList } from '@wms/contracts';
import {
  batchGradeTitle,
  batchGradeText,
  planBatchGradeText,
  stagedBatchGradeTitle,
  stagedBatchGradeText,
} from '../src/features/work-list/format';
import {
  bucketPiecesOf,
  correctionTotals,
  type CorrectionBucket,
  type CorrectionLine,
} from '../src/features/corrections/fields';
import {
  correctionBucketBatchLabel,
  correctionBucketGradeLabel,
  correctionBucketKey,
} from '../src/features/corrections/bucket-identity';

const BATCH_A = '11111111-1111-4111-8111-111111111111';
const BATCH_B = '22222222-2222-4222-8222-222222222222';
const quantity = (packages: number) => ({ packages, weightGrams: packages * 305000 });
const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

function bucket(
  batchId: string | null,
  grade: string | null,
  pieces: number,
  batchNo: string | null = null,
): CorrectionBucket {
  return {
    batchId,
    batchNo,
    grade,
    pieceWeightGrams: 305000,
    original: quantity(pieces),
    effective: quantity(pieces),
  };
}

test('F-03 更正桶键含 batchId/grade/件重：同重不同批/级不串值，提交/汇总/初始化一致', () => {
  const excellent = bucket(BATCH_A, '优等品', 2, 'A-实际批号');
  const qualified = bucket(BATCH_A, '合格品', 1, 'A-实际批号');
  const otherBatch = bucket(BATCH_B, '优等品', 1, 'B-实际批号');
  const unbatched = bucket(null, null, 1);
  const keys = [excellent, qualified, otherBatch, unbatched].map(correctionBucketKey);
  assert.equal(new Set(keys).size, 4, '四个同重桶必须得到不同表单键');
  assert.notEqual(
    correctionBucketKey(excellent),
    correctionBucketKey(qualified),
    '同批不同级同重不得碰撞',
  );
  assert.notEqual(
    correctionBucketKey(excellent),
    correctionBucketKey(otherBatch),
    '不同批同重同等级不得碰撞',
  );
  assert.equal(correctionBucketKey({ ...excellent }), correctionBucketKey(excellent));

  // 初始值以完整桶键回填原桶有效件数。
  assert.deepEqual(bucketPiecesOf([excellent, qualified, otherBatch, unbatched]), {
    [correctionBucketKey(excellent)]: 2,
    [correctionBucketKey(qualified)]: 1,
    [correctionBucketKey(otherBatch)]: 1,
    [correctionBucketKey(unbatched)]: 1,
  });

  const line = {
    measureMode: 'piece_weight',
    buckets: [excellent, qualified, otherBatch, unbatched],
    shipments: [
      {
        shipmentLineId: '1',
        seq: 1,
        vehicleNo: '苏F80807',
        shippedAt: '2026-12-19T00:00:00.000Z',
        effectiveBusinessDate: null,
        original: quantity(5),
        effective: quantity(5),
        buckets: [excellent, qualified, otherBatch, unbatched],
      },
    ],
  } as unknown as CorrectionLine;

  // 只改其中两个同重桶的更正后件数：互不串值，汇总按各自桶件重计算。
  const totals = correctionTotals(line, {
    bucketPieces: {
      [correctionBucketKey(excellent)]: 1,
      [correctionBucketKey(qualified)]: 2,
      [correctionBucketKey(otherBatch)]: 0,
      [correctionBucketKey(unbatched)]: 3,
    },
  });
  assert.deepEqual(totals, { packages: 6, weightGrams: 6 * 305000 });

  // 仅填「同重不同级」桶，绝不会命中同重另一桶的旧值。
  const onlyQualified = correctionTotals(line, {
    bucketPieces: { [correctionBucketKey(qualified)]: 2 },
  });
  assert.deepEqual(onlyQualified, { packages: 2, weightGrams: 2 * 305000 });
});

test('F-03 更正可访问名称按实际桶批/级区分；发货记录桶 rowKey 用完整桶键', () => {
  const excellent = bucket(BATCH_A, '优等品', 2, 'A-实际批号');
  const qualified = bucket(BATCH_A, '合格品', 1, 'A-实际批号');
  const otherBatch = bucket(BATCH_B, '优等品', 1, 'B-实际批号');
  const unbatched = bucket(null, null, 1);
  const labels = [excellent, qualified, otherBatch, unbatched].map(
    (item) => `${correctionBucketBatchLabel(item)} · ${correctionBucketGradeLabel(item)}`,
  );
  // master 的更正输入可访问名称 =「件重 千克 更正后件数（批号标签 · 等级标签）」，
  // 由 fields.tsx 用 correctionBucketBatchLabel/correctionBucketGradeLabel 组装（不显示 UUID）。
  const fieldsSource = source('../src/features/corrections/fields.tsx');
  assert.ok(fieldsSource.includes("afterPieces: '更正后件数'"));
  assert.ok(
    fieldsSource.includes(
      '${gramsToKilograms(bucket.pieceWeightGrams)} 千克 ${text.afterPieces}（${correctionBucketBatchLabel(bucket)} · ${correctionBucketGradeLabel(bucket)}）',
    ),
    '更正输入可访问名称须保留「件重 千克 更正后件数（批号 · 等级）」模板',
  );
  assert.ok(labels[0]!.includes('A-实际批号') && labels[0]!.includes('优等品'));
  assert.ok(labels[1]!.includes('合格品'));
  assert.ok(labels[2]!.includes('B-实际批号'));
  assert.ok(labels[3]!.includes('未分批') && labels[3]!.includes('未分级'));
  assert.notEqual(labels[0], labels[1], '同重不同等级的可访问名称不同');
  assert.notEqual(labels[0], labels[2], '同重同等级不同实际批号的可访问名称不同（可辨）');
  assert.notEqual(labels[0], labels[3], '已分批与未分批的可访问名称不同');
  // P13-WX R3：界面/可访问名称显示实际批号，绝不回显内部 batchId UUID。
  for (const label of labels)
    assert.ok(!label.includes(BATCH_A) && !label.includes(BATCH_B), `可访问名称不得包含内部 UUID：${label}`);
  // 缺批号旧数据：有 batchId 但无 batchNo → 明确显示不可辨状态，不伪造批号。
  const missing = bucket(BATCH_B, '优等品', 1, null);
  const missingLabel = `${correctionBucketBatchLabel(missing)} · ${correctionBucketGradeLabel(missing)}`;
  assert.equal(correctionBucketBatchLabel(missing), '批号缺失');
  assert.ok(missingLabel.includes('批号缺失'));
  assert.ok(!missingLabel.includes(BATCH_B));
  assert.equal(correctionBucketBatchLabel(unbatched), '未分批');
  assert.equal(correctionBucketGradeLabel(unbatched), '未分级');
  assert.equal(correctionBucketBatchLabel(excellent), 'A-实际批号');
  assert.equal(correctionBucketBatchLabel(otherBatch), 'B-实际批号');
  // 旧快照未提供 batchNo 字段时同样显示「批号缺失」：不伪造批号、不显示内部 UUID、不写「已分批」。
  assert.equal(correctionBucketBatchLabel({ batchId: BATCH_A }), '批号缺失');
  assert.ok(!correctionBucketBatchLabel({ batchId: BATCH_A }).includes(BATCH_A));

  // 发货记录桶行键在 master 内联为「batchId:grade:件重」，同重不同批/级必须唯一。
  const shipmentSource = source('../src/features/outbound/shipment-records.tsx');
  assert.ok(
    shipmentSource.includes(
      "rowKey={(bucket) => `${bucket.batchId ?? ''}:${bucket.grade ?? ''}:${bucket.pieceWeightGrams}`}",
    ),
    '发货记录桶 rowKey 须使用完整实际桶键（batchId + grade + 件重）',
  );
  type ShipmentBucket = ShipmentList['items'][number]['lines'][number]['buckets'][number];
  const shipmentBuckets = [
    { batchId: BATCH_A, batchNo: 'A-1', grade: '优等品', pieceWeightGrams: 305000 },
    { batchId: BATCH_A, batchNo: 'A-1', grade: '合格品', pieceWeightGrams: 305000 },
    { batchId: BATCH_B, batchNo: 'B-1', grade: '优等品', pieceWeightGrams: 305000 },
    { batchId: null, batchNo: null, grade: null, pieceWeightGrams: 305000 },
  ] as ShipmentBucket[];
  const shipmentKeys = shipmentBuckets.map(
    (item) => `${item.batchId ?? ''}:${item.grade ?? ''}:${item.pieceWeightGrams}`,
  );
  assert.equal(new Set(shipmentKeys).size, 4, '发货记录同重不同批/级桶行键必须唯一');
});

test('F-06 工作清单非 select 项显示未确认实物批/级；select 显示实际桶；暂存行不沿用计划行批/级', () => {
  // R3 设计审查：窄列可见短文案「未确认」，绝非「未分批」；完整说明保留在 title/aria 提示常量。
  const unconfirmed = '未确认';
  const unconfirmedHint = '预填，未确认实物批次/等级';
  // 历史/旧版快照即使带计划行 batchNo/grade，扫码与手输也不得显示成已确认实物批次。
  assert.equal(batchGradeText({ entryMethod: 'scan', batchNo: '计划批号', grade: '优等品' }), unconfirmed);
  assert.equal(batchGradeText({ entryMethod: 'manual', batchNo: null, grade: null }), unconfirmed);
  assert.notEqual(unconfirmed, '未分批');
  assert.ok(!unconfirmed.includes('未分批'));
  assert.equal(batchGradeTitle({ entryMethod: 'scan', batchNo: '计划批号', grade: '优等品' }), unconfirmedHint);
  assert.equal(batchGradeTitle({ entryMethod: 'manual', batchNo: null, grade: null }), unconfirmedHint);
  // 只有 select 实际桶来源展示实际批号/等级（未分批是实际桶事实）。
  assert.equal(batchGradeText({ entryMethod: 'select', batchNo: 'P13-A2', grade: '优等品' }), 'P13-A2 · 优等品');
  assert.equal(batchGradeText({ entryMethod: 'select', batchNo: null, grade: null }), '未分批');
  assert.equal(batchGradeTitle({ entryMethod: 'select', batchNo: 'P13-A2', grade: '优等品' }), 'P13-A2 · 优等品');

  // 计划行留空是“该维度不限”，不是“只选未分批/未分级”。
  assert.equal(planBatchGradeText({ batchNo: null, grade: null }), '批次不限 · 等级不限');
  assert.equal(planBatchGradeText({ batchNo: 'P13-A', grade: null }), 'P13-A · 等级不限');

  // 暂存新增/换包行：条码/手输显示未确认；select 只显示本次输入的实际桶来源，不读取计划行批/级。
  assert.equal(stagedBatchGradeText({ entryMethod: 'manual', bucket: null }), unconfirmed);
  assert.equal(
    stagedBatchGradeText({ entryMethod: 'scan', bucket: null }),
    unconfirmed,
  );
  assert.equal(
    stagedBatchGradeText({
      entryMethod: 'select',
      bucket: { batchId: BATCH_A, grade: '优等品', pieceWeightGrams: 305000 },
    }),
    '实际桶 · 已分批 · 优等品',
  );
  assert.equal(
    stagedBatchGradeText({
      entryMethod: 'select',
      bucket: { batchId: null, grade: null, pieceWeightGrams: 305000 },
    }),
    '实际桶 · 未分批 · 未分级',
  );
  assert.equal(stagedBatchGradeText({ entryMethod: 'manual', bucket: null }), unconfirmed);
  assert.equal(stagedBatchGradeText({ entryMethod: 'scan', bucket: null }), unconfirmed);
  assert.equal(stagedBatchGradeTitle({ entryMethod: 'manual', bucket: null }), unconfirmedHint);
  assert.equal(stagedBatchGradeTitle({ entryMethod: 'scan', bucket: null }), unconfirmedHint);
  assert.equal(
    stagedBatchGradeTitle({
      entryMethod: 'select',
      bucket: { batchId: BATCH_A, grade: '优等品', pieceWeightGrams: 305000 },
    }),
    '实际桶 · 已分批 · 优等品',
  );
});
