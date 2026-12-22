import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { CorrectionSummary } from '@wms/contracts';
import { correctionBucketKey } from '../src/features/corrections/bucket-identity';
import {
  correctionSubmitPlan,
  isCorrectionLineChanged,
  type CorrectionLineInput,
} from '../src/features/corrections/changed-lines';

type BucketLike = {
  batchId: string | null;
  batchNo?: string | null;
  grade: string | null;
  pieceWeightGrams: number;
  original: { packages: number; weightGrams: number };
  effective: { packages: number; weightGrams: number };
};

function bucket(
  pieceWeightGrams: number,
  effectivePackages: number,
  batchId: string | null = null,
  grade: string | null = null,
  batchNo: string | null = null,
): BucketLike {
  return {
    batchId,
    batchNo,
    grade,
    pieceWeightGrams,
    original: { packages: effectivePackages, weightGrams: effectivePackages * pieceWeightGrams },
    effective: { packages: effectivePackages, weightGrams: effectivePackages * pieceWeightGrams },
  };
}

function packageLine(id: string, packages: number, weightGrams: number, shipments?: unknown[]) {
  return {
    originalLineId: id,
    measureMode: 'package_tonne' as const,
    original: { packages, weightGrams },
    effective: { packages, weightGrams },
    buckets: [],
    ...(shipments ? { shipments } : {}),
  };
}

function pieceLine(id: string, buckets: BucketLike[], shipments?: unknown[]) {
  const packages = buckets.reduce((sum, item) => sum + item.effective.packages, 0);
  const weightGrams = buckets.reduce((sum, item) => sum + item.effective.packages * item.pieceWeightGrams, 0);
  return {
    originalLineId: id,
    measureMode: 'piece_weight' as const,
    original: { packages, weightGrams },
    effective: { packages, weightGrams },
    buckets,
    ...(shipments ? { shipments } : {}),
  };
}

function summary(lines: unknown[]): CorrectionSummary {
  return { lines } as unknown as CorrectionSummary;
}

function valuesFor(buckets: BucketLike[], overrides: Record<string, number | null> = {}): Record<string, number | null> {
  return {
    ...Object.fromEntries(buckets.map((item) => [correctionBucketKey(item), item.effective.packages])),
    ...overrides,
  };
}

const pieceBuckets = [bucket(100000, 1), bucket(200000, 1), bucket(300000, 1)]; // 3 件 / 600000g
const pieceInput = (overrides: Record<string, number | null> = {}, extra: Partial<CorrectionLineInput> = {}) => ({
  shipmentLineId: 's1',
  bucketPieces: valuesFor(pieceBuckets, overrides),
  ...extra,
});
const pieceSummary = summary([
  pieceLine('L1', pieceBuckets, [
    {
      shipmentLineId: 's1',
      original: { packages: 3, weightGrams: 600000 },
      effective: { packages: 3, weightGrams: 600000 },
      buckets: pieceBuckets,
    },
  ]),
]);

test('F08 Web 更正行变化：按包/吨行比较包数与吨数；相同→未变化，改包数/改吨数/清零→变化', () => {
  const source = packageLine('L1', 2, 605000); // 2 包 / 0.6050 吨
  const initial = summary([source]);
  // 初始值完全一致（表单初始为吨：0.605）→ 未变化。
  assert.equal(isCorrectionLineChanged(source, { packages: 2, weightTonnes: 0.605 }), false);
  assert.equal(isCorrectionLineChanged(source, { packages: 2.0, weightTonnes: 0.605 }), false);
  assert.deepEqual(correctionSubmitPlan(initial, { lines: [{ packages: 2, weightTonnes: 0.605 }] }), {
    lines: [],
    packagesDelta: 0,
    gramsDelta: 0,
  });
  // 仅改包数 → 变化，吨数保持原值。
  assert.equal(isCorrectionLineChanged(source, { packages: 3, weightTonnes: 0.605 }), true);
  const onlyPackages = correctionSubmitPlan(initial, { lines: [{ packages: 3, weightTonnes: 0.605 }] });
  assert.deepEqual(onlyPackages, {
    lines: [{ originalLineId: 'L1', packages: 3, weightGrams: 605000 }],
    packagesDelta: 1,
    gramsDelta: 0,
  });
  // 仅改吨数 → 变化，包数保持原值。
  assert.equal(isCorrectionLineChanged(source, { packages: 2, weightTonnes: 0.7 }), true);
  assert.deepEqual(correctionSubmitPlan(initial, { lines: [{ packages: 2, weightTonnes: 0.7 }] }).lines, [
    { originalLineId: 'L1', packages: 2, weightGrams: 700000 },
  ]);
  // 清零也是真实变化（允许更正到 0 包 / 0 吨）。
  assert.equal(isCorrectionLineChanged(source, { packages: 0, weightTonnes: 0 }), true);
  assert.deepEqual(correctionSubmitPlan(initial, { lines: [{ packages: 0, weightTonnes: 0 }] }), {
    lines: [{ originalLineId: 'L1', packages: 0, weightGrams: 0 }],
    packagesDelta: -2,
    gramsDelta: -605000,
  });
});

