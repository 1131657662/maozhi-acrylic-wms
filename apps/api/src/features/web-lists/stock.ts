import {
  webStockQueryListSchema,
  reportSelections,
  SNAPSHOT_MISSING_TEXT,
  type WebStockQuery,
  type WebStockQueryRow,
  type WebStockQuerySummary,
  type WebStockWarehouseFacet,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { hash } from '../../shared/hash.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import { AppError } from '../../shared/errors.ts';
import { reportUnclassifiedStock } from '../stock/source-diagnostics.ts';
import { pendingByLayer, type PendingLayers } from '../stock/balance.ts';
import { pendingByLayerChunked } from '../stock/pending.ts';
import { pendingExportStock } from '../web-exports/pending-stock.ts';
import { agingStock, type AgingCell } from '../stock/aging.ts';
import { cellBalanceSource, type StockCellFilter } from '../stock/balance.ts';
import { p3_0eReady, p53CapabilityReady, stockBucketsReady, stockReadTable } from '../../db/schema-support.ts';
import { aggregateGrams, pageResult, readPage, type ListReadQuery, type Predicate } from './query.ts';
import { ownerScopeFilter, resolveOwnerScope, type OwnerScope } from '../master-data/owner-filter.ts';
import { effectiveOwnerCapability } from '../owner-capability/service.ts';
import { capabilityConfiguredOwners, ownerFieldAccess } from '../stock/owner-field-access.ts';
import {
  applyStockFilters,
  fragmentList,
  hasStockFilters,
  needsDerivedFilter,
  normalizeStockFilters,
  splitScopeReady,
  STOCK_FRAGMENT_MAX_LENGTH,
  STOCK_FRAGMENTS_MAX,
  type StockAttributeFilter,
  type StockFilterInput,
} from './stock-filters.ts';

/**
 * P17 库存查询（GET /web/lists/stock）兼容扩展：
 * - 旧路径（无新增条件、无分组/分行）保持 P6-1 的 SQL 分页与 keyset 导出语义不变；
 * - 组合筛选（型号/业务编码/关键词/批次/等级/清单/数量范围/零与负库存）进入 SQL 谓词；
 * - 待发/库龄派生条件、`view` 分组、`split` 分行在服务端全筛选集上计算后再分页，
 *   保证「服务端分页与汇总、前端不重算」；导出仍按当前筛选，不新增「导出已选」接口。
 */
const MODEL_EXPRESSION = "COALESCE(NULLIF(p.model,''),p.source_model)";
const fields = (roughReady: boolean) =>
  `s.warehouse_code AS warehouseCode,COALESCE(w.name,s.warehouse_code) AS warehouseName,
  s.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  s.product_code AS productCode,p.name AS productName,${MODEL_EXPRESSION} AS productModel,
  p.source_kind AS sourceKind,p.external_code AS externalCode,s.packages,s.weight_tonnes,
  ${roughReady ? 's.rough_area AS roughArea,s.packaging_trait AS packagingTrait,' : ''}s.source_row_json`;
const sortColumns = {
  warehouseCode: 's.warehouse_code',
  productCode: 's.product_code',
  productName: 'p.name',
  packages: 's.packages',
  weightGrams: 's.weight_tonnes',
};

/** 语义校验：只对新增条件生效，全部中文、可读；类型错误仍由严格 schema 422。 */
export function assertStockQuery(query: WebStockQuery, attributes: StockAttributeFilter[] = []): void {
  if (
    query.packagesMin !== undefined &&
    query.packagesMax !== undefined &&
    query.packagesMin > query.packagesMax
  )
    throw new AppError('STOCK_QUERY_INVALID', '包数范围下限不能大于上限', 422);
  if (
    query.weightGramsMin !== undefined &&
    query.weightGramsMax !== undefined &&
    query.weightGramsMin > query.weightGramsMax
  )
    throw new AppError('STOCK_QUERY_INVALID', '重量范围下限不能大于上限', 422);
  if (query.grade && !query.batchNo)
    throw new AppError('STOCK_QUERY_INVALID', '按等级筛选时必须同时指定批次', 422);
  if (query.lastMovementFrom && query.lastMovementTo && query.lastMovementFrom > query.lastMovementTo)
    throw new AppError('STOCK_QUERY_INVALID', '最近变动开始日期不能晚于结束日期', 422);
  if (query.productList && query.productList.length > 200)
    throw new AppError('STOCK_QUERY_LIST_TOO_LARGE', '清单一次最多 200 项，请分批查询', 422);
  // F-01：多选商品编码 ≤200；超过明确 422，不静默截断。
  if (query.productCodes && query.productCodes.length > 200)
    throw new AppError('STOCK_QUERY_INVALID', '多选商品编码最多 200 项，请分批查询', 422);
  // P17（规则 06）：空格乱序片段 ≤8 段、每段 1–40 字符；超出或过长明确 422，不静默截断。
  const fragments = fragmentList(query.fragments);
  if (fragments.length > STOCK_FRAGMENTS_MAX)
    throw new AppError('STOCK_QUERY_INVALID', `空格片段最多 ${STOCK_FRAGMENTS_MAX} 个，请减少后重试`, 422);
  if (fragments.some((fragment) => fragment.length > STOCK_FRAGMENT_MAX_LENGTH))
    throw new AppError(
      'STOCK_QUERY_INVALID',
      `每个空格片段最多 ${STOCK_FRAGMENT_MAX_LENGTH} 个字符，请拆短后重试`,
      422,
    );
  if (query.split && !splitScopeReady(query))
    throw new AppError('STOCK_SPLIT_SCOPE_INVALID', '批次/等级/实桶分行只支持同时指定一个货主和一个商品', 422);
  if (query.split && query.layer === 'aggregate')
    throw new AppError('STOCK_SPLIT_SCOPE_INVALID', '聚合层没有批次/等级，请先切换到全部层或实桶层再分行', 422);
  if (query.split && needsDerivedFilter(query))
    throw new AppError('STOCK_QUERY_INVALID', '分行视图不支持待发/库龄筛选，请先在明细视图核对', 422);
  if (query.view !== 'rows' && needsDerivedFilter(query))
    throw new AppError('STOCK_QUERY_INVALID', '汇总视图不支持待发/库龄筛选，请先在明细视图筛选', 422);
  if (attributes.length > 5)
    throw new AppError('STOCK_QUERY_INVALID', '商品属性一次最多筛选 5 个字段', 422);
}

/**
 * 商品属性 JSON 参数的结构校验：必须是对象、最多 5 个字段、值为非空文本（数组表示同字段多值）。
 * 字段是否属于当前货主能力档案在 `assertOwnerFieldsSearchable` 中校验（需要数据库）。
 */
export function parseStockAttributes(raw: string | undefined): StockAttributeFilter[] {
  if (!raw?.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AppError('STOCK_QUERY_INVALID', '商品属性筛选必须是 JSON 对象', 422);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
    throw new AppError('STOCK_QUERY_INVALID', '商品属性筛选必须是 JSON 对象', 422);
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length > 5) throw new AppError('STOCK_QUERY_INVALID', '商品属性一次最多筛选 5 个字段', 422);
  const attributes: StockAttributeFilter[] = [];
  for (const [rawKey, rawValue] of entries) {
    const fieldKey = rawKey.trim().replace(/^cf:/, '');
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(fieldKey))
      throw new AppError('OWNER_FIELD_NOT_SEARCHABLE', '该商品属性不支持按值筛选', 422);
    const values = (Array.isArray(rawValue) ? rawValue : [rawValue])
      .map((value) => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : ''))
      .filter(Boolean);
    if (!values.length) throw new AppError('STOCK_QUERY_INVALID', '商品属性筛选值不能为空', 422);
    if (values.some((value) => value.length > 200))
      throw new AppError('STOCK_QUERY_INVALID', '商品属性筛选值过长', 422);
    attributes.push({ fieldKey, values: [...new Set(values)] });
  }
  return attributes;
}

