import type { Database } from '../../db/mysql.ts';
import { p53CapabilityReady } from '../../db/schema-support.ts';
import { effectiveOwnerCapability } from '../owner-capability/service.ts';

/**
 * F-08：货主有效字段配置（全局 AND 货主）对库存列表列与导出的收口。
 *
 * 有效值 = 全局默认 AND 各货主档案（effectiveOwnerCapability 已按此口径合并）；
 * 目前库存行只暴露一个可配置业务字段：`externalCode`（品名/型号是身份字段，始终可见）。
 * 旧库（未应用 055）没有能力表：保持原行为，不额外阻断。
 */
export interface OwnerFieldAccess {
  /** 业务编码是否可在列表显示。 */
  visibleExternalCode: boolean;
  /** 业务编码是否可导出。 */
  exportableExternalCode: boolean;
}

const permissive: OwnerFieldAccess = { visibleExternalCode: true, exportableExternalCode: true };

export async function ownerFieldAccess(db: Database, ownerCodes: string[]): Promise<OwnerFieldAccess> {
  if (!ownerCodes.length) return permissive;
  if (!(await p53CapabilityReady(db))) return permissive;
  let visible = true;
  let exportable = true;
  for (const code of ownerCodes) {
    let fields;
    try {
      fields = (await effectiveOwnerCapability(db, code)).fields;
    } catch {
      // 历史/未建档货主没有能力档案：按默认（可见可导出）处理，不阻断历史对账。
      continue;
    }
    const field = fields.find((entry) => entry.fieldKey === 'externalCode');
    if (!field) continue;
    visible = visible && field.visible;
    exportable = exportable && field.exportable;
  }
  return { visibleExternalCode: visible, exportableExternalCode: exportable };
}

/** 配置了能力档案的货主（用于未显式传 owner 的导出/列表：只对已配置货主取交集）。 */
export async function capabilityConfiguredOwners(db: Database): Promise<string[]> {
  if (!(await p53CapabilityReady(db))) return [];
  const rows = await db.all('SELECT DISTINCT owner_code AS code FROM owner_capability_heads ORDER BY owner_code');
  return rows.map((row) => String(row.code));
}
