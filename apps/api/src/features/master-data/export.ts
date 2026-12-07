import type { Database } from '../../db/mysql.ts';
import type { OwnerCapabilityEffectiveField } from '@wms/contracts';
import { effectiveOwnerCapability } from '../owner-capability/service.ts';
import { productFieldDefaults, productFieldLabels } from '@wms/contracts';

export interface ProductExportResult {
  text: string;
  fileName: string;
}

const builtinColumns: Record<string, string> = {
  name: 'name',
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

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  // 公式注入防护：以 = + - @ 或制表/回车开头时加单引号。
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
function customValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}
function parseCustomFields(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return {};
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  return typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

async function exportFields(
  db: Database,
  ownerCode: string | undefined,
): Promise<OwnerCapabilityEffectiveField[]> {
  if (ownerCode) {
    const effective = await effectiveOwnerCapability(db, ownerCode);
    return effective.fields.filter((field) => field.visible && field.exportable);
  }
  return productFieldDefaults
    .filter((field) => field.visible && field.exportable)
    .map((field) => ({
      fieldKey: field.fieldKey,
      label: productFieldLabels[field.fieldKey],
      builtin: true,
      dataType: null,
      unit: null,
      decimalPlaces: null,
      options: [],
      visible: field.visible,
      required: field.required,
      searchable: field.searchable,
      exportable: field.exportable,
      sortOrder: field.sortOrder,
    }));
}

/** 商品 CSV（P5-3）：只含可见且可导出的字段，按作业设置顺序；name 必含。 */
export async function exportProducts(db: Database, ownerCode?: string): Promise<ProductExportResult> {
  const fields = await exportFields(db, ownerCode);
  const columns = [
    ...new Map(fields.map((field) => [field.fieldKey, field])).values(),
  ];
  const clauses = ['source_del_flag=0', "source_kind<>'sku-spec'"];
  const values: string[] = [];
  if (ownerCode) {
    clauses.push('owner_code=?');
    values.push(ownerCode);
  } else clauses.push('owner_code IN (SELECT code FROM master_owners WHERE active=1)');
  const rows = await db.all(
    `SELECT * FROM master_products WHERE ${clauses.join(' AND ')} ORDER BY owner_code,created_at,code`,
    values,
  );
  const lines = [
    columns.map((field) => csvCell(field.label)).join(','),
    ...rows.map((row) => {
      const custom = parseCustomFields(row.custom_fields);
      return columns
        .map((field) => {
          if (!field.builtin)
            return csvCell(customValue(custom[field.fieldKey.slice(3)]));
          const column = builtinColumns[field.fieldKey];
          return csvCell(column ? row[column] : '');
        })
        .join(',');
    }),
  ];
  return {
    text: `\uFEFF${lines.join('\r\n')}\r\n`,
    fileName: ownerCode ? 'products.csv' : 'products-all.csv',
  };
}
