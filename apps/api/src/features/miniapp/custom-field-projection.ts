import {
  miniappInboundDocFieldsSchema,
  miniappOutboundDocFieldsSchema,
  productFieldDefaults,
  type CustomFieldObjectType,
  type MiniappInboundDocFields,
  type MiniappOutboundDocFields,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { p53CapabilityReady } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';
import { storedCustomFields } from '../custom-fields/values.ts';
import { readGeneralDisplayPlan } from '../master-data/display-plan-store.ts';
import { effectiveOwnerCapability } from '../owner-capability/service.ts';
import {
  hasMiniappCustomFieldValue,
  searchableRawFieldKeys,
  type MiniappSearchFieldDefinition,
} from './custom-field-search.ts';

export type MiniappRawFieldValues = Record<string, string | number | boolean>;

const OBJECT_TYPES: readonly CustomFieldObjectType[] = [
  'inbound_header',
  'inbound_line',
  'outbound_header',
  'outbound_line',
  'product',
  'batch',
  'owner',
];

export interface MiniappActiveFieldDefinition extends MiniappSearchFieldDefinition {
  id: string;
}

type DefinitionMap = Record<CustomFieldObjectType, MiniappActiveFieldDefinition[]>;

export interface MiniappOwnerPresentation {
  exists: boolean;
  values: Record<string, unknown>;
  /** efficient visible product custom field raw keys, ordered by owner effective sortOrder. */
  productVisibleKeys: string[];
  /** visible && searchable product custom field raw keys, same order. */
  productSearchableKeys: string[];
  /** owner effective display.viewFields cf:<rawKey> entries, in display-plan order. */
  productDisplayCfKeys: string[];
  productVisibleSet: Set<string>;
  /** built-in externalCode effective capability (stock keyword only). */
  externalCodeVisible: boolean;
  externalCodeSearchable: boolean;
}

export interface MiniappProductPresentation {
  exists: boolean;
  ownerCode: string | null;
  values: Record<string, unknown>;
}

export interface MiniappBatchPresentation {
  exists: boolean;
  values: Record<string, unknown>;
}

export interface MiniappFieldPresentationContext {
  definitions: DefinitionMap;
  owners: Map<string, MiniappOwnerPresentation>;
  products: Map<string, MiniappProductPresentation>;
  batches: Map<string, MiniappBatchPresentation>;
}

function uniqueCodes(values: Iterable<string | null | undefined> | undefined): string[] {
  if (!values) return [];
  const result = new Set<string>();
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') result.add(value);
  }
  return [...result].sort();
}

function placeholders(values: readonly string[], prefix = ''): string {
  return values.map(() => `${prefix}?`).join(',');
}

async function loadActiveDefinitions(db: Database): Promise<DefinitionMap> {
  const rows = await db.all(
    `SELECT id,object_type AS objectType,field_key AS fieldKey,label,data_type AS dataType,unit,
      decimal_places AS decimalPlaces,searchable,sort_order AS sortOrder
     FROM custom_field_defs WHERE active=1 ORDER BY sort_order,label,id`,
  );
  const result: DefinitionMap = {
    inbound_header: [],
    inbound_line: [],
    outbound_header: [],
    outbound_line: [],
    product: [],
    batch: [],
    owner: [],
  };
  for (const row of rows) {
    const objectType = String(row.objectType) as CustomFieldObjectType;
    if (!OBJECT_TYPES.includes(objectType)) continue;
    result[objectType].push({
      id: String(row.id),
      fieldKey: String(row.fieldKey),
      label: String(row.label),
      dataType: String(row.dataType) as MiniappActiveFieldDefinition['dataType'],
      unit: row.unit == null ? null : String(row.unit),
      decimalPlaces: row.decimalPlaces == null ? null : Number(row.decimalPlaces),
      searchable: Number(row.searchable) === 1,
      sortOrder: Number(row.sortOrder),
    });
  }
  return result;
}

