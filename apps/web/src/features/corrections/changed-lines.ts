import type { BucketGroup, CorrectionSummary } from '@wms/contracts';
import { tonnesDeltaToGrams } from '../../lib/weight-input';
import { correctionBucketGroupsFrom, correctionBucketKey } from './bucket-identity';

/**
 * R1 F08 Web：数量更正只提交真实变化行（含仅逐桶变化），未变化行不发送；仅改原因/业务日期不构成行变化。
 * 纯函数模块（不依赖 React/antd），由 CorrectionDrawer.submit 调用，可用 node:test 直接验证。
 * 说明：这里只决定“哪些行进入请求”；对进入请求的件重行仍按原确认实际桶全量列出绝对件数（含 0），
 * 保持后端“未列出=0”、净零/原桶键校验与库存记账语义不变。
 */
export interface CorrectionLineInput {
  shipmentLineId?: string;
  packages?: number;
  weightTonnes?: number;
  bucketPieces?: Record<string, number | null>;
}
export interface CorrectionSubmitLine {
  originalLineId: string;
  shipmentLineId?: string;
  packages: number;
  weightGrams: number;
  bucketGroups?: BucketGroup[];
}
export interface CorrectionSubmitPlan {
  lines: CorrectionSubmitLine[];
  packagesDelta: number;
  gramsDelta: number;
}

type SourceLine = CorrectionSummary['lines'][number];
type SourceBucket = SourceLine['buckets'][number];

function pieceValue(value: number | null | undefined): number {
  const raw = Number(value ?? 0);
  return Number.isFinite(raw) && raw > 0 ? Math.trunc(raw) : 0;
}

/** 与服务端/表单一致：当前所选发货批次对应的当前有效值（未选时取单据行有效值）。 */
function selectedEffective(source: SourceLine, shipmentLineId?: string) {
  return (source.shipments ?? []).find((shipment) => shipment.shipmentLineId === shipmentLineId)?.effective ?? source.effective;
}

/** 当前所选发货批次的原确认实际桶（未选时取首个批次；无发货批次取行桶）；件重行以外的行没有桶。 */
function selectedBuckets(source: SourceLine, shipmentLineId?: string): SourceBucket[] {
  if (source.measureMode !== 'piece_weight') return [];
  const shipments = source.shipments ?? [];
  const shipment = shipments.find((item) => item.shipmentLineId === shipmentLineId) ?? shipments[0];
  return shipment?.buckets ?? source.buckets;
}

function lineValues(source: SourceLine, input: CorrectionLineInput) {
  const effective = selectedEffective(source, input.shipmentLineId);
  if (source.measureMode === 'piece_weight') {
    const buckets = selectedBuckets(source, input.shipmentLineId);
    const values = input.bucketPieces ?? {};
    let pieces = 0;
    let grams = 0;
    for (const bucket of buckets) {
      const count = pieceValue(values[correctionBucketKey(bucket)]);
      pieces += count;
      grams += count * bucket.pieceWeightGrams;
    }
    return {
      effective,
      buckets,
      after: { packages: pieces, weightGrams: grams },
      bucketGroups: correctionBucketGroupsFrom(buckets, values),
    };
  }
  return {
    effective,
    buckets: [] as SourceBucket[],
    after: { packages: input.packages ?? 0, weightGrams: tonnesDeltaToGrams(input.weightTonnes ?? 0) },
    bucketGroups: [] as BucketGroup[],
  };
}

/**
 * 行是否真实变化：先比较行数量（件重行=桶件数汇总）与有效值；件重行再逐原桶比较绝对件数，
 * 因此“只改桶分布、行总件数/总重量不变”的净零重分配也算变化，不会被误判为未变化。
 */
export function isCorrectionLineChanged(source: SourceLine, input: CorrectionLineInput): boolean {
  const { effective, buckets, after } = lineValues(source, input);
  if (after.packages !== effective.packages || after.weightGrams !== effective.weightGrams) return true;
  if (source.measureMode !== 'piece_weight') return false;
  const values = input.bucketPieces ?? {};
  return buckets.some((bucket) => pieceValue(values[correctionBucketKey(bucket)]) !== bucket.effective.packages);
}

/**
 * 生成更正提交计划：只含真实变化行；未变化行（含仅改原因/日期时的全部行）不进入 lines。
 * - 件重变化行：bucketGroups 仍遍历原确认实际桶全量给出绝对件数（含 0；未填写=0），不裁剪桶；
 * - packagesDelta/gramsDelta 只累计实际提交的变化行，用于二次确认中的差额展示。
 */
export function correctionSubmitPlan(
  initial: Pick<CorrectionSummary, 'lines'>,
  values: { lines?: CorrectionLineInput[] },
): CorrectionSubmitPlan {
  const lines: CorrectionSubmitLine[] = [];
  let packagesDelta = 0;
  let gramsDelta = 0;
  initial.lines.forEach((source, index) => {
    const input = values.lines?.[index] ?? {};
    if (!isCorrectionLineChanged(source, input)) return;
    const { effective, after, bucketGroups } = lineValues(source, input);
    packagesDelta += after.packages - effective.packages;
    gramsDelta += after.weightGrams - effective.weightGrams;
    lines.push({
      originalLineId: source.originalLineId,
      ...(input.shipmentLineId ? { shipmentLineId: input.shipmentLineId } : {}),
      packages: after.packages,
      weightGrams: after.weightGrams,
      ...(bucketGroups.length ? { bucketGroups } : {}),
    });
  });
  return { lines, packagesDelta, gramsDelta };
}