/** 查询参数 → 筛选条件：`productModel` 是查询参数名（多值），筛选条件里叫 `productModels`。 */
function queryFilter(query: WebStockQuery, attributes: StockAttributeFilter[] = []): StockFilterInput {
  return normalizeStockFilters({
    product: query.product,
    warehouse: query.warehouse,
    warehouseCodes: query.warehouseCodes,
    productCode: query.productCode,
    source: query.source,
    productModels: query.productModel,
    externalCode: query.externalCode,
    keyword: query.keyword,
    fragments: query.fragments,
    batchNo: query.batchNo,
    grade: query.grade,
    exact: query.exact,
    productList: query.productList,
    listMode: query.listMode,
    productCodes: query.productCodes,
    packagesMin: query.packagesMin,
    packagesMax: query.packagesMax,
    weightGramsMin: query.weightGramsMin,
    weightGramsMax: query.weightGramsMax,
    zeroStock: query.zeroStock,
    negativeStock: query.negativeStock,
    hasStock: query.hasStock,
    categoryCodes: query.categoryCodes,
    packagingTraits: query.packagingTraits,
    packageColors: query.packageColors,
    units: query.units,
    attributes: attributes.length ? attributes : undefined,
    lastMovementFrom: query.lastMovementFrom,
    lastMovementTo: query.lastMovementTo,
  });
}

/**
 * 合并关系数据源入参：URL 的 `attributes` 是原始 JSON 字符串，这里换成已解析并校验的数组；
 * 其余字段与旧参数同名，`productModel`（入参单数）沿用规范化后的 `productModels`。
 */
function cellFilterOf(query: ListReadQuery<WebStockQuery>, filter: StockFilterInput): StockCellFilter {
  const { attributes: _rawAttributes, ...rest } = query;
  return { ...rest, ...filter, productModel: filter.productModels ?? query.productModel };
}

export function stockPredicate(
  table: string,
  query: Omit<WebStockQuery, 'pageSize'> & { pageSize: number },
  owners: OwnerScope,
  filter: StockFilterInput = queryFilter(query),
) {
  const parts: Predicate = {
    sql: `FROM ${table} s JOIN master_products p ON p.code=s.product_code
    LEFT JOIN master_warehouses w ON w.code=s.warehouse_code
    LEFT JOIN master_owners o ON o.code=s.owner_code
    WHERE s.source_del_flag=0 AND p.inventory_eligible=1${query.source ? " AND p.source_kind='erp-product'" : ''}`,
    values: [],
  };
  applyStockFilters(
    parts,
    {
      warehouseCode: 's.warehouse_code',
      warehouseName: 'w.name',
      ownerCode: 's.owner_code',
      productCode: 's.product_code',
      productName: 'p.name',
      productModel: MODEL_EXPRESSION,
      externalCode: 'p.external_code',
      packages: 's.packages',
      grams: 's.weight_tonnes*1000000',
      categoryCode: 'p.category_code',
      packageColor: 'p.package_color',
      unit: 'p.unit',
      packagingTrait: 's.packaging_trait',
      productId: 'p.id',
    },
    filter,
  );
  ownerScopeFilter(parts, 's.owner_code', owners);
  const warehouses = reportSelections(query.warehouseCodes);
  if (warehouses.length) {
    parts.sql += ` AND s.warehouse_code IN (${warehouses.map(() => '?').join(',')})`;
    parts.values.push(...warehouses);
  }
  if (query.productCode) {
    parts.sql += ' AND s.product_code=?';
    parts.values.push(query.productCode);
  }
  return parts;
}

interface StockContext {
  table: 'stock_aggregate' | 'stock';
  bucketsReady: boolean;
  roughReady: boolean;
  allLayers: boolean;
  bucketOnly: boolean;
}

/** 查询分页结果：派生筛选/分组路径会在行集上重算摘要与仓库条，未提供时由 SQL 谓词计算。 */
interface PageResult {
  items: WebStockQueryRow[];
  total: number;
  subtotal: Quantity;
  bucketSubtotal: Quantity;
  summary?: WebStockQuerySummary;
  facets?: WebStockWarehouseFacet[];
}

export async function listWebStock(db: Database, query: ListReadQuery<WebStockQuery>) {
  if (!query.exportSnapshot) await reportUnclassifiedStock(db);
  const attributes = parseStockAttributes(query.attributes);
  assertStockQuery(query, attributes);
  const filter = queryFilter(query, attributes);
  return db.transaction(async (tx) => {
    const owners = await resolveOwnerScope(tx, query.owner);
    await assertOwnerFieldsSearchable(tx, query, owners, attributes);
    const bucketsReady = await stockBucketsReady(tx);
    const roughReady = await p3_0eReady(tx);
    const table = await stockReadTable(tx);
    const context: StockContext = {
      table,
      bucketsReady,
      roughReady,
      allLayers: query.layer !== 'aggregate',
      bucketOnly: query.layer === 'bucket',
    };
    if ((filter.batchNo || filter.grade) && !bucketsReady)
      throw new AppError('STOCK_QUERY_INVALID', '当前库没有件重桶表，无法按批次/等级筛选', 422);
    if ((filter.batchNo || filter.grade) && !context.allLayers)
      throw new AppError('STOCK_QUERY_INVALID', '聚合层没有批次/等级，请先切换到全部层或实桶层', 422);
    const clock = await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf');
    const asOf = isoDate(clock?.asOf);
    // 导出的后续批次不需要全筛选汇总；首屏/首导出批次计算一次，避免每批全表扫描。
    const computeSummary = !query.exportKeyset || query.exportKeyset.after === undefined;
    const extended =
      needsDerivedFilter(query) ||
      query.view !== 'rows' ||
      Boolean(query.split) ||
      fragmentList(query.fragments).length > 0;
    const page = extended
      ? await extendedPage(tx, query, owners, context, filter, asOf)
      : await plainPage(tx, query, owners, context, filter, asOf);
    // F-08R2：visible 只控交互列表展示；导出（keyset）保留真实业务编码，由 web-exports 按 exportable
    // 决定整列省略，不得让导出拿到 null 后用「未记录」冒充真实编码。
    const fieldAccess = await ownerFieldAccess(
      tx,
      owners ?? (await capabilityConfiguredOwners(tx)),
    );
    if (!fieldAccess.visibleExternalCode && !query.exportKeyset)
      page.items = page.items.map((item) => ({ ...item, externalCode: null }));
    // 派生筛选（待发/库龄）作用在行集之后，摘要与仓库条必须同口径重算，不能停留在未过滤的 SQL 谓词。
    const summary =
      page.summary ?? (computeSummary ? await stockSummary(tx, query, owners, context, filter) : emptySummary());
    const warehouseFacets =
      page.facets ?? (computeSummary ? await stockWarehouseFacets(tx, query, owners, context, filter) : []);
    const result = {
      ...pageResult(page.items, query.exportSnapshot?.total ?? page.total, query),
      source: (query.scope ?? query.source)!,
      view: query.view,
      split: query.split ?? null,
      subtotal: page.subtotal,
      bucketSubtotal: page.bucketSubtotal,
      summary,
      warehouseFacets,
    };
    const watermark = hash(JSON.stringify(result));
    return webStockQueryListSchema.parse({ ...result, viewToken: watermark, watermark, asOf });
  });
}

function emptySummary(): WebStockQuerySummary {
  return {
    onHand: { packages: 0, weightGrams: 0 },
    pending: { packages: 0, weightGrams: 0 },
    available: { packages: 0, weightGrams: 0 },
    productCount: 0,
    gapRows: 0,
    gap: { packages: 0, weightGrams: 0 },
    ownerCount: 0,
    warehouseCount: 0,
  };
}

interface Quantity {
  packages: number;
  weightGrams: number;
}
const zero = (): Quantity => ({ packages: 0, weightGrams: 0 });
const add = (left: Quantity, right: Quantity): Quantity => ({
  packages: left.packages + right.packages,
  weightGrams: left.weightGrams + right.weightGrams,
});
const sub = (left: Quantity, right: Quantity): Quantity => ({
  packages: left.packages - right.packages,
  weightGrams: left.weightGrams - right.weightGrams,
});
/** 计划缺口：待发超过在库的部分；按包/吨分别判断，恒非负，不跨仓抵销。 */
const gapOf = (onHand: Quantity, pending: Quantity): Quantity => ({
  packages: Math.max(pending.packages - onHand.packages, 0),
  weightGrams: Math.max(pending.weightGrams - onHand.weightGrams, 0),
});
const hasGap = (gap: Quantity): boolean => gap.packages > 0 || gap.weightGrams > 0;

