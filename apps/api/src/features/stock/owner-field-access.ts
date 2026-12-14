import { productFieldDefaults } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p53CapabilityReady } from '../../db/schema-support.ts';
import { effectiveOwnerCapability, productCustomDefinitions } from '../owner-capability/service.ts';

/**
 * F-08 + P19：货主有效字段配置（全局 AND 货主）对库存列表/客户图/导出/搜索的统一收口。
 *
 * 有效值 = 全局默认 AND 各货主档案（`effectiveOwnerCapability` 已按此口径合并）；
 * P19 起统一覆盖 externalCode、品类/包装/包装颜色/打包带颜色/单位与商品动态属性（`cf:<key>`）。
 * 只收紧不放宽；不触碰库存键/写链。旧库（未应用 055）没有能力表：保持默认口径，不额外阻断。
 */
export interface FieldPermissions {
  visible: Record<string, boolean>;
  searchable: Record<string, boolean>;
  exportable: Record<string, boolean>;
}

export interface OwnerFieldPermissionSet {
  /** 系统默认（未单独配置的货主按此口径）。 */
  defaults: FieldPermissions;
  /** 显式/已配置货主的交集（AND）；用于显式筛选的字段校验与全局列裁剪。 */
  combined: FieldPermissions;
  /** 已加载货主各自的 AND 结果；未列出的货主按 defaults 解释。 */
  byOwner: Map<string, FieldPermissions>;
}

export interface OwnerFieldAccess {
  /** 业务编码是否可在列表显示。 */
  visibleExternalCode: boolean;
  /** 业务编码是否可导出。 */
  exportableExternalCode: boolean;
}

/** 未传货主时参与交集判定的货主：只对已配置能力的货主取交集（未配置=系统默认）。 */
export async function capabilityConfiguredOwners(db: Database): Promise<string[]> {
  if (!(await p53CapabilityReady(db))) return [];
  const rows = await db.all('SELECT DISTINCT owner_code AS code FROM owner_capability_heads ORDER BY owner_code');
  return rows.map((row) => String(row.code));
}

/** 所有启用货主（显式筛选字段无货主范围时用于“任一货主关闭即不可搜”的保守判定）。 */
export async function activeOwnerCodes(db: Database): Promise<string[]> {
  const rows = await db.all('SELECT code FROM master_owners WHERE active=1 ORDER BY code');
  return rows.map((row) => String(row.code));
}

function emptyPermissions(): FieldPermissions {
  return { visible: {}, searchable: {}, exportable: {} };
}

function clonePermissions(value: FieldPermissions): FieldPermissions {
  return {
    visible: { ...value.visible },
    searchable: { ...value.searchable },
    exportable: { ...value.exportable },
  };
}

/** 系统默认（全局口径）：内置字段取 `productFieldDefaults`，动态字段取定义本身的 visible/searchable/exportable。 */
async function defaultFieldPermissions(db: Database): Promise<FieldPermissions> {
  const result = emptyPermissions();
  for (const field of productFieldDefaults) {
    result.visible[field.fieldKey] = field.visible;
    result.searchable[field.fieldKey] = field.searchable;
    result.exportable[field.fieldKey] = field.exportable;
  }
  let definitions: Awaited<ReturnType<typeof productCustomDefinitions>> = [];
  try {
    definitions = await productCustomDefinitions(db);
  } catch {
    // 旧库未应用自定义字段表：仅内置字段参与权限收口。
  }
  for (const definition of definitions) {
    if (!definition.active) continue;
    const key = `cf:${definition.fieldKey}`;
    result.visible[key] = true;
    result.searchable[key] = definition.searchable;
    result.exportable[key] = definition.exportable;
  }
  return result;
}

function andInto(target: FieldPermissions, source: FieldPermissions): void {
  for (const key of Object.keys(source.visible)) target.visible[key] = target.visible[key] !== false && source.visible[key] !== false;
  for (const key of Object.keys(source.searchable))
    target.searchable[key] = target.searchable[key] !== false && source.searchable[key] !== false;
  for (const key of Object.keys(source.exportable))
    target.exportable[key] = target.exportable[key] !== false && source.exportable[key] !== false;
}

/**
 * 读取货主字段权限：
 * - `defaults`：系统默认；
 * - `byOwner`：每个货主 = 默认 AND 该货主有效档案（load 失败/未知货主按默认）；
 * - `combined`：所有传入货主的 AND；未传货主时为系统默认。
 */
export async function loadFieldPermissions(
  db: Database,
  ownerCodes: string[] = [],
): Promise<OwnerFieldPermissionSet> {
  const defaults = await defaultFieldPermissions(db);
  const byOwner = new Map<string, FieldPermissions>();
  const combined = clonePermissions(defaults);
  if (!(await p53CapabilityReady(db))) return { defaults, combined, byOwner };
  for (const code of [...new Set(ownerCodes)]) {
    let fields;
    try {
      fields = (await effectiveOwnerCapability(db, code)).fields;
    } catch {
      // 历史/未建档/未知货主：按系统默认，不阻断历史对账。
      continue;
    }
    const owner = clonePermissions(defaults);
    for (const field of fields) {
      const key = field.fieldKey;
      owner.visible[key] = owner.visible[key] !== false && field.visible;
      owner.searchable[key] = owner.searchable[key] !== false && field.searchable;
      owner.exportable[key] = owner.exportable[key] !== false && field.exportable;
    }
    byOwner.set(code, owner);
    andInto(combined, owner);
  }
  return { defaults, combined, byOwner };
}

export function permissionsForOwner(set: OwnerFieldPermissionSet, ownerCode: string): FieldPermissions {
  return set.byOwner.get(ownerCode) ?? set.defaults;
}

/** 字段权限判定：字段不存在（未知/已停用自定义字段）按 false 处理。 */
export function fieldAllowed(
  permissions: FieldPermissions,
  kind: keyof FieldPermissions,
  fieldKey: string,
): boolean {
  const map = permissions[kind];
  return Object.prototype.hasOwnProperty.call(map, fieldKey) && map[fieldKey] !== false;
}

/** 字段是否存在于有效字段集合（内置或有效自定义字段）。 */
export function fieldKnown(permissions: FieldPermissions, fieldKey: string): boolean {
  return Object.prototype.hasOwnProperty.call(permissions.visible, fieldKey);
}

/** F-08：业务编码列表/导出权限（保持旧返回形态）。 */
export async function ownerFieldAccess(db: Database, ownerCodes: string[]): Promise<OwnerFieldAccess> {
  const set = await loadFieldPermissions(db, ownerCodes);
  return {
    visibleExternalCode: fieldAllowed(set.combined, 'visible', 'externalCode'),
    exportableExternalCode: fieldAllowed(set.combined, 'exportable', 'externalCode'),
  };
}
