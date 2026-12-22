import {
  STOCK_AS_OF_DATE_CUTOFF,
  STOCK_AS_OF_DEFAULT_PAGE_SIZE,
  STOCK_AS_OF_PENDING_LIMIT,
  inventoryLayerCopy,
  stockSearchFieldValid,
  shanghaiToday,
  stockAsOfCopy,
  stockAsOfSchema,
  type StockCellKey,
  type StockOwnerProductKey,
  type StockAsOf,
  type StockAsOfBasisReason,
  type StockAsOfQueryInput,
  type StockAsOfSummaryRow,
  type StockAsOfWarehouseTotal,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import { hash } from '../../shared/hash.ts';
import { AppError } from '../../shared/errors.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import { contains, textFilter, type Predicate } from '../web-lists/query.ts';
import { outboundActuals } from '../web-lists/outbound-actual.ts';
import { stockJournalLayersReady, stockReadTable } from '../../db/schema-support.ts';
import { cellBalances, journalLayerSums } from './balance.ts';
import { assertSelectionIdentities, cellDatasetExists } from './selection.ts';
import {
  capabilityConfiguredOwners,
  fieldAllowed,
  loadFieldPermissions,
  permissionsForOwner,
  type FieldPermissions,
} from './owner-field-access.ts';
import {
  loadStockProductAttributes,
  matchesStockSearch,
  normalizeStockSearchText,
  parseStockCells,
  searchableFieldKeys,
  searchFieldAllowed,
  searchFieldLabel,
  stockSearchGroups,
  stockCellKey,
} from './stock-search.ts';

/**
 * P3-0b 截止库存：只读 stock_journal 的 effective_date（业务日期），不读 stock 当前值，
 * 因此与库存列表/报表的入账口径隔离；截止日含当天 23:59:59.999（DATE 比较已含当天）。
 * P6-1：服务端分页 + 仓库汇总；rows 只含当前页，totals/warehouseTotals 始终为全筛选结果；
 * 待确认清单仍每类最多 200 条，且不进入任何合计。
 *
 * P17（STOCK_GROUP_V2_SPEC §5.4）兼容扩展：
 * - 组合筛选：货主/仓库/型号多选、关键词、层范围、包/吨范围、仅负库存、汇总视角、页签；
 * - 截止口径 `basis=auto|recalc|close`：命中关账期末快照时优先读快照（标 vN），否则按已入账流水重算，
 *   重算结果明确标「非关账原件」；
 * - 同一版本令牌（watermark = versionToken）贯穿查询、汇总、预览与下载；
 * - 所有数量在同一次快照内读得，前端不重算；待确认仍不入合计、不导出。
 */
export async function readStockAsOf(db: Database, query: StockAsOfQueryInput): Promise<StockAsOf> {
  assertQuery(query);
  return db.readSnapshot(async (tx) => stockAsOfSchema.parse(await readAsOfDataset(tx, query, true)));
}

/** 导出/预览用：同一筛选、同一快照，返回全部筛选行（不受 page/pageSize 限制）。 */
export async function readStockAsOfAll(db: Database, query: StockAsOfQueryInput): Promise<StockAsOf> {
  assertQuery(query);
  return db.readSnapshot(async (tx) => stockAsOfSchema.parse(await readAsOfDataset(tx, query, false)));
}

/** P19：在调用方只读快照内读取全筛选截止结果（型号候选等复用同一快照，不嵌套事务）。 */
export async function readStockAsOfAllInSnapshot(tx: Database, query: StockAsOfQueryInput): Promise<StockAsOf> {
  assertQuery(query);
  return stockAsOfSchema.parse(await readAsOfDataset(tx, query, false));
}

function assertQuery(query: StockAsOfQueryInput): void {
  assertNotFuture(query.date);
  if (query.packagesMin !== undefined && query.packagesMax !== undefined && query.packagesMin > query.packagesMax)
    throw new AppError('STOCK_AS_OF_SCOPE_INVALID', '包数范围下限不能大于上限', 422);
  if (
    query.weightGramsMin !== undefined &&
    query.weightGramsMax !== undefined &&
    query.weightGramsMin > query.weightGramsMax
  )
    throw new AppError('STOCK_AS_OF_SCOPE_INVALID', '重量范围下限不能大于上限', 422);
  for (const list of [query.productModel, query.warehouseCodes, query.ownerCodes]) 
    if (list && list.length > 200)
      throw new AppError('STOCK_AS_OF_SCOPE_INVALID', '一次最多 200 项，请分批筛选', 422);
  if (query.productCodes && query.productCodes.length > 200)
    throw new AppError('STOCK_AS_OF_SCOPE_INVALID', '精确商品一次最多 200 项，请分批筛选', 422);
  const searchField = query.searchField ?? 'all';
  if (!stockSearchFieldValid(searchField))
    throw new AppError('STOCK_QUERY_INVALID', '搜索范围不合法，请重新选择搜索范围', 422);
}

function assertNotFuture(date: string): void {
  if (date > shanghaiToday()) throw new AppError('STOCK_AS_OF_FUTURE', stockAsOfCopy.futureDate, 422);
}

const OWNER_PRODUCTS_INVALID = '货主+商品组合格式不正确，请重新选择货主与商品';
const OWNER_PRODUCTS_TOO_MANY = '货主+商品组合一次最多 200 项，请分批筛选';

/**
 * P19（T26）：解析截止精确「货主+商品」成对条件。
 * 接受重复 query 参数（每项 JSON 成对数组）、单个 JSON 字符串（单对/二维数组）、字符串数组与二维数组；
 * 顶层数组逐项解析，只有 JSON 解析后/嵌套的二元数组才按一个成对组合处理（与 cells 相同防误判）。
 */
function parseOwnerProducts(input: unknown): StockOwnerProductKey[] {
  if (input === undefined || input === null) return [];
  const pairs: StockOwnerProductKey[] = [];
  const invalid = () => new AppError('STOCK_AS_OF_SCOPE_INVALID', OWNER_PRODUCTS_INVALID, 422);
  const addPair = (value: unknown): void => {
    if (
      !Array.isArray(value) ||
      value.length !== 2 ||
      typeof value[0] !== 'string' ||
      typeof value[1] !== 'string' ||
      !value[0].trim() ||
      !value[1].trim()
    )
      throw invalid();
    pairs.push({ ownerCode: value[0].trim(), productCode: value[1].trim() });
  };
  const visit = (value: unknown, nested: boolean): void => {
    if (typeof value === 'string') {
      const text = value.trim();
      if (!text) return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw invalid();
      }
      visit(parsed, true);
      return;
    }
    if (Array.isArray(value)) {
      if (nested && value.length === 2 && value.every((entry) => typeof entry === 'string')) {
        addPair(value);
        return;
      }
      for (const entry of value) visit(entry, true);
      return;
    }
    throw invalid();
  };
  if (Array.isArray(input)) {
    for (const entry of input) visit(entry, true);
  } else visit(input, false);
  const seen = new Set<string>();
  const unique = pairs.filter((pair) => {
    const key = JSON.stringify([pair.ownerCode, pair.productCode]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (unique.length > 200) throw new AppError('STOCK_AS_OF_SCOPE_INVALID', OWNER_PRODUCTS_TOO_MANY, 422);
  return unique;
}

interface CloseSnapshot {
  id: string;
  version: number;
  snapshotAt: string;
}
interface RawRow {
  warehouseCode: string;
  warehouseName: string;
  ownerCode: string;
  ownerName: string;
  productCode: string;
  productName: string;
  productModel: string | null;
  externalCode: string | null;
  packages: number;
  weightGrams: number;
  negative: boolean;
}

/**
 * P19 F-05：读取当前库存单元格（stock_aggregate/stock）的包装特征，供截止搜索与列表/客户图同口径。
 * 截止快照/流水行本身不含包装特征；按 warehouse+owner+product 聚合取 MAX，查不到为空。
 */
async function packagingTraitsFor(
  db: Database,
  rows: RawRow[],
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  if (!rows.length) return result;
  let table: string;
  try {
    table = await stockReadTable(db);
  } catch {
    return result;
  }
  const unique = [...new Map(rows.map((row) => [stockCellKey(row), row])).values()];
  for (let index = 0; index < unique.length; index += 200) {
    const chunk = unique.slice(index, index + 200);
    try {
      const found = await db.all(
        `SELECT warehouse_code AS warehouseCode,owner_code AS ownerCode,product_code AS productCode,
          MAX(packaging_trait) AS packagingTrait
        FROM ${table}
        WHERE (warehouse_code,owner_code,product_code) IN (${chunk.map(() => '(?,?,?)').join(',')})
        GROUP BY warehouse_code,owner_code,product_code`,
        chunk.flatMap((row) => [row.warehouseCode, row.ownerCode, row.productCode]),
      );
      for (const entry of found) {
        const key = stockCellKey({
          ownerCode: String(entry.ownerCode),
          warehouseCode: String(entry.warehouseCode),
          productCode: String(entry.productCode),
        });
        const trait = entry.packagingTrait == null ? null : String(entry.packagingTrait);
        if (trait) result.set(key, trait);
      }
    } catch {
      // 旧库/缺列时不影响其它字段搜索（只缺失包装特征）。
      return result;
    }
  }
  return result;
}

async function readAsOfDataset(db: Database, query: StockAsOfQueryInput, paginate: boolean): Promise<StockAsOf> {
  const layer = query.layer ?? 'all';
  const summaryBy = query.summaryBy ?? 'owner';
  const tab = query.tab ?? 'result';
  const basis = query.basis ?? 'auto';
  const cells = parseStockCells(query.cells, 'STOCK_AS_OF_CELLS_INVALID');
  if (cells.length) {
    // P20-24（N08）：as-of 精确组合只支持 owner+warehouse+product；扩展维度/未知主数据 422 无部分行。
    for (const cell of cells) {
      if (
        cell.inventoryLayer !== undefined ||
        cell.batchNo !== undefined ||
        cell.grade !== undefined ||
        cell.pieceWeightGrams !== undefined
      )
        throw new AppError(
          'STOCK_AS_OF_CELLS_INVALID',
          '截止库存精确组合只支持货主+仓库+商品，不接受层/批号/等级/件重等扩展维度',
          422,
        );
    }
    await assertSelectionIdentities(db, cells, 'STOCK_AS_OF_CELLS_INVALID');
  }
  const ownerProducts = parseOwnerProducts(query.ownerProducts);
  const productCodes = [...new Set(query.productCodes ?? [])];
  const searchText = query.searchText?.trim() ?? '';
  const searchField = query.searchField ?? 'all';
  const searchExact = query.searchExact === true;
  const owners = await resolveOwners(db, query);
  const warehouseCodes = warehouseSelection(query);
  const productModels = query.productModel ?? [];
  const period = query.date.slice(0, 7);
  const snapshot = await closeSnapshotFor(db, query.date);
  if (basis === 'close' && !snapshot)
    throw new AppError('STOCK_AS_OF_CLOSE_UNAVAILABLE', stockAsOfCopy.closeUnavailable, 422);
  // R1-F03（U-02 自动重算方案）：关账快照只有「仓+货主+商品」合并值，不能当聚合层或实桶层使用。
  // - 全部层：auto/close 命中快照优先；close 无快照 422；
  // - 单层：auto 一律按已入账流水重算并标 layer_scope；recalc 为人工重算；显式 close 422 并给切换入口；
  // - 旧库无分层流水：单层 422，不再返回空集伪装零库存；不新增分层关账快照表/列。
  const singleLayer = layer !== 'all';
  const layered = await stockJournalLayersReady(db);
  if (singleLayer && !layered)
    throw new AppError('STOCK_AS_OF_LAYER_UNSUPPORTED', stockAsOfCopy.layerUnsupported, 422, {
      reason: 'layer_unsupported',
      layer,
      actions: ['layer:all'],
    });
  if (singleLayer && basis === 'close')
    throw new AppError('STOCK_AS_OF_CLOSE_LAYER_UNSUPPORTED', stockAsOfCopy.closeLayerUnsupported, 422, {
      reason: 'close_layer_unsupported',
      layer,
      basis: 'close',
      actions: ['basis:recalc', 'layer:all'],
    });
  const useClose = layer === 'all' && (basis === 'close' || (basis === 'auto' && Boolean(snapshot)));
  const basisReason: StockAsOfBasisReason = useClose
    ? 'snapshot'
    : basis === 'recalc'
      ? 'manual_recalc'
      : singleLayer
        ? 'layer_scope'
        : 'no_snapshot';
  // P19：字段权限（全局 AND 货主）：搜索字段可搜索性、业务编码可搜索/可展示/可导出。
  const permissionOwners = owners ?? (await capabilityConfiguredOwners(db));
  const permissionSet = await loadFieldPermissions(db, permissionOwners);
  const externalCodeSearchable =
    fieldAllowed(permissionSet.combined, 'visible', 'externalCode') &&
    fieldAllowed(permissionSet.combined, 'searchable', 'externalCode');
  if (searchText && searchField !== 'all' && !searchFieldAllowed(permissionSet.combined, searchField))
    throw new AppError(
      'OWNER_FIELD_NOT_SEARCHABLE',
      `「${searchFieldLabel(searchField)}」未开放搜索，请改用其他条件`,
      422,
    );
  const filters: RowFilters = {
    owners,
    warehouseCodes,
    warehouse: query.warehouse?.trim() ?? '',
    product: query.product?.trim() ?? '',
    productCodes,
    ownerProducts,
    cells,
    keyword: query.keyword?.trim() ?? '',
    externalCodeSearchable,
    productModels,
  };
  // 只有全部层才允许读取合并关账快照；任何单层（自动或人工重算）都按分层流水计算。
  const raw = useClose
    ? await closeSnapshotRows(db, snapshot!.id, filters)
    : await journalRows(db, query, filters, layer);
  // P19：综合搜索在 SQL 筛选后的行集上用统一归一化/匹配与字段权限（NFKC/大小写/分组/精确）。
  let searchFiltered = raw;
  // P19 F-05：包装特征在当前库存单元格上，按行补齐后与列表/客户图使用同一搜索匹配规则。
  const packagingTraits = searchText ? await packagingTraitsFor(db, raw) : new Map<string, string | null>();
  if (searchText) {
    const attributes = await loadStockProductAttributes(db, raw.map((row) => row.productCode));
    searchFiltered = raw.filter((row) => {
      const fields =
        searchField === 'all'
          ? searchableFieldKeys(permissionsForOwner(permissionSet, row.ownerCode))
          : [searchField];
      return matchesStockSearch(
        {
          ownerName: row.ownerName,
          warehouseName: row.warehouseName,
          productCode: row.productCode,
          productName: row.productName,
          productModel: row.productModel,
          externalCode: row.externalCode,
          packagingTrait: packagingTraits.get(stockCellKey(row)) ?? null,
          attributes: attributes.get(row.productCode),
        },
        searchText,
        fields,
        searchExact,
      );
    });
  }
  // 派生条件（仅负库存/数量范围）在全筛选行集上判定，保证合计、分页、导出同口径。
  const filtered = searchFiltered.filter(
    (row) =>
      (!query.negativeOnly || row.packages < 0 || row.weightGrams < 0) &&
      (query.packagesMin === undefined || row.packages >= query.packagesMin) &&
      (query.packagesMax === undefined || row.packages <= query.packagesMax) &&
      (query.weightGramsMin === undefined || row.weightGrams >= query.weightGramsMin) &&
      (query.weightGramsMax === undefined || row.weightGrams <= query.weightGramsMax),
  );
  const sorted = sortRows(filtered, query);
  const totals = totalsOf(filtered);
  const warehouseTotals = warehouseTotalsOf(filtered);
  const negativeRows = filtered.filter((row) => row.packages < 0 || row.weightGrams < 0).length;
  const summary = summaryOf(filtered, summaryBy);
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? STOCK_AS_OF_DEFAULT_PAGE_SIZE;
  const pageRows = paginate ? sorted.slice((page - 1) * pageSize, (page - 1) * pageSize + pageSize) : sorted;
  // P19：字段权限按当前结果涉及的货主取交集（与预览/导出同源）；visible 只控明细展示，
  // 导出/预览（paginate=false）保留真实业务编码，由 as-of-export 按 exportable 决定是否输出该列。
  const detailOwners = [...new Set(filtered.map((row) => row.ownerCode))].sort();
  const rowPermissions = detailOwners.length ? await loadFieldPermissions(db, detailOwners) : permissionSet;
  const access = rowPermissions.combined;
  const visibleExternalCode = fieldAllowed(access, 'visible', 'externalCode');
  const exportableExternalCode = fieldAllowed(access, 'exportable', 'externalCode');
  const visibleRows =
    paginate && !visibleExternalCode
      ? pageRows.map((row) => ({ ...row, externalCode: null }))
      : pageRows;
  const basisUsed: 'close_snapshot' | 'recalc' = useClose ? 'close_snapshot' : 'recalc';
  const closeVersion = useClose ? snapshot!.version : null;
  const closeSnapshotAt = useClose ? snapshot!.snapshotAt : null;
  const batchWarning = batchWarningFor(query);
  const range = await rangeText(db, query, {
    owners,
    warehouseCodes,
    productModels,
    productCodes,
    ownerProducts,
    cells,
    layer,
    basis: basisUsed,
    basisReason,
    closeVersion,
    summaryBy,
    allowExternalCode: visibleExternalCode && exportableExternalCode,
    batchWarning,
  });
  const cellsMeta = cells.length
    ? await cellsMetaOf(db, cells, raw, filtered, owners, {
        useClose,
        snapshotId: snapshot?.id ?? null,
        date: query.date,
      })
    : null;
  // P19（规则 11）：versionToken v2——在筛选/汇总/合计之外纳入稳定排序后的全量明细
  // （身份、包重、展示字段、负库存）与影响导出的有效字段配置/列；同合计换明细必变、分页/排序无关。
  const canonicalDetail = [...filtered].sort(compareIdentity).map((row) => ({
    warehouseCode: row.warehouseCode,
    warehouseName: row.warehouseName,
    ownerCode: row.ownerCode,
    ownerName: row.ownerName,
    productCode: row.productCode,
    productName: row.productName,
    productModel: row.productModel,
    externalCode: exportableExternalCode ? row.externalCode : null,
    packages: row.packages,
    weightGrams: row.weightGrams,
    negative: row.negative,
  }));
  const contentKey = {
    version: 2,
    date: query.date,
    basis: basisUsed,
    basisReason,
    closePeriod: period,
    closeVersion,
    closeSnapshotAt,
    recomputeAvailable: Boolean(snapshot),
    filters: {
      owners,
      warehouseCodes,
      warehouse: filters.warehouse,
      product: filters.product,
      productCodes,
      ownerProducts: ownerProducts.map((pair) => [pair.ownerCode, pair.productCode]),
      cells: cells.map((cell) => [cell.ownerCode, cell.warehouseCode, cell.productCode]),
      keyword: filters.keyword,
      searchText,
      searchField,
      searchExact,
      productModels,
      layer,
      packagesMin: query.packagesMin ?? null,
      packagesMax: query.packagesMax ?? null,
      weightGramsMin: query.weightGramsMin ?? null,
      weightGramsMax: query.weightGramsMax ?? null,
      negativeOnly: query.negativeOnly === true,
      summaryBy,
    },
    detail: canonicalDetail,
    totals,
    total: filtered.length,
    negativeRows,
    warehouseTotals,
    summary,
    exportFields: permissionFingerprint(access),
  };
  const token = hash(JSON.stringify(contentKey));
  const clock = await db.get('SELECT UTC_TIMESTAMP(3) AS asOf');
  return {
    date: query.date,
    cutoff: `${query.date}${STOCK_AS_OF_DATE_CUTOFF}`,
    asOf: isoDate(clock?.asOf),
    basis: basisUsed,
    basisReason,
    closePeriod: period,
    closeVersion,
    closeSnapshotAt,
    recomputeAvailable: Boolean(snapshot),
    isCloseOriginal: basisUsed === 'close_snapshot',
    range,
    from: query.from ?? null,
    batchWarning,
    cellsMeta,
    layer,
    summaryBy,
    tab,
    summary,
    versionToken: token,
    watermark: token,
    rows: visibleRows,
    total: filtered.length,
    page,
    pageSize,
    totals,
    negativeRows,
    warehouseTotals,
    pending: {
      inbound: await readPendingInbound(db, query, owners, {
        externalCodeSearchable,
        searchText,
        searchField,
        searchExact,
      }),
      outbound: await readPendingOutbound(db, query, owners, {
        externalCodeSearchable,
        searchText,
        searchField,
        searchExact,
      }),
    },
  };
}

interface RowFilters {
  owners: string[] | null;
  warehouseCodes: string[];
  warehouse: string;
  product: string;
  productCodes: string[];
  ownerProducts: StockOwnerProductKey[];
  cells: StockCellKey[];
  keyword: string;
  externalCodeSearchable: boolean;
  productModels: string[];
}

async function resolveOwners(db: Database, query: StockAsOfQueryInput): Promise<string[] | null> {
  const codes = [...new Set([...(query.owner ?? []), ...(query.ownerCodes ?? [])])];
  return codes.length ? resolveOwnerScope(db, codes) : null;
}

function warehouseSelection(query: StockAsOfQueryInput): string[] {
  return [...new Set([...(query.warehouseCodes ?? [])])];
}

const modelExpression = "COALESCE(NULLIF(p.model,''),p.source_model)";

/** 已入账流水聚合（按业务日期）。 */
async function journalRows(
  db: Database,
  query: StockAsOfQueryInput,
  filters: RowFilters,
  layer: 'all' | 'aggregate' | 'bucket',
): Promise<RawRow[]> {
  const layered = await stockJournalLayersReady(db);
  // 旧库没有层列：只可能是聚合口径；请求桶层时明确返回空集，不伪造。
  if (layer === 'bucket' && !layered) return [];
  const sums = journalLayerSums(layered);
  const parts: Predicate = { sql: '', values: [] };
  applyRowFilters(parts, filters);
  if (layered && layer !== 'all') {
    parts.sql += ' AND j.inventory_layer=?';
    parts.values.push(layer);
  }
  const rows = await db.all(
    `SELECT j.warehouse_code AS warehouseCode,COALESCE(w.name,j.warehouse_code) AS warehouseName,
      j.owner_code AS ownerCode,COALESCE(o.name,'${stockAsOfCopy.missingOwner}') AS ownerName,
      j.product_code AS productCode,p.name AS productName,
      ${modelExpression} AS productModel,p.external_code AS externalCode,
      ${sums.packages} AS packages,${sums.tonnes} AS tonnes
    FROM stock_journal j
    JOIN master_products p ON p.code=j.product_code AND p.inventory_eligible=1
    LEFT JOIN master_warehouses w ON w.code=j.warehouse_code
    LEFT JOIN master_owners o ON o.code=j.owner_code
    WHERE j.source_del_flag=0 AND j.effective_date<=?${parts.sql}
    GROUP BY j.warehouse_code,j.owner_code,j.product_code,w.name,o.name,p.name,p.model,p.source_model,p.external_code
    HAVING packages<>0 OR tonnes<>0`,
    [query.date, ...parts.values],
  );
  return rows.map((row) => ({
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(row.warehouseName),
    ownerCode: String(row.ownerCode),
    ownerName: String(row.ownerName),
    productCode: String(row.productCode),
    productName: String(row.productName),
    productModel: row.productModel == null ? null : String(row.productModel),
    externalCode: row.externalCode == null ? null : String(row.externalCode),
    packages: Number(row.packages),
    weightGrams: decimalSumToGrams(row.tonnes),
    negative: Number(row.packages) < 0 || decimalSumToGrams(row.tonnes) < 0,
  }));
}

/**
 * 关账快照行（P17 C8）：按 warehouse+owner+product 粒度读取最新版本，
 * 只含可入账商品、负数保留、零余额行不落行；历史停用货主仍显示名称。
 */
async function closeSnapshotRows(db: Database, snapshotId: string, filters: RowFilters): Promise<RawRow[]> {
  const parts: Predicate = { sql: '', values: [] };
  applyRowFilters(parts, filters, { warehouseColumn: 'l.warehouse_code', ownerColumn: 'l.owner_code', productColumn: 'l.product_code' });
  const rows = await db.all(
    `SELECT l.warehouse_code AS warehouseCode,COALESCE(w.name,l.warehouse_code) AS warehouseName,
      l.owner_code AS ownerCode,COALESCE(o.name,'${stockAsOfCopy.missingOwner}') AS ownerName,
      l.product_code AS productCode,COALESCE(p.name,'${stockAsOfCopy.missingProduct}') AS productName,
      ${modelExpression} AS productModel,p.external_code AS externalCode,
      l.packages AS packages,l.weight_tonnes AS tonnes
    FROM accounting_period_snapshot_lines l
    LEFT JOIN master_products p ON p.code=l.product_code
    LEFT JOIN master_warehouses w ON w.code=l.warehouse_code
    LEFT JOIN master_owners o ON o.code=l.owner_code
    WHERE l.snapshot_id=? AND (l.packages<>0 OR l.weight_tonnes<>0)${parts.sql}`,
    [snapshotId, ...parts.values],
  );
  return rows.map((row) => ({
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(row.warehouseName),
    ownerCode: String(row.ownerCode),
    ownerName: String(row.ownerName),
    productCode: String(row.productCode),
    productName: String(row.productName),
    productModel: row.productModel == null ? null : String(row.productModel),
    externalCode: row.externalCode == null ? null : String(row.externalCode),
    packages: Number(row.packages),
    weightGrams: decimalSumToGrams(row.tonnes),
    negative: Number(row.packages) < 0 || decimalSumToGrams(row.tonnes) < 0,
  }));
}

/** 行级组合筛选（流水/快照共用；列名可覆写）。 */
function applyRowFilters(
  parts: Predicate,
  filters: RowFilters,
  columns: { warehouseColumn: string; ownerColumn: string; productColumn: string } = {
    warehouseColumn: 'j.warehouse_code',
    ownerColumn: 'j.owner_code',
    productColumn: 'j.product_code',
  },
): void {
  if (filters.owners?.length) {
    parts.sql += ` AND ${columns.ownerColumn} IN (${filters.owners.map(() => '?').join(',')})`;
    parts.values.push(...filters.owners);
  }
  if (filters.warehouseCodes.length) {
    parts.sql += ` AND ${columns.warehouseColumn} IN (${filters.warehouseCodes.map(() => '?').join(',')})`;
    parts.values.push(...filters.warehouseCodes);
  }
  if (filters.warehouse) textFilter(parts, [columns.warehouseColumn, 'w.name'], filters.warehouse);
  if (filters.product) textFilter(parts, [columns.productColumn, 'p.name'], filters.product);
  if (filters.productCodes.length) {
    parts.sql += ` AND ${columns.productColumn} IN (${filters.productCodes.map(() => '?').join(',')})`;
    parts.values.push(...filters.productCodes);
  }
  if (filters.ownerProducts.length) {
    // P19（T26）：货主+商品成对匹配；不得拆成 owners × productCodes 的笛卡尔条件。
    parts.sql += ` AND (${columns.ownerColumn},${columns.productColumn}) IN (${filters.ownerProducts
      .map(() => '(?,?)')
      .join(',')})`;
    for (const pair of filters.ownerProducts) parts.values.push(pair.ownerCode, pair.productCode);
  }
  if (filters.cells.length) {
    parts.sql += ` AND (${filters.cells
      .map(() => `(${columns.ownerColumn}=? AND ${columns.warehouseColumn}=? AND ${columns.productColumn}=?)`)
      .join(' OR ')})`;
    for (const cell of filters.cells)
      parts.values.push(cell.ownerCode, cell.warehouseCode, cell.productCode);
  }
  if (filters.productModels.length) {
    parts.sql += ` AND ${modelExpression} IN (${filters.productModels.map(() => '?').join(',')})`;
    parts.values.push(...filters.productModels);
  }
  if (filters.keyword) {
    const pattern = contains(filters.keyword);
    // P19：业务编码 searchable 关闭时不再命中外部编码；名称/型号始终可搜。
    if (filters.externalCodeSearchable) {
      parts.sql += ` AND (p.name LIKE ? ESCAPE '!' OR ${modelExpression} LIKE ? ESCAPE '!' OR p.external_code LIKE ? ESCAPE '!')`;
      parts.values.push(pattern, pattern, pattern);
    } else {
      parts.sql += ` AND (p.name LIKE ? ESCAPE '!' OR ${modelExpression} LIKE ? ESCAPE '!')`;
      parts.values.push(pattern, pattern);
    }
  }
}

function sortRows(rows: RawRow[], query: StockAsOfQueryInput): RawRow[] {
  const sortBy = query.sortBy ?? 'warehouseCode';
  const factor = (query.direction ?? 'asc') === 'asc' ? 1 : -1;
  return [...rows].sort((left, right) => {
    let result: number;
    if (sortBy === 'packages') result = left.packages - right.packages;
    else if (sortBy === 'weightGrams') result = left.weightGrams - right.weightGrams;
    else if (sortBy === 'productCode') result = left.productCode.localeCompare(right.productCode);
    else result = left.warehouseCode.localeCompare(right.warehouseCode);
    return (
      result * factor ||
      left.warehouseCode.localeCompare(right.warehouseCode) ||
      left.ownerCode.localeCompare(right.ownerCode) ||
      left.productCode.localeCompare(right.productCode)
    );
  });
}

function sumRows(rows: RawRow[]) {
  return rows.reduce(
    (sum, row) => ({
      packages: sum.packages + row.packages,
      weightGrams: sum.weightGrams + row.weightGrams,
      products: sum.products.add(row.productCode),
    }),
    { packages: 0, weightGrams: 0, products: new Set<string>() },
  );
}

function totalsOf(rows: RawRow[]) {
  const sum = sumRows(rows);
  return { packages: sum.packages, weightGrams: sum.weightGrams, productCount: sum.products.size };
}

function warehouseTotalsOf(rows: RawRow[]): StockAsOfWarehouseTotal[] {
  const map = new Map<string, StockAsOfWarehouseTotal & { products: Set<string> }>();
  for (const row of rows) {
    const current = map.get(row.warehouseCode) ?? {
      warehouseCode: row.warehouseCode,
      warehouseName: row.warehouseName,
      packages: 0,
      weightGrams: 0,
      productCount: 0,
      negativeRows: 0,
      products: new Set<string>(),
    };
    current.packages += row.packages;
    current.weightGrams += row.weightGrams;
    current.products.add(row.productCode);
    if (row.packages < 0 || row.weightGrams < 0) current.negativeRows += 1;
    map.set(row.warehouseCode, current);
  }
  return [...map.values()]
    .sort((left, right) => left.warehouseCode.localeCompare(right.warehouseCode))
    .map(({ products, ...rest }) => ({ ...rest, productCount: products.size }));
}

/**
 * P17（T3b）：汇总分组行补服务端权威去重计数。
 * `warehouseCount` = 组内 distinct 仓库数（owner 分组直接用于「按货主汇总」的仓库数），
 * `ownerCount` = 组内 distinct 货主数（warehouse/product 分组用于「涉及货主数」）。
 * 两个计数都在**全筛选集**上统计，不受当前页码/页大小影响；前端不得再按当前行集重算或兜底「—」。
 * F-02：同时返回稳定 `ownerCode`/`warehouseCode`/`productCode` 供 rowKey 与单家动作使用；
 * 分组本身按 code 建键，因此同名货主/仓库/商品也不会被合并。
 */
function summaryOf(rows: RawRow[], summaryBy: 'owner' | 'warehouse' | 'product' | 'none'): StockAsOfSummaryRow[] {
  if (summaryBy === 'none') return [];
  const keyOf = (row: RawRow) =>
    summaryBy === 'owner'
      ? [row.ownerCode, row.ownerName]
      : summaryBy === 'warehouse'
        ? [row.warehouseCode, row.warehouseName]
        : [row.productCode, row.productName];
  const map = new Map<
    string,
    Omit<StockAsOfSummaryRow, 'productCount' | 'warehouseCount' | 'ownerCount'> & {
      products: Set<string>;
      warehouses: Set<string>;
      owners: Set<string>;
    }
  >();
  for (const row of rows) {
    const [key, name] = keyOf(row);
    const current = map.get(key!) ?? {
      group: summaryBy,
      name: name!,
      ownerCode: summaryBy === 'owner' ? key! : null,
      warehouseCode: summaryBy === 'warehouse' ? key! : null,
      productCode: summaryBy === 'product' ? key! : null,
      packages: 0,
      weightGrams: 0,
      rowCount: 0,
      negativeRows: 0,
      products: new Set<string>(),
      warehouses: new Set<string>(),
      owners: new Set<string>(),
    };
    current.packages += row.packages;
    current.weightGrams += row.weightGrams;
    current.rowCount += 1;
    current.products.add(row.productCode);
    current.warehouses.add(row.warehouseCode);
    current.owners.add(row.ownerCode);
    if (row.packages < 0 || row.weightGrams < 0) current.negativeRows += 1;
    map.set(key!, current);
  }
  return [...map.values()]
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'))
    .map(({ products, warehouses, owners, ...rest }) => ({
      ...rest,
      productCount: products.size,
      warehouseCount: warehouses.size,
      ownerCount: owners.size,
    }));
}

/** P19：来源为批次/等级/实桶/单层时提示「按整款全部层」；自查询/已选进入不提示。 */
function batchWarningFor(query: StockAsOfQueryInput): string | null {
  const from = query.from;
  return from && ['batch', 'grade', 'bucket', 'layer'].includes(from)
    ? stockAsOfCopy.batchWholeProduct
    : null;
}

/** 稳定身份排序（与分页/界面排序无关），用于版本令牌内容键。 */
function compareIdentity(left: RawRow, right: RawRow): number {
  const pairs: [string, string][] = [
    [left.warehouseCode, right.warehouseCode],
    [left.ownerCode, right.ownerCode],
    [left.productCode, right.productCode],
  ];
  for (const [a, b] of pairs) {
    if (a < b) return -1;
    if (a > b) return 1;
  }
  return 0;
}

/** 影响导出的有效字段配置/列（键排序稳定），纳入版本令牌。 */
function permissionFingerprint(permissions: FieldPermissions) {
  const pick = (map: Record<string, boolean>) =>
    Object.fromEntries(Object.keys(map).sort().map((key) => [key, map[key] !== false]));
  return { visible: pick(permissions.visible), exportable: pick(permissions.exportable) };
}

/**
 * P20-19（N08，P20-24 澄清）：精确组合 cells 分类（未知/不可库存主数据与扩展维度已在入口 422）。
 * - `absentCells`：合法库存主数据身份但当前库存数据集不存在（无聚合行/非影子实桶行）；
 * - `outOfScopeCells`：库存身份存在、有基础行/余额但被当前筛选/读权限/层/日期范围/关账口径排除；
 * - `noBalanceCells`：库存身份存在但截止日无余额；
 * - `matched` 为最终结果命中的组合数。
 */
async function cellsMetaOf(
  db: Database,
  cells: StockCellKey[],
  rawRows: RawRow[],
  rows: RawRow[],
  owners: string[] | null,
  context: { useClose: boolean; snapshotId: string | null; date: string },
) {
  const matchedKeys = new Set(rows.map((row) => stockCellKey(row)));
  const rawKeys = new Set(rawRows.map((row) => stockCellKey(row)));
  const unmatched = cells.filter((cell) => !matchedKeys.has(stockCellKey(cell)));
  if (!unmatched.length)
    return {
      requested: cells.length,
      matched: cells.length,
      absentCells: [] as StockCellKey[],
      noBalanceCells: [] as StockCellKey[],
      outOfScopeCells: [] as StockCellKey[],
    };
  const scope = owners ? new Set(owners) : null;
  const absentCells: StockCellKey[] = [];
  const noBalanceCells: StockCellKey[] = [];
  const outOfScopeCells: StockCellKey[] = [];
  const pendingBalance: StockCellKey[] = [];
  for (const cell of unmatched) {
    // P20-24（N08）：主数据已在入口校验；这里 absent 仅指合法库存主数据身份但当前库存数据集
    // 不存在该身份（无聚合行、无非影子实桶行）。
    if (!(await cellDatasetExists(db, cell))) {
      absentCells.push(cell);
      continue;
    }
    if (scope && !scope.has(cell.ownerCode)) {
      outOfScopeCells.push(cell);
      continue;
    }
    // 当前筛选（搜索/仅负库存/数量范围/仓库/商品/层等）排除但有命中基础行。
    if (rawKeys.has(stockCellKey(cell))) {
      outOfScopeCells.push(cell);
      continue;
    }
    pendingBalance.push(cell);
  }
  const balanced = await balanceKeysAtDate(db, pendingBalance, context);
  for (const cell of pendingBalance)
    (balanced.has(stockCellKey(cell)) ? outOfScopeCells : noBalanceCells).push(cell);
  return {
    requested: cells.length,
    matched: cells.length - unmatched.length,
    absentCells,
    noBalanceCells,
    outOfScopeCells,
  };
}

/** 指定日期/口径下真正有余额的格（忽略当前查询筛选，仅用于区分排除与无余额）。 */
async function balanceKeysAtDate(
  db: Database,
  cells: StockCellKey[],
  context: { useClose: boolean; snapshotId: string | null; date: string },
): Promise<Set<string>> {
  const result = new Set<string>();
  if (!cells.length) return result;
  if (context.useClose && context.snapshotId) {
    const rows = await db.all(
      `SELECT warehouse_code,owner_code,product_code FROM accounting_period_snapshot_lines
       WHERE snapshot_id=? AND (warehouse_code,owner_code,product_code) IN (${cells
         .map(() => '(?,?,?)')
         .join(',')})`,
      [
        context.snapshotId,
        ...cells.flatMap((cell) => [cell.warehouseCode, cell.ownerCode, cell.productCode]),
      ],
    );
    for (const row of rows)
      result.add(
        stockCellKey({
          ownerCode: String(row.owner_code),
          warehouseCode: String(row.warehouse_code),
          productCode: String(row.product_code),
        }),
      );
    return result;
  }
  const balanced = await cellBalances(
    db,
    {
      warehouseCodes: [...new Set(cells.map((cell) => cell.warehouseCode))],
      ownerCodes: [...new Set(cells.map((cell) => cell.ownerCode))],
      productCodes: [...new Set(cells.map((cell) => cell.productCode))],
      eligibleOnly: true,
    },
    { businessDate: context.date },
  );
  for (const cell of balanced)
    result.add(
      stockCellKey({
        ownerCode: cell.ownerCode,
        warehouseCode: cell.warehouseCode,
        productCode: cell.productCode,
      }),
    );
  return result;
}

/** 有效范围中文摘要：不含内部编码/UUID，供页面、预览与文件头共用。 */
async function rangeText(
  db: Database,
  query: StockAsOfQueryInput,
  context: {
    owners: string[] | null;
    warehouseCodes: string[];
    productModels: string[];
    productCodes: string[];
    ownerProducts: StockOwnerProductKey[];
    cells: StockCellKey[];
    layer: 'all' | 'aggregate' | 'bucket';
    basis: 'close_snapshot' | 'recalc';
    basisReason: StockAsOfBasisReason;
    closeVersion: number | null;
    summaryBy: 'owner' | 'warehouse' | 'product' | 'none';
    allowExternalCode: boolean;
    batchWarning: string | null;
  },
): Promise<string> {
  const ownerText = await ownerNames(db, context.owners);
  const warehouseText = await warehouseNames(db, context.warehouseCodes, query.warehouse);
  const basisText =
    context.basis === 'close_snapshot'
      ? `${stockAsOfCopy.basisClose} v${context.closeVersion}`
      : context.basisReason === 'layer_scope'
        ? `${stockAsOfCopy.basisRecalc}（${stockAsOfCopy.layerScopeRecalc}；关账记录仅保存合并库存）`
        : stockAsOfCopy.basisRecalc;
  const parts = [
    `截止 ${query.date}`,
    `统计方式：${basisText}`,
    `货主：${ownerText}`,
    `仓库：${warehouseText}`,
    `型号：${context.productModels.length ? context.productModels.join('、') : stockAsOfCopy.allModels}`,
  ];
  if (context.productCodes.length)
    parts.push(`商品：${await productSelectionText(db, context.productCodes, context.allowExternalCode)}`);
  else if (query.product)
    parts.push(`商品：${(await productText(db, query.product, context.allowExternalCode)) ?? query.product}`);
  if (context.cells.length)
    parts.push(`已选组合：${await cellsText(db, context.cells, context.allowExternalCode)}`);
  if (context.ownerProducts.length)
    parts.push(`货主+商品：${await ownerProductsText(db, context.ownerProducts, context.allowExternalCode)}`);
  if (query.keyword) parts.push(`关键词：${query.keyword}`);
  if (query.searchText?.trim()) parts.push(`综合搜索：${query.searchText.trim()}`);
  parts.push(
    `库存计量方式：${{ all: inventoryLayerCopy.total, aggregate: inventoryLayerCopy.aggregate, bucket: inventoryLayerCopy.bucket }[context.layer]}`,
    `汇总：${{ owner: '按货主', warehouse: '按仓库', product: '按商品', none: '不汇总' }[context.summaryBy]}`,
  );
  const ranges: string[] = [];
  if (query.packagesMin !== undefined) ranges.push(`包数≥${query.packagesMin}`);
  if (query.packagesMax !== undefined) ranges.push(`包数≤${query.packagesMax}`);
  if (query.weightGramsMin !== undefined) ranges.push(`重量≥${(query.weightGramsMin / 1_000_000).toFixed(4)}吨`);
  if (query.weightGramsMax !== undefined) ranges.push(`重量≤${(query.weightGramsMax / 1_000_000).toFixed(4)}吨`);
  if (query.negativeOnly) ranges.push('仅负库存');
  if (ranges.length) parts.push(ranges.join('，'));
  if (context.batchWarning) parts.push(context.batchWarning);
  return parts.join('；').slice(0, 500);
}

/** 商品业务身份文本（品名/型号/业务编码；不写内部 code）。 */
function productIdentityText(
  name: string,
  model: string | null,
  externalCode: string | null,
  allowExternalCode: boolean,
): string {
  const codeText = allowExternalCode ? `，业务编码 ${externalCode ?? stockAsOfCopy.unrecordedCode}` : '';
  return `${name}（${model ?? stockAsOfCopy.unrecordedCode}${codeText}）`;
}

async function productSelectionText(
  db: Database,
  codes: string[],
  allowExternalCode: boolean,
): Promise<string> {
  const rows = await db.all(
    `SELECT code,name,COALESCE(NULLIF(model,''),source_model) AS model,external_code AS externalCode
     FROM master_products WHERE code IN (${codes.map(() => '?').join(',')})`,
    codes,
  );
  const byCode = new Map(rows.map((row) => [String(row.code), row]));
  return codes
    .map((code) => {
      const row = byCode.get(code);
      if (!row) return stockAsOfCopy.missingProduct;
      return productIdentityText(
        String(row.name),
        row.model == null ? null : String(row.model),
        row.externalCode == null ? null : String(row.externalCode),
        allowExternalCode,
      );
    })
    .join('、');
}

/** 旧 `product` 模糊词：若能唯一定位到内部定位值，改为业务身份文本，不回显内部 code。 */
async function productText(
  db: Database,
  value: string,
  allowExternalCode: boolean,
): Promise<string | null> {
  const rows = await db.all(
    `SELECT code,name,COALESCE(NULLIF(model,''),source_model) AS model,external_code AS externalCode
     FROM master_products WHERE code=? LIMIT 2`,
    [value],
  );
  if (rows.length !== 1) return null;
  const row = rows[0]!;
  return productIdentityText(
    String(row.name),
    row.model == null ? null : String(row.model),
    row.externalCode == null ? null : String(row.externalCode),
    allowExternalCode,
  );
}

/** 精确组合范围文本：货主 / 仓库 / 商品（业务名称/型号/允许的业务编码），不回显内部 code。 */
async function cellsText(
  db: Database,
  cells: StockCellKey[],
  allowExternalCode: boolean,
): Promise<string> {
  const ownerCodes = [...new Set(cells.map((cell) => cell.ownerCode))];
  const warehouseCodes = [...new Set(cells.map((cell) => cell.warehouseCode))];
  const productCodes = [...new Set(cells.map((cell) => cell.productCode))];
  const ownerRows = await db.all(
    `SELECT code,name FROM master_owners WHERE code IN (${ownerCodes.map(() => '?').join(',')})`,
    ownerCodes,
  );
  const warehouseRows = await db.all(
    `SELECT code,name FROM master_warehouses WHERE code IN (${warehouseCodes.map(() => '?').join(',')})`,
    warehouseCodes,
  );
  const productRows = await db.all(
    `SELECT code,name,COALESCE(NULLIF(model,''),source_model) AS model,external_code AS externalCode
     FROM master_products WHERE code IN (${productCodes.map(() => '?').join(',')})`,
    productCodes,
  );
  const ownerNameMap = new Map(ownerRows.map((row) => [String(row.code), String(row.name)]));
  const warehouseNameMap = new Map(warehouseRows.map((row) => [String(row.code), String(row.name)]));
  const products = new Map(productRows.map((row) => [String(row.code), row]));
  return cells
    .map((cell) => {
      const product = products.get(cell.productCode);
      const productLabel = product
        ? productIdentityText(
            String(product.name),
            product.model == null ? null : String(product.model),
            product.externalCode == null ? null : String(product.externalCode),
            allowExternalCode,
          )
        : stockAsOfCopy.missingProduct;
      return `${ownerNameMap.get(cell.ownerCode) ?? stockAsOfCopy.missingOwner} / ${
        warehouseNameMap.get(cell.warehouseCode) ?? stockAsOfCopy.missingOwner
      } / ${productLabel}`;
    })
    .join('；');
}

/** 精确「货主+商品」范围文本：货主名称 + 商品业务身份（品名/型号/允许的业务编码），不回显内部 code。 */
async function ownerProductsText(
  db: Database,
  pairs: StockOwnerProductKey[],
  allowExternalCode: boolean,
): Promise<string> {
  const ownerCodes = [...new Set(pairs.map((pair) => pair.ownerCode))];
  const productCodes = [...new Set(pairs.map((pair) => pair.productCode))];
  const ownerRows = await db.all(
    `SELECT code,name FROM master_owners WHERE code IN (${ownerCodes.map(() => '?').join(',')})`,
    ownerCodes,
  );
  const productRows = await db.all(
    `SELECT code,name,COALESCE(NULLIF(model,''),source_model) AS model,external_code AS externalCode
     FROM master_products WHERE code IN (${productCodes.map(() => '?').join(',')})`,
    productCodes,
  );
  const ownerNameMap = new Map(ownerRows.map((row) => [String(row.code), String(row.name)]));
  const products = new Map(productRows.map((row) => [String(row.code), row]));
  return pairs
    .map((pair) => {
      const product = products.get(pair.productCode);
      const productLabel = product
        ? productIdentityText(
            String(product.name),
            product.model == null ? null : String(product.model),
            product.externalCode == null ? null : String(product.externalCode),
            allowExternalCode,
          )
        : stockAsOfCopy.missingProduct;
      return `${ownerNameMap.get(pair.ownerCode) ?? stockAsOfCopy.missingOwner}：${productLabel}`;
    })
    .join('；');
}

async function ownerNames(db: Database, owners: string[] | null): Promise<string> {
  if (!owners?.length) return stockAsOfCopy.allOwners;
  const rows = await db.all(
    `SELECT code,name FROM master_owners WHERE code IN (${owners.map(() => '?').join(',')})`,
    owners,
  );
  const names = new Map(rows.map((row) => [String(row.code), String(row.name)]));
  return owners.map((code) => names.get(code) ?? stockAsOfCopy.missingOwner).join('、');
}

async function warehouseNames(db: Database, codes: string[], text?: string): Promise<string> {
  if (!codes.length) return text?.trim() ? `名称/编码含「${text.trim()}」` : stockAsOfCopy.allWarehouses;
  const rows = await db.all(
    `SELECT code,name FROM master_warehouses WHERE code IN (${codes.map(() => '?').join(',')})`,
    codes,
  );
  const names = new Map(rows.map((row) => [String(row.code), String(row.name)]));
  // 找不到主数据时给「历史未记录」，不在界面/文件里回显仓库编码。
  const list = codes.map((code) => names.get(code) ?? stockAsOfCopy.missingOwner);
  return text?.trim() ? `${list.join('、')}（名称/编码含「${text.trim()}」）` : list.join('、');
}

/** 上海关账期末快照（只读最新版本，不回退旧版）。 */
async function closeSnapshotFor(db: Database, date: string): Promise<CloseSnapshot | null> {
  if (monthEnd(date.slice(0, 7)) !== date) return null;
  if (!(await db.get("SHOW TABLES LIKE 'accounting_period_snapshots'"))) return null;
  const row = await db.get(
    `SELECT s.id,s.snapshot_version,s.snapshot_at
     FROM accounting_period_snapshots s JOIN accounting_periods p ON p.period=s.period
     WHERE s.period=? AND p.status='closed'
     ORDER BY s.snapshot_version DESC LIMIT 1`,
    [date.slice(0, 7)],
  );
  if (!row) return null;
  return {
    id: String(row.id),
    version: Number(row.snapshot_version),
    snapshotAt: isoDate(row.snapshot_at),
  };
}

/** period（YYYY-MM）的上海自然月末。 */
export function monthEnd(period: string): string {
  const [yearText, monthText] = period.split('-');
  const year = Number(yearText ?? 0);
  const month = Number(monthText ?? 1);
  const end = new Date(Date.UTC(year, month, 0));
  return `${end.getUTCFullYear()}-${String(end.getUTCMonth() + 1).padStart(2, '0')}-${String(
    end.getUTCDate(),
  ).padStart(2, '0')}`;
}

const pendingInboundFrom = (effectiveDate: string) => `FROM inbound_receipts r
  JOIN inbound_lines l ON l.receipt_id=r.id AND l.source_del_flag=0
  LEFT JOIN master_warehouses w ON w.code=r.warehouse_code
  LEFT JOIN master_owners o ON o.code=r.owner_code
  WHERE r.source_del_flag=0 AND r.posting_state='pending' AND r.status='pending'
  AND ${effectiveDate}<=?`;
const pendingOutboundFrom = (effectiveDate: string) => `FROM outbound_orders o
  LEFT JOIN master_warehouses w ON w.code=o.warehouse_code
  LEFT JOIN master_owners ow ON ow.code=o.owner_code
  WHERE o.source_del_flag=0 AND o.status IN ('open','partially_shipped')
  AND ${effectiveDate}<=?`;

/** 与截止库存待确认 Tab 同口径：有效业务日期 ≤ 截止日、未确认入库单数。 */
export async function countPendingInbound(db: Database, date: string): Promise<number> {
  const total = await db.get(
    `SELECT COUNT(DISTINCT r.id) AS total ${pendingInboundFrom(effectiveBusinessDateSql('inbound', 'r'))}`,
    [date],
  );
  return Number(total?.total ?? 0);
}

/** 与截止库存待确认 Tab 同口径：有效业务日期 ≤ 截止日、未发完出库单数。 */
export async function countPendingOutbound(db: Database, date: string): Promise<number> {
  const total = await db.get(
    `SELECT COUNT(*) AS total ${pendingOutboundFrom(effectiveBusinessDateSql('outbound', 'o'))}`,
    [date],
  );
  return Number(total?.total ?? 0);
}

interface PendingSearchContext {
  externalCodeSearchable: boolean;
  searchText: string;
  searchField: string;
  searchExact: boolean;
}

async function readPendingInbound(
  db: Database,
  query: StockAsOfQueryInput,
  owners: string[] | null,
  search: PendingSearchContext,
) {
  const filter = new Conditions(query, owners, search)
    .warehouse('r.warehouse_code', 'w.name')
    .owner('r.owner_code')
    .productExists('inbound_lines', 'x.receipt_id=r.id')
    .ownerProducts('r.owner_code', 'inbound_lines', 'x.receipt_id=r.id')
    .cells('r.owner_code', 'r.warehouse_code', 'inbound_lines', 'x.receipt_id=r.id');
  const effectiveDate = effectiveBusinessDateSql('inbound', 'r');
  const from = pendingInboundFrom(effectiveDate);
  const values = [query.date, ...filter.values];
  const total = await db.get(`SELECT COUNT(DISTINCT r.id) AS total ${from}${filter.sql}`, values);
  const rows = await db.all(
    `SELECT r.receipt_no AS documentNo,r.business_date AS businessDate,${effectiveDate} AS effectiveBusinessDate,
    COALESCE(w.name,r.warehouse_code) AS warehouseName,
    COALESCE(o.name,'${stockAsOfCopy.missingOwner}') AS ownerName,
    SUM(l.packages) AS packages,SUM(l.weight_tonnes) AS tonnes
    ${from}${filter.sql} GROUP BY r.id,r.receipt_no,r.business_date,r.warehouse_code,r.owner_code,w.name,o.name
    ORDER BY effectiveBusinessDate,r.receipt_no LIMIT ?`,
    [...values, STOCK_AS_OF_PENDING_LIMIT],
  );
  return pendingPage(
    rows.map((row) => ({
      documentNo: String(row.documentNo),
      businessDate: String(row.businessDate),
      effectiveBusinessDate: String(row.effectiveBusinessDate),
      warehouseName: String(row.warehouseName),
      ownerName: String(row.ownerName),
      packages: Number(row.packages),
      weightGrams: decimalSumToGrams(row.tonnes),
    })),
    Number(total?.total ?? 0),
  );
}

async function readPendingOutbound(
  db: Database,
  query: StockAsOfQueryInput,
  owners: string[] | null,
  search: PendingSearchContext,
) {
  const filter = new Conditions(query, owners, search)
    .warehouse('o.warehouse_code', 'w.name')
    .owner('o.owner_code')
    .productExists('outbound_lines', 'x.order_id=o.id')
    .ownerProducts('o.owner_code', 'outbound_lines', 'x.order_id=o.id')
    .cells('o.owner_code', 'o.warehouse_code', 'outbound_lines', 'x.order_id=o.id');
  const effectiveDate = effectiveBusinessDateSql('outbound', 'o');
  const from = pendingOutboundFrom(effectiveDate);
  const values = [query.date, ...filter.values];
  const total = await db.get(`SELECT COUNT(*) AS total ${from}${filter.sql}`, values);
  const rows = await db.all(
    `SELECT o.id,o.order_no AS documentNo,o.business_date AS businessDate,
    ${effectiveDate} AS effectiveBusinessDate,o.status,
    COALESCE(w.name,o.warehouse_code) AS warehouseName,
    COALESCE(ow.name,'${stockAsOfCopy.missingOwner}') AS ownerName
    ${from}${filter.sql} ORDER BY effectiveBusinessDate,o.order_no LIMIT ?`,
    [...values, STOCK_AS_OF_PENDING_LIMIT],
  );
  const remaining = rows.length
    ? await outboundActuals(
        db,
        rows.map((row) => String(row.id)),
      )
    : new Map();
  return pendingPage(
    rows.map((row) => {
      const pending = remaining.get(String(row.id));
      return {
        documentNo: String(row.documentNo),
        businessDate: String(row.businessDate),
        effectiveBusinessDate: String(row.effectiveBusinessDate),
        status: String(row.status),
        warehouseName: String(row.warehouseName),
        ownerName: String(row.ownerName),
        packages: pending?.remainingPackages ?? 0,
        weightGrams: pending?.remainingWeightGrams ?? 0,
      };
    }),
    Number(total?.total ?? 0),
  );
}

/**
 * 待确认清单筛选：沿用旧口径（单号头 + 商品明细 EXISTS），并接受 P17 新增的
 * 货主/仓库多选、型号与关键词；层与数量范围是库存行口径，不作用于待确认清单。
 */
class Conditions {
  sql = '';
  readonly values: string[] = [];
  constructor(
    private readonly query: StockAsOfQueryInput,
    private readonly owners: string[] | null,
    private readonly search: PendingSearchContext,
  ) {}
  warehouse(codeColumn: string, nameColumn: string): this {
    const codes = warehouseSelection(this.query);
    if (codes.length) {
      this.sql += ` AND ${codeColumn} IN (${codes.map(() => '?').join(',')})`;
      this.values.push(...codes);
    }
    return this.text([codeColumn, nameColumn], this.query.warehouse);
  }
  owner(column: string): this {
    if (!this.owners?.length) return this;
    this.sql += ` AND ${column} IN (${this.owners.map(() => '?').join(',')})`;
    this.values.push(...this.owners);
    return this;
  }
  /** 待确认单据按单头汇总，商品/型号/关键词筛选用明细 EXISTS（单据其余行仍计入合计）。 */
  productExists(table: 'inbound_lines' | 'outbound_lines', relation: string): this {
    const product = this.query.product?.trim();
    const keyword = this.query.keyword?.trim();
    const models = this.query.productModel ?? [];
    const productCodes = this.query.productCodes ?? [];
    // 精确模式每个分隔组按整体比较（含空格的型号/品名不按空格拆分）。
    const groups = stockSearchGroups(this.search.searchText, this.search.searchExact);
    if (!product && !keyword && !models.length && !productCodes.length && !groups.length) return this;
    this.sql += ` AND EXISTS (SELECT 1 FROM ${table} x JOIN master_products xp ON xp.code=x.product_code
      LEFT JOIN master_product_categories xc ON xc.code=xp.category_code
      WHERE ${relation} AND x.source_del_flag=0`;
    if (product) {
      const pattern = contains(product);
      this.sql += ' AND (x.product_code LIKE ? ESCAPE \'!\' OR xp.name LIKE ? ESCAPE \'!\')';
      this.values.push(pattern, pattern);
    }
    if (keyword) {
      const pattern = contains(keyword);
      const xpModel = modelExpression.replaceAll('p.', 'xp.');
      if (this.search.externalCodeSearchable) {
        this.sql += ` AND (xp.name LIKE ? ESCAPE '!' OR ${xpModel} LIKE ? ESCAPE '!' OR xp.external_code LIKE ? ESCAPE '!')`;
        this.values.push(pattern, pattern, pattern);
      } else {
        this.sql += ` AND (xp.name LIKE ? ESCAPE '!' OR ${xpModel} LIKE ? ESCAPE '!')`;
        this.values.push(pattern, pattern);
      }
    }
    if (models.length) {
      this.sql += ` AND ${modelExpression.replaceAll('p.', 'xp.')} IN (${models.map(() => '?').join(',')})`;
      this.values.push(...models);
    }
    if (productCodes.length) {
      this.sql += ` AND x.product_code IN (${productCodes.map(() => '?').join(',')})`;
      this.values.push(...productCodes);
    }
    if (groups.length) this.searchExists(groups);
    this.sql += ')';
    return this;
  }
  /**
   * P19：待确认单据的商品明细按综合搜索（NFKC/大小写归一后的分组语义）。
   * 只覆盖商品级字段；货主/仓库字段由单头筛选承担。外部编码受字段可搜索权限约束。
   */
  private searchExists(groups: string[][]): void {
    const xpModel = modelExpression.replaceAll('p.', 'xp.');
    // P24：真实业务商品编码（非内部 UUID）与主列表同口径参与待确认子列表搜索；货主编码/内部键不参与。
    const productCodeGuard = `LOWER(xp.code) NOT REGEXP '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'`;
    const definitions: Array<{ key: string; column: string; guard?: string }> = [
      { key: 'name', column: 'xp.name' },
      { key: 'model', column: xpModel },
      { key: 'productCode', column: 'xp.code', guard: productCodeGuard },
      ...(this.search.externalCodeSearchable
        ? [{ key: 'externalCode', column: 'xp.external_code' }]
        : []),
      { key: 'categoryCode', column: 'xc.name' },
      { key: 'packageType', column: 'xp.package_type' },
      { key: 'packageColor', column: 'xp.package_color' },
      { key: 'strapColor', column: 'xp.strap_color' },
      { key: 'unit', column: 'xp.unit' },
    ];
    const field = this.search.searchField;
    const selected = field === 'all' ? definitions : definitions.filter((entry) => entry.key === field);
    if (!selected.length) return;
    const groupSqls: string[] = [];
    for (const group of groups) {
      const fragments: string[] = [];
      for (const fragment of group) {
        const normalized = normalizeStockSearchText(fragment);
        const value = this.search.searchExact ? normalized : contains(normalized);
        const predicates = selected.map(({ column, guard }) => {
          this.values.push(value);
          const predicate = this.search.searchExact
            ? `LOWER(${column})=?`
            : `LOWER(${column}) LIKE ? ESCAPE '!'`;
          return guard ? `(${guard} AND ${predicate})` : predicate;
        });
        fragments.push(`(${predicates.join(' OR ')})`);
      }
      if (fragments.length) groupSqls.push(fragments.join(' AND '));
    }
    if (groupSqls.length) this.sql += ` AND (${groupSqls.map((group) => `(${group})`).join(' OR ')})`;
  }
  /**
   * P19（T26）：待确认单按「货主+商品」成对 EXISTS 过滤；成对匹配，不产生 owner×product 笛卡尔。
   * 单据其余行仍计入该单合计（与 productExists 口径一致）。
   */
  ownerProducts(
    ownerColumn: string,
    table: 'inbound_lines' | 'outbound_lines',
    relation: string,
  ): this {
    const pairs = parseOwnerProducts(this.query.ownerProducts);
    if (!pairs.length) return this;
    const pairRelation = relation.replaceAll('x.', 'xo.');
    const clauses = pairs.map(
      () =>
        `(${ownerColumn}=? AND EXISTS (SELECT 1 FROM ${table} xo WHERE ${pairRelation} AND xo.source_del_flag=0 AND xo.product_code=?))`,
    );
    this.sql += ` AND (${clauses.join(' OR ')})`;
    for (const pair of pairs) this.values.push(pair.ownerCode, pair.productCode);
    return this;
  }
  /** P19：精确组合（仓库+货主+商品）对单头/明细的存在性过滤。 */
  cells(ownerColumn: string, warehouseColumn: string, table: 'inbound_lines' | 'outbound_lines', relation: string): this {
    const cells = parseStockCells(this.query.cells, 'STOCK_AS_OF_CELLS_INVALID');
    if (!cells.length) return this;
    const cellRelation = relation.replaceAll('x.', 'xc2.');
    const clauses = cells.map(
      () =>
        `(${ownerColumn}=? AND ${warehouseColumn}=? AND EXISTS (SELECT 1 FROM ${table} xc2 WHERE ${cellRelation} AND xc2.source_del_flag=0 AND xc2.product_code=?))`,
    );
    this.sql += ` AND (${clauses.join(' OR ')})`;
    for (const cell of cells) this.values.push(cell.ownerCode, cell.warehouseCode, cell.productCode);
    return this;
  }
  private text(columns: string[], value?: string): this {
    if (!value) return this;
    const parts: Predicate = { sql: '', values: [] };
    textFilter(parts, columns, value);
    this.sql += parts.sql;
    this.values.push(...parts.values.map(String));
    return this;
  }
}

function pendingPage<T>(items: T[], total: number) {
  return { items, total, truncated: total > items.length };
}
