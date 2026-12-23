import { randomUUID } from 'node:crypto';
import type { MasterCatalog, CreateMasterItem, UpdateMasterItem, CustomFieldsValue } from '@wms/contracts';
import { masterCreateSchema, masterItemSchema, hasGeneratedMasterCode } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { catalogTable, activeMaster, canonicalCatalog } from './catalogs.ts';
import { editableColumns, validateMasterFields, masterItem } from './fields.ts';
import { assertMasterUnused } from './references.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { readMasterItem } from './read.ts';
import { insertGeneratedMaster } from './code-allocation.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { refreshMasterSearchText } from './search-text-write.ts';
import { customFieldsJson, resolveCustomFieldValues } from '../custom-fields/values.ts';
import { syncCustomFieldIndex } from '../custom-fields/index-store.ts';
import { productRequiredIssues } from '../owner-capability/service.ts';
import { assertProductOptionValues } from './options/service.ts';
export { listMasterItems, readMasterItem } from './read.ts';

interface ProductIdentity {
  ownerCode: string;
  name: string;
  model: string | null;
  externalCode?: string | null;
}

/**
 * 商品 SKU 身份（P2-1）：同货主内品名 + 规格唯一；外部编码非空时货主内唯一。
 * 调用方已持有库存写入锁（lockInventoryWriter），检查与写入在同一事务内，配合 034 的唯一键兜底。
 */
async function assertProductIdentityFree(db: Database, next: ProductIdentity, exceptCode?: string): Promise<void> {
  const suffix = exceptCode ? ' AND code<>?' : '';
  const tail = exceptCode ? [exceptCode] : [];
  // 历史行可能没有规格（002 首次导入）：空规格不参与 SKU 唯一判定，与 034 的唯一键 NULL 语义一致。
  if (next.model) {
    const duplicate = await db.get(
      `SELECT code FROM master_products WHERE owner_code=? AND name=? AND COALESCE(model,'')=COALESCE(?,'')${suffix} LIMIT 1`,
      [next.ownerCode, next.name, next.model, ...tail],
    );
    if (duplicate) throw new AppError('PRODUCT_SKU_EXISTS', '该货主下已存在相同品名与规格的商品', 422);
  }
  if (!next.externalCode) return;
  const taken = await db.get(
    `SELECT code,name,model FROM master_products WHERE owner_code=? AND external_code=?${suffix} LIMIT 1`,
    [next.ownerCode, next.externalCode, ...tail],
  );
  if (taken)
    throw new AppError(
      'PRODUCT_EXTERNAL_CODE_EXISTS',
      `该货主下外部编码已被「${String(taken.name)}」占用`,
      422,
      { code: taken.code, name: taken.name, model: taken.model ?? null },
    );
}

function productOwnerCode(input: { ownerCode?: string }): string {
  if (!input.ownerCode) throw new AppError('PRODUCT_OWNER_REQUIRED', '商品必须选择货主', 422);
  return input.ownerCode;
}

async function saveFields(
  db: Database,
  target: { catalog: MasterCatalog; code: string },
  input: CreateMasterItem | UpdateMasterItem,
) {
  const { catalog, code } = target;
  if (catalog === 'products' && input.categoryCode) await activeMaster(db, 'categories', input.categoryCode);
  const values: (string | number | null)[] = [],
    assignments: string[] = [];
  for (const [field, column] of Object.entries(editableColumns[catalog])) {
    const value = (input as Record<string, unknown>)[field];
    if (value !== undefined) {
      assignments.push(`${column}=?`);
      values.push(typeof value === 'boolean' ? Number(value) : (value as string | number | null));
    }
  }
  if (assignments.length)
    await db.run(`UPDATE ${catalogTable(catalog)} SET ${assignments.join(',')} WHERE code=?`, [...values, code]);
  await refreshMasterSearchText(db, catalog, code);
}
/**
 * P2-1 T2-4：空字符串的外部编码/单位归一为 NULL。
 * 否则第二个商品的 external_code='' 会撞上 (owner_code, external_code) 唯一键被误判 422。
 */
function normalizeProductFields<T extends { externalCode?: string | null; unit?: string | null }>(input: T): T {
  const next = { ...input };
  if (next.externalCode === '') next.externalCode = null;
  if (next.unit === '') next.unit = null;
  return next;
}

/** 自定义字段（P2-4）：只有商品与货主有字段定义；其他资料类型不支持。 */
function customFieldObjectType(catalog: MasterCatalog): 'product' | 'owner' | null {
  if (catalog === 'products') return 'product';
  if (catalog === 'owners') return 'owner';
  return null;
}

