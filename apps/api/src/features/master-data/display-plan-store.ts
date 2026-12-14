import {
  defaultStockDisplayPlan,
  stockDisplayPlanConfigSchema,
  type StockDisplayPlanConfig,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';

/**
 * P19 通用显示方案（060）只读访问层：
 * - `stock_display_plan_versions`（不可变版本，全局方案）+ `stock_display_plan_heads`（单行 head + revision）；
 * - 旧库（未应用 060）返回系统默认方案，不阻断历史读取/货主作业设置读取；
 * - 不触碰库存、流水、单据、审计口径。
 */
export interface GeneralDisplayPlanState {
  config: StockDisplayPlanConfig;
  /** 是否已有保存过的通用方案版本；false 表示当前使用系统默认。 */
  configured: boolean;
  versionId: string | null;
  versionNo: number | null;
  revision: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

export async function displayPlanReady(db: Database): Promise<boolean> {
  return Boolean(await db.get("SHOW TABLES LIKE 'stock_display_plan_heads'"));
}

function parseStoredConfig(value: unknown): StockDisplayPlanConfig {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return defaultStockDisplayPlan();
    }
  } else if (Buffer.isBuffer(raw)) {
    try {
      raw = JSON.parse(raw.toString('utf8'));
    } catch {
      return defaultStockDisplayPlan();
    }
  }
  const parsed = stockDisplayPlanConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : defaultStockDisplayPlan();
}

/** 读取当前生效的通用显示方案；无版本/旧库返回系统默认（revision=0, configured=false）。 */
export async function readGeneralDisplayPlan(db: Database): Promise<GeneralDisplayPlanState> {
  let row: Record<string, unknown> | undefined;
  try {
    // 单条只读查询；旧库（未应用 060）缺表时按系统默认，不阻断历史读取/能力解析。
    row = await db.get(
      `SELECT h.active_version_id AS versionId,h.revision,h.updated_at AS updatedAt,
        v.version_no AS versionNo,v.config_json AS configJson,v.created_by AS updatedBy
       FROM stock_display_plan_heads h
       JOIN stock_display_plan_versions v ON v.id=h.active_version_id
       WHERE h.id=1`,
    );
  } catch (error) {
    if ((error as { code?: string }).code === 'ER_NO_SUCH_TABLE')
      return {
        config: defaultStockDisplayPlan(),
        configured: false,
        versionId: null,
        versionNo: null,
        revision: 0,
        updatedAt: null,
        updatedBy: null,
      };
    throw error;
  }
  if (!row)
    return {
      config: defaultStockDisplayPlan(),
      configured: false,
      versionId: null,
      versionNo: null,
      revision: 0,
      updatedAt: null,
      updatedBy: null,
    };
  return {
    config: parseStoredConfig(row.configJson),
    configured: true,
    versionId: String(row.versionId),
    versionNo: Number(row.versionNo),
    revision: Number(row.revision),
    updatedAt: isoDate(row.updatedAt),
    updatedBy: String(row.updatedBy),
  };
}
