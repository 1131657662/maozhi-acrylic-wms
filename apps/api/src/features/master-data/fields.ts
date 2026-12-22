import type { MasterCatalog, MasterItem } from '@wms/contracts';
import { masterItemSchema } from '@wms/contracts';
import type { Row } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { storedCustomFields } from '../custom-fields/values.ts';

const productFields = {
  model: 'model',
  externalCode: 'external_code',
  categoryCode: 'category_code',
  packageType: 'package_type',
  packageColor: 'package_color',
  strapColor: 'strap_color',
  unit: 'unit',
  minAlertTonnes: 'min_alert_tonnes',
  maxAlertTonnes: 'max_alert_tonnes',
  memo: 'memo',
};
export const editableColumns: Record<MasterCatalog, Record<string, string>> = {
  products: productFields,
  categories: {},
  warehouses: { contact: 'contact', phone: 'phone', address: 'address', memo: 'memo' },
  customers: { memo: 'memo' },
  owners: { memo: 'memo' },
  suppliers: { memo: 'memo' },
};
export function validateMasterFields(catalog: MasterCatalog, input: object): void {
  const allowed = new Set([
    'code',
    'name',
    'active',
    ...Object.keys(editableColumns[catalog]),
    // 商品（P2-1）：ownerCode 只在创建时写入；id 只用于拒绝修改（P2_SPEC §3.2）。
    ...(catalog === 'products' ? ['ownerCode', 'id'] : []),
    // 自定义字段值（P2-4）只属于商品与货主；其他资料类型传了也按不支持字段拒绝。
    ...(catalog === 'products' || catalog === 'owners' ? ['customFields'] : []),
  ]);
  if (Object.keys(input).some((key) => !allowed.has(key)))
    throw new AppError('MASTER_FIELD_INVALID', '该类资料不支持填写这些内容；往来联系人请使用收送货档案', 422);
}
export function masterItem(row: Row, catalog: MasterCatalog): MasterItem {
  const extra: Record<string, unknown> = {};
  for (const [field, column] of Object.entries(editableColumns[catalog]))
    extra[field] = field.endsWith('AlertTonnes') && row[column] !== null ? Number(row[column]) : row[column];
  if (catalog === 'products') {
    extra.originKind = row.origin_kind;
    extra.inventoryEligible = Number(row.inventory_eligible) === 1;
    // 内部 UUID 身份与内部货主编码只用于接口关联；界面只显示 ownerName。
    extra.id = row.id;
    extra.ownerCode = row.owner_code;
    if (row.owner_name !== undefined) extra.ownerName = row.owner_name ?? null;
    // 列表「更新时间」用；库里是 'YYYY-MM-DD HH:MM:SS.mmm'（UTC），转成 ISO 供前端格式化。
    if (typeof row.updated_at === 'string') extra.updatedAt = `${row.updated_at.replace(' ', 'T')}Z`;
  }
  if (catalog === 'owners' || catalog === 'suppliers') {
    extra.defaultCustomerCode = row.default_customer_code ?? null;
    extra.preferredMeasureMode = row.preferred_measure_mode ?? null;
    extra.preferredPickMode = row.preferred_pick_mode ?? null;
  }
  // Owner codes stay internal; legacyCode/legacy_supplier_code is not part of the owner API.
  if (['customers', 'warehouses'].includes(catalog)) extra.legacyCode = row.legacy_code ?? null;
  // 自定义字段值（P2-4）：商品/货主才有 custom_fields 列，空值统一回 {}。
  if (catalog === 'products' || catalog === 'owners' || catalog === 'suppliers')
    extra.customFields = storedCustomFields(row.custom_fields);
  return masterItemSchema.parse({ code: row.code, name: row.name, active: Number(row.active) === 1, ...extra });
}
