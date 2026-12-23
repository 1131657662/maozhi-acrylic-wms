import {
  BucketGroupInputError,
  normalizeBucketGroups,
  type ActualQuantity,
  type BucketAllocation,
  type Detail,
  type LineDisposition,
} from '@wms/contracts';
import { AppError } from '../../shared/errors.ts';

/**
 * P5-0 四态归一后的确认行：只有 shipped 行参与库存/流水/发货数量；
 * not_shipped 行保留 0/0 + 原因；weight_pending/unrecorded 永远到不了写库路径。
 */
export interface ResolvedActualLine {
  lineId: string;
  lineNo: number;
  disposition: LineDisposition;
  actualPackages: number;
  actualWeightGrams: number;
  notShippedReason: string | null;
  overageReason?: string;
  buckets?: NonNullable<ActualQuantity['buckets']>;
}

interface LineIssue {
  lineNo: number;
  lineId: string;
  productName: string;
  disposition: LineDisposition;
  reason?: string;
  index?: number;
}
interface FieldIssue {
  path: (string | number)[];
  message: string;
}

const dispositionText: Record<LineDisposition, string> = {
  shipped: '实发',
  not_shipped: '本趟未装',
  weight_pending: '待补重量',
  unrecorded: '尚无装车记录',
};

function hasNumber(value: number | null | undefined): value is number {
  return value !== null && value !== undefined;
}

/**
 * R1-15：旧对象 buckets（≤200，兼容）与规范 bucketGroups（完整实际身份，≤10,000）二选一；
 * 两者同时出现明确 422，不猜优先级。bucketGroups 规范展开为完整键条目，供后续 D3/合计校验。
 */
export function resolveLineBuckets(
  input: Pick<ActualQuantity, 'buckets' | 'bucketGroups'>,
): BucketAllocation[] | undefined {
  if (input.buckets && input.bucketGroups)
    throw new AppError('BUCKET_KEY_INVALID', '同一明细行只能提交一种件重明细，请勿重复填写。', 422);
  if (input.buckets) return input.buckets;
  if (!input.bucketGroups) return undefined;
  try {
    return normalizeBucketGroups(input.bucketGroups, { positive: true });
  } catch (error) {
    if (error instanceof BucketGroupInputError) throw new AppError(error.code, error.message, 422);
    throw error;
  }
}

/**
 * 把请求行归一为 shipped/not_shipped，并对 weight_pending/unrecorded/缺行给出稳定 422。
 * 空白（null/缺字段）绝不补 0；显式 0 只在两个数字都给出时作为 shipped 0 保留。
 * 旧请求省略 lineDisposition：两个显式数字（含 0）=shipped；任一空白=unrecorded。
 */
