import type { MasterCatalogImportKind } from '@wms/contracts';

/**
 * P11-1 新增 5 类基础资料导入的列定义与去重键（只新增、不更新；重复键跳过）。
 * 编码：分类手工编码（必填）；仓库/客户/货主编码由系统生成，不提供编码列；
 * 车辆以归一化车牌为唯一键。
 */
export interface CatalogImportSpec {
  /** 模板列（中文），同时决定解析顺序与「可用列」提示。 */
  headers: readonly string[];
  required: readonly string[];
  /** 去重键：categories=code，warehouses/customers/owners=name，vehicles=normalized_plate。 */
  key: 'code' | 'name' | 'normalized_plate';
  duplicateMessage: string;
}

export const catalogImportSpecs: Record<MasterCatalogImportKind, CatalogImportSpec> = {
  categories: {
    // 分类表只有 code/name/active：没有备注列（与 master-data 可编辑字段白名单一致）。
    headers: ['编码', '名称'],
    required: ['编码', '名称'],
    key: 'code',
    duplicateMessage: '编码已存在，跳过（导入只新增、不覆盖）',
  },
  warehouses: {
    headers: ['名称', '联系人', '电话', '地址', '备注'],
    required: ['名称'],
    key: 'name',
    duplicateMessage: '已存在同名仓库，跳过（导入只新增、不覆盖）',
  },
  customers: {
    headers: ['名称', '联系人', '电话', '地址', '备注'],
    required: ['名称'],
    key: 'name',
    duplicateMessage: '已存在同名客户，跳过（导入只新增、不覆盖）',
  },
  owners: {
    headers: ['名称', '联系人', '电话', '地址', '备注'],
    required: ['名称'],
    key: 'name',
    duplicateMessage: '已存在同名货主，跳过（导入只新增、不覆盖）',
  },
  vehicles: {
    headers: ['车牌', '司机', '电话', '备注'],
    required: ['车牌'],
    key: 'normalized_plate',
    duplicateMessage: '车牌已存在，跳过（导入只新增、不覆盖）',
  },
};
