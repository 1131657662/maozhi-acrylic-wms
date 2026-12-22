import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { OutboundBucketOption, OutboundBucketOptionsLine } from '@wms/contracts';
import {
  bucketBatchLabel,
  bucketGradeLabel,
  bucketInputError,
  bucketKey,
  selectedBucketCount,
  selectedBucketGroups,
  selectedBucketTotals,
} from '../src/features/outbound/bucket-identity';
import {
  correctionBucketBatchLabel,
  correctionBucketGradeLabel,
  correctionBucketGroupsFrom,
  correctionBucketKey,
  type CorrectionBucketIdentity,
} from '../src/features/corrections/bucket-identity';

function bucket(
  lineId: string,
  batchId: string | null,
  batchNo: string | null,
  grade: string | null,
  pieceWeightGrams: number,
  pieces: number,
): OutboundBucketOption {
  return {
    id: `${lineId}:${batchId ?? ''}:${grade ?? ''}:${pieceWeightGrams}`,
    batchId,
    batchNo,
    grade,
    pieceWeightGrams,
    pieces,
    weightGrams: pieces * pieceWeightGrams,
  };
}

function optionsOf(buckets: OutboundBucketOption[]): OutboundBucketOptionsLine {
  return {
    lineId: 'l1',
    measureMode: 'piece_weight',
    productCode: 'P-1',
    productName: '腈纶短纤',
    // 计划行限制（仅作 D3 限制条件，不是实际库存身份来源）
    batchId: 'plan-batch',
    batchNo: 'PLAN-BATCH',
    grade: '优等品',
    buckets,
  };
}

const buckets = [
  bucket('l1', 'b1', 'B-001', '优等品', 305500, 2),
  bucket('l1', 'b2', 'B-002', '协议品', 305500, 1),
  bucket('l1', 'b2', 'B-002', '协议品', 306000, 3),
  bucket('l1', null, null, null, 100000, 4),
];

test('R1 F17 出库选择器：完整实际桶键来自实际库存（批号+等级+件重），同件重不同批号/等级不碰撞', () => {
  const [b1, b2] = buckets;
  // 同为 305.5kg，但实际批号/等级不同 → 键不同、各自独立。
  assert.notEqual(bucketKey(b1!), bucketKey(b2!));
  assert.equal(bucketKey(b1!), 'l1:b1:优等品:305500');
  assert.equal(bucketKey(b2!), 'l1:b2:协议品:305500');
  // 展示取实际桶自己的批号/等级，不显示 UUID、不套用计划行的 PLAN-BATCH/优等品。
  assert.equal(bucketBatchLabel(b1!), 'B-001');
  assert.equal(bucketBatchLabel(b2!), 'B-002');
  assert.equal(bucketGradeLabel(b1!), '优等品');
  assert.equal(bucketGradeLabel(b2!), '协议品');
  // 无批次/无等级、缺批号快照（不伪造、不显示 UUID）。
  assert.equal(bucketBatchLabel(buckets[3]!), '未分批');
  assert.equal(bucketGradeLabel(buckets[3]!), '未分级');
  assert.equal(bucketBatchLabel(bucket('l1', 'b9', null, '优等品', 305500, 1)), '批号缺失');
  assert.equal(bucketBatchLabel(b1!).includes('b1'), false);
});

test('R1 F17 出库选择器：合计只按完整桶键读取；同重不同批/级分别输入互不串', () => {
  const options = optionsOf(buckets);
  const [b1, b2, , unbatched] = buckets;
  // 旧“只按件重”的键 `305500` 不再被读取（即使脏值存在也不计入）。
  assert.deepEqual(selectedBucketTotals(options, { '305500': 99 }), { pieces: 0, grams: 0 });
  // 只填 B-001 的 305.5 → 只计 B-001；B-002 的 305.5 仍为 0。
  assert.deepEqual(selectedBucketTotals(options, { [bucketKey(b1!)]: 1 }), { pieces: 1, grams: 305500 });
  // 分别填写两个 305.5 桶：各自按完整键读取，互不串、也不合并重量。
  assert.deepEqual(selectedBucketTotals(options, { [bucketKey(b1!)]: 1, [bucketKey(b2!)]: 2 }), {
    pieces: 3,
    grams: 305500 * 3,
  });
  assert.equal(selectedBucketCount(options, { [bucketKey(b1!)]: 1, [bucketKey(b2!)]: 2 }), 2);
  // 未分批/未分级的 100kg 桶独立。
  assert.deepEqual(selectedBucketTotals(options, { [bucketKey(unbatched!)]: 4 }), { pieces: 4, grams: 400000 });
});