test('F08 Web 更正行变化：只改原因/业务日期/空行输入不含行变化 → 不生成提交行（全未变化不提交空更正）', () => {
  const initial = summary([
    packageLine('L1', 2, 605000),
    packageLine('L2', 1, 302500),
  ]);
  // 两行都保持初始值：仅改原因（reason 不在行比较内）、业务日期同理 → lines 为空。
  const unchanged = correctionSubmitPlan(initial, {
    lines: [
      { packages: 2, weightTonnes: 0.605 },
      { packages: 1, weightTonnes: 0.3025 },
    ],
  });
  assert.deepEqual(unchanged, { lines: [], packagesDelta: 0, gramsDelta: 0 });
  // 行输入全空/undefined 且有效值非零 → 是真实“更正到 0”，不是未变化。
  assert.equal(isCorrectionLineChanged(packageLine('L1', 2, 605000), {}), true);
  // 有效值本来就是 0 且空输入 → 无变化。
  assert.equal(isCorrectionLineChanged(packageLine('L0', 0, 0), {}), false);
  assert.equal(isCorrectionLineChanged(packageLine('L0', 0, 0), { packages: 0, weightTonnes: 0 }), false);
});

test('F08 Web 更正行变化：件重行桶件数全等于当前有效值→未变化；任一桶变化、或未填写者按 0→变化', () => {
  const source = pieceBuckets[0]!;
  const line = pieceLine('L1', pieceBuckets, [
    { shipmentLineId: 's1', original: { packages: 3, weightGrams: 600000 }, effective: { packages: 3, weightGrams: 600000 }, buckets: pieceBuckets },
  ]);
  assert.equal(isCorrectionLineChanged(line, pieceInput()), false);
  assert.deepEqual(correctionSubmitPlan(pieceSummary, { lines: [pieceInput()] }), {
    lines: [],
    packagesDelta: 0,
    gramsDelta: 0,
  });
  // 单个桶少 1 件 → 变化；提交的 bucketGroups 仍全量列出原桶（含未改/为 0 的桶）。
  const oneLess = correctionSubmitPlan(pieceSummary, {
    lines: [pieceInput({ [correctionBucketKey(pieceBuckets[0]!)]: 0 })],
  });
  assert.equal(oneLess.lines.length, 1);
  assert.deepEqual(oneLess.lines[0]!.bucketGroups, [
    { batchId: null, grade: null, amounts: [[100000, 0], [200000, 1], [300000, 1]] },
  ]);
  assert.equal(oneLess.lines[0]!.packages, 2);
  assert.equal(oneLess.lines[0]!.weightGrams, 500000);
  assert.equal(oneLess.packagesDelta, -1);
  assert.equal(oneLess.gramsDelta, -100000);
  // 部分桶未填写=0（未列出=0 语义）：即使行总件数巧合相同，逐桶不同也算变化。
  const partial = correctionSubmitPlan(pieceSummary, {
    lines: [{ shipmentLineId: 's1', bucketPieces: { [correctionBucketKey(pieceBuckets[1]!)]: 3 } }],
  });
  assert.equal(partial.lines.length, 1);
  assert.deepEqual(partial.lines[0]!.bucketGroups, [
    { batchId: null, grade: null, amounts: [[100000, 0], [200000, 3], [300000, 0]] },
  ]);
  // 有效值非零，空输入 → 变化（更正为 0）。
  assert.equal(isCorrectionLineChanged(line, { shipmentLineId: 's1' }), true);
  assert.equal(source.pieceWeightGrams, 100000);
});

