import type { LineDisposition } from '@wms/contracts';

/** 出库确认录入的表单值：按包/吨行用包数/吨数，按件重行用 bucketPieces（键=候选桶完整实际桶键 bucket.id）。 */
export interface ActualLineForm {
  /** P5-0 四态：shipped / not_shipped / weight_pending；缺省或 unrecorded 表示尚无装车记录。 */
  lineDisposition?: LineDisposition | null;
  actualPackages?: number | null;
  actualWeightTonnes?: number | null;
  notShippedReason?: string | null;
  overageReason?: string;
  bucketPieces?: Record<string, number | null>;
}
export interface ActualForm {
  lines: ActualLineForm[];
}