test('R1 F17 出库提交：只发 bucketGroups，按实际 (batchId,grade) 分组，不按计划行推导；仅含本次所选桶', () => {
  const options = optionsOf(buckets);
  const [b1, b2, b2b, unbatched] = buckets;
  const values = {
    [bucketKey(b1!)]: 1,
    [bucketKey(b2!)]: 1,
    [bucketKey(b2b!)]: 1,
    [bucketKey(unbatched!)]: 2,
    // 未选的桶/脏键不进入提交
    '305500': 9,
  };
  const groups = selectedBucketGroups(options, values);
  assert.deepEqual(groups, [
    { batchId: 'b1', grade: '优等品', amounts: [[305500, 1]] },
    // 同一实际 (b2, 协议品) 的 305.5 与 306 合并进同一组 amounts（不拆多组）。
    { batchId: 'b2', grade: '协议品', amounts: [[305500, 1], [306000, 1]] },
    { batchId: null, grade: null, amounts: [[100000, 2]] },
  ]);
  // 不使用计划行的 batchId/grade 作为实际库存归属。
  assert.equal(groups.some((group) => group.batchId === 'plan-batch'), false);
  assert.equal(groups.some((group) => group.batchId === 'b1' && group.grade === '协议品'), false);
  // 总数与提交明细一致：1+1+1+2 件；重量=各桶自身件重×件数。
  const totals = selectedBucketTotals(options, values);
  assert.equal(totals.pieces, groups.reduce((sum, g) => sum + g.amounts.reduce((n, [, p]) => n + p, 0), 0));
  assert.equal(totals.grams, 305500 + 305500 + 306000 + 2 * 100000);
  // 件数为 0 的桶不提交；只选一个 305.5 时只出现对应实际批号/等级一组。
  assert.deepEqual(selectedBucketGroups(options, { [bucketKey(b1!)]: 1, [bucketKey(b2!)]: 0 }), [
    { batchId: 'b1', grade: '优等品', amounts: [[305500, 1]] },
  ]);
  // 计划限制为空（两维通配）时同样直接取实际桶自身身份。
  const wildcard = optionsOf(buckets.map((b) => ({ ...b })));
  wildcard.batchId = null;
  wildcard.batchNo = null;
  wildcard.grade = null;
  assert.deepEqual(
    selectedBucketGroups(wildcard, { [bucketKey(b2!)]: 2 }).map((g) => [g.batchId, g.grade, g.amounts]),
    [['b2', '协议品', [[305500, 2]]]],
  );
});

test('R1 F17 出库校验：超可用件数/非法输入/超过单行 10,000 桶都在上报前拦截', () => {
  const options = optionsOf(buckets);
  const [b1, b2] = buckets;
  assert.equal(bucketInputError(options, { [bucketKey(b1!)]: 2, [bucketKey(b2!)]: 0 }), null);
  assert.match(bucketInputError(options, { [bucketKey(b1!)]: 3 }) ?? '', /不能超过可用件数/);
  assert.match(bucketInputError(options, { [bucketKey(b2!)]: 2 }) ?? '', /不能超过可用件数/);
  assert.match(bucketInputError(options, { [bucketKey(b1!)]: -1 }) ?? '', /不能超过可用件数/);
  assert.match(bucketInputError(options, { [bucketKey(b1!)]: 1.5 }) ?? '', /不能超过可用件数/);
  // 10,001 个桶被选中（每桶可用 5 件）→ 超过每行 10,000 实际桶限制。
  const many = Array.from({ length: 10_001 }, (_, index) => bucket('l1', 'b1', 'B-001', '优等品', (index + 1) * 100, 5));
  const manyOptions = optionsOf(many);
  const allOne = Object.fromEntries(many.map((b) => [b.id, 1]));
  assert.equal(selectedBucketCount(manyOptions, allOne), 10_001);
  assert.match(bucketInputError(manyOptions, allOne) ?? '', /10000/);
});