function emptyOwner(exists = false, values: Record<string, unknown> = {}): MiniappOwnerPresentation {
  return {
    exists,
    values,
    productVisibleKeys: [],
    productSearchableKeys: [],
    productDisplayCfKeys: [],
    productVisibleSet: new Set(),
    externalCodeVisible: false,
    externalCodeSearchable: false,
  };
}

function fallbackGeneralProductKeys(
  definitions: DefinitionMap,
  generalViewFields: readonly string[],
): Pick<
  MiniappOwnerPresentation,
  | 'productVisibleKeys'
  | 'productSearchableKeys'
  | 'productDisplayCfKeys'
  | 'productVisibleSet'
  | 'externalCodeVisible'
  | 'externalCodeSearchable'
> {
  const activeProductKeys = new Set(definitions.product.map((definition) => definition.fieldKey));
  const productVisibleKeys = definitions.product.map((definition) => definition.fieldKey);
  const productSearchableKeys = definitions.product
    .filter((definition) => definition.searchable)
    .map((definition) => definition.fieldKey);
  const productDisplayCfKeys = generalViewFields
    .filter((key) => key.startsWith('cf:') && activeProductKeys.has(key.slice(3)))
    .map((key) => key.slice(3));
  return {
    productVisibleKeys,
    productSearchableKeys,
    productDisplayCfKeys,
    productVisibleSet: new Set(productVisibleKeys),
    externalCodeVisible: productFieldDefaults.find((field) => field.fieldKey === 'externalCode')?.visible === true,
    externalCodeSearchable:
      productFieldDefaults.find((field) => field.fieldKey === 'externalCode')?.visible === true &&
      productFieldDefaults.find((field) => field.fieldKey === 'externalCode')?.searchable === true,
  };
}

/**
 * Phase 2a 只读投影上下文：
 * - 每个请求一次加载 active 定义、所需 owner/product/batch 原始值；
 * - 商品字段权限遵循“货主覆盖 -> 已保存通用显示方案 -> 仅无通用方案时系统默认”；
 * - P53 未就绪（或服务端白名单 SCHEMA_NOT_MIGRATED）且 owner 已确认存在：按全局可见默认 + 通用 display plan；
 * - 未知/缺失 owner 不返回 product 字段；预期外 DB 错误向上抛出（5xx fail closed）。
 */