test('F08 Web 更正行变化：仅逐桶重分配、行总件数/总重量都不变 → 仍算变化并原桶全量提交（含 0）', () => {
  const line = pieceLine('L1', pieceBuckets, [
    { shipmentLineId: 's1', original: { packages: 3, weightGrams: 600000 }, effective: { packages: 3, weightGrams: 600000 }, buckets: pieceBuckets },
  ]);
  const inputs: CorrectionLineInput = {
    shipmentLineId: 's1',
    bucketPieces: {
      [correctionBucketKey(pieceBuckets[0]!)]: 0,
      [correctionBucketKey(pieceBuckets[1]!)]: 3,
      [correctionBucketKey(pieceBuckets[2]!)]: 0,
    },
  };
  // 行总件数 3=3、总重量 600000=600000，但桶分布不同（原 [1,1,1] → [0,3,0]）。
  assert.equal(isCorrectionLineChanged(line, inputs), true);
  const plan = correctionSubmitPlan(summary([line]), { lines: [inputs] });
  assert.equal(plan.lines.length, 1);
  assert.equal(plan.packagesDelta, 0);
  assert.equal(plan.gramsDelta, 0);
  assert.deepEqual(plan.lines[0], {
    originalLineId: 'L1',
    shipmentLineId: 's1',
    packages: 3,
    weightGrams: 600000,
    bucketGroups: [{ batchId: null, grade: null, amounts: [[100000, 0], [200000, 3], [300000, 0]] }],
  });
});

test('F08 Web 更正行变化：混合多行只提交变化行；未变化行不发；全变/全未变均正确', () => {
  const b2 = [bucket(305500, 1), bucket(306000, 1)];
  const initial = summary([
    packageLine('P1', 2, 605000),
    packageLine('P2', 1, 302500),
    pieceLine('B1', pieceBuckets, [
      { shipmentLineId: 's1', original: { packages: 3, weightGrams: 600000 }, effective: { packages: 3, weightGrams: 600000 }, buckets: pieceBuckets },
    ]),
    pieceLine('B2', b2, [
      { shipmentLineId: 's2', original: { packages: 2, weightGrams: 611500 }, effective: { packages: 2, weightGrams: 611500 }, buckets: b2 },
    ]),
  ]);
  // 只改第 1 行包数 + 第 3 行仅逐桶重分配；第 2 行、第 4 行保持初始值。
  const mixed = correctionSubmitPlan(initial, {
    lines: [
      { packages: 3, weightTonnes: 0.605 },
      { packages: 1, weightTonnes: 0.3025 },
      pieceInput({ [correctionBucketKey(pieceBuckets[0]!)]: 0, [correctionBucketKey(pieceBuckets[1]!)]: 3, [correctionBucketKey(pieceBuckets[2]!)]: 0 }),
      { shipmentLineId: 's2', bucketPieces: valuesFor(b2) },
    ],
  });
  assert.deepEqual(
    mixed.lines.map((line) => line.originalLineId),
    ['P1', 'B1'],
  );
  assert.deepEqual(mixed.lines[0], { originalLineId: 'P1', packages: 3, weightGrams: 605000 });
  assert.deepEqual(mixed.lines[1]!.bucketGroups, [
    { batchId: null, grade: null, amounts: [[100000, 0], [200000, 3], [300000, 0]] },
  ]);
  assert.equal(mixed.lines.some((line) => line.originalLineId === 'P2' || line.originalLineId === 'B2'), false);
  assert.deepEqual([mixed.packagesDelta, mixed.gramsDelta], [1, 0]);

  // 全变：四行都提交，顺序与原单行一致。
  const all = correctionSubmitPlan(initial, {
    lines: [
      { packages: 3, weightTonnes: 0.605 },
      { packages: 2, weightTonnes: 0.3025 },
      pieceInput({ [correctionBucketKey(pieceBuckets[0]!)]: 2 }),
      { shipmentLineId: 's2', bucketPieces: valuesFor(b2, { [correctionBucketKey(b2[0]!)]: 0 }) },
    ],
  });
  assert.deepEqual(
    all.lines.map((line) => line.originalLineId),
    ['P1', 'P2', 'B1', 'B2'],
  );
  assert.deepEqual(all.lines[2]!.bucketGroups, [
    { batchId: null, grade: null, amounts: [[100000, 2], [200000, 1], [300000, 1]] },
  ]);
  assert.deepEqual(all.lines[3]!.bucketGroups, [
    { batchId: null, grade: null, amounts: [[305500, 0], [306000, 1]] },
  ]);
  assert.equal(all.lines[2]!.packages, 4);
  assert.equal(all.lines[2]!.weightGrams, 700000);
  // 行差额合计：P1 +1包/0g、P2 +1包/0g、B1 +1包/+100000g、B2 -1包/-305500g。
  assert.deepEqual([all.packagesDelta, all.gramsDelta], [1 + 1 + 1 - 1, 100000 - 305500]);

  // 全未变：零行。
  const none = correctionSubmitPlan(initial, {
    lines: [
      { packages: 2, weightTonnes: 0.605 },
      { packages: 1, weightTonnes: 0.3025 },
      pieceInput(),
      { shipmentLineId: 's2', bucketPieces: valuesFor(b2) },
    ],
  });
  assert.deepEqual(none, { lines: [], packagesDelta: 0, gramsDelta: 0 });
});

