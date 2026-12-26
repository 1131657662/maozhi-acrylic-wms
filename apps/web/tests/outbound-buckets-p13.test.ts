import assert from 'node:assert/strict';
import test from 'node:test';
import type { OutboundBucketOptionsLine } from '@wms/contracts';
import {
  bucketInputLabel,
  selectedBucketAllocations,
  selectedBucketTotals,
} from '../src/features/outbound/bucket-picker';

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

test('P13-WX D3 Web 桶提交：allocations 取每个候选桶自己的实际 batchId/grade/件重，不取行级计划值', () => {
  const values = {
    [options.buckets[0]!.id]: 1,
    [options.buckets[1]!.id]: null,
    [options.buckets[2]!.id]: 2,
  };
  assert.deepEqual(selectedBucketAllocations(options, values), [
    { batchId: BATCH_A, grade: '优等品', pieceWeightGrams: 305000, pieces: 1 },
    { batchId: BATCH_B, grade: '优等品', pieceWeightGrams: 305000, pieces: 2 },
  ]);
  // 行级计划值为空时，提交的批次/等级也必须来自候选桶自身。
  assert.ok(
    selectedBucketAllocations(options, values).every((bucket) => bucket.batchId !== null),
    '提交的批次必须来自候选桶自身',
  );
  assert.deepEqual(selectedBucketAllocations(options, {}), []);
  assert.deepEqual(selectedBucketTotals(undefined, values), { pieces: 0, grams: 0 });
  assert.deepEqual(selectedBucketAllocations(undefined, values), []);
});

test('P13-WX F-11a 桶输入可访问名称含自身批号/等级：同重不同批/级不重复，并保留原前缀', () => {
  const labels = options.buckets.map((bucket) => bucketInputLabel(0, bucket));
  assert.equal(new Set(labels).size, options.buckets.length, '同重不同批/级的可访问名称必须互不相同');
  assert.ok(labels[0]!.startsWith('本次件数 1 305 '), '保留“本次件数 行序 件重”既有匹配前缀');
  assert.ok(labels[0]!.includes('A-实际批号') && labels[0]!.includes('优等品'));
  assert.ok(labels[1]!.includes('A-实际批号') && labels[1]!.includes('合格品'));
  assert.ok(labels[2]!.includes('B-实际批号') && labels[2]!.includes('优等品'));
  assert.notEqual(labels[0], labels[1]);
  assert.notEqual(labels[0], labels[2]);
  // 未分批/未分级显式标注，且与有批号/等级的标签不同。
  const unbatched = bucketInputLabel(0, {
    batchNo: null,
    grade: null,
    pieceWeightGrams: 305000,
  });
  assert.ok(unbatched.includes('未分批') && unbatched.includes('未分级'));
  assert.notEqual(unbatched, labels[0]);
});
