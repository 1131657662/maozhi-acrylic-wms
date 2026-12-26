import assert from 'node:assert/strict';
import test from 'node:test';
import type { OutboundBucketOptionsLine } from '@wms/contracts';
import {
  bucketBatchLabel,
  bucketGradeLabel,
  bucketIdentityLabel,
  selectedBucketGroups,
  selectedBucketTotals,
} from '../src/features/outbound/bucket-identity';

const BATCH_A = '11111111-1111-4111-8111-111111111111';
const BATCH_B = '22222222-2222-4222-8222-222222222222';

/** 行级计划限制为空（批号/等级均不限）；候选桶为实际库存桶（含同重跨批/跨等级）。 */
const options: OutboundBucketOptionsLine = {
  lineId: 'L1',
  measureMode: 'piece_weight',
  productCode: 'ACR-032',
  productName: '腈纶原料 · 合成样本',
  batchId: null,
  batchNo: null,
  grade: null,
  buckets: [
    {
      id: `L1:${BATCH_A}:优等品:305000`,
      batchId: BATCH_A,
      batchNo: 'A-实际批号',
      grade: '优等品',
      pieceWeightGrams: 305000,
      pieces: 3,
      weightGrams: 915000,
    },
    {
      id: `L1:${BATCH_A}:合格品:305000`,
      batchId: BATCH_A,
      batchNo: 'A-实际批号',
      grade: '合格品',
      pieceWeightGrams: 305000,
      pieces: 2,
      weightGrams: 610000,
    },
    {
      id: `L1:${BATCH_B}:优等品:305000`,
      batchId: BATCH_B,
      batchNo: 'B-实际批号',
      grade: '优等品',
      pieceWeightGrams: 305000,
      pieces: 1,
      weightGrams: 305000,
    },
  ],
};

test('P13-WX D3 Web 桶选择：表单键用完整实际桶键，同重不同批/等级不碰撞', () => {
  const values = {
    [options.buckets[0]!.id]: 1,
    [options.buckets[1]!.id]: 2,
    [options.buckets[2]!.id]: 1,
  };
  // 三段合计 4 件 × 305kg；旧写法只按件重作键会把三行写进同一个键而无法区分。
  assert.deepEqual(selectedBucketTotals(options, values), { pieces: 4, grams: 1_220_000 });
  // 旧件重单键（脏键）不计入，避免历史残值被当成本次选择。
  assert.deepEqual(selectedBucketTotals(options, { '305000': 3 }), { pieces: 0, grams: 0 });
});

test('P13-WX D3 Web 桶提交：bucketGroups 取每个候选桶自己的实际 batchId/grade/件重，不取行级计划值', () => {
  const values = {
    [options.buckets[0]!.id]: 1,
    [options.buckets[1]!.id]: null,
    [options.buckets[2]!.id]: 2,
  };
  assert.deepEqual(selectedBucketGroups(options, values), [
    { batchId: BATCH_A, grade: '优等品', amounts: [[305000, 1]] },
    { batchId: BATCH_B, grade: '优等品', amounts: [[305000, 2]] },
  ]);
  // 行级计划值为空时，提交的批次/等级也必须来自候选桶自身。
  assert.ok(
    selectedBucketGroups(options, values).every((group) => group.batchId !== null),
    '提交的批次必须来自候选桶自身',
  );
  assert.deepEqual(selectedBucketGroups(options, {}), []);
  assert.deepEqual(selectedBucketTotals(undefined, values), { pieces: 0, grams: 0 });
  assert.deepEqual(selectedBucketGroups(undefined, values), []);
});

test('P13-WX F-11a 桶输入可访问名称的身份段含自身批号/等级：同重不同批/级不重复，并保留原前缀', () => {
  // master 的 bucket-picker 以「本次件数 行序 件重 + bucketIdentityLabel(bucket)」组装可访问名称；
  // 前缀由 E2E 覆盖，这里验证 bucketIdentityLabel 输出的身份段（批号/等级）。
  const labels = options.buckets.map((bucket) => bucketIdentityLabel(bucket));
  assert.equal(new Set(labels).size, options.buckets.length, '同重不同批/级的可访问名称必须互不相同');
  assert.ok(labels[0]!.startsWith('批号 '), '保留“批号 … 等级 …”身份前缀');
  assert.ok(labels[0]!.includes('A-实际批号') && labels[0]!.includes('优等品'));
  assert.ok(labels[1]!.includes('A-实际批号') && labels[1]!.includes('合格品'));
  assert.ok(labels[2]!.includes('B-实际批号') && labels[2]!.includes('优等品'));
  assert.notEqual(labels[0], labels[1]);
  assert.notEqual(labels[0], labels[2]);
  // 未分批/未分级显式标注，且与有批号/等级的标签不同。
  const unbatched = bucketIdentityLabel({ batchId: null, batchNo: null, grade: null });
  assert.ok(unbatched.includes('未分批') && unbatched.includes('未分级'));
  assert.notEqual(unbatched, labels[0]);
  // 有批次但缺批号快照：明确显示「批号缺失」，不显示内部 UUID，也不伪造批号。
  assert.equal(bucketBatchLabel({ batchId: BATCH_A, batchNo: null }), '批号缺失');
  assert.equal(bucketGradeLabel({ grade: null }), '未分级');
  assert.ok(!bucketIdentityLabel({ batchId: BATCH_A, batchNo: null, grade: '优等品' }).includes(BATCH_A));
});