interface CellRow {
  warehouseCode: string;
  warehouseName: string;
  ownerCode: string;
  ownerName: string;
  productCode: string;
  productName: string;
  productModel: string | null;
  sourceKind: string;
  externalCode: string | null;
  aggregate: Quantity;
  bucket: { pieces: number; weightGrams: number };
  roughArea: string | null;
  packagingTrait: string | null;
  sourceRow?: unknown;
}

/** 三种读模型（合并层/聚合层/实桶层）归一：合计恒为聚合层 + 实桶。 */
function normalizeCell(row: Row, allLayers: boolean): CellRow {
  const aggregate = allLayers
    ? { packages: Number(row.aggPackages ?? 0), weightGrams: aggregateGrams(row.aggTonnes ?? '0.0000') }
    : { packages: Number(row.packages), weightGrams: aggregateGrams(row.weight_tonnes) };
  const bucket = allLayers
    ? { pieces: Number(row.bucketPieces ?? 0), weightGrams: Number(row.bucketGrams ?? 0) }
    : { pieces: 0, weightGrams: 0 };
  return {
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(row.warehouseName),
    ownerCode: String(row.ownerCode),
    ownerName: String(row.ownerName),
    productCode: String(row.productCode),
    productName: String(row.productName),
    productModel: row.productModel == null ? null : String(row.productModel),
    sourceKind: String(row.sourceKind),
    externalCode: row.externalCode == null ? null : String(row.externalCode),
    aggregate,
    bucket,
    roughArea: row.roughArea == null ? null : String(row.roughArea),
    packagingTrait: row.packagingTrait == null ? null : String(row.packagingTrait),
    sourceRow: row.sourceRow ?? row.source_row_json,
  };
}

const cellKey = (cell: Pick<CellRow, 'warehouseCode' | 'ownerCode' | 'productCode'>) =>
  JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]);
const pairKey = (warehouseCode: unknown, productCode: unknown) => JSON.stringify([warehouseCode, productCode]);
const totalOf = (cell: CellRow): Quantity => ({
  packages: cell.aggregate.packages + cell.bucket.pieces,
  weightGrams: cell.aggregate.weightGrams + cell.bucket.weightGrams,
});
const pendingOf = (value: PendingLayers | undefined): Quantity =>
  value
    ? {
        packages: value.aggregate.packages + value.bucket.pieces,
        weightGrams: value.aggregate.weightGrams + value.bucket.weightGrams,
      }
    : zero();
const agingCellOf = (cell: CellRow): AgingCell => ({
  warehouseCode: cell.warehouseCode,
  productCode: cell.productCode,
  aggregate: { packages: cell.aggregate.packages, grams: cell.aggregate.weightGrams },
  ...(cell.sourceRow === undefined ? {} : { sourceRow: cell.sourceRow }),
});

/** 旧路径：无新增条件时保持 P6-1 的 SQL 分页/排序/keyset 导出语义。 */
async function plainPage(
  tx: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  context: StockContext,
  filter: StockFilterInput,
  asOf: string,
): Promise<PageResult> {
  const aggregatePredicate = stockPredicate(context.table, query, owners, filter);
  const page = context.bucketOnly
    ? await bucketPage(tx, query, owners, filter)
    : context.allLayers
      ? await readPage(
          tx,
          await cellBalanceSource(tx, cellFilterOf(query, filter), owners, {
            bucketsReady: context.bucketsReady,
            roughReady: context.roughReady,
            sort: { sortBy: query.sortBy, direction: query.direction },
          }),
          query,
        )
      : await readPage(
          tx,
          {
            fields: fields(context.roughReady),
            predicate: aggregatePredicate,
            keys: [sortColumns[query.sortBy], 's.warehouse_code', 's.product_code'],
            order: `${sortColumns[query.sortBy]} ${query.direction},s.warehouse_code ${query.direction},s.product_code ${query.direction}`,
          },
          query,
        );
  const subtotal =
    query.exportSnapshot?.subtotal ??
    (context.bucketOnly ? { packages: 0, weightGrams: 0 } : await stockSubtotal(tx, aggregatePredicate));
  const bucketSubtotal = context.bucketsReady
    ? await bucketSubtotalOf(tx, query, owners, filter)
    : { packages: 0, weightGrams: 0 };
  const items = await stockItems(
    tx,
    page.rows.map((row) => normalizeCell(row, context.allLayers)),
    { query, asOf, allLayers: context.allLayers, bucketOnly: context.bucketOnly },
  );
  return { items, total: page.total, subtotal, bucketSubtotal };
}

/**
 * 扩展路径：待发/库龄派生筛选、`view` 分组、`split` 分行都在服务端全筛选集上判定，
 * 再按同一口径分页；导出仍按当前筛选，用位置游标（不再依赖 SQL keyset 跳过条件）。
 */
async function extendedPage(
  tx: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  context: StockContext,
  filter: StockFilterInput,
  asOf: string,
) {
  // 分行也要取全筛选行集：summary/仓库条必须与片段等筛选同口径，不能只由分行结果推算。
  const cells = await orderedCells(tx, query, owners, context, filter);
  let rows: WebStockQueryRow[];
  let subtotal: Quantity = zero();
  let bucketSubtotal: Quantity = zero();
  let summary: WebStockQuerySummary | undefined;
  let facets: WebStockWarehouseFacet[] | undefined;
  const pending = await pendingByLayerChunked(
    tx,
    cells.map((cell) => ({
      warehouseCode: cell.warehouseCode,
      ownerCode: cell.ownerCode,
      productCode: cell.productCode,
    })),
  );
  const ages = await agingStock(tx, cells.map(agingCellOf), asOf, context.allLayers);
  const filtered = filterDerived(cells, pending, ages, query);
  if (query.split) {
    const split = await splitItems(tx, query, owners, filter);
    rows = split.items;
    bucketSubtotal = split.total;
    subtotal = zero();
  } else {
    for (const cell of filtered) {
      subtotal = add(subtotal, cell.aggregate);
      bucketSubtotal = add(bucketSubtotal, {
        packages: cell.bucket.pieces,
        weightGrams: cell.bucket.weightGrams,
      });
    }
    rows =
      query.view === 'by-product'
        ? groupByProduct(filtered, pending, ages, query)
        : query.view === 'by-warehouse'
          ? groupByWarehouse(filtered, pending, ages, query)
          : filtered.map((cell) =>
              itemOf(cell, pending, ages, query, {
                allLayers: context.allLayers,
                bucketOnly: context.bucketOnly,
              }),
            );
  }
  summary = cellSummary(filtered, pending);
  facets = facetsFromCells(filtered);
  const total = rows.length;
  const start = query.exportKeyset
    ? (query.exportKeyset.after?.position ?? 0)
    : (query.page - 1) * query.pageSize;
  const pageItems = rows.slice(start, start + query.pageSize);
  if (query.exportKeyset) {
    query.exportKeyset.accept(
      pageItems.length ? { keys: [], position: start + pageItems.length } : undefined,
    );
  }
  return {
    items: await withLastMovements(tx, pageItems),
    total,
    subtotal,
    bucketSubtotal,
    ...(summary ? { summary } : {}),
    ...(facets ? { facets } : {}),
  };
}

/** 派生筛选后的摘要：与行同一集合（全筛选，不是当前页），前端不重算。 */
function cellSummary(
  cells: CellRow[],
  pending: Map<string, PendingLayers>,
): WebStockQuerySummary {
  let onHand = zero();
  let pendingTotal = zero();
  let gap = zero();
  let gapRows = 0;
  const owners = new Set<string>();
  const warehouses = new Set<string>();
  const products = new Set<string>();
  for (const cell of cells) {
    const total = totalOf(cell);
    const cellPending = pendingOf(pending.get(cellKey(cell)));
    onHand = add(onHand, total);
    pendingTotal = add(pendingTotal, cellPending);
    const cellGap = gapOf(total, cellPending);
    if (hasGap(cellGap)) {
      gapRows += 1;
      gap = add(gap, cellGap);
    }
    owners.add(cell.ownerCode);
    warehouses.add(cell.warehouseCode);
    products.add(cell.productCode);
  }
  return {
    onHand,
    pending: pendingTotal,
    available: sub(onHand, pendingTotal),
    productCount: products.size,
    gapRows,
    gap,
    ownerCount: owners.size,
    warehouseCount: warehouses.size,
  };
}

