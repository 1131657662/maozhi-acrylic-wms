import type { Database } from '../../db/mysql.ts';
import type { Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { getVersion } from './repository.ts';
import { uploadCatalog } from './upload.ts';
import { uploadP24Catalog } from './p24-upload.ts';
import { activeRule, getRule } from './rules.ts';
import { p24CatalogReady } from '../../db/schema-support.ts';

export async function rebuildCandidate(db: Database, input: { versionId: number; key: string; actor: Actor }) {
  const version = await getVersion(db, input.versionId);
  if (version.isLegacy || !version.ownerCode)
    throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录已停止更新，不能重建', 422);
  const source = await db.get(
    'SELECT source_bytes,source_encoding,source_name,source_kind FROM catalog_versions WHERE version_id=?',
    [input.versionId],
  );
  if ((source?.source_kind !== 'upload' && source?.source_kind !== 'correction') || !Buffer.isBuffer(source.source_bytes))
    throw new AppError('CATALOG_REBUILD_UNAVAILABLE', '此版本没有可重建的上传原文，请重新上传完整文件', 422);
  if ((await p24CatalogReady(db)) && version.ruleId) {
    const rule = (await activeRule(db, version.ownerCode)) ?? (await getRule(db, version.ruleId));
    if (!rule) throw new AppError('CATALOG_RULE_INACTIVE', '导入规则不存在，不能重建候选', 409);
    return uploadP24Catalog(db, {
      ownerCode: version.ownerCode,
      bytes: source.source_bytes,
      fileName: String(source.source_name),
      importScope: version.importScope ?? 'full',
      ruleId: rule.ruleId,
      rebuildOfVersionId: input.versionId,
      key: input.key,
      actor: input.actor,
    });
  }
  return uploadCatalog(db, {
    ownerCode: version.ownerCode,
    bytes: source.source_bytes,
    encoding: String(source.source_encoding),
    fileName: String(source.source_name),
    rebuildOfVersionId: input.versionId,
    key: input.key,
    actor: input.actor,
  });
}
