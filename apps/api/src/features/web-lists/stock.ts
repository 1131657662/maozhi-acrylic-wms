import {
  webStockQuerySchema,
  webStockQueryListSchema,
  webStockImageResultSchema,
  stockSearchFieldValid,
  reportSelections,
  SNAPSHOT_MISSING_TEXT,
  type StockCellKey,
  type WebStockQuery,
  type WebStockQueryRow,
  type WebStockQuerySummary,
  type WebStockWarehouseFacet,
  type WebStockImageQuery,
  type WebStockImageRow,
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
import {
  aggregateRowExists,
  assertSelectionIdentities,
  assertSelectionLayerCompatible,
  bucketQuantityForSelection,
  normalizeCellSelections,
  selectionAllowsAggregate,
  selectionAllowsBucket,
  selectionHasBucketDims,
  selectionHasDetail,
  selectionIdentityExists,
  selectionInputKey,
  selectionTriple,
} from '../stock/selection.ts';
import { p3_0eReady, p53CapabilityReady, stockBucketsReady, stockReadTable } from '../../db/schema-support.ts';
import { aggregateGrams, pageResult, readPage, type ListReadQuery, type Predicate } from './query.ts';
import { ownerScopeFilter, resolveOwnerScope, type OwnerScope } from '../master-data/owner-filter.ts';
import { effectiveOwnerCapability } from '../owner-capability/service.ts';
import {
  capabilityConfiguredOwners,
  fieldAllowed,
  loadFieldPermissions,
  permissionsForOwner,
  type OwnerFieldPermissionSet,
} from '../stock/owner-field-access.ts';
import {
  loadStockProductAttributes,
  matchesStockSearch,
  parseStockCells,
  searchableFieldKeys,
  searchFieldAllowed,
  searchFieldLabel,
  type StockProductAttributes,
} from '../stock/stock-search.ts';
import {
  applyStockFilters,
  fragmentList,
  hasStockFilters,
  needsDerivedFilter,
  normalizeStockFilters,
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
  if (!stockSearchFieldValid(query.searchField ?? 'all'))
    throw new AppError('STOCK_QUERY_INVALID', '搜索范围不合法，请重新选择搜索范围', 422);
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
  // P19：取消「仅单货主单商品」分行限制；STOCK_SPLIT_SCOPE_INVALID 只用于非法层组合。
  if (query.split && query.layer === 'aggregate')
    throw new AppError(
      'STOCK_SPLIT_SCOPE_INVALID',
      '按包数和吨数登记的库存没有批号或等级，请先切换到“全部库存”或“按件重登记”后再分行。',
      422,
    );
  if (query.split && needsDerivedFilter(query))
    throw new AppError('STOCK_QUERY_INVALID', '分行视图不支持待发/库龄筛选，请先在明细视图核对', 422);
  if (query.view !== 'rows' && needsDerivedFilter(query))
    throw new AppError('STOCK_QUERY_INVALID', '汇总视图不支持待发/库龄筛选，请先在明细视图筛选', 422);
  if (attributes.length > 5)
    throw new AppError('STOCK_QUERY_INVALID', '商品属性一次最多筛选 5 项', 422);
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
  if (entries.length > 5) throw new AppError('STOCK_QUERY_INVALID', '商品属性一次最多筛选 5 项', 422);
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
function queryFilter(
  query: WebStockQuery,
  attributes: StockAttributeFilter[] = [],
  cells: StockCellKey[] = [],
): StockFilterInput {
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
    cells,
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
  const { attributes: _rawAttributes, cells: _rawCells, ...rest } = query;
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
  selection?: {
    requested: number;
    matched: number;
    missing: string[];
    outOfScope: string[];
    zeroStockCount: number;
  };
}

interface StockSearchPlan {
  permissions: OwnerFieldPermissionSet;
  cells: StockCellKey[];
  searchText: string;
  searchField: string;
  searchExact: boolean;
}

export async function listWebStock(db: Database, query: ListReadQuery<WebStockQuery>) {
  if (!query.exportSnapshot) await reportUnclassifiedStock(db);
  const attributes = parseStockAttributes(query.attributes);
  assertStockQuery(query, attributes);
  const cells = parseStockCells(query.cells, 'STOCK_CELLS_INVALID');
  if (cells.length) {
    assertSelectionLayerCompatible(cells, query.layer ?? 'all');
    await assertSelectionIdentities(db, cells, 'STOCK_CELLS_INVALID');
  }
  const searchText = query.searchText?.trim() ?? '';
  const searchField = query.searchField ?? 'all';
  const searchExact = query.searchExact === true;
  const baseFilter = queryFilter(query, attributes, cells);
  return db.transaction(async (tx) => {
    const owners = await resolveOwnerScope(tx, query.owner);
    const permissionOwners = owners ?? (await capabilityConfiguredOwners(tx));
    const permissions = await loadFieldPermissions(tx, permissionOwners);
    const externalCodeSearchable =
      fieldAllowed(permissions.combined, 'visible', 'externalCode') &&
      fieldAllowed(permissions.combined, 'searchable', 'externalCode');
    const filter: StockFilterInput = { ...baseFilter, externalCodeSearchable };
    await assertOwnerFieldsSearchable(tx, query, owners, attributes, permissions);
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
    throw new AppError('STOCK_QUERY_INVALID', '暂时不能按批号或等级筛选，请联系系统维护人员。', 422);
    if ((filter.batchNo || filter.grade) && !context.allLayers)
    throw new AppError(
      'STOCK_QUERY_INVALID',
      '按包数和吨数登记的库存没有批号或等级，请先切换到“全部库存”或“按件重登记”。',
      422,
    );
    const clock = await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf');
    const asOf = isoDate(clock?.asOf);
    // 导出的后续批次不需要全筛选汇总；首屏/首导出批次计算一次，避免每批全表扫描。
    const computeSummary = !query.exportKeyset || query.exportKeyset.after === undefined;
    const extended =
      needsDerivedFilter(query) ||
      query.view !== 'rows' ||
      Boolean(query.split) ||
      fragmentList(query.fragments).length > 0 ||
      cells.length > 0 ||
      Boolean(searchText);
    const page = extended
      ? await extendedPage(tx, query, owners, context, filter, asOf, {
          permissions,
          cells,
          searchText,
          searchField,
          searchExact,
        })
      : await plainPage(tx, query, owners, context, filter, asOf);
    // P19 字段权限统一：visible 只控交互列表展示；导出（keyset）保留真实业务编码，由 web-exports
    // 按 exportable 校验/整列处理，不得让导出拿到 null 后用「未记录」冒充真实编码。
    if (!fieldAllowed(permissions.combined, 'visible', 'externalCode') && !query.exportKeyset)
      page.items = page.items.map((item) => ({ ...item, externalCode: null }));
    // P19：列表补充品类/包装/包装颜色/打包带颜色/单位/动态属性（仅有效可见字段；不作为导出列）。
    // 导出复用同一读模型的 viewToken，因此两种路径同样补充，避免视图令牌因附加字段不一致而漂移。
    page.items = await enrichStockRows(tx, page.items, permissions);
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
      layer: query.layer ?? 'all',
      subtotal: page.subtotal,
      bucketSubtotal: page.bucketSubtotal,
      summary,
      warehouseFacets,
      ...(page.selection ? { selection: page.selection } : {}),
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
  /** P20（S01/N02/S03）：精确选择收敛后的行层与桶维度。 */
  rowLayer?: 'aggregate' | 'bucket';
  batchNo?: string | null;
  grade?: string | null;
  pieceWeightGrams?: number;
  bucketDimsRestricted?: boolean;
  identityKey?: string;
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

/** P20（S03）：当前层/精确选择下的待发是否已知，以及分层待发。 */
function pendingInfoForCell(
  cell: CellRow,
  pending: Map<string, PendingLayers>,
  layer: 'all' | 'aggregate' | 'bucket',
): {
  pending: Quantity;
  aggregatePending: Quantity;
  bucketPending: { pieces: number; weightGrams: number };
  known: boolean;
} {
  const entry = pending.get(cellKey(cell));
  const aggregate = entry?.aggregate ?? zero();
  const bucket = entry?.bucket ?? { pieces: 0, weightGrams: 0 };
  let useAggregate: boolean;
  let useBucket: boolean;
  let known = true;
  if (cell.rowLayer === 'aggregate') {
    useAggregate = true;
    useBucket = false;
  } else if (cell.rowLayer === 'bucket') {
    useAggregate = false;
    useBucket = true;
    // 只选部分实桶时，产品级实桶待发无法按桶归因 → 显式未知，不补 0。
    known = !cell.bucketDimsRestricted;
  } else {
    useAggregate = layer !== 'bucket';
    useBucket = layer !== 'aggregate';
  }
  const aggregatePending = useAggregate ? aggregate : zero();
  const bucketPending = useBucket ? bucket : { pieces: 0, weightGrams: 0 };
  if (!known)
    return {
      pending: zero(),
      aggregatePending: zero(),
      bucketPending: { pieces: 0, weightGrams: 0 },
      known: false,
    };
  return {
    pending: {
      packages: aggregatePending.packages + bucketPending.pieces,
      weightGrams: aggregatePending.weightGrams + bucketPending.weightGrams,
    },
    aggregatePending,
    bucketPending,
    known: true,
  };
}

function cellIdentityKey(cell: CellRow, queryLayer: 'all' | 'aggregate' | 'bucket'): string {
  if (cell.identityKey) return cell.identityKey;
  if (cell.rowLayer === 'aggregate')
    return JSON.stringify(['aggregate', cell.warehouseCode, cell.ownerCode, cell.productCode]);
  if (cell.rowLayer === 'bucket')
    return cell.bucketDimsRestricted
      ? JSON.stringify([
          'bucket',
          cell.warehouseCode,
          cell.ownerCode,
          cell.productCode,
          cell.batchNo ?? null,
          cell.grade ?? null,
          cell.pieceWeightGrams ?? null,
        ])
      : JSON.stringify(['cell', 'bucket', cell.warehouseCode, cell.ownerCode, cell.productCode]);
  return JSON.stringify(['cell', queryLayer, cell.warehouseCode, cell.ownerCode, cell.productCode]);
}

/**
 * P20（S01/S09/N03）：把精确 `cells` 身份（层 + 批号/等级/件重）落到库存单元格上。
 * - 整格选择保持旧行为；带层/桶维度选择按精确身份拆行/裁剪数量，绝不把未选桶/层混入；
 * - 重叠选择先按包含关系收敛（整格覆盖部分桶），避免跨 split/层重复累计。
 */
async function restrictCellsForSelection(
  tx: Database,
  rows: CellRow[],
  cells: StockCellKey[] | undefined,
  layer: 'all' | 'aggregate' | 'bucket',
  filter?: Pick<StockFilterInput, 'batchNo' | 'grade'>,
): Promise<CellRow[]> {
  const requested = cells ?? [];
  if (!requested.length || !requested.some(selectionHasDetail)) return rows;
  const normalized = normalizeCellSelections(requested).filter(selectionHasDetail);
  if (!normalized.length) return rows;
  const byTriple = new Map<string, StockCellKey[]>();
  for (const selection of normalized) {
    const key = selectionTriple(selection);
    const list = byTriple.get(key) ?? [];
    list.push(selection);
    byTriple.set(key, list);
  }
  const out: CellRow[] = [];
  for (const row of rows) {
    const key = JSON.stringify([row.warehouseCode, row.ownerCode, row.productCode]);
    const selections = byTriple.get(key);
    if (!selections?.length) {
      out.push(row);
      continue;
    }
    for (const selection of selections) {
      // 精确选择身份与当前批号/等级过滤冲突时，该选择被当前筛选排除（不返回行）。
      if (filter?.batchNo && selection.batchNo != null && selection.batchNo !== filter.batchNo) continue;
      if (filter?.grade && selection.grade != null && selection.grade !== filter.grade) continue;
      const restricted = await restrictCellRow(tx, row, selection, layer);
      if (restricted) out.push(restricted);
    }
  }
  return out;
}

async function restrictCellRow(
  tx: Database,
  row: CellRow,
  selection: StockCellKey,
  layer: 'all' | 'aggregate' | 'bucket',
): Promise<CellRow | null> {
  const aggregateAllowed = layer !== 'bucket' && selectionAllowsAggregate(selection);
  const bucketAllowed = layer !== 'aggregate' && selectionAllowsBucket(selection);
  if (!aggregateAllowed && !bucketAllowed) return null;
  const aggregateExists = aggregateAllowed ? await aggregateRowExists(tx, selection) : false;
  let bucket = { pieces: 0, weightGrams: 0 };
  let bucketExists = false;
  if (bucketAllowed) {
    if (selectionHasBucketDims(selection)) {
      const value = await bucketQuantityForSelection(tx, selection);
      bucket = { pieces: value.pieces, weightGrams: value.weightGrams };
      bucketExists = value.exists;
    } else {
      bucket = { pieces: row.bucket.pieces, weightGrams: row.bucket.weightGrams };
      const found = await tx.get(
        `SELECT 1 AS ok FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
         WHERE b.is_shadow=0 AND b.warehouse_code=? AND b.owner_code=? AND p.code=? LIMIT 1`,
        [selection.warehouseCode, selection.ownerCode, selection.productCode],
      );
      bucketExists = Boolean(found);
    }
  }
  if (!aggregateExists && !bucketExists) return null;
  const aggregate = aggregateExists
    ? {
        packages: row.aggregate.packages,
        weightGrams: row.aggregate.weightGrams,
      }
    : zero();
  const rowLayer: 'aggregate' | 'bucket' = aggregateAllowed && !bucketAllowed ? 'aggregate' : 'bucket';
  const dims = selectionHasBucketDims(selection);
  return {
    ...row,
    aggregate,
    bucket,
    rowLayer,
    ...(rowLayer === 'bucket'
      ? {
          ...(selection.batchNo != null ? { batchNo: selection.batchNo } : {}),
          ...(selection.grade != null ? { grade: selection.grade } : {}),
          ...(selection.pieceWeightGrams !== undefined
            ? { pieceWeightGrams: selection.pieceWeightGrams }
            : {}),
        }
      : {}),
    bucketDimsRestricted: dims,
    identityKey: rowLayer === 'aggregate'
      ? JSON.stringify(['aggregate', row.warehouseCode, row.ownerCode, row.productCode])
      : dims
        ? JSON.stringify([
            'bucket',
            row.warehouseCode,
            row.ownerCode,
            row.productCode,
            selection.batchNo ?? null,
            selection.grade ?? null,
            selection.pieceWeightGrams ?? null,
          ])
        : JSON.stringify(['cell', 'bucket', row.warehouseCode, row.ownerCode, row.productCode]),
  };
}

/** 实桶层 SQL 的精确选择谓词：直接限制参与分组的桶行（split/桶层数量不混入未选桶）。 */
function applySelectionBucketFilter(parts: Predicate, cells: StockCellKey[] | undefined): void {
  const requested = cells ?? [];
  if (!requested.length || !requested.some(selectionHasDetail)) return;
  const clauses: string[] = [];
  const values: (string | number)[] = [];
  for (const cell of requested) {
    if (!selectionAllowsBucket(cell)) continue;
    let clause = '(b.owner_code=? AND b.warehouse_code=? AND p.code=?';
    values.push(cell.ownerCode, cell.warehouseCode, cell.productCode);
    if (cell.batchNo != null) {
      clause += ' AND pb.batch_no=?';
      values.push(cell.batchNo);
    }
    if (cell.grade != null) {
      clause += ' AND b.grade=?';
      values.push(cell.grade);
    }
    if (cell.pieceWeightGrams !== undefined) {
      clause += ' AND b.piece_weight_grams=?';
      values.push(cell.pieceWeightGrams);
    }
    clause += ')';
    clauses.push(clause);
  }
  if (!clauses.length) {
    parts.sql += ' AND 1=0';
    return;
  }
  parts.sql += ` AND (${clauses.join(' OR ')})`;
  parts.values.push(...values);
}

const cellKey = (cell: Pick<CellRow, 'warehouseCode' | 'ownerCode' | 'productCode'>) =>
  JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]);
const totalOf = (cell: CellRow): Quantity => ({
  packages: cell.aggregate.packages + cell.bucket.pieces,
  weightGrams: cell.aggregate.weightGrams + cell.bucket.weightGrams,
});
const agingCellOf = (cell: CellRow, layer: 'all' | 'aggregate' | 'bucket'): AgingCell => ({
  warehouseCode: cell.warehouseCode,
  ownerCode: cell.ownerCode,
  productCode: cell.productCode,
  aggregate: { packages: cell.aggregate.packages, grams: cell.aggregate.weightGrams },
  ...(cell.sourceRow === undefined ? {} : { sourceRow: cell.sourceRow }),
  includeAggregate: layer !== 'bucket' && cell.rowLayer !== 'bucket',
  includeBuckets: layer !== 'aggregate' && cell.rowLayer !== 'aggregate',
  ...(cell.rowLayer === 'bucket' && cell.bucketDimsRestricted
    ? {
        bucketFilters: [
          {
            batchNo: cell.batchNo ?? null,
            grade: cell.grade ?? null,
            pieceWeightGrams: cell.pieceWeightGrams,
          },
        ],
      }
    : {}),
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
  plan: StockSearchPlan,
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
  const queryLayer = query.layer ?? 'all';
  const ages = await agingStock(
    tx,
    cells.map((cell) => agingCellOf(cell, queryLayer)),
    asOf,
    context.allLayers,
  );
  const derived = filterDerived(cells, pending, ages, query);
  // P19：综合搜索（统一归一化/字段权限）在服务端全筛选集上过滤；与摘要/仓库条/分行同口径。
  const attributes = plan.searchText
    ? await loadStockProductAttributes(tx, cells.map((cell) => cell.productCode))
    : new Map<string, StockProductAttributes>();
  const filtered = plan.searchText
    ? derived.filter((cell) =>
        matchesCellSearch(
          cell,
          attributes,
          plan.permissions,
          plan.searchText,
          plan.searchField,
          plan.searchExact,
        ),
      )
    : derived;
  const selection = plan.cells.length
    ? await classifySelection(tx, plan.cells, {
        base: cells,
        filtered,
        owners,
      })
    : undefined;
  if (query.split) {
    const split = await splitItems(tx, query, owners, filter);
    let bucketItems = split.items;
    if (plan.searchText) {
      bucketItems = bucketItems.filter((item) => {
        const fields =
          plan.searchField === 'all'
            ? searchableFieldKeys(permissionsForOwner(plan.permissions, item.ownerCode))
            : [plan.searchField];
        return matchesStockSearch(
          rowSearchRecord(item, attributes.get(item.productCode)),
          plan.searchText,
          fields,
          plan.searchExact,
        );
      });
    }
    // P19：聚合层无批次行归入「未记录/未分批」单独成组（仅全部层；实桶层不含聚合层），不与桶行混合。
    const aggregateItems = query.layer === 'bucket' ? [] : aggregateSplitItems(filtered, query);
    bucketSubtotal = bucketItems.reduce(
      (sum, item) => add(sum, { packages: item.packages, weightGrams: item.weightGrams }),
      zero(),
    );
    subtotal = aggregateItems.reduce(
      (sum, item) => add(sum, { packages: item.packages, weightGrams: item.weightGrams }),
      zero(),
    );
    rows = [...aggregateItems, ...bucketItems].sort((left, right) =>
      compareSplitRows(left, right, query),
    );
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
  summary = cellSummary(filtered, pending, query.layer ?? 'all');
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
    ...(selection ? { selection } : {}),
  };
}

/** P19：综合搜索在库存单元上的匹配（按有效货主字段权限与字段选择器；NFKC/大小写/分组/精确）。 */
function matchesCellSearch(
  cell: CellRow,
  attributes: Map<string, StockProductAttributes>,
  permissions: OwnerFieldPermissionSet,
  searchText: string,
  searchField: string,
  searchExact: boolean,
): boolean {
  const fields =
    searchField === 'all'
      ? searchableFieldKeys(permissionsForOwner(permissions, cell.ownerCode))
      : [searchField];
  return matchesStockSearch(
    {
      ownerName: cell.ownerName,
      warehouseName: cell.warehouseName,
      productCode: cell.productCode,
      productName: cell.productName,
      productModel: cell.productModel,
      externalCode: cell.externalCode,
      packagingTrait: cell.packagingTrait,
      attributes: attributes.get(cell.productCode),
    },
    searchText,
    fields,
    searchExact,
  );
}

function rowSearchRecord(
  item: Pick<
    WebStockQueryRow,
    | 'ownerName'
    | 'warehouseName'
    | 'productCode'
    | 'productName'
    | 'productModel'
    | 'externalCode'
    | 'packagingTrait'
  >,
  attributes?: StockProductAttributes,
) {
  return {
    ownerName: item.ownerName,
    warehouseName: item.warehouseName,
    productCode: item.productCode,
    productName: item.productName,
    productModel: item.productModel,
    externalCode: item.externalCode ?? null,
    packagingTrait: item.packagingTrait ?? null,
    attributes,
  };
}

function rowCoversSelection(cell: CellRow, selection: StockCellKey): boolean {
  if (cell.rowLayer === undefined && !cell.bucketDimsRestricted) return true;
  if (cell.rowLayer === 'aggregate') return selectionAllowsAggregate(selection);
  if (cell.rowLayer === 'bucket') {
    if (!selectionAllowsBucket(selection)) return false;
    if (!cell.bucketDimsRestricted) return true;
    if (
      selection.batchNo != null &&
      cell.batchNo != null &&
      selection.batchNo !== cell.batchNo
    )
      return false;
    if (selection.grade != null && cell.grade != null && selection.grade !== cell.grade) return false;
    if (
      selection.pieceWeightGrams !== undefined &&
      cell.pieceWeightGrams !== undefined &&
      selection.pieceWeightGrams !== cell.pieceWeightGrams
    )
      return false;
    return true;
  }
  return true;
}

/** 已选身份在当前结果中对应的数量（用于零库存计数；不依赖展示聚合）。 */
async function selectionQuantityOf(
  tx: Database,
  selection: StockCellKey,
): Promise<Quantity> {
  let packages = 0;
  let weightGrams = 0;
  if (selectionAllowsAggregate(selection) && (await aggregateRowExists(tx, selection))) {
    const aggregate = await tx.get(
      `SELECT packages,weight_tonnes AS tonnes FROM stock_aggregate
       WHERE source_del_flag=0 AND warehouse_code=? AND owner_code=? AND product_code=? LIMIT 1`,
      [selection.warehouseCode, selection.ownerCode, selection.productCode],
    );
    packages += Number(aggregate?.packages ?? 0);
    weightGrams += decimalSumToGrams(aggregate?.tonnes ?? '0.0000');
  }
  if (selectionAllowsBucket(selection)) {
    const bucket = await bucketQuantityForSelection(tx, selection);
    packages += bucket.pieces;
    weightGrams += bucket.weightGrams;
  }
  return { packages, weightGrams };
}

/**
 * P20-18（N07）：精确选择分类。
 * - unknown/invalid 身份已在入口 422；
 * - `outOfScope`：合法有效但被当前筛选或读权限排除（含全选后被筛选条件收窄）；
 * - `missing`：合法有权但当前库存数据集不存在（无聚合行/实桶行）；
 * - 零库存身份为 matched 且数量 0。
 */
async function classifySelection(
  tx: Database,
  requested: StockCellKey[],
  context: { base: CellRow[]; filtered: CellRow[]; owners: OwnerScope },
) {
  const missing: string[] = [];
  const outOfScope: string[] = [];
  let matched = 0;
  let zeroStockCount = 0;
  for (const cell of requested) {
    const key = selectionInputKey(cell);
    const authorized = !context.owners || context.owners.includes(cell.ownerCode);
    if (!authorized) {
      outOfScope.push(key);
      continue;
    }
    const exists = await selectionIdentityExists(tx, cell);
    if (!exists) {
      missing.push(key);
      continue;
    }
    const covered = context.filtered.some(
      (row) =>
        JSON.stringify([row.warehouseCode, row.ownerCode, row.productCode]) ===
          selectionTriple(cell) && rowCoversSelection(row, cell),
    );
    if (!covered) {
      outOfScope.push(key);
      continue;
    }
    matched += 1;
    const quantity = await selectionQuantityOf(tx, cell);
    if (quantity.packages === 0 && quantity.weightGrams === 0) zeroStockCount += 1;
  }
  return { requested: requested.length, matched, missing, outOfScope, zeroStockCount };
}

/**
 * P19：全部层分行时聚合层无批次行单独成组（未记录/未分批），不与桶行混合、不推算；
 * 仅在全部层（layer=all）追加，实桶层（layer=bucket）不含聚合层。
 */
function aggregateSplitItems(cells: CellRow[], query: WebStockQuery): WebStockQueryRow[] {
  return cells
    .filter((cell) => cell.aggregate.packages !== 0 || cell.aggregate.weightGrams !== 0)
    .map((cell) => {
      const onHand = { packages: cell.aggregate.packages, weightGrams: cell.aggregate.weightGrams };
      return {
        id: JSON.stringify(['split', 'aggregate', cell.warehouseCode, cell.ownerCode, cell.productCode]),
        identityKey: JSON.stringify(['aggregate', cell.warehouseCode, cell.ownerCode, cell.productCode]),
        inventoryLayer: 'aggregate' as const,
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
        packages: onHand.packages,
        weightGrams: onHand.weightGrams,
        onHand,
        bucket: { pieces: 0, weightGrams: 0 },
        total: onHand,
        pending: zero(),
        available: onHand,
        pendingUnknown: true as const,
        availableUnknown: true as const,
        layers: {
          aggregate: { onHand, pending: zero(), available: onHand },
          bucket: {
            onHand: { pieces: 0, weightGrams: 0 },
            pending: { pieces: 0, weightGrams: 0 },
            available: { pieces: 0, weightGrams: 0 },
          },
        },
        ...(cell.externalCode == null ? {} : { externalCode: cell.externalCode }),
        ...(cell.packagingTrait == null ? {} : { packagingTrait: cell.packagingTrait }),
        batchNo: null,
        grade: null,
        agingBuckets: [0, 0, 0, 0, 0] as [number, number, number, number, number],
        unagingGrams: onHand.weightGrams,
        hasGap: false,
        gap: zero(),
        pendingAllocation: 'unallocated' as const,
      } satisfies WebStockQueryRow;
    });
}

/** 分行行排序：仓库 + 分行维度（批次/等级/件重），聚合成组在桶行之前，稳定身份兜底。 */
function compareSplitRows(left: WebStockQueryRow, right: WebStockQueryRow, query: WebStockQuery): number {
  const factor = query.direction === 'asc' ? 1 : -1;
  const primary = left.warehouseCode.localeCompare(right.warehouseCode);
  if (primary) return primary * factor;
  const byBatch = (left.batchNo ?? '').localeCompare(right.batchNo ?? '');
  if (byBatch) return byBatch * factor;
  const byGrade = (left.grade ?? '').localeCompare(right.grade ?? '');
  if (byGrade) return byGrade * factor;
  const byPiece = (left.pieceWeightGrams ?? 0) - (right.pieceWeightGrams ?? 0);
  if (byPiece) return byPiece * factor;
  const rank = (left.inventoryLayer === 'aggregate' ? 0 : 1) - (right.inventoryLayer === 'aggregate' ? 0 : 1);
  if (rank) return rank;
  return left.productCode.localeCompare(right.productCode) || left.ownerCode.localeCompare(right.ownerCode);
}

/** P19：列表行补充有效可见的品类/包装/包装颜色/打包带颜色/单位/动态属性（不改库存键与数量）。 */
async function enrichStockRows(
  db: Database,
  items: WebStockQueryRow[],
  permissions: OwnerFieldPermissionSet,
): Promise<WebStockQueryRow[]> {
  if (!items.length) return items;
  const codes = [...new Set(items.map((item) => item.productCode).filter(Boolean))];
  const attributes = await loadStockProductAttributes(db, codes);
  const combined = permissions.combined;
  const visible = (key: string) => fieldAllowed(combined, 'visible', key);
  const customFieldKeys = Object.keys(combined.visible).filter(
    (key) => key.startsWith('cf:') && fieldAllowed(combined, 'visible', key),
  );
  return items.map((item) => {
    const product = attributes.get(item.productCode);
    if (!product) return item;
    const next: WebStockQueryRow = { ...item };
    if (visible('categoryCode')) {
      next.categoryCode = product.categoryCode;
      next.categoryName = product.categoryName;
    }
    if (visible('packageType')) next.packageType = product.packageType;
    if (visible('packageColor')) next.packageColor = product.packageColor;
    if (visible('strapColor')) next.strapColor = product.strapColor;
    if (visible('unit')) next.unit = product.unit;
    if (customFieldKeys.length) {
      const customFields: Record<string, string> = {};
      for (const key of customFieldKeys) {
        const value = product.customFields[key.slice(3)];
        if (value !== undefined) customFields[key.slice(3)] = value;
      }
      if (Object.keys(customFields).length) next.customFields = customFields;
    }
    return next;
  });
}

/** 派生筛选后的摘要：与行同一集合（全筛选，不是当前页），前端不重算。 */
function cellSummary(
  cells: CellRow[],
  pending: Map<string, PendingLayers>,
  layer: 'all' | 'aggregate' | 'bucket' = 'all',
): WebStockQuerySummary {
  let onHand = zero();
  let pendingTotal = zero();
  let gap = zero();
  let gapRows = 0;
  const owners = new Set<string>();
  const warehouses = new Set<string>();
  const products = new Set<string>();
  let pendingUnknown = false;
  for (const cell of cells) {
    const total = totalOf(cell);
    const info = pendingInfoForCell(cell, pending, layer);
    const cellPending = info.pending;
    onHand = add(onHand, total);
    if (!info.known) pendingUnknown = true;
    else pendingTotal = add(pendingTotal, cellPending);
    const cellGap = info.known ? gapOf(total, cellPending) : zero();
    if (info.known && hasGap(cellGap)) {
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
    ...(pendingUnknown ? { pendingUnknown: true as const, availableUnknown: true as const } : {}),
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
  const layer = query.layer ?? 'all';
  if (context.bucketOnly) {
    const bucket = bucketSource(query, owners, filter);
    const rows = await tx.all(
      `SELECT ${bucket.fields} ${bucketFrom()} WHERE ${bucket.base}
      ${bucket.parts.sql} GROUP BY ${bucket.groupBy} ${havingSql(bucket.having)}
      ORDER BY ${bucket.order}`,
      [...bucket.parts.values, ...bucket.having.values],
    );
    return restrictCellsForSelection(
      tx,
      rows.map((row) => normalizeCell(row, true)),
      filter.cells,
      layer,
      filter,
    );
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
    return restrictCellsForSelection(
      tx,
      rows.map((row) => normalizeCell(row, true)),
      filter.cells,
      layer,
      filter,
    );
  }
  const predicate = stockPredicate(context.table, query, owners, filter);
  const rows = await tx.all(
    `SELECT ${fields(context.roughReady)} ${predicate.sql}
    ORDER BY ${sortColumns[query.sortBy]} ${query.direction},s.warehouse_code ${query.direction},s.product_code ${query.direction}`,
    predicate.values,
  );
  return restrictCellsForSelection(
    tx,
    rows.map((row) => normalizeCell(row, false)),
    filter.cells,
    layer,
    filter,
  );
}

function filterDerived(
  cells: CellRow[],
  pending: Map<string, PendingLayers>,
  ages: Map<string, { agingBuckets: readonly number[]; unagingGrams: number }>,
  query: WebStockQuery,
): CellRow[] {
  const layer = query.layer ?? 'all';
  return cells.filter((cell) => {
    // P17（规则 06）：空格乱序片段在合并读模型上补一次 JS 过滤（服务端分页前），
    // 与聚合/桶路径的 SQL 谓词同口径；只比对名称/型号/业务编码，大小写不敏感。
    if (!matchesFragments(cell, query.fragments)) return false;
    const pendingInfo = pendingInfoForCell(cell, pending, layer);
    const cellPending = pendingInfo.pending;
    const onHand = totalOf(cell);
    const gap = gapOf(onHand, cellPending);
    if (query.hasPending || query.planGap) {
      // P20（S03）：待发未知时不能证明有/无待发或缺口，不纳入正向派生筛选。
      if (!pendingInfo.known) return false;
      if (query.hasPending && cellPending.packages === 0 && cellPending.weightGrams === 0) return false;
      if (query.planGap && !hasGap(gap)) return false;
    }
    if (query.agingBucket || query.hasUnaging) {
      const aging = ages.get(cellKey(cell));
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
  const { allLayers } = layers;
  const queryLayer = query.layer ?? 'all';
  const info = pendingInfoForCell(cell, pending, queryLayer);
  const aggregatePending = info.aggregatePending;
  const bucketPending = info.bucketPending;
  const bucketOnHand =
    cell.rowLayer === 'aggregate' || !allLayers
      ? { pieces: 0, weightGrams: 0 }
      : { pieces: cell.bucket.pieces, weightGrams: cell.bucket.weightGrams };
  const totalOnHand = allLayers
    ? totalOf(cell)
    : cell.rowLayer === 'bucket'
      ? { packages: cell.bucket.pieces, weightGrams: cell.bucket.weightGrams }
      : { packages: cell.aggregate.packages, weightGrams: cell.aggregate.weightGrams };
  const totalPending = info.known
    ? info.pending
    : zero();
  const gap = info.known ? gapOf(totalOnHand, totalPending) : zero();
  const aging = ages.get(cellKey(cell));
  return {
    id:
      cell.rowLayer || cell.bucketDimsRestricted
        ? cellIdentityKey(cell, queryLayer)
        : JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]),
    identityKey: cellIdentityKey(cell, queryLayer),
    ...(cell.rowLayer ? { inventoryLayer: cell.rowLayer } : {}),
    ...(cell.rowLayer === 'bucket' && cell.batchNo != null ? { batchNo: cell.batchNo } : {}),
    ...(cell.rowLayer === 'bucket' && cell.grade != null ? { grade: cell.grade } : {}),
    ...(cell.rowLayer === 'bucket' && cell.pieceWeightGrams !== undefined
      ? { pieceWeightGrams: cell.pieceWeightGrams }
      : {}),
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
    available: info.known ? sub(totalOnHand, totalPending) : totalOnHand,
    ...(info.known ? {} : { pendingUnknown: true as const, availableUnknown: true as const }),
    ...(info.known ? {} : { pendingAllocation: 'unallocated' as const }),
    layers: {
      aggregate: {
        onHand: cell.rowLayer === 'bucket' ? zero() : cell.aggregate,
        pending: aggregatePending,
        available:
          cell.rowLayer === 'bucket' || !info.known
            ? cell.rowLayer === 'bucket'
              ? zero()
              : cell.aggregate
            : sub(cell.aggregate, aggregatePending),
      },
      bucket: {
        onHand: bucketOnHand,
        pending: bucketPending,
        available: {
          pieces: info.known ? bucketOnHand.pieces - bucketPending.pieces : bucketOnHand.pieces,
          weightGrams: info.known ? bucketOnHand.weightGrams - bucketPending.weightGrams : bucketOnHand.weightGrams,
        },
      },
    },
    ...(cell.roughArea == null ? {} : { roughArea: cell.roughArea }),
    ...(cell.packagingTrait == null ? {} : { packagingTrait: cell.packagingTrait }),
    ...(cell.externalCode == null ? {} : { externalCode: cell.externalCode }),
    hasGap: info.known && hasGap(gap),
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
    pendingUnknown: boolean;
  }
  const groups = new Map<string, Group>();
  for (const cell of cells) {
    const key = JSON.stringify([
      cell.ownerCode,
      cell.productCode,
      cell.rowLayer ?? null,
      cell.batchNo ?? null,
      cell.grade ?? null,
      cell.pieceWeightGrams ?? null,
      cell.bucketDimsRestricted ?? false,
    ]);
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
      pendingUnknown: false,
    };
    const info = pendingInfoForCell(cell, pending, query.layer ?? 'all');
    const onHand = totalOf(cell);
    group.onHand = add(group.onHand, onHand);
    group.aggregate = add(group.aggregate, cell.aggregate);
    group.bucket = add(group.bucket, { packages: cell.bucket.pieces, weightGrams: cell.bucket.weightGrams });
    if (!info.known) group.pendingUnknown = true;
    group.pendingAggregate = add(group.pendingAggregate, info.aggregatePending);
    group.pendingBucket = add(group.pendingBucket, {
      packages: info.bucketPending.pieces,
      weightGrams: info.bucketPending.weightGrams,
    });
    group.warehouses.add(cell.warehouseCode);
    const cellGap = info.known ? gapOf(onHand, info.pending) : zero();
    if (info.known && hasGap(cellGap)) {
      group.gapWarehouses.add(cell.warehouseCode);
      group.gap = add(group.gap, cellGap);
    }
    const aging = ages.get(cellKey(cell));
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
    const identityKey = JSON.stringify([
      'by-product',
      group.cell.ownerCode,
      group.cell.productCode,
      group.cell.rowLayer ?? null,
      group.cell.batchNo ?? null,
      group.cell.grade ?? null,
      group.cell.pieceWeightGrams ?? null,
    ]);
    return {
      id: identityKey,
      identityKey,
      ...(group.cell.rowLayer ? { inventoryLayer: group.cell.rowLayer } : {}),
      ...(group.cell.rowLayer === 'bucket' && group.cell.batchNo != null ? { batchNo: group.cell.batchNo } : {}),
      ...(group.cell.rowLayer === 'bucket' && group.cell.grade != null ? { grade: group.cell.grade } : {}),
      ...(group.cell.rowLayer === 'bucket' && group.cell.pieceWeightGrams !== undefined
        ? { pieceWeightGrams: group.cell.pieceWeightGrams }
        : {}),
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
      ...(group.pendingUnknown ? { pendingUnknown: true as const, availableUnknown: true as const } : {}),
      ...(group.pendingUnknown ? { pendingAllocation: 'unallocated' as const } : {}),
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
    pendingUnknown: boolean;
  }
  const groups = new Map<string, Group>();
  for (const cell of cells) {
    const key = JSON.stringify([
      cell.warehouseCode,
      cell.ownerCode,
      cell.rowLayer ?? null,
      cell.batchNo ?? null,
      cell.grade ?? null,
      cell.pieceWeightGrams ?? null,
      cell.bucketDimsRestricted ?? false,
    ]);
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
      pendingUnknown: false,
    };
    const info = pendingInfoForCell(cell, pending, query.layer ?? 'all');
    const onHand = totalOf(cell);
    group.onHand = add(group.onHand, onHand);
    group.aggregate = add(group.aggregate, cell.aggregate);
    group.bucket = add(group.bucket, { packages: cell.bucket.pieces, weightGrams: cell.bucket.weightGrams });
    if (!info.known) group.pendingUnknown = true;
    group.pendingAggregate = add(group.pendingAggregate, info.aggregatePending);
    group.pendingBucket = add(group.pendingBucket, {
      packages: info.bucketPending.pieces,
      weightGrams: info.bucketPending.weightGrams,
    });
    group.products.add(cell.productCode);
    const cellGap = info.known ? gapOf(onHand, info.pending) : zero();
    if (info.known && hasGap(cellGap)) {
      group.gapProducts.add(cell.productCode);
      group.gap = add(group.gap, cellGap);
    }
    const aging = ages.get(cellKey(cell));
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
    const identityKey = JSON.stringify([
      'by-warehouse',
      group.cell.warehouseCode,
      group.cell.ownerCode,
      group.cell.rowLayer ?? null,
      group.cell.batchNo ?? null,
      group.cell.grade ?? null,
      group.cell.pieceWeightGrams ?? null,
    ]);
    return {
      id: identityKey,
      identityKey,
      ...(group.cell.rowLayer ? { inventoryLayer: group.cell.rowLayer } : {}),
      ...(group.cell.rowLayer === 'bucket' && group.cell.batchNo != null ? { batchNo: group.cell.batchNo } : {}),
      ...(group.cell.rowLayer === 'bucket' && group.cell.grade != null ? { grade: group.cell.grade } : {}),
      ...(group.cell.rowLayer === 'bucket' && group.cell.pieceWeightGrams !== undefined
        ? { pieceWeightGrams: group.cell.pieceWeightGrams }
        : {}),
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
      ...(group.pendingUnknown ? { pendingUnknown: true as const, availableUnknown: true as const } : {}),
      ...(group.pendingUnknown ? { pendingAllocation: 'unallocated' as const } : {}),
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
    p.external_code AS externalCode,MAX(b.packaging_trait) AS packagingTrait,${splitColumns},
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
        'bucket',
        String(row.warehouseCode),
        String(row.ownerCode),
        String(row.productCode),
        row.batchNo == null ? null : String(row.batchNo),
        row.grade == null ? null : String(row.grade),
        split === 'bucket' ? Number(row.pieceWeightGrams) : null,
      ]),
      identityKey: JSON.stringify([
        'bucket',
        String(row.warehouseCode),
        String(row.ownerCode),
        String(row.productCode),
        row.batchNo == null ? null : String(row.batchNo),
        row.grade == null ? null : String(row.grade),
        Number(row.pieceWeightGrams) || null,
      ]),
      inventoryLayer: 'bucket' as const,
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
      pendingUnknown: true as const,
      availableUnknown: true as const,
      layers: {
        aggregate: { onHand: zero(), pending: zero(), available: zero() },
        bucket: {
          onHand: bucketQuantity,
          pending: { pieces: 0, weightGrams: 0 },
          available: bucketQuantity,
        },
      },
      ...(row.externalCode == null ? {} : { externalCode: String(row.externalCode) }),
      ...(row.packagingTrait == null ? {} : { packagingTrait: String(row.packagingTrait) }),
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
  const queryLayer = query.layer ?? (bucketOnly ? 'bucket' : allLayers ? 'all' : 'aggregate');
  const ages = await agingStock(
    db,
    cells.map((cell) => agingCellOf(cell, queryLayer)),
    asOf,
    allLayers,
  );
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
  // P19：实桶层按批次/等级过滤时直接约束桶维度（只汇总匹配桶的件数/折吨），
  // 与列表行、摘要、仓库条、导出、客户图同口径；聚合层已在服务层拒绝。
  if (filter.batchNo) {
    parts.sql += ' AND pb.batch_no=?';
    parts.values.push(filter.batchNo);
  }
  if (filter.grade) {
    parts.sql += ' AND b.grade=?';
    parts.values.push(filter.grade);
  }
  // P20（S01/S09/N03）：精确 cells 身份（层/批号/等级/件重）直接限制参与分组/合计的桶行。
  applySelectionBucketFilter(parts, filter.cells);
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
  const layer = query.layer ?? 'all';
  // P19：摘要与当前 layer 同口径（实桶层只计桶、聚合层只计聚合），与列表行/仓库条/导出一致。
  const cells =
    layer === 'bucket'
      ? await bucketCellRows(db, query, owners, filter)
      : layer === 'aggregate'
        ? await aggregateCellRows(db, query, owners, context, filter)
        : await filteredCellRows(db, query, owners, context, filter);
  const onHandOf = (row: Row): Quantity => ({
    packages:
      layer === 'aggregate'
        ? Number(row.aggPackages ?? 0)
        : layer === 'bucket'
          ? Number(row.bucketPieces ?? 0)
          : Number(row.aggPackages ?? 0) + Number(row.bucketPieces ?? 0),
    weightGrams:
      layer === 'aggregate'
        ? decimalSumToGrams(row.aggTonnes ?? '0.0000')
        : layer === 'bucket'
          ? Number(row.bucketGrams ?? 0)
          : decimalSumToGrams(row.aggTonnes ?? '0.0000') + Number(row.bucketGrams ?? 0),
  });
  const ownersSet = new Set(cells.map((row) => String(row.ownerCode)));
  const warehousesSet = new Set(cells.map((row) => String(row.warehouseCode)));
  const productCount = new Set(cells.map((row) => String(row.productCode))).size;
  let onHand = zero();
  for (const row of cells) onHand = add(onHand, onHandOf(row));
  const pending = await pendingTotals(db, cells, layer);
  let gapRows = 0;
  let gap = zero();
  for (const row of cells) {
    const cellOnHand = onHandOf(row);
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

/** P19：实桶层摘要行（每仓×货主×商品一行，只含匹配的实桶）。 */
async function bucketCellRows(
  db: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  filter: StockFilterInput,
): Promise<Row[]> {
  const bucket = bucketParts(query, owners, filter);
  return db.all(
    `SELECT b.warehouse_code AS warehouseCode,b.owner_code AS ownerCode,p.code AS productCode,
      0 AS aggPackages,'0.0000' AS aggTonnes,SUM(b.pieces) AS bucketPieces,
      SUM(b.pieces*b.piece_weight_grams) AS bucketGrams
    ${bucketFrom()} WHERE ${bucket.base} ${bucket.parts.sql}
    GROUP BY ${bucket.groupBy} ${havingSql(bucket.having)}`,
    [...bucket.parts.values, ...bucket.having.values],
  );
}

/** P19：聚合层摘要行（每仓×货主×商品一行，只含聚合层）。 */
async function aggregateCellRows(
  db: Database,
  query: ListReadQuery<WebStockQuery>,
  owners: OwnerScope,
  context: StockContext,
  filter: StockFilterInput,
): Promise<Row[]> {
  const predicate = stockPredicate(context.table, query, owners, filter);
  return db.all(
    `SELECT s.warehouse_code AS warehouseCode,s.owner_code AS ownerCode,s.product_code AS productCode,
      s.packages AS aggPackages,s.weight_tonnes AS aggTonnes,0 AS bucketPieces,0 AS bucketGrams
    ${predicate.sql}`,
    predicate.values,
  );
}

async function pendingTotals(
  db: Database,
  cells: Row[],
  layer: 'all' | 'aggregate' | 'bucket' = 'all',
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
      const quantity = pendingForLayer(value, layer);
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
  permissions: OwnerFieldPermissionSet,
): Promise<void> {
  const combined = permissions.combined;
  const searchable = (fieldKey: string) =>
    fieldAllowed(combined, 'visible', fieldKey) && fieldAllowed(combined, 'searchable', fieldKey);
  if (attributes.length) {
    // 商品属性来自货主能力档案；多货主/未指定货主时没有唯一档案，不猜测。
    if (!owners || owners.length !== 1)
      throw new AppError('STOCK_QUERY_INVALID', '按商品属性筛选时必须只指定一个货主', 422);
    if (!(await p53CapabilityReady(db)))
      throw new AppError(
        'SCHEMA_NOT_MIGRATED',
        '当前系统版本暂不支持商品属性筛选，请联系系统维护人员。',
        409,
      );
    const capability = await effectiveOwnerCapability(db, owners[0]!);
    const searchableAttributes = new Map(
      capability.fields
        .filter((field) => field.fieldKey.startsWith('cf:') && field.visible && field.searchable)
        .map((field) => [field.fieldKey.slice(3), field.label]),
    );
    const definitions = new Map(
      (
        await db.all("SELECT field_key,label FROM custom_field_defs WHERE object_type='product'")
      ).map((row) => [String(row.field_key), String(row.label)]),
    );
    for (const attribute of attributes) {
      if (!searchableAttributes.has(attribute.fieldKey))
        throw new AppError(
          'OWNER_FIELD_NOT_SEARCHABLE',
          `「${definitions.get(attribute.fieldKey) ?? '该商品属性'}」不支持按值筛选`,
          422,
      );
    }
  }
  // P19 字段权限统一：品类/包装/包装颜色/单位/业务编码的显式筛选要求对应字段可搜索（visible && searchable）。
  const structured: [boolean, string][] = [
    [Boolean(query.externalCode), 'externalCode'],
    [Boolean(query.categoryCodes?.length), 'categoryCode'],
    [Boolean(query.packageColors?.length), 'packageColor'],
    [Boolean(query.units?.length), 'unit'],
    [Boolean(query.packagingTraits?.length), 'packageType'],
  ];
  for (const [used, fieldKey] of structured) {
    if (!used) continue;
    if (!searchable(fieldKey))
      throw new AppError(
        'OWNER_FIELD_NOT_SEARCHABLE',
        `「${searchFieldLabel(fieldKey)}」未开放搜索，请改用其他条件`,
        422,
      );
  }
  const searchField = query.searchField ?? 'all';
  if (query.searchText?.trim() && searchField !== 'all' && !searchFieldAllowed(combined, searchField))
    throw new AppError(
      'OWNER_FIELD_NOT_SEARCHABLE',
      `「${searchFieldLabel(searchField)}」未开放搜索，请改用其他条件`,
      422,
    );
}

/* ------------------------------------------------------------------ *
 * P19 客户图只读数据接口（GET /api/v1/web/stock/customer-image）
 * - 单货主；复用列表谓词/余额/分行逻辑；全量分组行（不分页/不 200 截断）；
 * - 字段按有效货主能力 visible && exportable 裁剪，显式请求关闭字段 422；
 * - 按批号/等级/逐桶无可发分配依据时不伪造可发（available=null + unallocated + batchWarning）。
 * ------------------------------------------------------------------ */
function pendingForLayer(
  value: PendingLayers | undefined,
  layer: 'all' | 'aggregate' | 'bucket',
): Quantity {
  if (!value) return zero();
  if (layer === 'aggregate')
    return { packages: value.aggregate.packages, weightGrams: value.aggregate.weightGrams };
  if (layer === 'bucket')
    return { packages: value.bucket.pieces, weightGrams: value.bucket.weightGrams };
  return {
    packages: value.aggregate.packages + value.bucket.pieces,
    weightGrams: value.aggregate.weightGrams + value.bucket.weightGrams,
  };
}

/**
 * P20（S02）：客户图缺口按仓×货主×商品格判断，跨仓不抵销；任一格有缺口即阻断可发图。
 * 待发未知（未分配/只选部分桶）不得当作无缺口，单独标记 unknownPending 供拦截。
 */
function imageGapInfo(
  cells: CellRow[],
  pending: Map<string, PendingLayers>,
  layer: 'all' | 'aggregate' | 'bucket',
): {
  gapByTriple: Map<string, Quantity>;
  unknownPending: boolean;
  summary: {
    hasGap: boolean;
    warehouseCount: number;
    cellCount: number;
    packages: number;
    weightGrams: number;
  };
} {
  const gapByTriple = new Map<string, Quantity>();
  const warehouses = new Set<string>();
  let packages = 0;
  let weightGrams = 0;
  let unknownPending = false;
  for (const cell of cells) {
    const info = pendingInfoForCell(cell, pending, layer);
    if (!info.known) {
      unknownPending = true;
      continue;
    }
    const gap = gapOf(totalOf(cell), info.pending);
    if (!hasGap(gap)) continue;
    const triple = JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]);
    const current = gapByTriple.get(triple) ?? zero();
    gapByTriple.set(triple, add(current, gap));
    packages += gap.packages;
    weightGrams += gap.weightGrams;
    warehouses.add(cell.warehouseCode);
  }
  return {
    gapByTriple,
    unknownPending,
    summary: {
      hasGap: gapByTriple.size > 0,
      warehouseCount: warehouses.size,
      cellCount: gapByTriple.size,
      packages,
      weightGrams,
    },
  };
}

function imageFieldsOf(
  attributes: StockProductAttributes | undefined,
  externalCode: string | null,
  requestedFields: string[],
): Record<string, string | null> {
  const fields: Record<string, string | null> = {};
  for (const key of requestedFields) {
    if (key === 'externalCode') fields[key] = externalCode;
    else if (key === 'categoryCode') fields[key] = attributes?.categoryName ?? null;
    else if (key === 'packageType') fields[key] = attributes?.packageType ?? null;
    else if (key === 'packageColor') fields[key] = attributes?.packageColor ?? null;
    else if (key === 'strapColor') fields[key] = attributes?.strapColor ?? null;
    else if (key === 'unit') fields[key] = attributes?.unit ?? null;
    else if (key.startsWith('cf:')) fields[key] = attributes?.customFields[key.slice(3)] ?? null;
  }
  return fields;
}

export async function readWebStockImage(db: Database, input: WebStockImageQuery) {
  return db.transaction(async (tx) => {
    const owners = await resolveOwnerScope(tx, [input.owner]);
    const ownerCode = input.owner;
    const permissionSet = await loadFieldPermissions(tx, [ownerCode]);
    const permission = permissionsForOwner(permissionSet, ownerCode);
    const requestedFields = [...new Set((input.fields ?? []).map((field) => field.trim()).filter(Boolean))];
    for (const key of requestedFields) {
      const known =
        key === 'externalCode' ||
        ['categoryCode', 'packageType', 'packageColor', 'strapColor', 'unit'].includes(key) ||
        /^cf:[a-z][a-z0-9_]{1,39}$/.test(key);
      if (!known) throw new AppError('STOCK_QUERY_INVALID', '客户图搜索条件不合法，请刷新后重试', 422);
      if (!fieldAllowed(permission, 'visible', key) || !fieldAllowed(permission, 'exportable', key))
        throw new AppError(
          'OWNER_FIELD_NOT_EXPORTABLE',
          `「${searchFieldLabel(key)}」不可用于客户图，请移除后重试`,
          422,
        );
    }
    const layer = input.layer;
    const split = input.split;
    const stockBasis = input.stockBasis;
    const batchish = split !== 'product' && split !== 'warehouse';
    if (batchish && layer === 'aggregate')
      throw new AppError(
        'STOCK_SPLIT_SCOPE_INVALID',
        '按包数和吨数登记的库存没有批号或等级，请先切换到“全部库存”或“按件重登记”后再分行。',
        422,
      );
    const cells = parseStockCells(input.cells, 'STOCK_CELLS_INVALID');
    if (cells.length) {
      assertSelectionLayerCompatible(cells, layer);
      await assertSelectionIdentities(tx, cells, 'STOCK_CELLS_INVALID');
    }
    const listQuery: ListReadQuery<WebStockQuery> = webStockQuerySchema.parse({
      scope: 'inventory',
      owner: ownerCode,
      ...(input.warehouseCodes?.length ? { warehouseCodes: input.warehouseCodes } : {}),
      ...(input.productCodes?.length ? { productCodes: input.productCodes } : {}),
      ...(input.cells !== undefined ? { cells: input.cells } : {}),
      layer,
      ...(input.productModel?.length ? { productModel: input.productModel } : {}),
      ...(input.keyword ? { keyword: input.keyword } : {}),
      ...(input.fragments ? { fragments: input.fragments } : {}),
      ...(input.batchNo ? { batchNo: input.batchNo } : {}),
      ...(input.grade ? { grade: input.grade } : {}),
      ...(input.searchText?.trim() ? { searchText: input.searchText } : {}),
      ...(input.searchField ? { searchField: input.searchField } : {}),
      ...(input.searchExact !== undefined ? { searchExact: input.searchExact } : {}),
      ...(input.productList?.length ? { productList: input.productList } : {}),
      ...(input.listMode ? { listMode: input.listMode } : {}),
      ...(input.categoryCodes?.length ? { categoryCodes: input.categoryCodes } : {}),
      ...(input.packagingTraits?.length ? { packagingTraits: input.packagingTraits } : {}),
      ...(input.packageColors?.length ? { packageColors: input.packageColors } : {}),
      ...(input.units?.length ? { units: input.units } : {}),
      ...(input.attributes ? { attributes: input.attributes } : {}),
      ...(input.packagesMin !== undefined ? { packagesMin: input.packagesMin } : {}),
      ...(input.packagesMax !== undefined ? { packagesMax: input.packagesMax } : {}),
      ...(input.weightGramsMin !== undefined ? { weightGramsMin: input.weightGramsMin } : {}),
      ...(input.weightGramsMax !== undefined ? { weightGramsMax: input.weightGramsMax } : {}),
      ...(input.zeroStock ? { zeroStock: input.zeroStock } : {}),
      ...(input.negativeStock ? { negativeStock: input.negativeStock } : {}),
      ...(input.hasStock ? { hasStock: input.hasStock } : {}),
      ...(input.exact ? { exact: input.exact } : {}),
      ...(batchish
        ? {
            split:
              split === 'pieceWeight' ? ('bucket' as const) : (split as 'batch' | 'grade' | 'batch-grade'),
          }
        : {}),
      page: 1,
      pageSize: 200,
    });
    const parsedAttributes = parseStockAttributes(listQuery.attributes);
    assertStockQuery(listQuery, parsedAttributes);
    const externalCodeSearchable =
      fieldAllowed(permissionSet.combined, 'visible', 'externalCode') &&
      fieldAllowed(permissionSet.combined, 'searchable', 'externalCode');
    const filter: StockFilterInput = {
      ...queryFilter(listQuery, parsedAttributes, cells),
      externalCodeSearchable,
    };
    const bucketsReady = await stockBucketsReady(tx);
    const roughReady = await p3_0eReady(tx);
    const table = await stockReadTable(tx);
    const context: StockContext = {
      table,
      bucketsReady,
      roughReady,
      allLayers: layer !== 'aggregate',
      bucketOnly: layer === 'bucket',
    };
    const clock = await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf');
    const asOf = isoDate(clock?.asOf);
    if (batchish && !bucketsReady)
    throw new AppError('STOCK_QUERY_INVALID', '暂时不能按批号、等级或件重分行显示，请联系系统维护人员。', 422);
    if ((filter.batchNo || filter.grade) && !bucketsReady)
    throw new AppError('STOCK_QUERY_INVALID', '暂时不能按批号或等级筛选，请联系系统维护人员。', 422);
    if ((filter.batchNo || filter.grade) && !context.allLayers)
    throw new AppError(
      'STOCK_QUERY_INVALID',
      '按包数和吨数登记的库存没有批号或等级，请先切换到“全部库存”或“按件重登记”。',
      422,
    );
    await assertOwnerFieldsSearchable(tx, listQuery, owners, parsedAttributes, permissionSet);
    const rawCells = await orderedCells(tx, listQuery, owners, context, filter);
    const attributes = await loadStockProductAttributes(
      tx,
      [...new Set(rawCells.map((cell) => cell.productCode))],
    );
    const searchText = listQuery.searchText?.trim() ?? '';
    const searchField = listQuery.searchField ?? 'all';
    const searchExact = listQuery.searchExact === true;
    const allCells = searchText
      ? rawCells.filter((cell) =>
          matchesCellSearch(cell, attributes, permissionSet, searchText, searchField, searchExact),
        )
      : rawCells;
    const imagePending = await pendingByLayerChunked(
      tx,
      allCells.map((cell) => ({
        warehouseCode: cell.warehouseCode,
        ownerCode: cell.ownerCode,
        productCode: cell.productCode,
      })),
    );
    const imageGaps = imageGapInfo(allCells, imagePending, layer);
    let rows: WebStockImageRow[];
    if (!batchish) {
      interface Group {
        ownerCode: string;
        ownerName: string;
        productCode: string;
        productName: string;
        productModel: string | null;
        externalCode: string | null;
        warehouseCode: string | null;
        warehouseName: string | null;
        onHand: Quantity;
        pending: Quantity;
        pendingUnknown: boolean;
        gap: Quantity;
        gapWarehouses: Set<string>;
        rowLayer?: 'aggregate' | 'bucket';
        batchNo?: string | null;
        grade?: string | null;
        pieceWeightGrams?: number;
        bucketDimsRestricted: boolean;
        identityKey: string;
      }
      const groups = new Map<string, Group>();
      for (const cell of allCells) {
        const identityKey = JSON.stringify([
          split === 'warehouse' ? 'warehouse' : 'product',
          cell.ownerCode,
          cell.productCode,
          split === 'warehouse' ? cell.warehouseCode : null,
          cell.rowLayer ?? null,
          cell.batchNo ?? null,
          cell.grade ?? null,
          cell.pieceWeightGrams ?? null,
          cell.bucketDimsRestricted ?? false,
        ]);
        const key = identityKey;
        const current = groups.get(key) ?? {
          ownerCode: cell.ownerCode,
          ownerName: cell.ownerName,
          productCode: cell.productCode,
          productName: cell.productName,
          productModel: cell.productModel,
          externalCode: cell.externalCode,
          warehouseCode: split === 'warehouse' ? cell.warehouseCode : null,
          warehouseName: split === 'warehouse' ? cell.warehouseName : null,
          onHand: zero(),
          pending: zero(),
          pendingUnknown: false,
          gap: zero(),
          gapWarehouses: new Set<string>(),
          ...(cell.rowLayer ? { rowLayer: cell.rowLayer } : {}),
          ...(cell.rowLayer === 'bucket'
            ? {
                ...(cell.batchNo != null ? { batchNo: cell.batchNo } : {}),
                ...(cell.grade != null ? { grade: cell.grade } : {}),
                ...(cell.pieceWeightGrams !== undefined
                  ? { pieceWeightGrams: cell.pieceWeightGrams }
                  : {}),
              }
            : {}),
          bucketDimsRestricted: cell.bucketDimsRestricted ?? false,
          identityKey,
        };
        current.onHand = add(current.onHand, totalOf(cell));
        const info = pendingInfoForCell(cell, imagePending, layer);
        if (info.known) current.pending = add(current.pending, info.pending);
        else current.pendingUnknown = true;
        const triple = JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]);
        const cellGap = imageGaps.gapByTriple.get(triple);
        if (cellGap) {
          current.gap = add(current.gap, cellGap);
          current.gapWarehouses.add(cell.warehouseCode);
        }
        groups.set(key, current);
      }
      rows = [...groups.values()].map((group) => {
        const available = group.pendingUnknown ? null : sub(group.onHand, group.pending);
        const display = stockBasis === 'available' && available ? available : group.onHand;
        return {
          ownerCode: group.ownerCode,
          ownerName: group.ownerName,
          productCode: group.productCode,
          productName: group.productName,
          productModel: group.productModel,
          warehouseCode: group.warehouseCode,
          warehouseName: group.warehouseName,
          batchNo: group.batchNo ?? null,
          grade: group.grade ?? null,
          pieceWeightGrams: group.pieceWeightGrams ?? null,
          inventoryLayer: group.rowLayer ?? null,
          identityKey: group.identityKey,
          packages: display.packages,
          weightGrams: display.weightGrams,
          onHand: group.onHand,
          pending: group.pendingUnknown ? null : group.pending,
          available,
          ...(group.pendingUnknown
            ? { pendingAllocation: 'unallocated' as const, pendingUnknown: true as const }
            : {}),
          zeroStock: group.onHand.packages === 0 && group.onHand.weightGrams === 0,
          hasGap: hasGap(group.gap),
          gap: group.gap,
          gapWarehouseCount: group.gapWarehouses.size,
          fields: imageFieldsOf(attributes.get(group.productCode), group.externalCode, requestedFields),
        } satisfies WebStockImageRow;
      });
      rows.sort(
        (left, right) =>
          (left.warehouseCode ?? '').localeCompare(right.warehouseCode ?? '') ||
          left.productName.localeCompare(right.productName, 'zh-Hans-CN') ||
          left.productCode.localeCompare(right.productCode),
      );
    } else {
      const splitResult = await splitItems(tx, listQuery, owners, filter);
      const searchedSplitItems = searchText
        ? splitResult.items.filter((item) => {
            const fields =
              searchField === 'all'
                ? searchableFieldKeys(permissionsForOwner(permissionSet, item.ownerCode))
                : [searchField];
            return matchesStockSearch(
              rowSearchRecord(item, attributes.get(item.productCode)),
              searchText,
              fields,
              searchExact,
            );
          })
        : splitResult.items;
      const bucketRows: WebStockImageRow[] = searchedSplitItems.map((item) => ({
        ownerCode: item.ownerCode,
        ownerName: item.ownerName,
        productCode: item.productCode,
        productName: item.productName,
        productModel: item.productModel,
        warehouseCode: item.warehouseCode,
        warehouseName: item.warehouseName,
        identityKey: item.identityKey,
        batchNo: item.batchNo ?? null,
        grade: item.grade ?? null,
        pieceWeightGrams: item.pieceWeightGrams ?? null,
        inventoryLayer: 'bucket',
        packages: item.packages,
        weightGrams: item.weightGrams,
        onHand: { packages: item.packages, weightGrams: item.weightGrams },
        pending: null,
        available: null,
        pendingAllocation: 'unallocated',
        zeroStock: item.packages === 0 && item.weightGrams === 0,
        hasGap: hasGap(
          imageGaps.gapByTriple.get(
            JSON.stringify([item.warehouseCode, item.ownerCode, item.productCode]),
          ) ?? zero(),
        ),
        fields: imageFieldsOf(
          attributes.get(item.productCode),
          item.externalCode ?? null,
          requestedFields,
        ),
      }));
      // 全部层的聚合层无批次行单独成组「未记录/未分批」（不与桶行混合、不推算）。
      const aggregateRows: WebStockImageRow[] =
        layer === 'bucket'
          ? []
          : allCells
              .filter((cell) => cell.aggregate.packages !== 0 || cell.aggregate.weightGrams !== 0)
              .map((cell) => ({
                ownerCode: cell.ownerCode,
                ownerName: cell.ownerName,
                productCode: cell.productCode,
                productName: cell.productName,
                productModel: cell.productModel,
                warehouseCode: cell.warehouseCode,
                warehouseName: cell.warehouseName,
                identityKey: cellIdentityKey(cell, layer),
                batchNo: null,
                grade: null,
                pieceWeightGrams: null,
                inventoryLayer: 'aggregate',
                packages: cell.aggregate.packages,
                weightGrams: cell.aggregate.weightGrams,
                onHand: { packages: cell.aggregate.packages, weightGrams: cell.aggregate.weightGrams },
                pending: null,
                available: null,
                pendingAllocation: 'unallocated',
                zeroStock: false,
                hasGap: hasGap(
                  imageGaps.gapByTriple.get(
                    JSON.stringify([cell.warehouseCode, cell.ownerCode, cell.productCode]),
                  ) ?? zero(),
                ),
                fields: imageFieldsOf(
                  attributes.get(cell.productCode),
                  cell.externalCode,
                  requestedFields,
                ),
              }));
      rows = [...aggregateRows, ...bucketRows].sort((left, right) => {
        const primary = (left.warehouseCode ?? '').localeCompare(right.warehouseCode ?? '');
        if (primary) return primary;
        const byBatch = (left.batchNo ?? '').localeCompare(right.batchNo ?? '');
        if (byBatch) return byBatch;
        const byGrade = (left.grade ?? '').localeCompare(right.grade ?? '');
        if (byGrade) return byGrade;
        const byPiece = (left.pieceWeightGrams ?? 0) - (right.pieceWeightGrams ?? 0);
        if (byPiece) return byPiece;
        const rank =
          (left.inventoryLayer === 'aggregate' ? 0 : 1) - (right.inventoryLayer === 'aggregate' ? 0 : 1);
        if (rank) return rank;
        return (
          left.productCode.localeCompare(right.productCode) || left.ownerCode.localeCompare(right.ownerCode)
        );
      });
    }
    const ownerRow = await tx.get('SELECT name FROM master_owners WHERE code=?', [ownerCode]);
    const ownerName = ownerRow ? String(ownerRow.name) : SNAPSHOT_MISSING_TEXT;
    const batchWarning =
      batchish && stockBasis === 'available'
        ? '按批号、等级或单件重量暂无法确定可发数量，请改看在库数量或按商品汇总。'
        : null;
    const blocked = stockBasis === 'available' && (imageGaps.summary.hasGap || imageGaps.unknownPending);
    const blockReason = blocked
      ? imageGaps.summary.hasGap
        ? `存在计划缺口（${imageGaps.summary.warehouseCount} 仓有缺口），不能生成可发客户图`
        : '待发/可发存在未分配未知，不能生成可发客户图'
      : null;
    const selection = cells.length
      ? await classifySelection(tx, cells, { base: rawCells, filtered: allCells, owners })
      : undefined;
    const payload = {
      asOf,
      watermark: hash(
        JSON.stringify({
          ownerCode,
          layer,
          split,
          stockBasis,
          fields: requestedFields,
          rows,
        }),
      ),
      owner: { ownerCode, ownerName },
      layer,
      split,
      stockBasis,
      fields: requestedFields,
      rowCount: rows.length,
      total: rows.length,
      truncated: false as const,
      batchWarning,
      hasGap: imageGaps.summary.hasGap,
      gap: {
        hasGap: imageGaps.summary.hasGap,
        warehouseCount: imageGaps.summary.warehouseCount,
        cellCount: imageGaps.summary.cellCount,
        packages: imageGaps.summary.packages,
        weightGrams: imageGaps.summary.weightGrams,
      },
      blocked,
      blockReason,
      ...(selection ? { selection } : {}),
      rows,
    };
    return webStockImageResultSchema.parse(payload);
  });
}

export { hasStockFilters };