/** 仓库条同口径：只聚合派生筛选后的行集合。 */
function facetsFromCells(cells: CellRow[]): WebStockWarehouseFacet[] {
  const map = new Map<string, { warehouseName: string; packages: number; weightGrams: number; products: Set<string> }>();
  for (const cell of cells) {
    const current = map.get(cell.warehouseCode) ?? {
      warehouseName: cell.warehouseName,
      packages: 0,
      weightGrams: 0,
      products: new Set<string>(),
    };
    current.packages += cell.aggregate.packages + cell.bucket.pieces;
    current.weightGrams += cell.aggregate.weightGrams + cell.bucket.weightGrams;
    current.products.add(cell.productCode);
    map.set(cell.warehouseCode, current);
  }
  return [...map.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([warehouseCode, value]) => ({
      warehouseCode,
      warehouseName: value.warehouseName,
      packages: value.packages,
      weightGrams: value.weightGrams,
      productCount: value.products.size,
    }));
}

/** 全筛选集（SQL 排序、不 LIMIT）；派生条件在此之后过滤，分页最后执行。 */
async function orderedCells(
  tx: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  context: StockContext,
  filter: StockFilterInput,
): Promise<CellRow[]> {
  if (context.bucketOnly) {
    const bucket = bucketSource(query, owners, filter);
    const rows = await tx.all(
      `SELECT ${bucket.fields} ${bucketFrom()} WHERE ${bucket.base}
      ${bucket.parts.sql} GROUP BY ${bucket.groupBy} ${havingSql(bucket.having)}
      ORDER BY ${bucket.order}`,
      [...bucket.parts.values, ...bucket.having.values],
    );
    return rows.map((row) => normalizeCell(row, true));
  }
  if (context.allLayers) {
    const source = await cellBalanceSource(tx, cellFilterOf(query, filter), owners, {
      bucketsReady: context.bucketsReady,
      roughReady: context.roughReady,
      sort: { sortBy: query.sortBy, direction: query.direction },
    });
    const rows = await tx.all(
      `SELECT ${source.fields} ${source.predicate.sql} ORDER BY ${source.order}`,
      source.predicate.values,
    );
    return rows.map((row) => normalizeCell(row, true));
  }
  const predicate = stockPredicate(context.table, query, owners, filter);
  const rows = await tx.all(
    `SELECT ${fields(context.roughReady)} ${predicate.sql}
    ORDER BY ${sortColumns[query.sortBy]} ${query.direction},s.warehouse_code ${query.direction},s.product_code ${query.direction}`,
    predicate.values,
  );
  return rows.map((row) => normalizeCell(row, false));
}

function filterDerived(
  cells: CellRow[],
  pending: Map<string, PendingLayers>,
  ages: Map<string, { agingBuckets: readonly number[]; unagingGrams: number }>,
  query: WebStockQuery,
): CellRow[] {
  return cells.filter((cell) => {
    // P17（规则 06）：空格乱序片段在合并读模型上补一次 JS 过滤（服务端分页前），
    // 与聚合/桶路径的 SQL 谓词同口径；只比对名称/型号/业务编码，大小写不敏感。
    if (!matchesFragments(cell, query.fragments)) return false;
    const cellPending = pendingOf(pending.get(cellKey(cell)));
    const onHand = totalOf(cell);
    const gap = gapOf(onHand, cellPending);
    if (query.hasPending && cellPending.packages === 0 && cellPending.weightGrams === 0) return false;
    if (query.planGap && !hasGap(gap)) return false;
    if (query.agingBucket || query.hasUnaging) {
      const aging = ages.get(pairKey(cell.warehouseCode, cell.productCode));
      if (!aging) return false;
      if (query.hasUnaging && aging.unagingGrams <= 0) return false;
      if (query.agingBucket && (aging.agingBuckets[agingIndex(query.agingBucket)] ?? 0) <= 0) return false;
    }
    return true;
  });
}

/** 片段匹配：每段都在名称/型号/业务编码任一中出现（AND）；空片段列表视为不过滤。 */
export function matchesFragments(
  cell: Pick<CellRow, 'productName' | 'productModel' | 'externalCode'>,
  fragments: string | undefined,
): boolean {
  const list = fragmentList(fragments);
  if (!list.length) return true;
  const haystack = [cell.productName, cell.productModel ?? '', cell.externalCode ?? ''].map((value) =>
    value.toLocaleLowerCase(),
  );
  return list.every((fragment) => {
    const needle = fragment.toLocaleLowerCase();
    return haystack.some((value) => value.includes(needle));
  });
}

function agingIndex(bucket: NonNullable<WebStockQuery['agingBucket']>): number {
  return { '0-30': 0, '31-60': 1, '61-90': 2, '91-180': 3, over180: 4 }[bucket];
}

function itemOf(
  cell: CellRow,
  pending: Map<string, PendingLayers>,
  ages: Map<string, { agingBuckets: readonly number[]; unagingGrams: number }>,
  query: WebStockQuery,
  layers: { allLayers: boolean; bucketOnly: boolean },
): WebStockQueryRow {
  const { allLayers, bucketOnly } = layers;
  const layerPending = pending.get(cellKey(cell));
  const aggregatePending = bucketOnly ? zero() : (layerPending?.aggregate ?? zero());
  const bucketPending = allLayers
    ? (layerPending?.bucket ?? { pieces: 0, weightGrams: 0 })
    : { pieces: 0, weightGrams: 0 };
  const totalOnHand = allLayers
    ? totalOf(cell)
    : { packages: cell.aggregate.packages, weightGrams: cell.aggregate.weightGrams };
  const totalPending = {
    packages: aggregatePending.packages + bucketPending.pieces,
    weightGrams: aggregatePending.weightGrams + bucketPending.weightGrams,
  };
  const gap = gapOf(totalOnHand, totalPending);
  const aging = ages.get(pairKey(cell.warehouseCode, cell.productCode));
  const bucketOnHand = allLayers
    ? { pieces: cell.bucket.pieces, weightGrams: cell.bucket.weightGrams }
    : { pieces: 0, weightGrams: 0 };
  return {
    id: JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]),
    source: (query.scope ?? query.source)!,
    sourceKind: cell.sourceKind,
    warehouseCode: cell.warehouseCode,
    warehouseName: cell.warehouseName,
    ownerCode: cell.ownerCode,
    ownerName: cell.ownerName,
    productCode: cell.productCode,
    productName: cell.productName,
    productModel: cell.productModel,
    lastMovementAt: null,
    packages: totalOnHand.packages,
    weightGrams: totalOnHand.weightGrams,
    onHand: totalOnHand,
    bucket: bucketOnHand,
    total: totalOnHand,
    pending: totalPending,
    available: sub(totalOnHand, totalPending),
    layers: {
      aggregate: {
        onHand: cell.aggregate,
        pending: aggregatePending,
        available: sub(cell.aggregate, aggregatePending),
      },
      bucket: {
        onHand: bucketOnHand,
        pending: bucketPending,
        available: {
          pieces: bucketOnHand.pieces - bucketPending.pieces,
          weightGrams: bucketOnHand.weightGrams - bucketPending.weightGrams,
        },
      },
    },
    ...(cell.roughArea == null ? {} : { roughArea: cell.roughArea }),
    ...(cell.packagingTrait == null ? {} : { packagingTrait: cell.packagingTrait }),
    ...(cell.externalCode == null ? {} : { externalCode: cell.externalCode }),
    hasGap: hasGap(gap),
    gap,
    ...(aging
      ? { agingBuckets: [...aging.agingBuckets] as [number, number, number, number, number], unagingGrams: aging.unagingGrams }
      : { agingBuckets: [0, 0, 0, 0, 0] as [number, number, number, number, number], unagingGrams: 0 }),
  };
}