export async function loadMiniappFieldPresentationContext(
  db: Database,
  input: {
    ownerCodes?: Iterable<string | null | undefined>;
    productIds?: Iterable<string | null | undefined>;
    batchIds?: Iterable<string | null | undefined>;
  } = {},
): Promise<MiniappFieldPresentationContext> {
  const definitions = await loadActiveDefinitions(db);
  const ownerCodes = uniqueCodes(input.ownerCodes);
  const productIds = uniqueCodes(input.productIds);
  const batchIds = uniqueCodes(input.batchIds);

  const ownerRows = new Map<string, Row>();
  if (ownerCodes.length) {
    const rows = await db.all(
      `SELECT code,custom_fields FROM master_owners
       WHERE source_del_flag=0 AND code IN (${placeholders(ownerCodes)})`,
      ownerCodes,
    );
    for (const row of rows) ownerRows.set(String(row.code), row);
  }

  const productRows = new Map<string, Row>();
  if (productIds.length) {
    const rows = await db.all(
      `SELECT id,owner_code,custom_fields FROM master_products
       WHERE source_del_flag=0 AND id IN (${placeholders(productIds)})`,
      productIds,
    );
    for (const row of rows) productRows.set(String(row.id), row);
  }

  const batchRows = new Map<string, Row>();
  if (batchIds.length) {
    const rows = await db.all(
      `SELECT id,custom_fields FROM product_batches WHERE id IN (${placeholders(batchIds)})`,
      batchIds,
    );
    for (const row of rows) batchRows.set(String(row.id), row);
  }

  const ready = await p53CapabilityReady(db);
  let generalViewFields: string[] | null = null;
  const generalDisplay = async () => {
    if (generalViewFields === null) {
      generalViewFields = (await readGeneralDisplayPlan(db)).config.viewFields;
    }
    return generalViewFields;
  };

  const owners = new Map<string, MiniappOwnerPresentation>();
  for (const ownerCode of ownerCodes) {
    const row = ownerRows.get(ownerCode);
    if (!row) {
      owners.set(ownerCode, emptyOwner());
      continue;
    }
    const values = storedCustomFields(row.custom_fields);
    if (!ready) {
      owners.set(ownerCode, {
        exists: true,
        values,
        ...fallbackGeneralProductKeys(definitions, await generalDisplay()),
      });
      continue;
    }
    try {
      const effective = await effectiveOwnerCapability(db, ownerCode);
      const productVisibleKeys: string[] = [];
      const productSearchableKeys: string[] = [];
      for (const field of effective.fields) {
        if (field.builtin || !field.fieldKey.startsWith('cf:') || !field.visible) continue;
        const rawKey = field.fieldKey.slice(3);
        productVisibleKeys.push(rawKey);
        if (field.searchable) productSearchableKeys.push(rawKey);
      }
      const visibleSet = new Set(productVisibleKeys);
      const activeDefs = new Set(definitions.product.map((definition) => definition.fieldKey));
      const productDisplayCfKeys = effective.display.viewFields
        .filter((key) => key.startsWith('cf:'))
        .map((key) => key.slice(3))
        .filter((key) => visibleSet.has(key) && activeDefs.has(key));
      const externalCode = effective.fields.find((field) => field.fieldKey === 'externalCode');
      owners.set(ownerCode, {
        exists: true,
        values,
        productVisibleKeys,
        productSearchableKeys,
        productDisplayCfKeys,
        productVisibleSet: visibleSet,
        externalCodeVisible: externalCode?.visible === true,
        externalCodeSearchable: externalCode?.visible === true && externalCode?.searchable === true,
      });
    } catch (error) {
      if (error instanceof AppError && error.code === 'OWNER_NOT_FOUND') {
        owners.set(ownerCode, emptyOwner());
        continue;
      }
      if (error instanceof AppError && error.code === 'SCHEMA_NOT_MIGRATED') {
        owners.set(ownerCode, {
          exists: true,
          values,
          ...fallbackGeneralProductKeys(definitions, await generalDisplay()),
        });
        continue;
      }
      throw error;
    }
  }

  const products = new Map<string, MiniappProductPresentation>();
  for (const productId of productIds) {
    const row = productRows.get(productId);
    products.set(
      productId,
      row
        ? {
            exists: true,
            ownerCode: row.owner_code == null ? null : String(row.owner_code),
            values: storedCustomFields(row.custom_fields),
          }
        : { exists: false, ownerCode: null, values: {} },
    );
  }

  const batches = new Map<string, MiniappBatchPresentation>();
  for (const batchId of batchIds) {
    const row = batchRows.get(batchId);
    batches.set(
      batchId,
      row ? { exists: true, values: storedCustomFields(row.custom_fields) } : { exists: false, values: {} },
    );
  }

  return { definitions, owners, products, batches };
}

function projectValues(
  definitions: readonly MiniappActiveFieldDefinition[],
  raw: Readonly<Record<string, unknown>>,
  allowed?: ReadonlySet<string>,
): MiniappRawFieldValues {
  const result: MiniappRawFieldValues = {};
  for (const definition of definitions) {
    if (allowed && !allowed.has(definition.fieldKey)) continue;
    const value = raw[definition.fieldKey];
    if (hasMiniappCustomFieldValue(value)) result[definition.fieldKey] = value;
  }
  return result;
}

/** 对象自身（header/line/batch/owner）的自定义字段：当前 active 定义按定义顺序，非空原始值。 */
export function ownCustomFields(
  context: MiniappFieldPresentationContext,
  objectType: CustomFieldObjectType,
  values: unknown,
): MiniappRawFieldValues {
  return projectValues(context.definitions[objectType], storedCustomFields(values));
}