test('R1 F17 出站 10,000 桶：分页键完整、全量合计/分组不截断、不丢输入（10,000 通过，10,001 拒绝）', () => {
  const rows = Array.from({ length: 10_000 }, (_, index) => bucket('l1', 'b1', 'B-001', '优等品', (index + 1) * 100, 5));
  const options = optionsOf(rows);
  const first = rows[0]!;
  const last = rows[9_999]!;
  // 只填跨页的两个桶（第 1 页首桶、最后一页末桶）：值按完整桶键保留并参与全量合计。
  const values: Record<string, number> = { [bucketKey(first)]: 1, [bucketKey(last)]: 1 };
  assert.equal(new Set(rows.map(bucketKey)).size, 10_000);
  assert.deepEqual(selectedBucketTotals(options, values), { pieces: 2, grams: 100 + 1_000_000 });
  assert.deepEqual(selectedBucketGroups(options, values), [
    { batchId: 'b1', grade: '优等品', amounts: [[100, 1], [1_000_000, 1]] },
  ]);
  assert.equal(selectedBucketCount(options, values), 2);
  assert.equal(bucketInputError(options, values), null);
  // 全选 10,000 桶：允许，全部进入提交（同一 (b1, 优等品) 一个组内 10,000 个 amounts，不截断）。
  const all = Object.fromEntries(rows.map((b) => [b.id, 1]));
  const allGroups = selectedBucketGroups(options, all);
  assert.equal(allGroups.length, 1);
  assert.equal(allGroups[0]!.amounts.length, 10_000);
  assert.equal(selectedBucketTotals(options, all).pieces, 10_000);
  assert.equal(bucketInputError(options, all), null);
  // 同一件重 305.5 不同批号/等级在 10,000 桶列表中也各自保留独立键与数量。
  const crossed = optionsOf([
    bucket('l1', 'b1', 'B-001', '优等品', 305500, 2),
    bucket('l1', 'b2', 'B-002', '协议品', 305500, 2),
    ...Array.from({ length: 9_998 }, (_, index) =>
      bucket('l1', 'b9', 'B-009', '合格品', (index + 1) * 100, 5),
    ),
  ]);
  const picked = { [crossed.buckets[0]!.id]: 1, [crossed.buckets[1]!.id]: 2 };
  assert.deepEqual(selectedBucketGroups(crossed, picked), [
    { batchId: 'b1', grade: '优等品', amounts: [[305500, 1]] },
    { batchId: 'b2', grade: '协议品', amounts: [[305500, 2]] },
  ]);
  assert.deepEqual(selectedBucketTotals(crossed, picked), { pieces: 3, grams: 305500 * 3 });
});

function correctionBucket(
  batchId: string | null,
  batchNo: string | null,
  grade: string | null,
  pieceWeightGrams: number,
  effectivePieces: number,
): CorrectionBucketIdentity {
  return { batchId, batchNo, grade, pieceWeightGrams, effectivePieces } as CorrectionBucketIdentity;
}

const correctionBuckets = [
  correctionBucket('b1', 'B-001', '优等品', 305500, 2),
  correctionBucket('b2', 'B-002', '协议品', 305500, 1),
  correctionBucket('b2', 'B-002', '协议品', 306000, 3),
  correctionBucket(null, null, null, 100000, 4),
];

test('R1 F17 更正桶：键=完整实际桶键（JSON[批号,等级,件重]），同件重不同批/级不碰撞；展示实际批号/等级', () => {
  const [b1, b2] = correctionBuckets;
  assert.equal(correctionBucketKey(b1!), '["b1","优等品",305500]');
  assert.equal(correctionBucketKey(b2!), '["b2","协议品",305500]');
  assert.notEqual(correctionBucketKey(b1!), correctionBucketKey(b2!));
  assert.equal(correctionBucketKey(correctionBuckets[3]!), '[null,null,100000]');
  assert.equal(new Set(correctionBuckets.map(correctionBucketKey)).size, 4);
  assert.equal(correctionBucketBatchLabel(b1!), 'B-001');
  assert.equal(correctionBucketBatchLabel(b2!), 'B-002');
  assert.equal(correctionBucketGradeLabel(b1!), '优等品');
  assert.equal(correctionBucketGradeLabel(b2!), '协议品');
  assert.equal(correctionBucketBatchLabel(correctionBuckets[3]!), '未分批');
  assert.equal(correctionBucketGradeLabel(correctionBuckets[3]!), '未分级');
  assert.equal(correctionBucketBatchLabel(correctionBucket('b9', null, '优等品', 305500, 1)), '批号缺失');
  // 不展示内部 UUID。
  assert.equal(correctionBucketBatchLabel(b1!).includes('b1'), false);
});

