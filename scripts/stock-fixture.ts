import type { Database } from '../apps/api/src/db/mysql.ts';

/**
 * P3-1（050）后的库存夹具写入口。
 *
 * 050 把 stock 改名为 stock_aggregate（product_id 进主键）并把 stock 留成读兼容视图；
 * 但迁移测试仍会用 createTestDatabase('0xx') 建 pre-050 库。夹具统一走本函数，
 * 按库结构选择表名并补 product_id，避免每个调用点各写一套分支。
 *
 * 只用于测试/验收造数；产品写入路径必须显式写 stock_aggregate 与 product_code/product_id。
 */
export interface StockCellInput {
  warehouseCode: string;
  /** 省略时写默认货主（若该库已有 owner_code 列）。 */
  ownerCode?: string;
  productCode: string;
  packages: number;
  tonnes: string | number;
  sourceDelFlag?: number;
  sourceRowJson?: string | null;
  roughArea?: string | null;
}

interface StockSchema {
  table: 'stock' | 'stock_aggregate';
  owner: boolean;
  productId: boolean;
  sourceDelFlag: boolean;
  sourceRowJson: boolean;
  roughArea: boolean;
}

const schemaCache = new WeakMap<Database, StockSchema>();

async function stockSchema(db: Database): Promise<StockSchema> {
  const cached = schemaCache.get(db);
  if (cached) return cached;
  const has = async (column: string) => Boolean(await db.get(`SHOW COLUMNS FROM stock LIKE '${column}'`));
  const productId = await has('product_id');
  const schema: StockSchema = {
    table: productId ? 'stock_aggregate' : 'stock',
    owner: await has('owner_code'),
    productId,
    sourceDelFlag: await has('source_del_flag'),
    sourceRowJson: await has('source_row_json'),
    roughArea: await has('rough_area'),
  };
  schemaCache.set(db, schema);
  return schema;
}

/** 供需要 SELECT/UPDATE 的夹具选择物理表名（050 后为 stock_aggregate，之前为 stock）。 */
export async function stockTable(db: Database): Promise<'stock' | 'stock_aggregate'> {
  return (await stockSchema(db)).table;
}

/** 只按 `stock` 当前是表还是视图返回物理表名；供故障注入等需要真实表的夹具使用。 */
export async function physicalStockTable(db: Database): Promise<'stock' | 'stock_aggregate'> {
  const row = await db.get(
    "SELECT TABLE_TYPE AS type FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='stock'",
  );
  return String(row?.type) === 'VIEW' ? 'stock_aggregate' : 'stock';
}

interface Token {
  sql: string;
  values: SqlValue[];
}

type SqlValue = string | number | null;

function valueToken(value: SqlValue): Token {
  return { sql: '?', values: [value] };
}
function rawToken(sql: string, values: SqlValue[] = []): Token {
  return { sql, values };
}

function rowTokens(schema: StockSchema, cell: StockCellInput): Token[] {
  const tokens: Token[] = [valueToken(cell.warehouseCode)];
  if (schema.owner)
    tokens.push(
      cell.ownerCode === undefined
        ? rawToken('(SELECT code FROM master_owners WHERE is_default=1)')
        : valueToken(cell.ownerCode),
    );
  tokens.push(valueToken(cell.productCode));
  if (schema.productId)
    tokens.push(rawToken('(SELECT id FROM master_products WHERE code=?)', [cell.productCode]));
  tokens.push(valueToken(cell.packages), valueToken(cell.tonnes));
  if (schema.sourceDelFlag) tokens.push(valueToken(cell.sourceDelFlag ?? 0));
  if (schema.sourceRowJson) tokens.push(valueToken(cell.sourceRowJson ?? null));
  if (schema.roughArea) tokens.push(valueToken(cell.roughArea ?? null));
  return tokens;
}

/** 批量插入聚合库存行；不覆盖已有行（重复键直接报错，由用例显式处理）。 */
export async function insertStockRows(db: Database, cells: StockCellInput[]): Promise<void> {
  if (!cells.length) return;
  const schema = await stockSchema(db);
  const columns = ['warehouse_code'];
  if (schema.owner) columns.push('owner_code');
  columns.push('product_code');
  if (schema.productId) columns.push('product_id');
  columns.push('packages', 'weight_tonnes');
  if (schema.sourceDelFlag) columns.push('source_del_flag');
  if (schema.sourceRowJson) columns.push('source_row_json');
  if (schema.roughArea) columns.push('rough_area');
  const rows = cells.map((cell) => rowTokens(schema, cell));
  const values = rows.flatMap((tokens) => tokens.flatMap((token) => token.values));
  await db.run(
    `INSERT INTO ${schema.table}(${columns.join(',')}) VALUES ${rows
      .map((tokens) => `(${tokens.map((token) => token.sql).join(',')})`)
      .join(',')}`,
    values,
  );
}

export async function insertStockCell(db: Database, cell: StockCellInput): Promise<void> {
  await insertStockRows(db, [cell]);
}