export function resolveActualLines(order: Detail, lines: ActualQuantity[]): ResolvedActualLine[] {
  const planById = new Map(order.lines.map((line, index) => [line.id, { line, lineNo: index + 1 }]));
  const seen = new Set<string>();
  const resolved: ResolvedActualLine[] = [];
  const incomplete: LineIssue[] = [];
  const incompleteFields: FieldIssue[] = [];
  const invalid: LineIssue[] = [];
  const notReady: LineIssue[] = [];
  const notReadyFields: FieldIssue[] = [];

  for (const [index, input] of lines.entries()) {
    if (input.buckets && input.bucketGroups)
      throw new AppError('BUCKET_KEY_INVALID', '同一明细行只能提交一种件重明细，请勿重复填写。', 422);
    if (seen.has(input.lineId))
      throw new AppError('ACTUAL_LINES_INVALID', '请填写每一行的实发数量，不可重复或使用其他单据的明细', 422);
    seen.add(input.lineId);
    const plan = planById.get(input.lineId);
    if (!plan)
      throw new AppError(
        'LINE_NOT_IN_PLAN',
        '该明细行不在本单计划中；临时换规格请先改计划或归行，不能直接确认',
        422,
        { lineId: input.lineId, index },
      );
    const { line, lineNo } = plan;
    const packages = input.actualPackages;
    const weight = input.actualWeightGrams;
    const hasPackages = hasNumber(packages);
    const hasWeight = hasNumber(weight);
    const explicit = input.lineDisposition;
    const disposition: LineDisposition =
      explicit ?? (hasPackages && hasWeight ? 'shipped' : 'unrecorded');

    const issue = (target: LineIssue[]) =>
      target.push({
        lineNo,
        lineId: line.id,
        productName: line.productName,
        disposition,
        index,
        reason: dispositionText[disposition],
      });

    if (disposition === 'not_shipped') {
      if (
        (packages ?? 0) !== 0 ||
        (weight ?? 0) !== 0 ||
        input.buckets?.length ||
        input.bucketGroups?.length ||
        input.overageReason?.trim()
      ) {
        issue(invalid);
        continue;
      }
      resolved.push({
        lineId: line.id,
        lineNo,
        disposition,
        actualPackages: 0,
        actualWeightGrams: 0,
        notShippedReason: input.notShippedReason?.trim() || null,
      });
      continue;
    }

    if (input.notShippedReason?.trim()) {
      issue(invalid);
      continue;
    }
    if (disposition === 'shipped') {
      if (!hasPackages || !hasWeight) {
        issue(incomplete);
        if (!hasPackages)
          incompleteFields.push({
            path: ['lines', index, 'actualPackages'],
            message: '实发包数必填；空白不等于 0',
          });
        if (!hasWeight)
          incompleteFields.push({
            path: ['lines', index, 'actualWeightGrams'],
            message: '实发重量必填；空白不等于 0',
          });
        continue;
      }
      const buckets = resolveLineBuckets(input);
      resolved.push({
        lineId: line.id,
        lineNo,
        disposition,
        actualPackages: packages,
        actualWeightGrams: weight,
        notShippedReason: null,
        ...(input.overageReason?.trim() ? { overageReason: input.overageReason.trim() } : {}),
        ...(buckets ? { buckets } : {}),
      });
      continue;
    }

    // weight_pending / unrecorded：状态显式时不允许两个数字都给（状态矛盾），
    // 只填一个数字时按“不完整”给出字段级错误（P50-A1/A2/A4）。
    if (hasPackages !== hasWeight) {
      issue(incomplete);
      incompleteFields.push(
        !hasPackages
          ? { path: ['lines', index, 'actualPackages'], message: '实发包数必填；空白不等于 0' }
          : { path: ['lines', index, 'actualWeightGrams'], message: '实发重量必填；空白不等于 0' },
      );
      continue;
    }
    issue(notReady);
    notReadyFields.push({
      path: ['lines', index, 'lineDisposition'],
      message:
        disposition === 'weight_pending' ? '该行已装但重量未定，不能整车确认' : '该行尚无装车记录，不能整车确认',
    });
  }

  for (const [lineIndex, line] of order.lines.entries()) {
    if (seen.has(line.id)) continue;
    notReady.push({
      lineNo: lineIndex + 1,
      lineId: line.id,
      productName: line.productName,
      disposition: 'unrecorded',
      reason: '尚无装车记录',
    });
  }

  if (incomplete.length)
    throw new AppError('ACTUAL_QUANTITY_INCOMPLETE', '实发包数与实发重量必须同时填写；空白不等于 0', 422, {
      lines: incomplete,
      fields: incompleteFields,
    });
  if (invalid.length)
      throw new AppError('ACTUAL_QUANTITY_INVALID', '这行标为“本趟未装”。请清空实发数量、已选件重和超发原因。', 422, {
      lines: invalid,
    });
  if (notReady.length)
    throw new AppError('TRIP_NOT_READY', '本次还有待补重量或尚未记录的行，不能整车确认', 422, {
      lines: notReady,
      fields: notReadyFields,
    });
  if (!resolved.some((line) => line.actualPackages > 0 || line.actualWeightGrams > 0))
    throw new AppError('ACTUAL_EMPTY', '本次没有发货数量', 422);
  return resolved;
}
