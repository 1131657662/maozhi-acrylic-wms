import {
  STOCK_AS_OF_DATE_CUTOFF,
  STOCK_AS_OF_DEFAULT_PAGE_SIZE,
  STOCK_AS_OF_PENDING_LIMIT,
  shanghaiToday,
  stockAsOfCopy,
  stockAsOfSchema,
  type StockAsOf,
  type StockAsOfQueryInput,
  type StockAsOfWarehouseTotal,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalSumToGrams } from '../../db/weight.ts';
import { AppError } from '../../shared/errors.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import { effectiveBusinessDateSql } from '../date-corrections/projection.ts';
import { contains, textFilter, type Predicate } from '../web-lists/query.ts';
import { outboundActuals } from '../web-lists/outbound-actual.ts';
import { stockJournalLayersReady } from '../../db/schema-support.ts';
import { journalLayerSums } from './balance.ts';

/**
 * P3-0b 截止库存：只读 stock_journal 的 effective_date（业务日期），不读 stock 当前值，
 * 因此与库存列表/报表的入账口径隔离；截止日含当天 23:59:59.999（DATE 比较已含当天）。
 * P6-1：服务端分页 + 仓库汇总；rows 只含当前页，totals/warehouseTotals 始终为全筛选结果；
 * 待确认清单仍每类最多 200 条，且不进入任何合计。
 * 未指定货主时包含全部货主（含停用），便于历史对账；显式货主码仍逐字校验。
 */
export async function readStockAsOf(db: Database, query: StockAsOfQueryInput): Promise<StockAsOf> {
  assertNotFuture(query.date);
  return db.readSnapshot(async (tx) => stockAsOfSchema.parse(await readAsOfDataset(tx, query, true)));
}

/** 导出用：同一筛选、同一快照，返回全部筛选行（不受 page/pageSize 限制）。 */
export async function readStockAsOfAll(db: Database, query: StockAsOfQueryInput): Promise<StockAsOf> {
  assertNotFuture(query.date);
  return db.readSnapshot(async (tx) => stockAsOfSchema.parse(await readAsOfDataset(tx, query, false)));
}

function assertNotFuture(date: string): void {
  if (date > shanghaiToday()) throw new AppError('STOCK_AS_OF_FUTURE', stockAsOfCopy.futureDate, 422);
}

