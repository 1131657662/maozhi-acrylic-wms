import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Detail } from '@wms/contracts';
import { AppError } from '../src/shared/errors.ts';
import {
  bucketChangesFor,
  validateBucketActuals,
  type OutboundBucketLineMeta,
} from '../src/features/outbound/bucket-actuals.ts';
import type { ResolvedActualLine } from '../src/features/outbound/actuals.ts';

const BATCH_A = '11111111-1111-4111-8111-111111111111';
const BATCH_B = '22222222-2222-4222-8222-222222222222';
const OWNER = 'DEMO-SUPPLIER';
const order = { ownerCode: OWNER } as Detail;

function metaOf(overrides: Partial<OutboundBucketLineMeta> = {}) {
  const row: OutboundBucketLineMeta = {
    lineId: 'L1',
    measureMode: 'piece_weight',
    productCode: 'ACR-032',
    productId: 'product-1',
    ownerCode: OWNER,
    batchId: null,
    grade: null,
    ...overrides,
  };
  return new Map([[row.lineId, row]]);
}

function lineOf(
  buckets: Array<{ batchId: string | null; grade: string | null; pieceWeightGrams: number; pieces: number }>,
  override: Partial<ResolvedActualLine> = {},
): ResolvedActualLine {
  const pieces = buckets.reduce((sum, bucket) => sum + bucket.pieces, 0);
  const grams = buckets.reduce((sum, bucket) => sum + bucket.pieces * bucket.pieceWeightGrams, 0);
  return {
    lineId: 'L1',
    lineNo: 1,
    disposition: 'shipped',
    actualPackages: pieces,
    actualWeightGrams: grams,
    notShippedReason: null,
    ...(buckets.length ? { buckets } : {}),
    ...override,
  };
}

function code(error: unknown): string | undefined {
  return error instanceof AppError ? error.code : undefined;
}

function assertRejected(fn: () => void, expected: string) {
  assert.throws(fn, (error: unknown) => {
    assert.equal(code(error), expected);
    return true;
  });
}

const bucketAExcellent = { batchId: BATCH_A, grade: '优等品', pieceWeightGrams: 305000, pieces: 1 };
const bucketAQualified = { batchId: BATCH_A, grade: '合格品', pieceWeightGrams: 305000, pieces: 1 };
const bucketBExcellent = { batchId: BATCH_B, grade: '优等品', pieceWeightGrams: 305000, pieces: 1 };
const bucketUnbatched = { batchId: null, grade: null, pieceWeightGrams: 305000, pieces: 1 };

test('P13-WX D3 四组合：空/仅批/仅级/两者——明确维度相等、未指定维度通配（不是只选空值）', () => {
  // 1) 计划批号/等级都未指定：任何实际批次/等级（含未分批未分级）都允许。
  validateBucketActuals(
    order,
    [lineOf([bucketAExcellent, bucketAQualified, bucketBExcellent, bucketUnbatched])],
    metaOf(),
  );

  // 2) 仅指定批号：该批号下全部等级（含未分级）都允许；其他批号拒绝。
  validateBucketActuals(order, [lineOf([bucketAExcellent, bucketAQualified])], metaOf({ batchId: BATCH_A }));
  assertRejected(
    () => validateBucketActuals(order, [lineOf([bucketBExcellent])], metaOf({ batchId: BATCH_A })),
    'BUCKET_SCOPE_MISMATCH',
  );

  // 3) 仅指定等级：该等级下全部批次都允许；其他等级拒绝；无批号却有等级不是有效实际桶。
  const onlyGrade = metaOf({ batchId: null, grade: '优等品' });
  validateBucketActuals(order, [lineOf([bucketAExcellent, bucketBExcellent])], onlyGrade);
  assertRejected(() => validateBucketActuals(order, [lineOf([bucketAQualified])], onlyGrade), 'BUCKET_SCOPE_MISMATCH');
  assertRejected(
    () => validateBucketActuals(order, [lineOf([{ ...bucketUnbatched, grade: '优等品' }])], onlyGrade),
    'BUCKET_SCOPE_MISMATCH',
  );

  // 4) 两项都指定：实际桶批次与等级必须都相等；任一不符或空桶都拒绝。
  const both = metaOf({ batchId: BATCH_A, grade: '优等品' });
  validateBucketActuals(order, [lineOf([bucketAExcellent])], both);
  assertRejected(() => validateBucketActuals(order, [lineOf([bucketAQualified])], both), 'BUCKET_SCOPE_MISMATCH');
  assertRejected(() => validateBucketActuals(order, [lineOf([bucketBExcellent])], both), 'BUCKET_SCOPE_MISMATCH');
  assertRejected(() => validateBucketActuals(order, [lineOf([bucketUnbatched])], both), 'BUCKET_SCOPE_MISMATCH');
});

test('P13-WX D3 Web 确认仍拒绝重复桶/缺桶/数量不一致/按包吨带桶；桶扣减按实际完整桶键', () => {
  const wildcard = metaOf();
  assertRejected(
    () =>
      validateBucketActuals(
        order,
        [
          lineOf([bucketAExcellent, { ...bucketAExcellent }], { actualPackages: 2, actualWeightGrams: 610000 }),
        ],
        wildcard,
      ),
    'BUCKET_KEY_INVALID',
  );
  // 同件重但不同批/等级不是重复桶，可以同时选择。
  validateBucketActuals(order, [lineOf([bucketAExcellent, bucketBExcellent])], wildcard);

  assertRejected(
    () => validateBucketActuals(order, [lineOf([], { actualPackages: 1, actualWeightGrams: 305000 })], wildcard),
    'BUCKET_REQUIRED',
  );
  assertRejected(
    () => validateBucketActuals(order, [lineOf([bucketAExcellent], { actualPackages: 2, actualWeightGrams: 610000 })], wildcard),
    'BUCKET_QUANTITY_MISMATCH',
  );
  assertRejected(
    () =>
      validateBucketActuals(
        order,
        [lineOf([bucketAExcellent])],
        metaOf({ measureMode: 'package_tonne' }),
      ),
    'BUCKET_NOT_ALLOWED',
  );

  // 实际桶来源原样用于桶层扣减，不取行级计划批号/等级。
  const changes = bucketChangesFor(order, [lineOf([bucketAQualified, bucketBExcellent, bucketUnbatched])], wildcard);
  assert.deepEqual(
    changes.map((change) => [
      change.batchId,
      change.grade,
      change.pieceWeightGrams,
      change.piecesDelta,
    ]),
    [
      [BATCH_A, '合格品', 305000, -1],
      [BATCH_B, '优等品', 305000, -1],
      [null, null, 305000, -1],
    ],
  );
});