export function ownerFieldsByObject(
  context: MiniappFieldPresentationContext,
  ownerCode: string | null | undefined,
): MiniappRawFieldValues | undefined {
  if (!ownerCode) return undefined;
  const owner = context.owners.get(ownerCode);
  if (!owner?.exists) return undefined;
  const values = projectValues(context.definitions.owner, owner.values);
  return Object.keys(values).length ? values : undefined;
}

export function batchFieldsByObject(
  context: MiniappFieldPresentationContext,
  batchId: string | null | undefined,
): { values?: MiniappRawFieldValues; searchKeys: string[] } {
  if (!batchId) return { searchKeys: [] };
  const batch = context.batches.get(batchId);
  if (!batch?.exists) return { searchKeys: [] };
  const values = projectValues(context.definitions.batch, batch.values);
  return {
    values: Object.keys(values).length ? values : undefined,
    searchKeys: searchableRawFieldKeys(context.definitions.batch, batch.values),
  };
}

export function productFieldsByObject(
  context: MiniappFieldPresentationContext,
  ownerCode: string | null | undefined,
  productId: string | null | undefined,
): { values?: MiniappRawFieldValues; order: string[]; searchKeys: string[] } {
  if (!ownerCode || !productId) return { order: [], searchKeys: [] };
  const owner = context.owners.get(ownerCode);
  const product = context.products.get(productId);
  if (!owner?.exists || !product?.exists || product.ownerCode !== ownerCode) return { order: [], searchKeys: [] };
  const values: MiniappRawFieldValues = {};
  for (const key of owner.productVisibleKeys) {
    const value = product.values[key];
    if (hasMiniappCustomFieldValue(value)) values[key] = value;
  }
  const order = Object.keys(values);
  const searchKeys = owner.productSearchableKeys.filter((key) =>
    hasMiniappCustomFieldValue(product.values[key]),
  );
  return { values: order.length ? values : undefined, order, searchKeys };
}

/** Stock product display：只取 owner effective display.viewFields ∩ visible ∩ active ∩ 有值。 */
export function stockProductFields(
  context: MiniappFieldPresentationContext,
  ownerCode: string | null | undefined,
  productId: string | null | undefined,
): { customFields: MiniappRawFieldValues; viewFields: string[] } {
  if (!ownerCode || !productId) return { customFields: {}, viewFields: [] };
  const owner = context.owners.get(ownerCode);
  const product = context.products.get(productId);
  if (!owner?.exists || !product?.exists || product.ownerCode !== ownerCode) {
    return { customFields: {}, viewFields: [] };
  }
  const customFields: MiniappRawFieldValues = {};
  const viewFields: string[] = [];
  for (const key of owner.productDisplayCfKeys) {
    if (!owner.productVisibleSet.has(key)) continue;
    const value = product.values[key];
    if (!hasMiniappCustomFieldValue(value)) continue;
    customFields[key] = value;
    viewFields.push(`cf:${key}`);
  }
  return { customFields, viewFields };
}

export function projectHeaderFields(
  context: MiniappFieldPresentationContext,
  objectType: 'outbound_header' | 'inbound_header',
  rawValues: unknown,
  ownerCode: string | null | undefined,
): { customFields: MiniappRawFieldValues; customFieldsByObject: { owner?: MiniappRawFieldValues } } {
  const customFields = ownCustomFields(context, objectType, rawValues);
  const owner = ownerFieldsByObject(context, ownerCode);
  return { customFields, customFieldsByObject: owner ? { owner } : {} };
}

export function projectLineFields<
  T extends 'outbound_line' | 'inbound_line',
