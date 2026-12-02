import {
  workEntryMethodLabels,
  workSourceLabels,
  workWeightSourceLabels,
  type WorkListItem,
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

export function batchGradeText(item: Pick<WorkListItem | WorkListLine, 'batchNo' | 'grade'>): string {
  return [item.batchNo ?? text.unbatched, item.grade].filter(Boolean).join(' · ');
}

export function itemSourceText(item: Pick<WorkListItem, 'source' | 'entryMethod'>): string {
  return `${workSourceLabels[item.source]} · ${workEntryMethodLabels[item.entryMethod]}`;
}

export function weightSourceText(item: Pick<WorkListItem, 'weightSource'>): string {
  return workWeightSourceLabels[item.weightSource];
}
