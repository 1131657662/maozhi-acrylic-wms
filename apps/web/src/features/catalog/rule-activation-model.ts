import type { z } from 'zod';
import type { catalogImportRuleActivateResultSchema } from '@wms/contracts';

/** F-05：来源键迁移冲突原因中文（不展示库值/productId）。 */
export const keyMigrationConflictReasonLabels: Record<string, string> = {
  product_conflict: '同一新组内旧映射指向不同商品',
  mixed_mapping: '同一新组内混合已映射与未映射',
  invalid_target: '旧映射目标已失效或不属于当前货主',
  existing_memory_conflict: '新键在全局映射记忆中已有不同目标',
};

export function keyMigrationConflictReasonLabel(reason: string): string {
  return keyMigrationConflictReasonLabels[reason] ?? '冲突原因待核实';
}

/** 冲突样例的来源信息展示（字段键映射为中文；未知字段键原样显示，不显示内部键哈希/商品 UUID）。 */
export function keyImpactSourceFieldsText(
  fields: Record<string, string | null>,
  labels: Record<string, string>,
): string {
  const text = Object.entries(fields)
    .map(([key, value]) => `${labels[key] ?? key}：${value ?? '—'}`)
    .join(' · ');
  return text || '来源信息缺失';
}

export type CatalogRuleActivateResult = z.infer<typeof catalogImportRuleActivateResultSchema>;

/**
 * 启用规则后的迁移/跳过结果摘要（F-05）：
 * - 确认迁移且来源键变化：显示实际迁移与冲突/无映射/不可计算计数；
 * - 未确认迁移：显示跳过计数与冲突提示（不把启用做成自动迁移）；
 * - 旧候选过期、等价确认保留映射分别提示，不混淆。
 */
export function ruleActivationOutcome(
  result: CatalogRuleActivateResult,
  ruleLabel: string,
): { title: string; lines: string[]; warning: boolean } {
  const impact = result.mappingImpact;
  const km = impact.keyMigration;
  const title = `${ruleLabel} 已启用${
    impact.sourceKeyDefinitionChanged ? (km.executed ? '（已确认迁移旧映射）' : '（未确认迁移，已跳过旧映射）') : ''
  }`;
  const lines: string[] = [];
  if (impact.sourceKeyDefinitionChanged) {
    lines.push(
      km.executed
        ? `已迁移无冲突旧映射：${km.migratedGroups} 组 / ${km.migratedBarcodes} 条码；冲突未迁移 ${km.conflictGroups} 组 / ${km.conflictBarcodes} 条码。`
        : `未确认迁移：跳过可迁移旧映射 ${km.skippedGroups} 组 / ${km.skippedBarcodes} 条码；冲突 ${km.conflictGroups} 组 / ${km.conflictBarcodes} 条码。`,
    );
    if (km.migratedGroups !== km.safeGroups && km.executed)
      lines.push(`可安全迁移共 ${km.safeGroups} 组 / ${km.safeBarcodes} 条码，实际迁移 ${km.migratedGroups} 组。`);
    lines.push(
      `新组无旧映射 ${km.unmappedGroups} 组 / ${km.unmappedBarcodes} 条码（不自动给商品）；不可计算 ${km.unmappableGroups} 组 / ${km.unmappableBarcodes} 条码（缺少来源信息，不猜测）。`,
    );
    if (km.conflictGroups > 0)
      lines.push(
        `冲突组 ${km.conflictGroups} 组 / ${km.conflictBarcodes} 条码未自动迁移，请到来源商品对应或模板中人工核对。`,
      );
  } else {
    lines.push('来源键定义未变化，未执行映射迁移。');
  }
  if (impact.confirmedEquivalent) lines.push('已确认规则等价：保留既有映射。');
  if (impact.staleCandidates > 0)
    lines.push(`旧候选 ${impact.staleCandidates} 个已标记为过期，需重新核对或重建。`);
  return {
    title,
    lines,
    warning: impact.sourceKeyDefinitionChanged || impact.staleCandidates > 0,
  };
}
