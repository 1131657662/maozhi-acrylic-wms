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
  /** P11-1 新增 5 类基础资料：分类编码、联系人/电话/地址、车辆司机与车牌。 */
  code?: string | null;
  contact?: string | null;
  phone?: string | null;
  address?: string | null;
  plate?: string | null;
  driver?: string | null;
  customFields: CustomFieldsValue;
}

export interface EvaluatedRow {
  rowNo: number;
  action: 'create' | 'error' | 'skip';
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
