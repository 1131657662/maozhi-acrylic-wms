import {
  shanghaiToday,
  stockAsOfCopy,
  stockAsOfModelOptionsQuerySchema,
  stockAsOfModelOptionsSchema,
  type StockAsOfModelOption,
  type StockAsOfModelOptions,
  type StockAsOfModelOptionsQuery,
  type StockAsOfModelOptionsQueryInput,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import { contains, type Predicate } from '../web-lists/query.ts';
import { readStockAsOfAllInSnapshot } from './as-of.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import {
  fieldAllowed,
  loadFieldPermissions,
  permissionsForOwner,
} from './owner-field-access.ts';
import {
  loadStockProductAttributes,
  matchesStockSearch,
  searchableFieldKeys,
} from './stock-search.ts';

/**
 * P19 截止型号候选（只读 `GET /api/v1/stock/as-of/model-options`）：
 * - 与截止查询同一只读快照/关账快照/按流水重算口径（同源）；
 * - 返回所选截止日/货主/仓库/层/口径下实际有记录的（货主×商品）选项：型号/品名/业务编码/包/吨/仓库数/货主；
 * - 仅出现在待确认单据（截止日尚未入账）的商品也列出并标 `pendingOnly=true`（数量为 0，不伪造库存）；
 * - 业务编码按有效货主字段权限裁剪；关键词与综合搜索共用归一化/字段权限，不匹配内部 code/UUID/货主编码。
 */
