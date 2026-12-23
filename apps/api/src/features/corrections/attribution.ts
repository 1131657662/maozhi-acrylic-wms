import {
  BucketGroupInputError,
  normalizeBucketGroups,
  type CorrectionInput,
  type CorrectionSummary,
  type CorrectionTarget,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { shipmentBasis, type ShipmentBasis } from './shipment-basis.ts';
import { effectiveShipment } from './effective.ts';
import { shipmentBucketStates, type ShipmentBucketState } from './bucket-state.ts';
import { inboundBucketStates, type InboundBucketState } from './inbound-bucket-state.ts';
import { correctionBucketLinesReady } from '../../db/schema-support.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';

const keyOf = (batchId: string | null, grade: string | null, grams: number) =>
  `${batchId ?? ''}\u0000${grade ?? ''}\u0000${grams}`;
const quantity = (packages: number, weightGrams: number) => ({ packages, weightGrams });

/**
 * R1-15：更正行件重桶输入二选一（旧对象 buckets ≤200 兼容 / 规范 bucketGroups 完整实际身份 ≤10,000）。
 * bucketGroups 规范展开为 (batchId, grade, grams, pieces) 列表，pieces 为绝对件数允许 0；
 * 未列出原桶=0 的语义由下方原桶键循环保持不变。
 */
function requestedBuckets(
  requested: CorrectionInput['lines'][number],
): NonNullable<CorrectionInput['lines'][number]['buckets']> | undefined {
  if (requested.buckets && requested.bucketGroups)
    throw new AppError('BUCKET_KEY_INVALID', '同一明细行只能提交一种件重明细，请勿重复填写。', 422);
  if (requested.buckets) return requested.buckets;
  if (!requested.bucketGroups) return undefined;
  try {
    return normalizeBucketGroups(requested.bucketGroups, { positive: false });
  } catch (error) {
    if (error instanceof BucketGroupInputError) throw new AppError(error.code, error.message, 422);
    throw error;
  }
}
function hasRequestedBuckets(requested: CorrectionInput['lines'][number]): boolean {
  return Boolean(requested.buckets || requested.bucketGroups);
}

export interface PreparedBucketLine {
  batchId: string | null;
  grade: string | null;
  pieceWeightGrams: number;
  before: { packages: number; weightGrams: number };
  after: { packages: number; weightGrams: number };
  delta: { packages: number; weightGrams: number };
}
export interface PreparedCorrectionLine {
  originalLineId: string;
  shipmentLineId: string | null;
  productCode: string;
  measureMode: 'package_tonne' | 'piece_weight';
  before: { packages: number; weightGrams: number };
  after: { packages: number; weightGrams: number };
  delta: { packages: number; weightGrams: number };
  buckets?: PreparedBucketLine[];
}

function resolve(basis: ShipmentBasis[], requested: CorrectionInput['lines'][number]) {
  const candidates = basis.filter((sh) => sh.lineId === requested.originalLineId);
  if (new Set(basis.map((sh) => sh.shipmentId)).size >= 2 && !requested.shipmentLineId)
    throw new AppError('SHIPMENT_LINE_REQUIRED', '本单分多次发货，请选择要更正的发货明细', 422, {
      lines: candidates.map((sh) => ({
        shipmentLineId: sh.shipmentLineId,
        originalLineId: sh.lineId,
        seq: sh.seq,
        productCode: sh.productCode,
        ...sh.original,
      })),
    });
  const selected = requested.shipmentLineId
    ? candidates.find((sh) => sh.shipmentLineId === requested.shipmentLineId)
    : candidates.length === 1
      ? candidates[0]
      : undefined;
  if ((requested.shipmentLineId || basis.length) && !selected)
    throw new AppError(
      'SHIPMENT_LINE_INVALID',
      '这条发货记录与所选商品不符。请核对发货趟次和商品，再提交更正。',
      422,
    );
  return selected;
}

/** 件重行：按原桶键的绝对件数（未列出的原桶键视为 0），只允许原发货桶键。 */
function bucketLine(
  requested: CorrectionInput['lines'][number],
  original: CorrectionSummary['lines'][number],
  shipment: ShipmentBasis | undefined,
  state: ShipmentBucketState | undefined,
): PreparedCorrectionLine {
  if (!shipment) throw new AppError('SHIPMENT_LINE_REQUIRED', '请选择要更正的发货明细', 422);
  if (!state)
    throw new AppError('ORIGINAL_EVIDENCE_MISSING', '缺少原发货的件重明细，暂不能更正。请联系管理员核对原发货记录。', 409);
  const requestedList = requestedBuckets(requested);
  if (!requestedList)
    throw new AppError('BUCKET_REQUIRED', '请按原单列出的每种单件重量，填写更正后的件数。', 422);
  const originals = new Map(
    state.original.map((bucket) => [keyOf(bucket.batchId, bucket.grade, bucket.pieceWeightGrams), bucket]),
  );
  const current = new Map(
    state.effective.map((bucket) => [keyOf(bucket.batchId, bucket.grade, bucket.pieceWeightGrams), bucket]),
  );
  const afterByKey = new Map<string, number>();
  for (const bucket of requestedList) {
    const key = keyOf(bucket.batchId ?? null, bucket.grade ?? null, bucket.pieceWeightGrams);
    if (!originals.has(key))
      throw new AppError(
        'CORRECTION_BUCKET_INVALID',
        '只能调整原发货记录中的件数。请按原批号、等级和单件重量逐项核对。',
        422,
      );
    if (afterByKey.has(key))
      throw new AppError('CORRECTION_BUCKET_INVALID', '同一批号、等级和单件重量不能重复填写。', 422);
    afterByKey.set(key, bucket.pieces);
  }
  let beforePackages = 0,
    beforeWeightGrams = 0,
    afterPackages = 0,
    afterWeightGrams = 0;
  const changed: PreparedBucketLine[] = [];
  for (const [key, originalBucket] of originals) {
    const before = current.get(key) ?? { ...originalBucket, pieces: 0, weightGrams: 0 };
    const after = afterByKey.get(key) ?? 0;
    beforePackages += before.pieces;
    beforeWeightGrams += before.weightGrams;
    afterPackages += after;
    afterWeightGrams += after * originalBucket.pieceWeightGrams;
    if (after === before.pieces) continue;
    changed.push({
      batchId: originalBucket.batchId,
      grade: originalBucket.grade,
      pieceWeightGrams: originalBucket.pieceWeightGrams,
      before: quantity(before.pieces, before.weightGrams),
      after: quantity(after, after * originalBucket.pieceWeightGrams),
      delta: quantity(after - before.pieces, (after - before.pieces) * originalBucket.pieceWeightGrams),
    });
  }
  const before = quantity(beforePackages, beforeWeightGrams);
  const after = quantity(afterPackages, afterWeightGrams);
  if (requested.packages !== after.packages || requested.weightGrams !== after.weightGrams)
    throw new AppError('BUCKET_QUANTITY_MISMATCH', '更正后的件数或重量与件重明细不一致。请逐项核对单件重量和件数。', 422);
  return {
    originalLineId: original.originalLineId,
    shipmentLineId: shipment.shipmentLineId,
    productCode: original.productCode,
    measureMode: 'piece_weight',
    before,
    after,
    delta: quantity(after.packages - before.packages, after.weightGrams - before.weightGrams),
    buckets: changed,
  };
}

/** 入库件重行：按原确认桶键的绝对件数（未列出的原桶键视为 0），只允许原确认已有桶键，不换桶/加桶。 */
function inboundBucketLine(
  requested: CorrectionInput['lines'][number],
  original: CorrectionSummary['lines'][number],
  state: InboundBucketState | undefined,
): PreparedCorrectionLine {
  if (!state)
    throw new AppError('ORIGINAL_EVIDENCE_MISSING', '找不到原入库单的件重明细，暂时不能更正。请联系管理员核对入库记录。', 409);
  const requestedList = requestedBuckets(requested);
  if (!requestedList)
    throw new AppError('BUCKET_REQUIRED', '请按原单列出的每种单件重量，填写更正后的件数。', 422);
  const originals = new Map(
    state.original.map((bucket) => [keyOf(bucket.batchId, bucket.grade, bucket.pieceWeightGrams), bucket]),
  );
  const current = new Map(
    state.effective.map((bucket) => [keyOf(bucket.batchId, bucket.grade, bucket.pieceWeightGrams), bucket]),
  );
  const afterByKey = new Map<string, number>();
  for (const bucket of requestedList) {
    const key = keyOf(bucket.batchId ?? null, bucket.grade ?? null, bucket.pieceWeightGrams);
    if (!originals.has(key))
      throw new AppError(
        'CORRECTION_BUCKET_INVALID',
        '只能按原单列出的单件重量更正件数。如重量录错，请先核对原单能否撤销重录。',
        422,
      );
    if (afterByKey.has(key))
      throw new AppError('CORRECTION_BUCKET_INVALID', '同一批号、等级和单件重量不能重复填写。', 422);
    afterByKey.set(key, bucket.pieces);
  }
  let beforePackages = 0,
    beforeWeightGrams = 0,
    afterPackages = 0,
    afterWeightGrams = 0;
  const changed: PreparedBucketLine[] = [];
  for (const [key, originalBucket] of originals) {
    const before = current.get(key) ?? { ...originalBucket, pieces: 0, weightGrams: 0 };
    const after = afterByKey.get(key) ?? 0;
    beforePackages += before.pieces;
    beforeWeightGrams += before.weightGrams;
    afterPackages += after;
    afterWeightGrams += after * originalBucket.pieceWeightGrams;
    if (after === before.pieces) continue;
    changed.push({
      batchId: originalBucket.batchId,
      grade: originalBucket.grade,
      pieceWeightGrams: originalBucket.pieceWeightGrams,
      before: quantity(before.pieces, before.weightGrams),
      after: quantity(after, after * originalBucket.pieceWeightGrams),
      delta: quantity(after - before.pieces, (after - before.pieces) * originalBucket.pieceWeightGrams),
    });
  }
  const before = quantity(beforePackages, beforeWeightGrams);
  const after = quantity(afterPackages, afterWeightGrams);
  if (requested.packages !== after.packages || requested.weightGrams !== after.weightGrams)
    throw new AppError('BUCKET_QUANTITY_MISMATCH', '更正后的件数或重量与件重明细不一致。请逐项核对单件重量和件数。', 422);
  return {
    originalLineId: original.originalLineId,
    shipmentLineId: null,
    productCode: original.productCode,
    measureMode: 'piece_weight',
    before,
    after,
    delta: quantity(after.packages - before.packages, after.weightGrams - before.weightGrams),
    buckets: changed,
  };
}

export async function correctionLines(
  db: Database,
  target: CorrectionTarget,
  context: { summary: CorrectionSummary; input: CorrectionInput; legacyOutbound?: boolean },
): Promise<PreparedCorrectionLine[]> {
  const basis = target.kind === 'outbound' ? await shipmentBasis(db, target.id) : [];
  const bucketCorrectionReady = target.kind === 'outbound' ? await correctionBucketLinesReady(db) : false;
  const bucketStates =
    target.kind === 'outbound' && bucketCorrectionReady
      ? await shipmentBucketStates(db, target.id, context.summary.records)
      : new Map();
  const layersReady = target.kind === 'inbound' ? await stockJournalLayersReady(db) : false;
  const inboundStates =
    target.kind === 'inbound' && layersReady
      ? await inboundBucketStates(db, target.id, context.summary.records)
      : new Map<string, InboundBucketState>();
  return (
    context.input.lines
      .map((requested): PreparedCorrectionLine | null => {
        const original = context.summary.lines.find((line) => line.originalLineId === requested.originalLineId);
        if (!original) throw new AppError('CORRECTION_LINE_INVALID', '只能更正原单已有明细', 422);
        if (target.kind === 'inbound' && requested.shipmentLineId)
          throw new AppError('SHIPMENT_LINE_INVALID', '入库明细不能引用发货明细', 422);
        if (target.kind === 'inbound') {
          // 入库无发货批次归属：沿用原行归属校验与逐件重量/桶键校验（不参与“未发货 no-op”分支）。
          if ((original.measureMode ?? 'package_tonne') === 'piece_weight') {
            if (!layersReady)
              throw new AppError('BUCKET_LAYER_UNSUPPORTED', '按件重更正暂不可用，请联系系统维护人员。', 409);
            return inboundBucketLine(requested, original, inboundStates.get(original.originalLineId));
          }
          if (hasRequestedBuckets(requested))
            throw new AppError('BUCKET_NOT_ALLOWED', '这行按包数和吨数登记，请直接填写更正后的包数和总吨数。', 422);
          const before = original.effective;
          const after = { packages: requested.packages, weightGrams: requested.weightGrams };
          if (
            original.effective.packages + after.packages - before.packages < 0 ||
            original.effective.weightGrams + after.weightGrams - before.weightGrams < 0
          )
            throw new AppError('CORRECTION_QUANTITY_INVALID', '更正后该订单行的有效数量不能为负，请核对历史更正', 422);
          return {
            originalLineId: original.originalLineId,
            shipmentLineId: null,
            productCode: original.productCode,
            measureMode: 'package_tonne' as const,
            before,
            after,
            delta: { packages: after.packages - before.packages, weightGrams: after.weightGrams - before.weightGrams },
          };
        }
        // R1-F08：出库先完成归属/桶键/逐件重量与合计的完整合法性校验，之后才允许过滤“真正零变化”行。
        const candidates = basis.filter((sh) => sh.lineId === original.originalLineId);
        if (candidates.length === 0) {
          // 尚未发货的行：只有请求与当前有效值完全一致（且未声明归属/无实质桶变化）才可作为 no-op 跳过；
          // 任何改数量、改桶、错挂发货明细、非法桶键/重量/合计仍按对应错误拒绝（零写入）。
          if (requested.shipmentLineId)
            throw new AppError(
              'SHIPMENT_LINE_INVALID',
              '这条发货记录与所选商品不符。请核对发货趟次和商品，再提交更正。',
              422,
            );
          // R1-F08 修正（t37）：pre-016 legacy 确认行没有 outbound_shipments/shipment_lines 记录，
          // 但已通过 legacy 确认流水真实入账（读模型 original = 实际已发 > 0）。这类行按既有 legacy 校正路径
          // （shipmentLineId=null，前后值以当前有效实发为基准）处理，不属于“尚未发货行”。
          // 真正的未发货新增行 original 实发为 0/0，仍走下方完整校验 + no-op/422 规则。
          // 收口边界（t39）：legacy 兼容仅针对整单纯 pre-016 legacy lineage（prepare.legacyOutbound===true）；
          // 混合 lineage（legacy 确认 + 现代发货/更正）的 legacy-only 行更正不在本批已验证范围，如产品需要另行立项。
          const legacyConfirmed =
            context.legacyOutbound === true && (original.original.packages > 0 || original.original.weightGrams > 0);
          if (legacyConfirmed) {
            if ((original.measureMode ?? 'package_tonne') === 'piece_weight') {
              // legacy 无现代发货桶证据：保持既有拒绝（不伪造桶归属）。
              if (!bucketCorrectionReady)
                throw new AppError(
                  'BUCKET_LAYER_UNSUPPORTED',
                  '暂时不能更正按件重登记的货物。按包数和吨数登记的货物仍可更正。',
                  409,
                );
              return bucketLine(requested, original, undefined, undefined);
            }
            // t39/R38-M1：与入库/现代/未发货包吨分支一致，buckets 与 bucketGroups 任一形式（含空/并存）都拒绝。
            if (hasRequestedBuckets(requested))
              throw new AppError('BUCKET_NOT_ALLOWED', '这行按包数和吨数登记，请直接填写更正后的包数和总吨数。', 422);
            const legacyBefore = original.effective;
            const legacyAfter = { packages: requested.packages, weightGrams: requested.weightGrams };
            if (
              original.effective.packages + legacyAfter.packages - legacyBefore.packages < 0 ||
              original.effective.weightGrams + legacyAfter.weightGrams - legacyBefore.weightGrams < 0
            )
              throw new AppError('CORRECTION_QUANTITY_INVALID', '更正后该订单行的有效数量不能为负，请核对历史更正', 422);
            return {
              originalLineId: original.originalLineId,
              shipmentLineId: null,
              productCode: original.productCode,
              measureMode: 'package_tonne' as const,
              before: legacyBefore,
              after: legacyAfter,
              delta: {
                packages: legacyAfter.packages - legacyBefore.packages,
                weightGrams: legacyAfter.weightGrams - legacyBefore.weightGrams,
              },
            };
          }
          validateUnshippedOutboundLine(requested, original);
          return null;
        }
        const shipment = resolve(basis, requested);
        if ((original.measureMode ?? 'package_tonne') === 'piece_weight') {
          if (!bucketCorrectionReady)
            throw new AppError(
              'BUCKET_LAYER_UNSUPPORTED',
              '暂时不能更正按件重登记的货物。按包数和吨数登记的货物仍可更正。',
              409,
            );
          return bucketLine(
            requested,
            original,
            shipment,
            shipment ? bucketStates.get(shipment.shipmentLineId) : undefined,
          );
        }
        if (hasRequestedBuckets(requested))
          throw new AppError('BUCKET_NOT_ALLOWED', '这行按包数和吨数登记，请直接填写更正后的包数和总吨数。', 422);
        const before = shipment ? effectiveShipment(shipment, context.summary.records).effective : original.effective;
        const after = { packages: requested.packages, weightGrams: requested.weightGrams };
        if (
          original.effective.packages + after.packages - before.packages < 0 ||
          original.effective.weightGrams + after.weightGrams - before.weightGrams < 0
        )
          throw new AppError('CORRECTION_QUANTITY_INVALID', '更正后该订单行的有效数量不能为负，请核对历史更正', 422);
        return {
          originalLineId: original.originalLineId,
          shipmentLineId: shipment?.shipmentLineId ?? null,
          productCode: original.productCode,
          measureMode: 'package_tonne' as const,
          before,
          after,
          delta: { packages: after.packages - before.packages, weightGrams: after.weightGrams - before.weightGrams },
        };
      })
      // 通过完整校验后才过滤零变化行：行合计相同但逐桶件数变化是有效更正，不得跳过。
      .filter(
        (line): line is PreparedCorrectionLine =>
          line !== null &&
          (line.delta.packages !== 0 ||
            line.delta.weightGrams !== 0 ||
            (line.buckets?.some((bucket) => bucket.delta.packages !== 0 || bucket.delta.weightGrams !== 0) ?? false)),
      )
  );
}

/** R1-F08：未发货出库行的完整校验与 no-op 判定（先校验，后过滤；不能把变化落到未发行）。 */
function validateUnshippedOutboundLine(
  requested: CorrectionInput['lines'][number],
  original: CorrectionSummary['lines'][number],
): void {
  const unavailable = () =>
    new AppError('SHIPMENT_LINE_INVALID', '该商品行尚未发货，没有可更正的发货记录', 422);
  if ((original.measureMode ?? 'package_tonne') === 'piece_weight') {
    const effective = original.effective;
    const requestedList = requestedBuckets(requested);
    if (!requestedList) {
      if (requested.packages === effective.packages && requested.weightGrams === effective.weightGrams) return;
      throw unavailable();
    }
    const originals = new Map(
      original.buckets.map((bucket) => [keyOf(bucket.batchId, bucket.grade, bucket.pieceWeightGrams), bucket]),
    );
    const seen = new Set<string>();
    let sumPackages = 0;
    let sumWeightGrams = 0;
    for (const bucket of requestedList) {
      const key = keyOf(bucket.batchId ?? null, bucket.grade ?? null, bucket.pieceWeightGrams);
      if (!Number.isInteger(bucket.pieces) || bucket.pieces < 0)
        throw new AppError('CORRECTION_QUANTITY_INVALID', '更正后件数必须是非负整数', 422);
      if (seen.has(key))
        throw new AppError('CORRECTION_BUCKET_INVALID', '同一批号、等级和单件重量不能重复填写。', 422);
      if (originals.size && !originals.has(key)) throw unavailable();
      seen.add(key);
      sumPackages += bucket.pieces;
      sumWeightGrams += bucket.pieces * bucket.pieceWeightGrams;
    }
    if (requested.packages !== sumPackages || requested.weightGrams !== sumWeightGrams)
      throw new AppError('BUCKET_QUANTITY_MISMATCH', '更正后的件数或重量与件重明细不一致。请逐项核对单件重量和件数。', 422);
    const unchanged =
      originals.size > 0 &&
      requested.packages === effective.packages &&
      requested.weightGrams === effective.weightGrams &&
      [...originals.entries()].every(([key, bucket]) => {
        const match = requestedList.find(
          (item) => keyOf(item.batchId ?? null, item.grade ?? null, item.pieceWeightGrams) === key,
        );
        return (match?.pieces ?? 0) === bucket.effective.packages;
      });
    if (unchanged) return;
    // 摘要没有原桶键（未发货件重行无发货桶证据）时，仅“全为 0 且合计等于当前有效值”的请求可视为 no-op。
    if (
      originals.size === 0 &&
      requestedList.every((bucket) => bucket.pieces === 0) &&
      requested.packages === effective.packages &&
      requested.weightGrams === effective.weightGrams
    )
      return;
    throw unavailable();
  }
  if (hasRequestedBuckets(requested))
    throw new AppError('BUCKET_NOT_ALLOWED', '这行按包数和吨数登记，请直接填写更正后的包数和总吨数。', 422);
  if (requested.packages === original.effective.packages && requested.weightGrams === original.effective.weightGrams)
    return;
  throw unavailable();
}
