import type { CustomFieldsValue, MasterImportKind } from '@wms/contracts';

/** 归一化后的一行导入内容；确认时只依赖这里的值，不信任前端。 */
export interface ImportPayload {
  ownerCode: string;
  ownerName: string;
  name: string;
  model: string;
  batchNo?: string;
  productionDate?: string | null;
  originPlace?: string | null;
  memo?: string | null;
  externalCode?: string | null;
  categoryCode?: string | null;
  packageType?: string | null;
  packageColor?: string | null;
  strapColor?: string | null;
  unit?: string | null;
  customFields: CustomFieldsValue;
}

export interface EvaluatedRow {
  rowNo: number;
  action: 'create' | 'error';
  productAction?: 'create' | 'reuse';
  message?: string;
  warning?: string;
  payload: ImportPayload;
}

export interface Evaluation {
  rows: EvaluatedRow[];
  productsToCreate: number;
  productsToReuse: number;
  batchesToCreate: number;
}

export interface ParsedImportRow {
  rowNo: number;
  cells: Record<string, string>;
  customFields: CustomFieldsValue;
}

export interface ImportJobKind {
  kind: MasterImportKind;
}