/**
 * 校验并落库自定义字段值：新建时 `previous=null`（必填缺失 422）；更新时传原值以保留停用字段历史值。
 * 未提交 `customFields` 的更新不改该列；提交空对象则清空启用字段（停用字段仍保留）。
 */
async function saveCustomFields(
  db: Database,
  catalog: MasterCatalog,
  code: string,
  input: CreateMasterItem | UpdateMasterItem,
  previous: CustomFieldsValue | null,
  force: boolean,
): Promise<void> {
  const objectType = customFieldObjectType(catalog);
  if (!objectType) return;
  if (!force && input.customFields === undefined) return;
  const value = await resolveCustomFieldValues(db, objectType, input.customFields, previous);
  await db.run(`UPDATE ${catalogTable(catalog)} SET custom_fields=? WHERE code=?`, [customFieldsJson(value), code]);
  // P2-5：字段值与搜索索引同一事务。商品用内部 UUID 作 object_id，货主没有 UUID 身份用 code。
  const objectId =
    objectType === 'product' ? String((await db.get('SELECT id FROM master_products WHERE code=?', [code]))?.id ?? code) : code;
  await syncCustomFieldIndex(db, objectType, objectId, value);
}

/** P5-3：只对已配置作业设置的货主执行商品新必填；隐藏字段/未配置字段不阻断。 */
async function assertOwnerRequiredProductFields(db: Database, ownerCode: string, code: string): Promise<void> {
  const row = await db.get('SELECT * FROM master_products WHERE code=?', [code]);
  if (!row) return;
  const item = masterItem(row, 'products') as Record<string, unknown>;
  const issues = await productRequiredIssues(
    db,
    ownerCode,
    item,
    (item.customFields ?? {}) as Record<string, unknown>,
  );
  if (issues.length)
    throw new AppError('OWNER_FIELD_REQUIRED', issues[0]!.reason, 422, { issues });
}