/** 按商品汇总：行身份 = 货主 + 商品；分组不改变账面数量，缺口按仓库格计数。 */
function groupByProduct(
  cells: CellRow[],
  pending: Map<string, PendingLayers>,
  ages: Map<string, { agingBuckets: readonly number[]; unagingGrams: number }>,
  query: WebStockQuery,
): WebStockQueryRow[] {
  interface Group {
    cell: CellRow;
    onHand: Quantity;
    aggregate: Quantity;
    bucket: Quantity;
    pendingAggregate: Quantity;
    pendingBucket: Quantity;
    warehouses: Set<string>;
    gapWarehouses: Set<string>;
    gap: Quantity;
    aging: [number, number, number, number, number];
    unagingGrams: number;
  }
  const groups = new Map<string, Group>();
  for (const cell of cells) {
    const key = JSON.stringify([cell.ownerCode, cell.productCode]);
    const group = groups.get(key) ?? {
      cell,
      onHand: zero(),
      aggregate: zero(),
      bucket: zero(),
      pendingAggregate: zero(),
      pendingBucket: zero(),
      warehouses: new Set<string>(),
      gapWarehouses: new Set<string>(),
      gap: zero(),
      aging: [0, 0, 0, 0, 0],
      unagingGrams: 0,
    };
    const layerPending = pending.get(cellKey(cell));
    const onHand = totalOf(cell);
    const cellPending = pendingOf(layerPending);
    group.onHand = add(group.onHand, onHand);
    group.aggregate = add(group.aggregate, cell.aggregate);
    group.bucket = add(group.bucket, { packages: cell.bucket.pieces, weightGrams: cell.bucket.weightGrams });
    group.pendingAggregate = add(group.pendingAggregate, layerPending?.aggregate ?? zero());
    group.pendingBucket = add(group.pendingBucket, {
      packages: layerPending?.bucket.pieces ?? 0,
      weightGrams: layerPending?.bucket.weightGrams ?? 0,
    });
    group.warehouses.add(cell.warehouseCode);
    const cellGap = gapOf(onHand, cellPending);
    if (hasGap(cellGap)) {
      group.gapWarehouses.add(cell.warehouseCode);
      group.gap = add(group.gap, cellGap);
    }
    const aging = ages.get(pairKey(cell.warehouseCode, cell.productCode));
    if (aging) {
      const buckets = group.aging;
      for (let index = 0; index < 5; index += 1)
        buckets[index] = (buckets[index] ?? 0) + (aging.agingBuckets[index] ?? 0);
      group.aging = buckets;
      group.unagingGrams += aging.unagingGrams;
    }
    groups.set(key, group);
  }
  const rows = [...groups.values()].map((group) => {
    const pendingTotal = add(group.pendingAggregate, group.pendingBucket);
    return {
      id: JSON.stringify(['by-product', group.cell.ownerCode, group.cell.productCode]),
      source: (query.scope ?? query.source)!,
      sourceKind: group.cell.sourceKind,
      warehouseCode: '',
      warehouseName: '',
      ownerCode: group.cell.ownerCode,
      ownerName: group.cell.ownerName,
      productCode: group.cell.productCode,
      productName: group.cell.productName,
      productModel: group.cell.productModel,
      lastMovementAt: null,
      packages: group.onHand.packages,
      weightGrams: group.onHand.weightGrams,
      onHand: group.onHand,
      bucket: { pieces: group.bucket.packages, weightGrams: group.bucket.weightGrams },
      total: group.onHand,
      pending: pendingTotal,
      available: sub(group.onHand, pendingTotal),
      layers: {
        aggregate: {
          onHand: group.aggregate,
          pending: group.pendingAggregate,
          available: sub(group.aggregate, group.pendingAggregate),
        },
        bucket: {
          onHand: { pieces: group.bucket.packages, weightGrams: group.bucket.weightGrams },
          pending: { pieces: group.pendingBucket.packages, weightGrams: group.pendingBucket.weightGrams },
          available: {
            pieces: group.bucket.packages - group.pendingBucket.packages,
            weightGrams: group.bucket.weightGrams - group.pendingBucket.weightGrams,
          },
        },
      },
      ...(group.cell.externalCode == null ? {} : { externalCode: group.cell.externalCode }),
      warehouseCount: group.warehouses.size,
      gapWarehouseCount: group.gapWarehouses.size,
      hasGap: hasGap(group.gap),
      gap: group.gap,
      agingBuckets: group.aging,
      unagingGrams: group.unagingGrams,
    } satisfies WebStockQueryRow;
  });
  return sortRows(rows, query);
}

/** 按仓库汇总：行身份 = 仓库 + 货主；商品数/缺口商品数按格去重。 */
function groupByWarehouse(
  cells: CellRow[],
  pending: Map<string, PendingLayers>,
  ages: Map<string, { agingBuckets: readonly number[]; unagingGrams: number }>,
  query: WebStockQuery,
): WebStockQueryRow[] {
  interface Group {
    cell: CellRow;
    onHand: Quantity;
    aggregate: Quantity;
    bucket: Quantity;
    pendingAggregate: Quantity;
    pendingBucket: Quantity;
    products: Set<string>;
    gapProducts: Set<string>;
    gap: Quantity;
    aging: [number, number, number, number, number];
    unagingGrams: number;
  }
  const groups = new Map<string, Group>();
  for (const cell of cells) {
    const key = JSON.stringify([cell.warehouseCode, cell.ownerCode]);
    const group = groups.get(key) ?? {
      cell,
      onHand: zero(),
      aggregate: zero(),
      bucket: zero(),
      pendingAggregate: zero(),
      pendingBucket: zero(),
      products: new Set<string>(),
      gapProducts: new Set<string>(),
      gap: zero(),
      aging: [0, 0, 0, 0, 0],
      unagingGrams: 0,
    };
    const layerPending = pending.get(cellKey(cell));
    const onHand = totalOf(cell);
    group.onHand = add(group.onHand, onHand);
    group.aggregate = add(group.aggregate, cell.aggregate);
    group.bucket = add(group.bucket, { packages: cell.bucket.pieces, weightGrams: cell.bucket.weightGrams });
    group.pendingAggregate = add(group.pendingAggregate, layerPending?.aggregate ?? zero());
    group.pendingBucket = add(group.pendingBucket, {
      packages: layerPending?.bucket.pieces ?? 0,
      weightGrams: layerPending?.bucket.weightGrams ?? 0,
    });
    group.products.add(cell.productCode);
    const cellGap = gapOf(onHand, pendingOf(layerPending));
    if (hasGap(cellGap)) {
      group.gapProducts.add(cell.productCode);
      group.gap = add(group.gap, cellGap);
    }
    const aging = ages.get(pairKey(cell.warehouseCode, cell.productCode));
    if (aging) {
      const buckets = group.aging;
      for (let index = 0; index < 5; index += 1)
        buckets[index] = (buckets[index] ?? 0) + (aging.agingBuckets[index] ?? 0);
      group.aging = buckets;
      group.unagingGrams += aging.unagingGrams;
    }
    groups.set(key, group);
  }
  const rows = [...groups.values()].map((group) => {
    const pendingTotal = add(group.pendingAggregate, group.pendingBucket);
    return {
      id: JSON.stringify(['by-warehouse', group.cell.warehouseCode, group.cell.ownerCode]),
      source: (query.scope ?? query.source)!,
      sourceKind: group.cell.sourceKind,
      warehouseCode: group.cell.warehouseCode,
      warehouseName: group.cell.warehouseName,
      ownerCode: group.cell.ownerCode,
      ownerName: group.cell.ownerName,
      productCode: '',
      productName: '',
      productModel: null,
      lastMovementAt: null,
      packages: group.onHand.packages,
      weightGrams: group.onHand.weightGrams,
      onHand: group.onHand,
      bucket: { pieces: group.bucket.packages, weightGrams: group.bucket.weightGrams },
      total: group.onHand,
      pending: pendingTotal,
      available: sub(group.onHand, pendingTotal),
      layers: {
        aggregate: {
          onHand: group.aggregate,
          pending: group.pendingAggregate,
          available: sub(group.aggregate, group.pendingAggregate),
        },
        bucket: {
          onHand: { pieces: group.bucket.packages, weightGrams: group.bucket.weightGrams },
          pending: { pieces: group.pendingBucket.packages, weightGrams: group.pendingBucket.weightGrams },
          available: {
            pieces: group.bucket.packages - group.pendingBucket.packages,
            weightGrams: group.bucket.weightGrams - group.pendingBucket.weightGrams,
          },
        },
      },
      productCount: group.products.size,
      gapProductCount: group.gapProducts.size,
      hasGap: hasGap(group.gap),
      gap: group.gap,
      agingBuckets: group.aging,
      unagingGrams: group.unagingGrams,
    } satisfies WebStockQueryRow;
  });
  return sortRows(rows, query);
}