>(
  context: MiniappFieldPresentationContext,
  input: {
    objectType: T;
    ownerCode?: string | null;
    productId?: string | null;
    batchId?: string | null;
    rawValues?: unknown;
  },
): {
  customFields: MiniappRawFieldValues;
  customFieldsByObject: { product?: MiniappRawFieldValues; batch?: MiniappRawFieldValues };
  customFieldOrderByObject: { product: string[] };
  customFieldSearchKeysByObject: { [K in T | 'product' | 'batch']: string[] };
} {
  const raw = storedCustomFields(input.rawValues);
  const customFields = projectValues(context.definitions[input.objectType], raw);
  const product = productFieldsByObject(context, input.ownerCode, input.productId);
  const batch = batchFieldsByObject(context, input.batchId);
  const byObject: { product?: MiniappRawFieldValues; batch?: MiniappRawFieldValues } = {};
  if (product.values) byObject.product = product.values;
  if (batch.values) byObject.batch = batch.values;
  const searchKeys = {
    [input.objectType]: searchableRawFieldKeys(context.definitions[input.objectType], raw),
    product: product.searchKeys,
    batch: batch.searchKeys,
  } as { [K in T | 'product' | 'batch']: string[] };
  return {
    customFields,
    customFieldsByObject: byObject,
    customFieldOrderByObject: { product: product.order },
    customFieldSearchKeysByObject: searchKeys,
  };
}

export function projectBucketCandidateFields(
  context: MiniappFieldPresentationContext,
  input: {
    ownerCode?: string | null;
    productId?: string | null;
    batchId?: string | null;
  },
): {
  customFieldsByObject: {
    product?: MiniappRawFieldValues;
    batch?: MiniappRawFieldValues;
    owner?: MiniappRawFieldValues;
  };
  customFieldOrderByObject: { product: string[] };
  customFieldSearchKeysByObject: { product: string[]; batch: string[] };
} {
  const product = productFieldsByObject(context, input.ownerCode, input.productId);
  const batch = batchFieldsByObject(context, input.batchId);
  const owner = ownerFieldsByObject(context, input.ownerCode);
  const byObject: {
    product?: MiniappRawFieldValues;
    batch?: MiniappRawFieldValues;
    owner?: MiniappRawFieldValues;
  } = {};
  if (product.values) byObject.product = product.values;
  if (batch.values) byObject.batch = batch.values;
  if (owner) byObject.owner = owner;
  return {
    customFieldsByObject: byObject,
    customFieldOrderByObject: { product: product.order },
    customFieldSearchKeysByObject: { product: product.searchKeys, batch: batch.searchKeys },
  };
}

export function projectStockAggregateRow(
  context: MiniappFieldPresentationContext,
  input: { ownerCode: string; productId: string | null | undefined },
): {
  customFields: MiniappRawFieldValues;
  customFieldsByObject: { owner?: MiniappRawFieldValues };
  display: { viewFields: string[] };
  matchedFields: [];
} {
  const product = stockProductFields(context, input.ownerCode, input.productId);
  const owner = ownerFieldsByObject(context, input.ownerCode);
  return {
    customFields: product.customFields,
    customFieldsByObject: owner ? { owner } : {},
    display: { viewFields: product.viewFields },
    matchedFields: [],
  };
}

export function projectStockBucketRow(
  context: MiniappFieldPresentationContext,
  input: { ownerCode: string; productId: string | null | undefined; batchId: string | null | undefined },
): {
  customFields: MiniappRawFieldValues;
  customFieldsByObject: { batch?: MiniappRawFieldValues; owner?: MiniappRawFieldValues };
  display: { viewFields: string[] };
  matchedFields: [];
} {
  const product = stockProductFields(context, input.ownerCode, input.productId);
  const owner = ownerFieldsByObject(context, input.ownerCode);
  const batch = batchFieldsByObject(context, input.batchId);
  const byObject: { batch?: MiniappRawFieldValues; owner?: MiniappRawFieldValues } = {};
  if (batch.values) byObject.batch = batch.values;
  if (owner) byObject.owner = owner;
  return {
    customFields: product.customFields,
    customFieldsByObject: byObject,
    display: { viewFields: product.viewFields },
    matchedFields: [],
  };
}