async function readAsOfDataset(db: Database, query: StockAsOfQueryInput, paginate: boolean): Promise<StockAsOf> {
  const layered = await stockJournalLayersReady(db);
  const owners = await resolveOwnerScope(db, query.owner);
  const filter = new Conditions(query, owners);
  const sums = journalLayerSums(layered);
  filter.warehouse('j.warehouse_code', 'w.name').product('j.product_code', 'p.name').owner('j.owner_code');
  const grouped = `SELECT j.warehouse_code AS warehouseCode,COALESCE(w.name,j.warehouse_code) AS warehouseName,
    j.owner_code AS ownerCode,COALESCE(o.name,'${stockAsOfCopy.missingOwner}') AS ownerName,
    j.product_code AS productCode,p.name AS productName,
    COALESCE(NULLIF(p.model,''),p.source_model) AS productModel,
    ${sums.packages} AS packages,${sums.tonnes} AS tonnes
    FROM stock_journal j
    JOIN master_products p ON p.code=j.product_code AND p.inventory_eligible=1
    LEFT JOIN master_warehouses w ON w.code=j.warehouse_code
    LEFT JOIN master_owners o ON o.code=j.owner_code
    WHERE j.source_del_flag=0 AND j.effective_date<=?${filter.sql}
    GROUP BY j.warehouse_code,j.owner_code,j.product_code,w.name,o.name,p.name,p.model,p.source_model`;
  const values = [query.date, ...filter.values];
  const sortColumns = {
    warehouseCode: 't.warehouseCode',
    productCode: 't.productCode',
    packages: 't.packages',
    weightGrams: 't.tonnes',
  } as const;
  const sortBy = query.sortBy ?? 'warehouseCode',
    direction = query.direction ?? 'asc',
    page = query.page ?? 1,
    pageSize = query.pageSize ?? STOCK_AS_OF_DEFAULT_PAGE_SIZE;
  const rows = await db.all(
    `SELECT t.* FROM (${grouped}) t
     WHERE t.packages<>0 OR t.tonnes<>0
     ORDER BY ${sortColumns[sortBy]} ${direction},t.warehouseCode ${direction},t.ownerCode ${direction},t.productCode ${direction}
     ${paginate ? 'LIMIT ? OFFSET ?' : ''}`,
    paginate ? [...values, pageSize, (page - 1) * pageSize] : values,
  );
  const parsed = rows.map((row) => {
    const packages = Number(row.packages),
      weightGrams = decimalSumToGrams(row.tonnes);
    return {
      warehouseCode: String(row.warehouseCode),
      warehouseName: String(row.warehouseName),
      ownerCode: String(row.ownerCode),
      ownerName: String(row.ownerName),
      productCode: String(row.productCode),
      productName: String(row.productName),
      productModel: row.productModel == null ? null : String(row.productModel),
      packages,
      weightGrams,
      negative: packages < 0 || weightGrams < 0,
    };
  });
  const stats = await db.get(
    `SELECT COALESCE(SUM(t.packages),0) AS packages,COALESCE(SUM(t.tonnes),0) AS tonnes,
      COUNT(*) AS total,COUNT(DISTINCT t.productCode) AS productCount,
      COALESCE(SUM(t.packages<0 OR t.tonnes<0),0) AS negativeRows
     FROM (${grouped}) t WHERE t.packages<>0 OR t.tonnes<>0`,
    values,
  );
  const warehouses = await db.all(
    `SELECT t.warehouseCode,t.warehouseName,SUM(t.packages) AS packages,SUM(t.tonnes) AS tonnes,
      COUNT(DISTINCT t.productCode) AS productCount,
      COALESCE(SUM(t.packages<0 OR t.tonnes<0),0) AS negativeRows
     FROM (${grouped}) t WHERE t.packages<>0 OR t.tonnes<>0
     GROUP BY t.warehouseCode,t.warehouseName ORDER BY t.warehouseCode`,
    values,
  );
  const warehouseTotals: StockAsOfWarehouseTotal[] = warehouses.map((row) => ({
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(row.warehouseName),
    packages: Number(row.packages),
    weightGrams: decimalSumToGrams(row.tonnes),
    productCount: Number(row.productCount),
    negativeRows: Number(row.negativeRows),
  }));
  const clock = await db.get('SELECT UTC_TIMESTAMP(3) AS asOf');
  return {
    date: query.date,
    cutoff: `${query.date}${STOCK_AS_OF_DATE_CUTOFF}`,
    asOf: isoDate(clock?.asOf),
    rows: parsed,
    total: Number(stats?.total ?? 0),
    page,
    pageSize,
    totals: {
      packages: Number(stats?.packages ?? 0),
      weightGrams: decimalSumToGrams(stats?.tonnes ?? '0.0000'),
      productCount: Number(stats?.productCount ?? 0),
    },
    negativeRows: Number(stats?.negativeRows ?? 0),
    warehouseTotals,
    pending: {
      inbound: await readPendingInbound(db, query, owners),
      outbound: await readPendingOutbound(db, query, owners),
    },
  };
}

/** 按 SQL 出现顺序累积筛选条件，保证参数顺序与占位符一致。 */
class Conditions {
  sql = '';
  readonly values: string[] = [];
  constructor(
    private readonly query: StockAsOfQueryInput,
    private readonly owners: string[] | null,
  ) {}
  warehouse(codeColumn: string, nameColumn: string): this {
    return this.text([codeColumn, nameColumn], this.query.warehouse);
  }
  product(codeColumn: string, nameColumn: string): this {
    return this.text([codeColumn, nameColumn], this.query.product);
  }
  owner(column: string): this {
    if (!this.owners?.length) return this;
    this.sql += ` AND ${column} IN (${this.owners.map(() => '?').join(',')})`;
    this.values.push(...this.owners);
    return this;
  }
  /** 待确认单据按单头汇总，商品筛选用明细 EXISTS（单据其余行仍计入合计）。 */
  productExists(table: 'inbound_lines' | 'outbound_lines', relation: string): this {
    if (!this.query.product) return this;
    const product = contains(this.query.product);
    this.sql += ` AND EXISTS (SELECT 1 FROM ${table} x JOIN master_products xp ON xp.code=x.product_code
      WHERE ${relation} AND x.source_del_flag=0
      AND (x.product_code LIKE ? ESCAPE '!' OR xp.name LIKE ? ESCAPE '!'))`;
    this.values.push(product, product);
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

async function readPendingInbound(db: Database, query: StockAsOfQueryInput, owners: string[] | null) {
  const filter = new Conditions(query, owners)
    .warehouse('r.warehouse_code', 'w.name')
    .owner('r.owner_code')
    .productExists('inbound_lines', 'x.receipt_id=r.id');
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

async function readPendingOutbound(db: Database, query: StockAsOfQueryInput, owners: string[] | null) {
  const filter = new Conditions(query, owners)
    .warehouse('o.warehouse_code', 'w.name')
    .owner('o.owner_code')
    .productExists('outbound_lines', 'x.order_id=o.id');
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

function pendingPage<T>(items: T[], total: number) {
  return { items, total, truncated: total > items.length };
}
