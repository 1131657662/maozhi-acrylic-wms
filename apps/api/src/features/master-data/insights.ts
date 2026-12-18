import {
  masterReferenceSummarySchema,
  masterSearchQuerySchema,
  masterSearchResultSchema,
  masterSummarySchema,
  type MasterCatalog,
  type MasterInsightCatalog,
  type MasterSearchHit,
  type MasterSummary,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { AppError } from '../../shared/errors.ts';
import { stockBucketsReady, stockReadTable } from '../../db/schema-support.ts';
import { catalogTable, canonicalCatalog } from './catalogs.ts';
import { likePattern } from './search-query.ts';
import { collectMasterReferences } from './references.ts';
import { activeContactFieldSql, missingActiveContactSql } from './party-contacts.ts';

/**
 * P11-1 只读聚合（登录态、admin/operator 同权）：
 * summary（页签计数 + 数据质量）、search（跨资料搜索）、references（停用前引用摘要）。
 * 全部不写业务表；引用摘要只读，服务端停用 422 仍是唯一权威。
 */

async function countMaster(
  db: Database,
  table: string,
  extra = '',
): Promise<{ active: number; inactive: number }> {
  const row = await db.get(
    `SELECT SUM(active=1) AS active, SUM(active=0) AS inactive FROM ${table} WHERE ${extra || '1=1'}`,
  );
  return { active: Number(row?.active ?? 0), inactive: Number(row?.inactive ?? 0) };
}

export async function masterSummary(db: Database): Promise<MasterSummary> {
  return db.readSnapshot(async (tx) => {
    const productScope = "source_del_flag=0 AND source_kind<>'sku-spec'";
    const quality = await tx.get(
      `SELECT
        (SELECT COUNT(*) FROM master_products WHERE ${productScope}
          AND (category_code IS NULL OR category_code='')) AS productsMissingCategory,
        (SELECT COUNT(*) FROM master_customers c WHERE c.source_del_flag=0 AND ${missingActiveContactSql('customers', 'c.code')}) AS customersMissingContact,
        (SELECT COUNT(*) FROM master_owners o WHERE o.source_del_flag=0 AND ${missingActiveContactSql('owners', 'o.code')}) AS ownersMissingContact,
        (SELECT COALESCE(SUM(n),0) FROM (
          SELECT COUNT(*) AS n FROM master_customers WHERE source_del_flag=0 GROUP BY name HAVING COUNT(*)>1
        ) duplicated_customers) AS duplicateCustomers,
        (SELECT COALESCE(SUM(n),0) FROM (
          SELECT COUNT(*) AS n FROM master_owners WHERE source_del_flag=0 GROUP BY name HAVING COUNT(*)>1
        ) duplicated_owners) AS duplicateOwners,
        (SELECT COALESCE(SUM(n),0) FROM (
          SELECT COUNT(*) AS n FROM master_warehouses WHERE source_del_flag=0 GROUP BY name HAVING COUNT(*)>1
        ) duplicated_warehouses) AS duplicateWarehouses,
        (SELECT COALESCE(SUM(n),0) FROM (
          SELECT COUNT(*) AS n FROM master_products WHERE ${productScope}
            AND external_code IS NOT NULL AND external_code<>''
          GROUP BY owner_code,external_code HAVING COUNT(*)>1
        ) duplicatedExternalCodes) AS duplicateExternalCodes`,
    );
    const stamp = await tx.get('SELECT UTC_TIMESTAMP(3) AS at');
    // P23-09（K4）：重名总数保留；分项按客户/货主/仓库列行数，三项之和恒等于总数。
    const duplicateNamesBy = {
      customers: Number(quality?.duplicateCustomers ?? 0),
      owners: Number(quality?.duplicateOwners ?? 0),
      warehouses: Number(quality?.duplicateWarehouses ?? 0),
    };
    return masterSummarySchema.parse({
      generatedAt: isoDate(stamp?.at),
      catalogs: {
        products: await countMaster(tx, 'master_products', productScope),
        categories: await countMaster(tx, 'master_product_categories', 'source_del_flag=0'),
        warehouses: await countMaster(tx, 'master_warehouses', 'source_del_flag=0'),
        customers: await countMaster(tx, 'master_customers', 'source_del_flag=0'),
        owners: await countMaster(tx, 'master_owners', 'source_del_flag=0'),
        vehicles: await countMaster(tx, 'master_vehicles'),
      },
      quality: {
        productsMissingCategory: Number(quality?.productsMissingCategory ?? 0),
        customersMissingContact: Number(quality?.customersMissingContact ?? 0),
        ownersMissingContact: Number(quality?.ownersMissingContact ?? 0),
        duplicateNames: duplicateNamesBy.customers + duplicateNamesBy.owners + duplicateNamesBy.warehouses,
        duplicateNamesBy,
        duplicateExternalCodes: Number(quality?.duplicateExternalCodes ?? 0),
      },
    });
  });
}

/** 客户/货主默认联系人优先，没有默认时取最早启用的联系人（展示/搜索/导出共用同一子查询，P23-01）。 */
function contactName(partyType: 'customer' | 'owner', codeColumn: string): string {
  return activeContactFieldSql(partyType, 'name', codeColumn);
}

function addressName(partyType: 'customer' | 'owner', codeColumn: string): string {
  return activeContactFieldSql(partyType, 'address', codeColumn);
}

interface SearchPlan {
  from: string;
  where: string;
  values: string[];
  /** 统一 select：name, code, contact, address, ownerName（不适用时为 NULL）。 */
  select: string;
}

function searchPlan(catalog: MasterInsightCatalog, q: string): SearchPlan {
  const pattern = likePattern(q);
  if (catalog === 'products')
    return {
      from: 'master_products p LEFT JOIN master_owners o ON o.code=p.owner_code',
      where: `p.source_del_flag=0 AND p.source_kind<>'sku-spec'
        AND (p.name LIKE ? ESCAPE '!' OR p.external_code LIKE ? ESCAPE '!')`,
      values: [pattern, pattern],
      // P23-07（K3）：跨资料搜索补规格、可见外部编码与仅程序定位的稳定引用（ref 不展示/不导出）。
      select: `p.name AS name, NULL AS code, NULL AS contact, NULL AS address, o.name AS ownerName,
        p.model AS model, p.external_code AS externalCode, p.id AS ref`,
    };
  if (catalog === 'categories')
    return {
      from: 'master_product_categories c',
      where: "c.source_del_flag=0 AND (c.name LIKE ? ESCAPE '!' OR c.code LIKE ? ESCAPE '!')",
      values: [pattern, pattern],
      select: 'c.name AS name, c.code AS code, NULL AS contact, NULL AS address, NULL AS ownerName, NULL AS model, NULL AS externalCode, c.code AS ref',
    };
  if (catalog === 'warehouses')
    return {
      from: 'master_warehouses c',
      where: `c.source_del_flag=0 AND (c.name LIKE ? ESCAPE '!' OR c.code LIKE ? ESCAPE '!'
        OR c.contact LIKE ? ESCAPE '!')`,
      values: [pattern, pattern, pattern],
      select: 'c.name AS name, c.code AS code, c.contact AS contact, c.address AS address, NULL AS ownerName, NULL AS model, NULL AS externalCode, c.code AS ref',
    };
  if (catalog === 'customers')
    return {
      from: 'master_customers c',
      where: `c.source_del_flag=0 AND (c.name LIKE ? ESCAPE '!' OR c.code LIKE ? ESCAPE '!'
        OR EXISTS(SELECT 1 FROM party_contacts pc WHERE pc.party_type='customer' AND pc.customer_code=c.code
          AND pc.active=1 AND (pc.name LIKE ? ESCAPE '!' OR pc.phone LIKE ? ESCAPE '!' OR pc.address LIKE ? ESCAPE '!')))`,
      values: [pattern, pattern, pattern, pattern, pattern],
      select: `c.name AS name, c.code AS code, ${contactName('customer', 'c.code')} AS contact,
        ${addressName('customer', 'c.code')} AS address, NULL AS ownerName, NULL AS model, NULL AS externalCode, c.code AS ref`,
    };
  if (catalog === 'owners')
    return {
      from: 'master_owners c',
      where: `c.source_del_flag=0 AND (c.name LIKE ? ESCAPE '!'
        OR EXISTS(SELECT 1 FROM party_contacts pc WHERE pc.party_type='owner' AND pc.owner_ref_code=c.code
          AND pc.active=1 AND (pc.name LIKE ? ESCAPE '!' OR pc.phone LIKE ? ESCAPE '!' OR pc.address LIKE ? ESCAPE '!')))`,
      values: [pattern, pattern, pattern, pattern],
      select: `c.name AS name, NULL AS code, ${contactName('owner', 'c.code')} AS contact,
        ${addressName('owner', 'c.code')} AS address, NULL AS ownerName, NULL AS model, NULL AS externalCode, c.code AS ref`,
    };
  return {
    from: 'master_vehicles c',
    where: "c.plate_original LIKE ? ESCAPE '!' OR c.driver LIKE ? ESCAPE '!'",
    values: [pattern, pattern],
    // 车辆没有业务编码（K3：ref=其他为编码）；不返回 ref，避免以内部 id 充当“编码”。
    select: 'c.plate_original AS name, NULL AS code, c.driver AS contact, NULL AS address, NULL AS ownerName, NULL AS model, NULL AS externalCode, NULL AS ref',
  };
}

function optionalText(value: unknown): string | undefined {
  return value === null || value === undefined ? undefined : String(value);
}

export async function searchMasterData(db: Database, input: unknown) {
  const query = masterSearchQuerySchema.parse(input);
  return db.readSnapshot(async (tx) => {
    const groups: Array<{ catalog: MasterInsightCatalog; total: number; items: MasterSearchHit[] }> = [];
    for (const catalog of ['products', 'categories', 'warehouses', 'customers', 'owners', 'vehicles'] as const) {
      const plan = searchPlan(catalog, query.q);
      const rows = await tx.all(
        `SELECT ${plan.select} FROM ${plan.from} WHERE ${plan.where} ORDER BY name LIMIT ?`,
        [...plan.values, query.limit],
      );
      const total = Number(
        (await tx.get(`SELECT COUNT(*) AS n FROM ${plan.from} WHERE ${plan.where}`, plan.values))?.n ?? 0,
      );
      groups.push({
        catalog,
        total,
        items: rows.map((row) => ({
          name: String(row.name),
          code: optionalText(row.code),
          contact: optionalText(row.contact),
          address: optionalText(row.address),
          ownerName: optionalText(row.ownerName),
          model: optionalText(row.model),
          externalCode: optionalText(row.externalCode),
          ref: optionalText(row.ref),
        })),
      });
    }
    return masterSearchResultSchema.parse({ q: query.q, groups });
  });
}

async function masterName(db: Database, catalog: MasterCatalog, code: string): Promise<string> {
  const table = catalogTable(catalog);
  const where = catalog === 'products' ? '(code=? OR id=?)' : 'code=?';
  const values = catalog === 'products' ? [code, code] : [code];
  const row = await db.get(`SELECT name FROM ${table} WHERE ${where} AND source_del_flag=0`, values);
  if (!row) throw new AppError('NOT_FOUND', '资料不存在', 404);
  return String(row.name);
}

async function productCount(db: Database, catalog: MasterCatalog, code: string): Promise<number | undefined> {
  const column = catalog === 'categories' ? 'category_code' : catalog === 'owners' || catalog === 'suppliers' ? 'owner_code' : null;
  if (!column) return undefined;
  return Number(
    (
      await db.get(
        `SELECT COUNT(*) AS n FROM master_products WHERE ${column}=? AND source_del_flag=0 AND source_kind<>'sku-spec'`,
        [code],
      )
    )?.n ?? 0,
  );
}

async function stockSummary(
  db: Database,
  catalog: MasterCatalog,
  code: string,
): Promise<{ packages: number; weightTonnes: number; pieces: number } | undefined> {
  if (catalog !== 'warehouses' && catalog !== 'owners' && catalog !== 'suppliers') return undefined;
  const column = catalog === 'warehouses' ? 'warehouse_code' : 'owner_code';
  const table = await stockReadTable(db);
  const aggregate = await db.get(
    `SELECT COALESCE(SUM(packages),0) AS packages, COALESCE(SUM(weight_tonnes),0) AS tonnes
     FROM ${table} WHERE ${column}=? AND source_del_flag=0`,
    [code],
  );
  const pieces = (await stockBucketsReady(db))
    ? Number(
        (
          await db.get(
            `SELECT COALESCE(SUM(pieces),0) AS pieces FROM stock_buckets WHERE ${column}=? AND is_shadow=0`,
            [code],
          )
        )?.pieces ?? 0,
      )
    : 0;
  return {
    packages: Number(aggregate?.packages ?? 0),
    weightTonnes: Number(aggregate?.tonnes ?? 0),
    pieces,
  };
}

const DOCUMENT_LIMIT = 20;

/** 停用前引用摘要（只读）：进行中单据清单 + 商品数 + 库存包吨/桶件数；不替代服务端 422。 */
export async function masterReferenceSummary(db: Database, input: MasterCatalog, code: string) {
  const catalog = canonicalCatalog(input);
  return db.readSnapshot(async (tx) => {
    const name = await masterName(tx, catalog, code);
    const references = await collectMasterReferences(tx, catalog, code);
    const counts = await productCount(tx, catalog, code);
    const stock = await stockSummary(tx, catalog, code);
    const stamp = await tx.get('SELECT UTC_TIMESTAMP(3) AS at');
    return masterReferenceSummarySchema.parse({
      catalog,
      code,
      name,
      documents: references.slice(0, DOCUMENT_LIMIT).map((reference) => ({
        kind: reference.kind,
        documentNo: reference.documentNo,
      })),
      totalDocuments: references.length,
      truncated: references.length > DOCUMENT_LIMIT,
      ...(counts === undefined ? {} : { productCount: counts }),
      ...(stock === undefined ? {} : { stock }),
      checkedAt: isoDate(stamp?.at),
    });
  });
}