export async function readMiniappOutboundDocFields(
  db: Database,
  id: string,
): Promise<MiniappOutboundDocFields> {
  return db.readSnapshot(async (tx) => {
    const header = await tx.get(
      `SELECT id,owner_code AS ownerCode,custom_fields AS customFields
       FROM outbound_orders WHERE id=? AND source_del_flag=0`,
      [id],
    );
    if (!header) throw new AppError('NOT_FOUND', '出库单不存在', 404);
    const headerOwner = header.ownerCode == null ? null : String(header.ownerCode);
    const lines = await tx.all(
      `SELECT id,owner_code AS ownerCode,product_id AS productId,batch_id AS batchId,custom_fields AS customFields
       FROM outbound_lines WHERE order_id=? AND source_del_flag=0 ORDER BY line_position,id`,
      [id],
    );
    const asOf = isoDate((await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf'))?.asOf);
    const context = await loadMiniappFieldPresentationContext(tx, {
      ownerCodes: [headerOwner, ...lines.map((line) => (line.ownerCode == null ? null : String(line.ownerCode)))],
      productIds: lines.map((line) => (line.productId == null ? null : String(line.productId))),
      batchIds: lines.map((line) => (line.batchId == null ? null : String(line.batchId))),
    });
    const projectedHeader = projectHeaderFields(context, 'outbound_header', header.customFields, headerOwner);
    const projectedLines = lines.map((line) => {
      const ownerCode = line.ownerCode == null ? headerOwner : String(line.ownerCode);
      return {
        lineId: String(line.id),
        ...projectLineFields(context, {
          objectType: 'outbound_line',
          ownerCode,
          productId: line.productId == null ? null : String(line.productId),
          batchId: line.batchId == null ? null : String(line.batchId),
          rawValues: line.customFields,
        }),
      };
    });
    return miniappOutboundDocFieldsSchema.parse({
      documentType: 'outbound',
      documentId: String(header.id),
      asOf,
      header: projectedHeader,
      lines: projectedLines,
    });
  });
}

export async function readMiniappInboundDocFields(
  db: Database,
  id: string,
): Promise<MiniappInboundDocFields> {
  return db.readSnapshot(async (tx) => {
    const header = await tx.get(
      `SELECT id,owner_code AS ownerCode,custom_fields AS customFields
       FROM inbound_receipts WHERE id=? AND source_del_flag=0`,
      [id],
    );
    if (!header) throw new AppError('NOT_FOUND', '入库单不存在', 404);
    const headerOwner = header.ownerCode == null ? null : String(header.ownerCode);
    const lines = await tx.all(
      `SELECT l.id,l.owner_code AS ownerCode,l.product_id AS productId,l.batch_id AS batchId,l.custom_fields AS customFields
       FROM inbound_lines l
       WHERE l.receipt_id=? AND l.source_del_flag=0
       ORDER BY CASE WHEN LEFT(l.id, CHAR_LENGTH(l.receipt_id)+1)=CONCAT(l.receipt_id,'-') THEN l.id ELSE l.product_code END,l.id`,
      [id],
    );
    const asOf = isoDate((await tx.get('SELECT UTC_TIMESTAMP(3) AS asOf'))?.asOf);
    const context = await loadMiniappFieldPresentationContext(tx, {
      ownerCodes: [headerOwner, ...lines.map((line) => (line.ownerCode == null ? null : String(line.ownerCode)))],
      productIds: lines.map((line) => (line.productId == null ? null : String(line.productId))),
      batchIds: lines.map((line) => (line.batchId == null ? null : String(line.batchId))),
    });
    const projectedHeader = projectHeaderFields(context, 'inbound_header', header.customFields, headerOwner);
    const projectedLines = lines.map((line) => {
      const ownerCode = line.ownerCode == null ? headerOwner : String(line.ownerCode);
      return {
        lineId: String(line.id),
        ...projectLineFields(context, {
          objectType: 'inbound_line',
          ownerCode,
          productId: line.productId == null ? null : String(line.productId),
          batchId: line.batchId == null ? null : String(line.batchId),
          rawValues: line.customFields,
        }),
      };
    });
    return miniappInboundDocFieldsSchema.parse({
      documentType: 'inbound',
      documentId: String(header.id),
      asOf,
      header: projectedHeader,
      lines: projectedLines,
    });
  });
}