test('R1 F17 更正提交：全量绝对件数 bucketGroups（含 0；未列出原桶=0），只允许原桶键，改一类不串另一类', () => {
  const [b1, b2, b2b, unbatched] = correctionBuckets;
  const values: Record<string, number> = {
    [correctionBucketKey(b1!)]: 0, // 置零
    [correctionBucketKey(b2!)]: 1,
    [correctionBucketKey(b2b!)]: 1,
    // 未填写 unbatched → 按 0 进入全量绝对件数
  };
  const groups = correctionBucketGroupsFrom(correctionBuckets, values);
  assert.deepEqual(groups, [
    { batchId: 'b1', grade: '优等品', amounts: [[305500, 0]] },
    { batchId: 'b2', grade: '协议品', amounts: [[305500, 1], [306000, 1]] },
    { batchId: null, grade: null, amounts: [[100000, 0]] },
  ]);
  // 旧“只按件重”的键（如 '305500'）不再生效，不会串到任一实际桶。
  assert.deepEqual(correctionBucketGroupsFrom(correctionBuckets, { '305500': 9 }), [
    { batchId: 'b1', grade: '优等品', amounts: [[305500, 0]] },
    { batchId: 'b2', grade: '协议品', amounts: [[305500, 0], [306000, 0]] },
    { batchId: null, grade: null, amounts: [[100000, 0]] },
  ]);
  // 只改 B-001 的 305.5：B-002 同件重桶保持原填写值，不互相代填。
  const onlyOne = correctionBucketGroupsFrom(correctionBuckets, {
    [correctionBucketKey(b1!)]: 1,
    [correctionBucketKey(b2!)]: 0,
    [correctionBucketKey(b2b!)]: 3,
    [correctionBucketKey(unbatched!)]: 4,
  });
  assert.deepEqual(onlyOne, [
    { batchId: 'b1', grade: '优等品', amounts: [[305500, 1]] },
    { batchId: 'b2', grade: '协议品', amounts: [[305500, 0], [306000, 3]] },
    { batchId: null, grade: null, amounts: [[100000, 4]] },
  ]);
  // 没有任何输入 → 全量绝对件数均为 0（未列出=0 语义），不是“未列出=不变”。
  assert.deepEqual(correctionBucketGroupsFrom(correctionBuckets, undefined), [
    { batchId: 'b1', grade: '优等品', amounts: [[305500, 0]] },
    { batchId: 'b2', grade: '协议品', amounts: [[305500, 0], [306000, 0]] },
    { batchId: null, grade: null, amounts: [[100000, 0]] },
  ]);
});

test('R1 F17 更正 10,000 桶：行键/输入键全量保留，提交含全部原桶（不截断），件数合计与输入一致', () => {
  const rows = Array.from({ length: 10_000 }, (_, index) =>
    correctionBucket('b1', 'B-001', '优等品', (index + 1) * 100, 5),
  );
  assert.equal(new Set(rows.map(correctionBucketKey)).size, 10_000);
  const first = rows[0]!;
  const last = rows[9_999]!;
  const values = { [correctionBucketKey(first)]: 2, [correctionBucketKey(last)]: 1 };
  const groups = correctionBucketGroupsFrom(rows, values);
  assert.equal(groups.length, 1);
  assert.equal(groups[0]!.amounts.length, 10_000);
  const total = groups[0]!.amounts.reduce((sum, [, pieces]) => sum + pieces, 0);
  assert.equal(total, 3);
  assert.deepEqual(groups[0]!.amounts[0], [100, 2]);
  assert.deepEqual(groups[0]!.amounts[9_999], [1_000_000, 1]);
  // 中间未填写的原桶保留为 0，不丢失、不缩减桶数。
  assert.equal(groups[0]!.amounts.filter(([, pieces]) => pieces === 0).length, 9_998);
});
