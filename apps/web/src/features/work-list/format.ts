import {
  workEntryMethodLabels,
  workSourceLabels,
  workWeightSourceLabels,
  type WorkListItem,
  type WorkListItemInput,
  type WorkListLine,
} from '@wms/contracts';
import { gramsToKilograms } from '../document-lines/measure-format';
import { productLabel } from '../../lib/product-label';
import { workListCopy as text } from './copy';

/** 作业项的一句话标识：有包装条码用条码原文，无条码用具体单件净重 + 件数。 */
export function itemLabel(item: Pick<WorkListItem, 'barcode' | 'unitWeightGrams' | 'pieceCount'>): string {
  return item.barcode
    ? text.barcodeText(item.barcode)
    : `${text.noBarcode} ${text.perCount(kilograms(item.unitWeightGrams), item.pieceCount)}`;
}

export function kilograms(grams: number): string {
  return gramsToKilograms(grams).toFixed(1);
}

export function productLine(line: WorkListLine): string {
  return productLabel(line.productName, line.productCode);
}

/** 型号单元格的统一文案：有型号显示「型号 X」，缺失显示「型号未记录」。 */
export function modelText(model: string | null): string {
  return model ? text.modelText(model) : text.modelUnknown;
}

/**
 * P13-WX D3/F-06：计划行未指定批次/等级表示该维度不限，不得显示成“未分批/未分级”。
 */
export function planBatchGradeText(line: Pick<WorkListLine, 'batchNo' | 'grade'>): string {
  return [line.batchNo ?? text.batchAny, line.grade ?? text.gradeAny].join(' · ');
}

/**
 * F-06/P13WX-10：只有 `entryMethod='select'` 的作业项来自服务端核实的实际库存桶，可展示实际批号/等级；
 * 扫码/手输（含历史项保留的旧计划行快照）没有实物批号/等级来源，明确显示“未确认”，不得写成未分批。
 */
export function batchGradeText(
  item: Pick<WorkListItem, 'entryMethod' | 'batchNo' | 'grade'>,
): string {
  if (item.entryMethod !== 'select') return text.batchUnconfirmed;
  return [item.batchNo ?? text.unbatched, item.grade].filter(Boolean).join(' · ');
}

/** R3：批次/等级列的无障碍完整说明（aria-label）——未确认实物时给全句提示，其余与可见文本一致。 */
export function batchGradeTitle(
  item: Pick<WorkListItem, 'entryMethod' | 'batchNo' | 'grade'>,
): string {
  if (item.entryMethod !== 'select') return text.batchUnconfirmedHint;
  return batchGradeText(item);
}

/** F-06：暂存新增/换包行只展示本次输入的实际桶来源，绝不能用计划行 batch/grade 冒充。 */
export function stagedBatchGradeText(
  input: Pick<WorkListItemInput, 'entryMethod' | 'bucket'>,
): string {
  if (input.entryMethod !== 'select' || !input.bucket) return text.batchUnconfirmed;
  const batch = input.bucket.batchId ? text.bucketBatchYes : text.bucketBatchNo;
  const grade = input.bucket.grade?.trim() ? input.bucket.grade.trim() : text.bucketGradeNone;
  return text.bucketActualStaged(batch, grade);
}

/** R3：暂存行批次/等级列的无障碍完整说明（aria-label）（未确认实物时给全句提示，其余与可见文本一致）。 */
export function stagedBatchGradeTitle(
  input: Pick<WorkListItemInput, 'entryMethod' | 'bucket'>,
): string {
  if (input.entryMethod !== 'select' || !input.bucket) return text.batchUnconfirmedHint;
  return stagedBatchGradeText(input);
}

export function itemSourceText(item: Pick<WorkListItem, 'source' | 'entryMethod'>): string {
  return `${workSourceLabels[item.source]} · ${workEntryMethodLabels[item.entryMethod]}`;
}

export function weightSourceText(item: Pick<WorkListItem, 'weightSource'>): string {
  return workWeightSourceLabels[item.weightSource];
}