export async function readStockAsOfModelOptions(
  db: Database,
  input: StockAsOfModelOptionsQueryInput,
): Promise<StockAsOfModelOptions> {
  const query = stockAsOfModelOptionsQuerySchema.parse(input);
  const date = query.date ?? shanghaiToday();
  return db.readSnapshot(async (tx) => {
    const asOf = await readStockAsOfAllInSnapshot(tx, {
      date,
      ...(query.owner?.length ? { owner: query.owner } : {}),
      ...(query.ownerCodes?.length ? { ownerCodes: query.ownerCodes } : {}),
      ...(query.warehouse ? { warehouse: query.warehouse } : {}),
      ...(query.warehouseCodes?.length ? { warehouseCodes: query.warehouseCodes } : {}),
      layer: query.layer,
      basis: query.basis,
    });
    const owners = await resolveOwnerScope(
      tx,
      [...new Set([...(query.owner ?? []), ...(query.ownerCodes ?? [])])],
    );
    const warehouseCodes = [...new Set(query.warehouseCodes ?? [])];
    interface Accumulator {
      ownerCode: string;
      ownerName: string;
      productCode: string;
      productName: string;
      productModel: string | null;
      externalCode: string | null;
      packages: number;
      weightGrams: number;
      warehouses: Set<string>;
      pendingOnly: boolean;
    }
    const map = new Map<string, Accumulator>();
    const keyOf = (ownerCode: string, productCode: string) => JSON.stringify([ownerCode, productCode]);
    for (const row of asOf.rows) {
      const key = keyOf(row.ownerCode, row.productCode);
      const current = map.get(key) ?? {
        ownerCode: row.ownerCode,
        ownerName: row.ownerName,
        productCode: row.productCode,
        productName: row.productName,
        productModel: row.productModel,
        externalCode: row.externalCode,
        packages: 0,
        weightGrams: 0,
        warehouses: new Set<string>(),
        pendingOnly: false,
      };
      current.packages += row.packages;
      current.weightGrams += row.weightGrams;
      current.warehouses.add(row.warehouseCode);
      map.set(key, current);
    }
    // 仅出现在待确认单据（尚未入账）的商品：按截止日有效业务日期与单头状态取，标注 pendingOnly。
    const pendingRows = [
      ...(await pendingProductRows(tx, 'inbound', date, query, owners, warehouseCodes)),
      ...(await pendingProductRows(tx, 'outbound', date, query, owners, warehouseCodes)),
    ];
    for (const row of pendingRows) {
      const key = keyOf(row.ownerCode, row.productCode);
      if (map.has(key)) continue;
      map.set(key, {
        ownerCode: row.ownerCode,
        ownerName: row.ownerName,
        productCode: row.productCode,
        productName: row.productName,
        productModel: row.productModel,
        externalCode: row.externalCode,
        packages: 0,
        weightGrams: 0,
        warehouses: new Set<string>(),
        pendingOnly: true,
      });
    }
    const optionOwners = [...new Set([...map.values()].map((entry) => entry.ownerCode))];
    const permissions = await loadFieldPermissions(tx, [...new Set([...optionOwners, ...(owners ?? [])])]);
    const keyword = query.keyword?.trim();
    const attributes = keyword
      ? await loadStockProductAttributes(tx, [...new Set([...map.values()].map((entry) => entry.productCode))])
      : new Map();
    let options: StockAsOfModelOption[] = [...map.values()].map((entry) => {
      const permission = permissionsForOwner(permissions, entry.ownerCode);
      const visibleCode = fieldAllowed(permission, 'visible', 'externalCode');
      return {
        ownerCode: entry.ownerCode,
        ownerName: entry.ownerName,
        productCode: entry.productCode,
        productName: entry.productName,
        productModel: entry.productModel,
        externalCode: visibleCode ? entry.externalCode : null,
        packages: entry.packages,
        weightGrams: entry.weightGrams,
        warehouseCount: entry.warehouses.size,
        pendingOnly: entry.pendingOnly,
      };
    });
    if (keyword) {
      options = options.filter((option) => {
        const permission = permissionsForOwner(permissions, option.ownerCode);
        return matchesStockSearch(
          {
            ownerName: option.ownerName,
            warehouseName: '',
            productCode: option.productCode,
            productName: option.productName,
            productModel: option.productModel,
            externalCode: option.externalCode,
            attributes: attributes.get(option.productCode),
          },
          keyword,
          searchableFieldKeys(permission),
          false,
        );
      });
    }
    options.sort(
      (left, right) =>
        left.ownerName.localeCompare(right.ownerName, 'zh-Hans-CN') ||
        left.productName.localeCompare(right.productName, 'zh-Hans-CN') ||
        (left.productModel ?? '').localeCompare(right.productModel ?? '', 'zh-Hans-CN') ||
        left.productCode.localeCompare(right.productCode),
    );
    const total = options.length;
    const start = (query.page - 1) * query.pageSize;
    return stockAsOfModelOptionsSchema.parse({
      date,
      layer: query.layer,
      basis: asOf.basis,
      basisReason: asOf.basisReason,
      closeVersion: asOf.closeVersion,
      options: options.slice(start, start + query.pageSize),
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  });
}

/** 待确认单据的商品（按单头货主/仓库与有效业务日期范围），只读 DISTINCT 行。 */
async function pendingProductRows(
  db: Database,
  kind: 'inbound' | 'outbound',
  date: string,
  query: StockAsOfModelOptionsQuery,
  owners: string[] | null,
  warehouseCodes: string[],
): Promise<
  {
    ownerCode: string;
    ownerName: string;
    productCode: string;
    productName: string;
    productModel: string | null;
    externalCode: string | null;
  }[]
> {
  const inbound = kind === 'inbound';
  const header = inbound ? 'r' : 'o';
  const ownerJoin = inbound ? 'o' : 'ow';
  const effective = effectiveBusinessDateSql(kind, header);
  const parts: Predicate = { sql: '', values: [] };
  if (owners?.length) {
    parts.sql += ` AND ${header}.owner_code IN (${owners.map(() => '?').join(',')})`;
    parts.values.push(...owners);
  }
  if (warehouseCodes.length) {
    parts.sql += ` AND ${header}.warehouse_code IN (${warehouseCodes.map(() => '?').join(',')})`;
    parts.values.push(...warehouseCodes);
  }
  if (query.warehouse?.trim()) {
    const pattern = contains(query.warehouse.trim());
    parts.sql += ` AND (${header}.warehouse_code LIKE ? ESCAPE '!' OR w.name LIKE ? ESCAPE '!')`;
    parts.values.push(pattern, pattern);
  }
  const from = inbound
    ? `FROM inbound_receipts r
       JOIN inbound_lines l ON l.receipt_id=r.id AND l.source_del_flag=0
       JOIN master_products p ON p.code=l.product_code AND p.inventory_eligible=1
       LEFT JOIN master_warehouses w ON w.code=r.warehouse_code
       LEFT JOIN master_owners o ON o.code=r.owner_code`
    : `FROM outbound_orders o
       JOIN outbound_lines l ON l.order_id=o.id AND l.source_del_flag=0
       JOIN master_products p ON p.code=l.product_code AND p.inventory_eligible=1
       LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
       LEFT JOIN master_owners ow ON ow.code=o.owner_code`;
  const pendingWhere = inbound
    ? "r.source_del_flag=0 AND r.posting_state='pending' AND r.status='pending'"
    : "o.source_del_flag=0 AND o.status IN ('open','partially_shipped')";
  const rows = await db.all(
    `SELECT DISTINCT ${header}.owner_code AS ownerCode,
      COALESCE(${ownerJoin}.name,'${stockAsOfCopy.missingOwner}') AS ownerName,
      l.product_code AS productCode,p.name AS productName,
      COALESCE(NULLIF(p.model,''),p.source_model) AS productModel,p.external_code AS externalCode
    ${from}
    WHERE ${pendingWhere} AND ${effective}<=?${parts.sql}`,
    [date, ...parts.values],
  );
  return rows.map((row) => ({
    ownerCode: String(row.ownerCode),
    ownerName: String(row.ownerName),
    productCode: String(row.productCode),
    productName: String(row.productName),
    productModel: row.productModel == null ? null : String(row.productModel),
    externalCode: row.externalCode == null ? null : String(row.externalCode),
  }));
}
