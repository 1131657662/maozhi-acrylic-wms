import type { Database } from '../../db/mysql.ts';

/**
 * 候选 stale 落地（P24_SPEC §8.1/§8.2）：
 * - 目录 head 变化（发布/纠错发布）后，同货主未发布 P24 候选的 base_version_id/base_revision 不再匹配新 head → workflow_stage='stale'；
 * - 规则激活/取代后，引用非当前生效规则的未发布 P24 候选 → workflow_stage='stale'。
 * 不误伤新 head 上创建的候选，不修改已发布/已放弃/旧全局版本；`parsing`/`parse_failed` 由 catalog_import_tasks 表达。
 */
export async function markStaleCandidatesOnHeadChange(
  tx: Database,
  ownerCode: string,
  newHeadVersionId: number,
  newHeadRevision: number,
): Promise<number> {
  const result = await tx.run(
    `UPDATE catalog_versions v SET workflow_stage='stale'
     WHERE v.owner_code=? AND v.is_legacy=0 AND v.status='validated'
       AND (v.content_schema_version='p24-content-v1' OR v.rule_id IS NOT NULL OR v.import_scope IS NOT NULL)
       AND COALESCE(v.workflow_stage,'')<>'stale'
       AND NOT EXISTS (SELECT 1 FROM catalog_candidate_abandons a WHERE a.version_id=v.version_id)
       AND (v.base_version_id IS NULL OR v.base_version_id<>? OR v.base_revision<>?)`,
    [ownerCode, newHeadVersionId, newHeadRevision],
  );
  return result.changes;
}

export async function markStaleCandidatesOnRuleChange(
  tx: Database,
  ownerCode: string,
  activeRuleId: string,
): Promise<number> {
  const result = await tx.run(
    `UPDATE catalog_versions v SET workflow_stage='stale'
     WHERE v.owner_code=? AND v.is_legacy=0 AND v.status='validated'
       AND (v.content_schema_version='p24-content-v1' OR v.rule_id IS NOT NULL OR v.import_scope IS NOT NULL)
       AND v.rule_id IS NOT NULL AND v.rule_id<>?
       AND COALESCE(v.workflow_stage,'')<>'stale'
       AND NOT EXISTS (SELECT 1 FROM catalog_candidate_abandons a WHERE a.version_id=v.version_id)`,
    [ownerCode, activeRuleId],
  );
  return result.changes;
}
