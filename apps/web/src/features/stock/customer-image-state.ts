import type { WebStockImageBasis, WebStockImageResult } from '@wms/contracts';

/**
 * P20（S02/S03/N07）客户图出图守卫（纯逻辑，便于单测）：
 * - 消费后端 `hasGap`/`gap`/`blocked`/`blockReason` 与 `pendingUnknown`；
 * - `stockBasis=available` 时任一仓×品格缺口或待发未知 → blocked，禁止生成“可发”客户图；
 * - `stockBasis=onHand` 内部核对可展示净额，但必须同时明确缺口与未知，不用于客户“可发”图；
 * - 精确选择有 missing/outOfScope 时不静默忽略，阻断并提示重新核对。
 */
export type CustomerImageBlockCode =
  | 'none'
  | 'cells-too-many'
  | 'range-empty'
  | 'layer-split'
  | 'selection'
  | 'backend-blocked'
  | 'gap'
  | 'unknown'
  | 'batch'
  | 'ambiguous'
  | 'too-long';

export interface CustomerImageGapInfo {
  hasGap: boolean;
  warehouseCount: number;
  cellCount: number;
  packages: number;
  weightGrams: number;
}

export interface CustomerImageGuard {
  blockCode: CustomerImageBlockCode;
  blocked: boolean;
  /** 服务端 blocked/blockReason（仅 available 口径口径阻断）。 */
  backendBlocked: boolean;
  backendBlockReason: string | null;
  gap: CustomerImageGapInfo;
  /** 任意口径都需明确提示缺口。 */
  gapNotice: boolean;
  pendingUnknown: boolean;
  unknownNotice: boolean;
  selectionIssue: { missing: number; outOfScope: number } | null;
}

export interface CustomerImageGuardOptions {
  basis: WebStockImageBasis;
  layer: 'all' | 'aggregate' | 'bucket';
  split: string;
  selectedMode: boolean;
  rangeEmpty: boolean;
  cellsTooMany: boolean;
  cellsCount: number;
  ambiguousCount: number;
  actualHeight: number;
  maxHeight: number;
}

const EMPTY_GAP: CustomerImageGapInfo = {
  hasGap: false,
  warehouseCount: 0,
  cellCount: 0,
  packages: 0,
  weightGrams: 0,
};

export function customerImageGuard(
  data: WebStockImageResult | undefined,
  options: CustomerImageGuardOptions,
): CustomerImageGuard {
  const guard: CustomerImageGuard = {
    blockCode: 'none',
    blocked: false,
    backendBlocked: false,
    backendBlockReason: null,
    gap: EMPTY_GAP,
    gapNotice: false,
    pendingUnknown: false,
    unknownNotice: false,
    selectionIssue: null,
  };
  if (options.cellsTooMany) return { ...guard, blocked: true, blockCode: 'cells-too-many' };
  if (options.rangeEmpty) return { ...guard, blocked: true, blockCode: 'range-empty' };
  // N09：聚合层没有批次/等级，与批号/等级/逐桶分行组合不支持——显式阻止并提示，不发 422 请求。
  if (options.layer === 'aggregate' && options.split !== 'product' && options.split !== 'warehouse')
    return { ...guard, blocked: true, blockCode: 'layer-split' };
  if (!data) return guard;
  const gap: CustomerImageGapInfo = data.gap
    ? {
        hasGap: data.gap.hasGap || data.hasGap,
        warehouseCount: data.gap.warehouseCount,
        cellCount: data.gap.cellCount,
        packages: data.gap.packages,
        weightGrams: data.gap.weightGrams,
      }
    : { ...EMPTY_GAP, hasGap: data.hasGap };
  const rowGap = data.rows.some((row) => row.hasGap);
  const pendingUnknown =
    data.rows.some((row) => row.pendingUnknown === true) ||
    (data.blockReason ?? '').includes('未知');
  const selection = data.selection;
  const selectionIssue = selection
    ? {
        missing: selection.missing.length,
        outOfScope: selection.requested > 0 ? selection.outOfScope?.length ?? 0 : 0,
      }
    : null;
  const selectionBlocked = Boolean(selectionIssue && (selectionIssue.missing > 0 || selectionIssue.outOfScope > 0));
  const backendBlocked = data.blocked === true;
  const base: CustomerImageGuard = {
    ...guard,
    backendBlocked,
    backendBlockReason: data.blockReason ?? null,
    gap: { ...gap, hasGap: gap.hasGap || rowGap },
    gapNotice: gap.hasGap || rowGap,
    pendingUnknown,
    unknownNotice: pendingUnknown,
    selectionIssue,
  };
  if (selectionBlocked) return { ...base, blocked: true, blockCode: 'selection' };
  if (options.basis === 'available' && data.batchWarning) return { ...base, blocked: true, blockCode: 'batch' };
  if (options.basis === 'available' && backendBlocked) return { ...base, blocked: true, blockCode: 'backend-blocked' };
  if (options.basis === 'available' && (gap.hasGap || pendingUnknown)) return { ...base, blocked: true, blockCode: pendingUnknown ? 'unknown' : 'gap' };
  if (options.ambiguousCount > 0) return { ...base, blocked: true, blockCode: 'ambiguous' };
  if (options.actualHeight > options.maxHeight) return { ...base, blocked: true, blockCode: 'too-long' };
  return base;
}