test('F08 Web 更正行变化：同件重不同批号/等级按完整桶键独立比较，未变化批/级不误判、不串值', () => {
  const b1 = bucket(305500, 1, 'batch-1', '优等品', 'B-001');
  const b2 = bucket(305500, 1, 'batch-2', '协议品', 'B-002');
  const line = pieceLine('L1', [b1, b2], [
    { shipmentLineId: 's1', original: { packages: 2, weightGrams: 611000 }, effective: { packages: 2, weightGrams: 611000 }, buckets: [b1, b2] },
  ]);
  const initial = summary([line]);
  assert.equal(isCorrectionLineChanged(line, { shipmentLineId: 's1', bucketPieces: valuesFor([b1, b2]) }), false);
  // 只把 batch-1/优等品的 305.5 改为 0；batch-2/协议品的同件重仍为 1 → 变化且全量原桶列表保留两条实际身份。
  const plan = correctionSubmitPlan(initial, {
    lines: [{ shipmentLineId: 's1', bucketPieces: valuesFor([b1, b2], { [correctionBucketKey(b1)]: 0 }) }],
  });
  assert.equal(plan.lines.length, 1);
  assert.deepEqual(plan.lines[0]!.bucketGroups, [
    { batchId: 'batch-1', grade: '优等品', amounts: [[305500, 0]] },
    { batchId: 'batch-2', grade: '协议品', amounts: [[305500, 1]] },
  ]);
  assert.deepEqual([plan.packagesDelta, plan.gramsDelta], [-1, -305500]);
});

test('F08 Web 更正行变化：多发货批次按所选批次当前有效值比较；切换批次未改数→未变化，改动→仅提交该批次行', () => {
  const s1 = { shipmentLineId: 's1', seq: 1, original: { packages: 2, weightGrams: 605000 }, effective: { packages: 2, weightGrams: 605000 }, buckets: [] };
  const s2 = { shipmentLineId: 's2', seq: 2, original: { packages: 3, weightGrams: 900000 }, effective: { packages: 3, weightGrams: 900000 }, buckets: [] };
  const line = packageLine('L1', 5, 1505000, [s1, s2]);
  const initial = summary([line]);
  // 选择第 2 次发货且数值等于第 2 次当前有效值 → 不是变化（不提交 0 差额行）。
  assert.equal(isCorrectionLineChanged(line, { shipmentLineId: 's2', packages: 3, weightTonnes: 0.9 }), false);
  assert.deepEqual(
    correctionSubmitPlan(initial, {
      lines: [{ shipmentLineId: 's2', packages: 3, weightTonnes: 0.9 }],
    }),
    { lines: [], packagesDelta: 0, gramsDelta: 0 },
  );
  // 选择第 2 次发货并改为 2 包 / 0.9 吨 → 变化，只提交该行且带 shipmentLineId=s2；差额相对第 2 次有效值 -1 包。
  const plan = correctionSubmitPlan(initial, {
    lines: [{ shipmentLineId: 's2', packages: 2, weightTonnes: 0.9 }],
  });
  assert.deepEqual(plan.lines, [{ originalLineId: 'L1', shipmentLineId: 's2', packages: 2, weightGrams: 900000 }]);
  assert.deepEqual([plan.packagesDelta, plan.gramsDelta], [-1, 0]);
});