function sortRows(rows: WebStockQueryRow[], query: WebStockQuery): WebStockQueryRow[] {
  const factor = query.direction === 'asc' ? 1 : -1;
  const tiebreak = (left: WebStockQueryRow, right: WebStockQueryRow) =>
    left.warehouseCode.localeCompare(right.warehouseCode) ||
    left.productCode.localeCompare(right.productCode) ||
    left.ownerCode.localeCompare(right.ownerCode);
  return [...rows].sort((left, right) => {
    let result: number;
    if (query.sortBy === 'packages') result = left.packages - right.packages;
    else if (query.sortBy === 'weightGrams') result = left.weightGrams - right.weightGrams;
    else if (query.sortBy === 'productName') result = left.productName.localeCompare(right.productName, 'zh-Hans-CN');
    else if (query.sortBy === 'productCode') result = left.productCode.localeCompare(right.productCode);
    else result = left.warehouseCode.localeCompare(right.warehouseCode);
    return result * factor || tiebreak(left, right);
  });
}

/** 分行：仅实桶层有批次/等级身份；待发无法归因到批次，行内待发固定为 0。 */
async function splitItems(
  tx: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  filter: StockFilterInput,
) {
  const split = query.split!;
  const groupColumns =
    split === 'batch'
      ? 'pb.batch_no'
      : split === 'grade'
        ? 'b.grade'
        : split === 'batch-grade'
          ? 'pb.batch_no,b.grade'
          : 'pb.batch_no,b.grade,b.piece_weight_grams';
  // 只选当前分行维度的列；未参与分行的维度以 NULL 返回，避免 ONLY_FULL_GROUP_BY 歧义。
  const splitColumns =
    split === 'batch'
      ? 'pb.batch_no AS batchNo,NULL AS grade,NULL AS pieceWeightGrams'
      : split === 'grade'
        ? 'NULL AS batchNo,b.grade AS grade,NULL AS pieceWeightGrams'
        : split === 'batch-grade'
          ? 'pb.batch_no AS batchNo,b.grade AS grade,NULL AS pieceWeightGrams'
          : 'pb.batch_no AS batchNo,b.grade AS grade,b.piece_weight_grams AS pieceWeightGrams';
  const parts = bucketParts(query, owners, filter);
  const splitFields = `b.warehouse_code AS warehouseCode,COALESCE(w.name,b.warehouse_code) AS warehouseName,
    b.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
    p.code AS productCode,p.name AS productName,${MODEL_EXPRESSION} AS productModel,p.source_kind AS sourceKind,
    p.external_code AS externalCode,${splitColumns},
    0 AS aggPackages,'0.0000' AS aggTonnes,
    SUM(b.pieces) AS bucketPieces,SUM(b.pieces*b.piece_weight_grams) AS bucketGrams`;
  const groupBy =
    split === 'batch'
      ? 'b.warehouse_code,b.owner_code,p.code,p.name,p.model,p.source_model,p.source_kind,p.external_code,w.name,o.name,pb.batch_no'
      : split === 'grade'
        ? 'b.warehouse_code,b.owner_code,p.code,p.name,p.model,p.source_model,p.source_kind,p.external_code,w.name,o.name,b.grade'
        : split === 'batch-grade'
          ? 'b.warehouse_code,b.owner_code,p.code,p.name,p.model,p.source_model,p.source_kind,p.external_code,w.name,o.name,pb.batch_no,b.grade'
          : 'b.warehouse_code,b.owner_code,p.code,p.name,p.model,p.source_model,p.source_kind,p.external_code,w.name,o.name,pb.batch_no,b.grade,b.piece_weight_grams';
  const grouped = `${bucketFrom()} WHERE ${parts.base} ${parts.parts.sql}
    GROUP BY ${groupBy}
    ${havingSql(parts.having)}
    ORDER BY b.warehouse_code ${query.direction},${groupColumns} ${query.direction}`;
  const rows = await tx.all(
    `SELECT ${splitFields} ${grouped}`,
    [...parts.parts.values, ...parts.having.values],
  );
  const total = rows.reduce(
    (sum, row) => ({
      packages: sum.packages + Number(row.bucketPieces ?? 0),
      weightGrams: sum.weightGrams + Number(row.bucketGrams ?? 0),
    }),
    zero(),
  );
  const items = rows.map((row) => {
    const pieces = Number(row.bucketPieces ?? 0);
    const weightGrams = Number(row.bucketGrams ?? 0);
    const onHand = { packages: pieces, weightGrams };
    const bucketQuantity = { pieces, weightGrams };
    return {
      id: JSON.stringify([
        'split',
        String(row.warehouseCode),
        String(row.ownerCode),
        String(row.productCode),
        row.batchNo == null ? null : String(row.batchNo),
        row.grade == null ? null : String(row.grade),
        split === 'bucket' ? Number(row.pieceWeightGrams) : null,
      ]),
      source: (query.scope ?? query.source)!,
      sourceKind: String(row.sourceKind),
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
      ownerCode: String(row.ownerCode),
      ownerName: String(row.ownerName),
      productCode: String(row.productCode),
      productName: String(row.productName),
      productModel: row.productModel == null ? null : String(row.productModel),
      lastMovementAt: null,
      packages: pieces,
      weightGrams,
      onHand,
      bucket: bucketQuantity,
      total: onHand,
      pending: zero(),
      available: onHand,
      layers: {
        aggregate: { onHand: zero(), pending: zero(), available: zero() },
        bucket: {
          onHand: bucketQuantity,
          pending: { pieces: 0, weightGrams: 0 },
          available: bucketQuantity,
        },
      },
      ...(row.externalCode == null ? {} : { externalCode: String(row.externalCode) }),
      ...(row.batchNo == null ? {} : { batchNo: String(row.batchNo) }),
      ...(row.grade == null ? {} : { grade: String(row.grade) }),
      ...(row.pieceWeightGrams == null ? {} : { pieceWeightGrams: Number(row.pieceWeightGrams) }),
      // 分行不重算库龄：五档为 0、全部计入不可归龄，保证「五档 + 不可归龄 = 本行在库」。
      agingBuckets: [0, 0, 0, 0, 0] as [number, number, number, number, number],
      unagingGrams: weightGrams,
      hasGap: false,
      gap: zero(),
      // F-10：分行行没有按批分配的待发，导出写「未按批分配」而不是 0。
      pendingAllocation: 'unallocated',
    } satisfies WebStockQueryRow;
  });
  return { items, total };
}

/** 最后一页补最近变动时间（其余派生值已在同一快照内算好）。 */
async function withLastMovements(tx: Database, items: WebStockQueryRow[]): Promise<WebStockQueryRow[]> {
  if (!items.length) return items;
  const keys = items.map((item) => ({
    warehouseCode: item.warehouseCode,
    ownerCode: item.ownerCode,
    productCode: item.productCode,
  }));
  const movements = await lastMovementAt(tx, keys);
  return items.map((item) =>
    item.warehouseCode && item.productCode
      ? {
          ...item,
          lastMovementAt:
            movements.get(
              JSON.stringify([item.warehouseCode, item.ownerCode, item.productCode]),
            ) ?? null,
        }
      : item,
  );
}

/** 普通分页路径的行装配（保留原有逐项待发/库龄/最近变动口径）。 */
async function stockItems(
  db: Database,
  cells: CellRow[],
  context: { query: ListReadQuery<WebStockQuery>; asOf: string; allLayers: boolean; bucketOnly?: boolean },
) {
  const { query, asOf, allLayers, bucketOnly = false } = context;
  const balances = await (query.exportKeyset
    ? pendingExportStock(
        db,
        cells.map((cell) => ({
          warehouseCode: cell.warehouseCode,
          ownerCode: cell.ownerCode,
          productCode: cell.productCode,
        })),
      )
    : pendingByLayer(
        db,
        cells.map((cell) => ({
          warehouseCode: cell.warehouseCode,
          ownerCode: cell.ownerCode,
          productCode: cell.productCode,
        })),
      ));
  const ages = await agingStock(db, cells.map(agingCellOf), asOf, allLayers);
  const movements = await lastMovementAt(
    db,
    cells.map((cell) => ({
      warehouseCode: cell.warehouseCode,
      ownerCode: cell.ownerCode,
      productCode: cell.productCode,
    })),
  );
  return cells.map((cell) => {
    const item = itemOf(cell, balances, ages, query, { allLayers, bucketOnly });
    return {
      ...item,
      lastMovementAt: movements.get(cellKey(cell)) ?? null,
    };
  });
}

