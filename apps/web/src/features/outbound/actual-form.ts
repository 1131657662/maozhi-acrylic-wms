/** 出库确认录入的表单值：按包/吨行用包数/吨数，按件重行用 bucketPieces（键=具体件重克数）。 */
export interface ActualLineForm {
  actualPackages?: number | null;
  actualWeightTonnes?: number | null;
  overageReason?: string;
  bucketPieces?: Record<string, number | null>;
}
export interface ActualForm {
  lines: ActualLineForm[];
}