export async function createMasterItem(
  db: Database,
  catalog: MasterCatalog,
  input: CreateMasterItem,
  actor: Actor,
  key?: string,
) {
  catalog = canonicalCatalog(catalog);
  input = normalizeProductFields(masterCreateSchema(catalog).parse(input));
  validateMasterFields(catalog, input);
  const product = catalog === 'products';
  const ownerCode = product ? productOwnerCode(input) : undefined;
  try {
    return await db.transaction(async (tx) => {
      await lockInventoryWriter(tx);
      const payload = { catalog, ...input };
      const replay = key ? await replayCommand(tx, 'master.create', key, payload, actor, masterItemSchema) : undefined;
      if (replay) return replay;
      // P11-9：商品四字段的新值必须是启用字典项（旧库未应用 058 时降级为自由文本，不做校验）。
      if (product) await assertProductOptionValues(tx, input, null);
      let code: string;
      if (product) {
        // 商品身份 = 货主 + 品名 + 规格；id 是内部 UUID，code 只是内部兼容别名（新商品等于 id）。
        await activeMaster(tx, 'owners', ownerCode!);
        await assertProductIdentityFree(tx, {
          ownerCode: ownerCode!,
          name: input.name,
          model: input.model ?? null,
          externalCode: input.externalCode ?? null,
        });
        const id = randomUUID();
        code = input.code ?? id;
        await tx.run(
          `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at)
          VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
          [code, id, ownerCode!, input.name],
        );
      } else {
        code = hasGeneratedMasterCode(catalog) ? await insertGeneratedMaster(tx, catalog, input.name) : input.code!;
        if (!hasGeneratedMasterCode(catalog))
          await tx.run(
            `INSERT INTO ${catalogTable(catalog)}(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
            [code, input.name],
          );
      }
      if (catalog === 'products')
        await tx.run("UPDATE master_products SET origin_kind='local',inventory_eligible=1 WHERE code=?", [code]);
      await saveFields(tx, { catalog, code }, input);
      await saveCustomFields(tx, catalog, code, input, null, true);
      if (catalog === 'products') await assertOwnerRequiredProductFields(tx, ownerCode!, code);
      const after = await readMasterItem(tx, catalog, code);
      await audit(tx, actor, { action: 'master.create', targetId: `${catalog}:${code}`, before: null, after });
      if (key) await saveCommand(tx, 'master.create', key, payload, actor, after);
      return after;
    });
  } catch (error) {
    return masterWriteError(error);
  }
}
export async function updateMasterItem(
  db: Database,
  catalog: MasterCatalog,
  code: string,
  input: UpdateMasterItem,
  actor: Actor,
) {
  catalog = canonicalCatalog(catalog);
  input = normalizeProductFields(input);
  validateMasterFields(catalog, input);
  try {
    return await db.transaction(async (tx) => {
      await lockInventoryWriter(tx);
      const row = await tx.get(`SELECT * FROM ${catalogTable(catalog)} WHERE code=? AND source_del_flag=0 FOR UPDATE`, [
        code,
      ]);
      if (!row) throw new AppError('NOT_FOUND', '资料不存在', 404);
      if (catalog === 'products' && row.source_kind === 'sku-spec')
        throw new AppError('PRODUCT_CATALOG_ONLY', '这是条码目录中的规格，不能在库存商品档案中修改。请到条码目录核对。', 422);
      const before = masterItem(row, catalog);
      if (catalog === 'owners' && input.active === false && Number(row.is_default) === 1)
        throw new AppError('DEFAULT_OWNER_REQUIRED', '默认货主不能停用', 422);
      if (catalog === 'products') {
        // 未变动的历史自由文本豁免；只校验本次新填/变更的值（P11-9）。
        await assertProductOptionValues(tx, input, row);
        // 货主与 UUID 身份不可改：不提供入口，尝试修改一律 422（P2_SPEC §3.2）。
        if (input.ownerCode !== undefined && input.ownerCode !== String(row.owner_code))
          throw new AppError('PRODUCT_OWNER_IMMUTABLE', '商品所属货主不可修改', 422);
        if (input.id !== undefined && input.id !== String(row.id))
          throw new AppError('PRODUCT_ID_IMMUTABLE', '商品身份信息不可修改', 422);
        const model = input.model === undefined ? (before.model ?? null) : input.model;
        // 规格必填只约束新增与显式修改；历史行（002 首次导入）没有规格时不因改名/停用被拦。
        if (!model && input.model !== undefined) throw new AppError('PRODUCT_MODEL_REQUIRED', '商品规格不能为空', 422);
        await assertProductIdentityFree(
          tx,
          {
            ownerCode: String(row.owner_code),
            name: input.name ?? before.name,
            model,
            externalCode: input.externalCode === undefined ? (before.externalCode ?? null) : input.externalCode,
          },
          code,
        );
      }
      if (input.active === false) await assertMasterUnused(tx, catalog, code);
      if (
        catalog === 'categories' &&
        input.active === false &&
        (await tx.get('SELECT code FROM master_products WHERE category_code=? LIMIT 1', [code]))
      )
        throw new AppError('CATEGORY_IN_USE', '分类已被商品引用，不能停用', 422);
      await tx.run(`UPDATE ${catalogTable(catalog)} SET name=?,active=?,updated_at=UTC_TIMESTAMP(3) WHERE code=?`, [
        input.name ?? before.name,
        Number(input.active ?? before.active),
        code,
      ]);
      await saveFields(tx, { catalog, code }, input);
      await saveCustomFields(tx, catalog, code, input, before.customFields ?? null, false);
      if (catalog === 'products') await assertOwnerRequiredProductFields(tx, String(row.owner_code), code);
      const after = await readMasterItem(tx, catalog, code);
      await audit(tx, actor, { action: 'master.update', targetId: `${catalog}:${code}`, before, after });
      return after;
    });
  } catch (error) {
    return masterWriteError(error);
  }
}
function masterWriteError(error: unknown): never {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    if (error.code === 'ER_DUP_ENTRY') {
      const detail = 'message' in error ? String(error.message) : '';
      // 034 的唯一键兜底：并发或软删历史行命中时给出与业务提示一致的中文原因。
      if (detail.includes('product_sku_identity_uq'))
        throw new AppError('PRODUCT_SKU_EXISTS', '该货主下已存在相同品名与规格的商品', 422);
      if (detail.includes('product_external_code_uq'))
        throw new AppError('PRODUCT_EXTERNAL_CODE_EXISTS', '该货主下外部编码已被占用', 422);
      throw new AppError('MASTER_CODE_EXISTS', '资料编码已存在', 422);
    }
    if (error.code === 'ER_CHECK_CONSTRAINT_VIOLATED')
      throw new AppError('MASTER_FIELD_INVALID', '资料内容或库存预警范围不正确', 422);
  }
  throw error;
}