function bucketFrom(): string {
  return `FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
    LEFT JOIN master_warehouses w ON w.code=b.warehouse_code
    LEFT JOIN master_owners o ON o.code=b.owner_code
    LEFT JOIN product_batches pb ON pb.id=b.batch_id`;
}
const bucketFields = `b.warehouse_code AS warehouseCode,COALESCE(w.name,b.warehouse_code) AS warehouseName,
  b.owner_code AS ownerCode,COALESCE(o.name,'${SNAPSHOT_MISSING_TEXT}') AS ownerName,
  p.code AS productCode,p.name AS productName,${MODEL_EXPRESSION} AS productModel,
  p.source_kind AS sourceKind,p.external_code AS externalCode,
  0 AS aggPackages,'0.0000' AS aggTonnes,
  SUM(b.pieces) AS bucketPieces,SUM(b.pieces*b.piece_weight_grams) AS bucketGrams`;
const bucketGroupBy =
  'b.warehouse_code,b.owner_code,p.id,p.code,p.name,p.model,p.source_model,p.source_kind,p.external_code,w.name,o.name';

function havingSql(having: Predicate): string {
  return having.values.length ? `HAVING 1=1${having.sql}` : '';
}

/** 实桶层（layer=bucket）谓词：数量范围走 HAVING（聚合列），其余条件在 WHERE。 */
function bucketParts(query: ListReadQuery<WebStockQuery>, owners: OwnerScope, filter: StockFilterInput) {
  const parts: Predicate = { sql: '', values: [] };
  const having: Predicate = { sql: '', values: [] };
  applyStockFilters(
    parts,
    {
      warehouseCode: 'b.warehouse_code',
      warehouseName: 'w.name',
      ownerCode: 'b.owner_code',
      productCode: 'p.code',
      productName: 'p.name',
      productModel: MODEL_EXPRESSION,
      externalCode: 'p.external_code',
      packages: 'bucketPieces',
      grams: 'bucketGrams',
      categoryCode: 'p.category_code',
      packageColor: 'p.package_color',
      unit: 'p.unit',
      packagingTrait: 'b.packaging_trait',
      productId: 'p.id',
      bucket: {
        table: 'stock_buckets',
        productAlias: 'p',
        warehouseCode: 'b.warehouse_code',
        ownerCode: 'b.owner_code',
        productCode: 'p.code',
      },
    },
    filter,
    having,
  );
  if (query.source) parts.sql += " AND p.source_kind='erp-product'";
  ownerScopeFilter(parts, 'b.owner_code', owners);
  const warehouses = reportSelections(query.warehouseCodes);
  if (warehouses.length) {
    parts.sql += ` AND b.warehouse_code IN (${warehouses.map(() => '?').join(',')})`;
    parts.values.push(...warehouses);
  }
  if (query.productCode) {
    parts.sql += ' AND p.code=?';
    parts.values.push(query.productCode);
  }
  return {
    base: 'b.is_shadow=0 AND b.pieces>0 AND p.inventory_eligible=1',
    parts,
    having,
    groupBy: bucketGroupBy,
    order: `${bucketSortColumn(query.sortBy)} ${query.direction},b.warehouse_code ${query.direction},b.owner_code ${query.direction},p.code ${query.direction}`,
  };
}

function bucketSortColumn(sortBy: WebStockQuery['sortBy']): string {
  return {
    warehouseCode: 'b.warehouse_code',
    productCode: 'p.code',
    productName: 'p.name',
    packages: 'bucketPieces',
    weightGrams: 'bucketGrams',
  }[sortBy];
}

function bucketSource(query: ListReadQuery<WebStockQuery>, owners: OwnerScope, filter: StockFilterInput) {
  const parts = bucketParts(query, owners, filter);
  return { fields: bucketFields, ...parts, order: parts.order };
}

/** 全筛选集上的实桶小计：与 `bucketParts` 同谓词，保证新筛选（品类/属性/仅看有库存等）不漏算。 */
async function bucketSubtotalOf(
  tx: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  filter: StockFilterInput,
) {
  const bucket = bucketParts(query, owners, filter);
  const row = await tx.get(
    `SELECT COALESCE(SUM(grouped.bucketPieces),0) AS packages,
      COALESCE(SUM(grouped.bucketGrams),0) AS weightGrams
    FROM (SELECT SUM(b.pieces) AS bucketPieces,SUM(b.pieces*b.piece_weight_grams) AS bucketGrams
      ${bucketFrom()} WHERE ${bucket.base} ${bucket.parts.sql}
      GROUP BY ${bucket.groupBy} ${havingSql(bucket.having)}) grouped`,
    [...bucket.parts.values, ...bucket.having.values],
  );
  return { packages: Number(row?.packages ?? 0), weightGrams: Number(row?.weightGrams ?? 0) };
}

