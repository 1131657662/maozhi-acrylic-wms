import {
  MASTER_EXPORT_MAX_ROWS,
  masterListQuerySchema,
  normalizePlate,
  shanghaiToday,
  vehicleListQuerySchema,
  type MasterListQuery,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { catalogTable } from './catalogs.ts';
import { masterListPredicate } from './search-query.ts';
import { dbIso } from './options/service.ts';
import { resolveCustomFieldFilters, takeCustomFieldFilters } from '../custom-fields/filter.ts';
import { assertOwnerFiltersSearchable, productCustomFieldOwnerPredicate } from './owner-fields.ts';
import { activeContactFieldSql } from './party-contacts.ts';

/**
 * P11-1 每页签导出（只读）：服务端生成 CSV（UTF-8 BOM、中文表头），导出当前筛选的全部命中，
 * 不限于当前页；上限 20,000 行，超出 422 EXPORT_TOO_LARGE；不落库、不写业务表。
 * 货主/商品不导出内部编码；客户/仓库按「名称 + 编码」辅助列导出。
 */
export const exportCatalogKinds = ['products', 'categories', 'warehouses', 'customers', 'owners', 'vehicles'] as const;
export type ExportCatalog = (typeof exportCatalogKinds)[number];

/** 导出只接受 6 类基础资料；`suppliers` 仍是货主的兼容别名。 */
export function parseExportCatalog(value: unknown): ExportCatalog {
  const raw = String(value ?? '');
  if (raw === 'suppliers') return 'owners';
  if ((exportCatalogKinds as readonly string[]).includes(raw)) return raw as ExportCatalog;
  throw new AppError('NOT_FOUND', '资料类型不存在', 404);
}

const CATALOG_LABELS: Record<ExportCatalog, string> = {
  products: '商品',
  categories: '分类',
  warehouses: '仓库',
  customers: '客户',
  owners: '货主',
  vehicles: '车辆',
};

function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function csvLine(values: unknown[]): string {
  return values.map(csvCell).join(',');
}

function statusText(active: unknown): string {
  return Number(active) === 1 ? '启用' : '停用';
}

function dbTime(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = dbIso(value);
  // CSV 用本地可读格式（库内为 UTC）：保留到秒，去掉 T/Z。
  return text.replace('T', ' ').replace(/\.\d+Z?$/, '').replace(/Z$/, '');
}

function tooLarge(): AppError {
  return new AppError(
    'EXPORT_TOO_LARGE',
    `导出超过 ${MASTER_EXPORT_MAX_ROWS} 行，请缩小筛选条件后重试`,
    422,
    { limit: MASTER_EXPORT_MAX_ROWS },
  );
}

interface TableExport {
  headers: string[];
  query: (db: Database, filter: { sql: string; values: string[] }, limit: number) => Promise<Row[]>;
  row: (row: Row, lookups: Lookups) => unknown[];
}

interface Lookups {
  owners: Map<string, string>;
  categories: Map<string, string>;
}

async function loadLookups(db: Database, catalog: ExportCatalog): Promise<Lookups> {
  const owners = new Map<string, string>();
  const categories = new Map<string, string>();
  if (catalog === 'products') {
    for (const row of await db.all('SELECT code,name FROM master_owners'))
      owners.set(String(row.code), String(row.name));
    // P23-05：与列表/分类选择器同一口径（未删除分类，含停用）；已删分类视为未取到名称。
    for (const row of await db.all('SELECT code,name FROM master_product_categories WHERE source_del_flag=0'))
      categories.set(String(row.code), String(row.name));
  }
  return { owners, categories };
}

const contactSubquery = (
  partyType: 'customer' | 'owner',
  field: 'name' | 'phone' | 'address',
  table: string,
): string => activeContactFieldSql(partyType, field, `${table}.code`);

const catalogExports: Record<Exclude<ExportCatalog, 'vehicles'>, TableExport> = {
  products: {
    headers: [
      '货主',
      '品名',
      '规格',
      '商品分类',
      '外部编码',
      '包装类型',
      '包装颜色',
      '扎带颜色',
      '单位',
      '最低库存预警(吨)',
      '最高库存预警(吨)',
      '备注',
      '状态',
      '更新时间',
    ],
    query: (db, filter, limit) =>
      db.all(`SELECT * FROM master_products WHERE ${filter.sql} ORDER BY created_at DESC,code LIMIT ?`, [
        ...filter.values,
        limit,
      ]),
    row: (row, lookups) => [
      lookups.owners.get(String(row.owner_code)) ?? '',
      row.name,
      row.model,
      row.category_code ? (lookups.categories.get(String(row.category_code)) ?? '') : '',
      row.external_code,
      row.package_type,
      row.package_color,
      row.strap_color,
      row.unit,
      row.min_alert_tonnes,
      row.max_alert_tonnes,
      row.memo,
      statusText(row.active),
      dbTime(row.updated_at),
    ],
  },
  categories: {
    headers: ['名称', '编码', '状态', '更新时间'],
    query: (db, filter, limit) =>
      db.all(`SELECT * FROM master_product_categories WHERE ${filter.sql} ORDER BY code LIMIT ?`, [
        ...filter.values,
        limit,
      ]),
    row: (row) => [row.name, row.code, statusText(row.active), dbTime(row.updated_at)],
  },
  warehouses: {
    headers: ['名称', '编码', '联系人', '电话', '地址', '备注', '状态', '更新时间'],
    query: (db, filter, limit) =>
      db.all(`SELECT * FROM master_warehouses WHERE ${filter.sql} ORDER BY code LIMIT ?`, [
        ...filter.values,
        limit,
      ]),
    row: (row) => [
      row.name,
      row.code,
      row.contact,
      row.phone,
      row.address,
      row.memo,
      statusText(row.active),
      dbTime(row.updated_at),
    ],
  },
  customers: {
    headers: ['名称', '编码', '联系人', '电话', '地址', '状态', '更新时间'],
    query: (db, filter, limit) =>
      db.all(
        `SELECT *,${contactSubquery('customer', 'name', 'master_customers')} AS contact_name,
          ${contactSubquery('customer', 'phone', 'master_customers')} AS contact_phone,
          ${contactSubquery('customer', 'address', 'master_customers')} AS contact_address
         FROM master_customers WHERE ${filter.sql} ORDER BY code LIMIT ?`,
        [...filter.values, limit],
      ),
    row: (row) => [
      row.name,
      row.code,
      row.contact_name,
      row.contact_phone,
      row.contact_address,
      statusText(row.active),
      dbTime(row.updated_at),
    ],
  },
  owners: {
    headers: ['名称', '联系人', '电话', '地址', '备注', '状态', '更新时间'],
    query: (db, filter, limit) =>
      db.all(
        `SELECT *,${contactSubquery('owner', 'name', 'master_owners')} AS contact_name,
          ${contactSubquery('owner', 'phone', 'master_owners')} AS contact_phone,
          ${contactSubquery('owner', 'address', 'master_owners')} AS contact_address
         FROM master_owners WHERE ${filter.sql} ORDER BY name,code LIMIT ?`,
        [...filter.values, limit],
      ),
    // 货主不导出内部编码（S+4 位），界面与导出零编码。
    row: (row) => [
      row.name,
      row.contact_name,
      row.contact_phone,
      row.contact_address,
      row.memo,
      statusText(row.active),
      dbTime(row.updated_at),
    ],
  },
};

const VEHICLE_HEADERS = ['车牌', '司机', '电话', '备注', '来源', '状态', '使用次数', '最近使用时间'];

async function vehicleRows(db: Database, query: MasterListQuery & { match?: 'exact' }): Promise<Row[]> {
  // 与 GET /master/vehicles（vehicles.listVehicles）同口径：归一化车牌；match=exact 精确，否则包含。
  const normalized = normalizePlate(query.q ?? query.keyword);
  const clauses: string[] = [];
  const values: string[] = [];
  clauses.push(query.match === 'exact' ? 'plate_normalized = ?' : "plate_normalized LIKE ? ESCAPE '!'");
  values.push(query.match === 'exact' ? normalized : `%${normalized.replace(/[!%_]/g, '!$&')}%`);
  if (query.status !== 'all') clauses.push(`active=${query.status === 'active' ? 1 : 0}`);
  const filter = clauses.join(' AND ');
  return db.all(`SELECT * FROM master_vehicles WHERE ${filter} ORDER BY plate_normalized LIMIT ?`, [
    ...values,
    MASTER_EXPORT_MAX_ROWS + 1,
  ]);
}

export async function exportMasterCatalog(
  db: Database,
  input: ExportCatalog,
  queryInput: unknown,
): Promise<{ text: string; fileName: string; label: string }> {
  const catalog = input;
  // 与列表一致：先摘出 cf.*，其余参数交给严格 schema；导出同样应用自定义字段筛选。
  const { query: raw, filters } = takeCustomFieldFilters(queryInput);
  // 车辆导出兼容 list 的 match=exact；其余目录沿用 masterListQuerySchema。
  const vehicleQuery = catalog === 'vehicles' ? vehicleListQuerySchema.parse(raw) : null;
  const query = vehicleQuery ?? masterListQuerySchema.parse(raw);
  const objectType = catalog === 'products' ? 'product' : catalog === 'owners' ? 'owner' : null;
  if (filters.length && !objectType)
    throw new AppError('CUSTOM_FIELD_FILTER_UNSUPPORTED', '该资料类型不支持按自定义字段筛选', 422);
  // P23-07/11：列表会因货主作业设置拒绝不可搜索的字段筛选；导出必须同样 422，避免“列表 422、导出 200”。
  if (catalog === 'products')
    await assertOwnerFiltersSearchable(
      db,
      query.owner,
      {
        externalCode: query.externalCode || undefined,
        categoryCode: query.categoryCode || undefined,
        packageType: query.packageType || undefined,
        packageColor: query.packageColor || undefined,
        unit: query.unit || undefined,
      },
      filters,
    );
  const label = CATALOG_LABELS[catalog];
  let lines: string[];
  if (catalog === 'vehicles') {
    const rows = await vehicleRows(db, vehicleQuery!);
    if (rows.length > MASTER_EXPORT_MAX_ROWS) throw tooLarge();
    lines = [
      csvLine(VEHICLE_HEADERS),
      ...rows.map((row) =>
        csvLine([
          row.plate_original,
          row.driver,
          row.phone,
          row.memo,
          row.source === 'auto' ? '自动登记' : '手工建档',
          statusText(row.active),
          Number(row.use_count),
          row.last_used_at ? dbTime(row.last_used_at) : '',
        ]),
      ),
    ];
  } else {
    const plan = catalogExports[catalog];
    const customPredicates = objectType
      ? await resolveCustomFieldFilters(
          db,
          objectType,
          filters,
          `${catalogTable(catalog)}.${objectType === 'owner' ? 'code' : 'id'}`,
        )
      : [];
    // W1-B：与列表同一 WHERE 收紧（未显式选货主时按每行 owner 有效 visible && searchable）；
    // COUNT、行查询与导出行共用该 filter，不做当前页后置过滤。
    if (catalog === 'products' && filters.length && !query.owner?.length) {
      const ownerPredicate = await productCustomFieldOwnerPredicate(db, filters);
      if (ownerPredicate) customPredicates.push(ownerPredicate);
    }
    const filter = masterListPredicate(catalog, query, customPredicates);
    const total = Number(
      (await db.get(`SELECT COUNT(*) AS n FROM ${catalogTable(catalog)} WHERE ${filter.sql}`, filter.values))?.n ?? 0,
    );
    if (total > MASTER_EXPORT_MAX_ROWS) throw tooLarge();
    const rows = await plan.query(db, filter, MASTER_EXPORT_MAX_ROWS + 1);
    if (rows.length > MASTER_EXPORT_MAX_ROWS) throw tooLarge();
    const lookups = await loadLookups(db, catalog);
    lines = [csvLine(plan.headers), ...rows.map((row) => csvLine(plan.row(row, lookups)))];
  }
  return {
    text: `\uFEFF${lines.join('\r\n')}\r\n`,
    fileName: `${label}-${shanghaiToday()}.csv`,
    label,
  };
}