async function bucketPage(
  tx: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  filter: StockFilterInput,
) {
  const bucket = bucketSource(query, owners, filter);
  const totalRow = await tx.get(
    `SELECT COUNT(*) AS total FROM (SELECT 1 ${bucketFrom()} WHERE ${bucket.base}
      ${bucket.parts.sql} GROUP BY ${bucket.groupBy} ${havingSql(bucket.having)}) grouped`,
    [...bucket.parts.values, ...bucket.having.values],
  );
  const total = Number(totalRow?.total ?? 0);
  const rows = await tx.all(
    `SELECT ${bucket.fields} ${bucketFrom()} WHERE ${bucket.base}
    ${bucket.parts.sql} GROUP BY ${bucket.groupBy} ${havingSql(bucket.having)}
    ORDER BY ${bucket.order} LIMIT ? OFFSET ?`,
    [...bucket.parts.values, ...bucket.having.values, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return { rows, total };
}

async function stockSubtotal(db: Database, predicate: Predicate) {
  const sum = await db.get(
    `SELECT COALESCE(SUM(s.packages),0) AS packages,
    COALESCE(SUM(s.weight_tonnes),0.0000) AS tonnes ${predicate.sql}`,
    predicate.values,
  );
  return { packages: Number(sum?.packages ?? 0), weightGrams: aggregateGrams(sum?.tonnes ?? '0.0000') };
}

/**
 * P6-1 全筛选汇总：全部筛选结果（不是当前页）同快照。
 * onHand 恒为聚合层 + 实桶合计；P17 增跨仓缺口行数/缺口量与覆盖货主/仓库数。
 */
async function stockSummary(
  db: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  context: StockContext,
  filter: StockFilterInput,
): Promise<WebStockQuerySummary> {
  const cells = await filteredCellRows(db, query, owners, context, filter);
  const ownersSet = new Set(cells.map((row) => String(row.ownerCode)));
  const warehousesSet = new Set(cells.map((row) => String(row.warehouseCode)));
  const productCount = new Set(cells.map((row) => String(row.productCode))).size;
  let onHand = zero();
  for (const row of cells)
    onHand = add(onHand, {
      packages: Number(row.aggPackages ?? 0) + Number(row.bucketPieces ?? 0),
      weightGrams: decimalSumToGrams(row.aggTonnes ?? '0.0000') + Number(row.bucketGrams ?? 0),
    });
  const pending = await pendingTotals(db, cells);
  let gapRows = 0;
  let gap = zero();
  for (const row of cells) {
    const cellOnHand = {
      packages: Number(row.aggPackages ?? 0) + Number(row.bucketPieces ?? 0),
      weightGrams: decimalSumToGrams(row.aggTonnes ?? '0.0000') + Number(row.bucketGrams ?? 0),
    };
    const cellPending = pending.byKey.get(
      JSON.stringify([row.warehouseCode, row.ownerCode, row.productCode]),
    ) ?? zero();
    const cellGap = gapOf(cellOnHand, cellPending);
    if (hasGap(cellGap)) {
      gapRows += 1;
      gap = add(gap, cellGap);
    }
  }
  return {
    onHand,
    pending: { packages: pending.packages, weightGrams: pending.weightGrams },
    available: sub(onHand, { packages: pending.packages, weightGrams: pending.weightGrams }),
    productCount,
    gapRows,
    gap,
    ownerCount: ownersSet.size,
    warehouseCount: warehousesSet.size,
  };
}

/** 仓库条：按当前 layer + 除 `warehouse`/`warehouseCodes` 外的其余筛选聚合。 */
async function stockWarehouseFacets(
  db: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  context: StockContext,
  filter: StockFilterInput,
): Promise<WebStockWarehouseFacet[]> {
  const scoped: ListReadQuery<WebStockQuery> = { ...query, warehouse: '', warehouseCodes: undefined };
  let rows: Row[];
  if (query.layer === 'bucket') {
    const bucket = bucketParts(scoped, owners, filter);
    rows = await db.all(
      `SELECT b.warehouse_code AS warehouseCode,COALESCE(w.name,b.warehouse_code) AS warehouseName,
        SUM(b.pieces) AS packages,CAST(0 AS DECIMAL(12,4)) AS tonnes,
        SUM(b.pieces*b.piece_weight_grams) AS bucketGrams,COUNT(DISTINCT p.code) AS productCount
      ${bucketFrom()} WHERE ${bucket.base} ${bucket.parts.sql}
      GROUP BY b.warehouse_code,w.name ${havingSql(bucket.having)} ORDER BY b.warehouse_code`,
      [...bucket.parts.values, ...bucket.having.values],
    );
  } else if (query.layer === 'aggregate') {
    const predicate = stockPredicate(context.table, scoped, owners, filter);
    rows = await db.all(
      `SELECT s.warehouse_code AS warehouseCode,COALESCE(w.name,s.warehouse_code) AS warehouseName,
        SUM(s.packages) AS packages,SUM(s.weight_tonnes) AS tonnes,0 AS bucketGrams,
        COUNT(DISTINCT s.product_code) AS productCount
      ${predicate.sql} GROUP BY s.warehouse_code,w.name ORDER BY s.warehouse_code`,
      predicate.values,
    );
  } else {
    const source = await cellBalanceSource(db, cellFilterOf(scoped, filter), owners, {
      bucketsReady: context.bucketsReady,
      roughReady: context.roughReady,
      sort: { sortBy: 'warehouseCode', direction: 'asc' },
    });
    rows = await db.all(
      `SELECT m.warehouse_code AS warehouseCode,COALESCE(w.name,m.warehouse_code) AS warehouseName,
        SUM(m.agg_packages)+SUM(m.bucket_pieces) AS packages,SUM(m.agg_tonnes) AS tonnes,
        SUM(m.bucket_grams) AS bucketGrams,COUNT(DISTINCT m.product_code) AS productCount
      ${source.predicate.sql} GROUP BY m.warehouse_code,w.name ORDER BY m.warehouse_code`,
      source.predicate.values,
    );
  }
  return rows.map((row) => ({
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(row.warehouseName),
    packages: Number(row.packages ?? 0),
    weightGrams: decimalSumToGrams(row.tonnes ?? '0.0000') + Number(row.bucketGrams ?? 0),
    productCount: Number(row.productCount ?? 0),
  }));
}

async function filteredCellRows(
  db: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  context: StockContext,
  filter: StockFilterInput,
): Promise<Row[]> {
  const source = await cellBalanceSource(db, cellFilterOf(query, filter), owners, {
    bucketsReady: context.bucketsReady,
    roughReady: context.roughReady,
    sort: { sortBy: 'warehouseCode', direction: 'asc' },
  });
  return db.all(
    `SELECT m.warehouse_code AS warehouseCode,m.owner_code AS ownerCode,m.product_code AS productCode,
      m.agg_packages AS aggPackages,m.agg_tonnes AS aggTonnes,
      m.bucket_pieces AS bucketPieces,m.bucket_grams AS bucketGrams
    ${source.predicate.sql}`,
    source.predicate.values,
  );
}

async function pendingTotals(
  db: Database,
  cells: Row[],
): Promise<{ packages: number; weightGrams: number; byKey: Map<string, Quantity> }> {
  const keys = cells.map((row) => ({
    warehouseCode: String(row.warehouseCode),
    ownerCode: String(row.ownerCode),
    productCode: String(row.productCode),
  }));
  let packages = 0,
    weightGrams = 0;
  const byKey = new Map<string, Quantity>();
  for (let index = 0; index < keys.length; index += 300) {
    const pending = await pendingByLayer(db, keys.slice(index, index + 300));
    for (const [key, value] of pending) {
      const quantity = pendingOf(value);
      byKey.set(key, quantity);
      packages += quantity.packages;
      weightGrams += quantity.weightGrams;
    }
  }
  return { packages, weightGrams, byKey };
}

/** 该仓库×货主×商品最近一条库存流水的记录时间；无流水为 null。 */
async function lastMovementAt(
  db: Database,
  items: { warehouseCode: string; ownerCode: string; productCode: string }[],
): Promise<Map<string, string>> {
  if (!items.length) return new Map();
  const rows = await db.all(
    `SELECT warehouse_code AS warehouseCode,owner_code AS ownerCode,product_code AS productCode,
      MAX(created_at) AS lastMovementAt
    FROM stock_journal
    WHERE source_del_flag=0 AND (warehouse_code,owner_code,product_code) IN (${items.map(() => '(?,?,?)').join(',')})
    GROUP BY warehouse_code,owner_code,product_code`,
    items.flatMap((item) => [item.warehouseCode, item.ownerCode, item.productCode]),
  );
  return new Map(
    rows.map((row) => [
      JSON.stringify([row.warehouseCode, row.ownerCode, row.productCode]),
      isoDate(row.lastMovementAt),
    ]),
  );
}

/**
 * P17（§5.9）：显式使用业务商品编码筛选时，受该货主有效字段配置约束（只收紧不放宽）。
 * 旧库（未应用 055）没有能力表，保持原行为、不额外阻断。
 */
async function assertOwnerFieldsSearchable(
  db: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  attributes: StockAttributeFilter[],
): Promise<void> {
  if (attributes.length) {
    // 商品属性来自货主能力档案；多货主/未指定货主时没有唯一档案，不猜测。
    if (!owners || owners.length !== 1)
      throw new AppError('STOCK_QUERY_INVALID', '按商品属性筛选时必须只指定一个货主', 422);
    if (!(await p53CapabilityReady(db)))
      throw new AppError(
        'SCHEMA_NOT_MIGRATED',
        '数据库未应用货主能力档案迁移（055），商品属性筛选暂不可用',
        409,
      );
    const capability = await effectiveOwnerCapability(db, owners[0]!);
    const searchable = new Map(
      capability.fields
        .filter((field) => field.fieldKey.startsWith('cf:') && field.searchable)
        .map((field) => [field.fieldKey.slice(3), field.label]),
    );
    const definitions = new Map(
      (
        await db.all("SELECT field_key,label FROM custom_field_defs WHERE object_type='product'")
      ).map((row) => [String(row.field_key), String(row.label)]),
    );
    for (const attribute of attributes) {
      if (!searchable.has(attribute.fieldKey))
        throw new AppError(
          'OWNER_FIELD_NOT_SEARCHABLE',
          `「${definitions.get(attribute.fieldKey) ?? '该商品属性'}」不支持按值筛选`,
          422,
        );
    }
  }
  if (!query.externalCode) return;
  if (!(await p53CapabilityReady(db))) return;
  const codes =
    owners ?? (await db.all('SELECT code FROM master_owners WHERE active=1')).map((row) => String(row.code));
  for (const code of codes) {
    const capability = await effectiveOwnerCapability(db, code);
    const field = capability.fields.find((entry) => entry.fieldKey === 'externalCode');
    if (field && !field.searchable)
      throw new AppError(
        'OWNER_FIELD_NOT_SEARCHABLE',
        `货主「${field.label || '业务商品编码'}」已关闭搜索，请改用其他条件`,
        422,
      );
  }
}

export { hasStockFilters };
