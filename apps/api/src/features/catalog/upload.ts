import { type CatalogUploadResult, type OwnerCapabilityEffective } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';
import { parseCatalog } from './parse.ts';
import { contentHash, bytesHash, type CatalogEntry } from './hash.ts';
import { getVersion, insertEntries, nextOwnerVersionNo, ownerHead, readEntries } from './repository.ts';
import { catalogDiff, diffCounts } from './diff.ts';
import { projectUploadResult } from './upload-projection.ts';
import { persistedCatalogUploadResultSchema } from './read.ts';
import { effectiveOwnerCapability, loadOwnerPreferences } from '../owner-capability/service.ts';

export interface UploadCommand {
  ownerCode: string;
  bytes: Buffer;
  encoding: string;
  fileName: string;
  key: string;
  rebuildOfVersionId?: number;
  actor: Actor;
}
export async function uploadCatalog(db: Database, command: UploadCommand): Promise<CatalogUploadResult> {
  if (!(await p53CatalogReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '条码目录还未完成升级，请联系系统维护人员处理后再试', 409);
  const owner = await loadOwnerPreferences(db, command.ownerCode);
  if (!owner) throw new AppError('OWNER_NOT_FOUND', '货主不存在', 404);
  if (!owner.active) throw new AppError('OWNER_INACTIVE', '货主已停用，不能上传目录', 422);
  const effective = await effectiveOwnerCapability(db, command.ownerCode);
  if (!effective.catalog.enabled)
    throw new AppError('OWNER_CATALOG_DISABLED', '该货主已关闭条码目录', 422);
  const parsed = parseCatalog(command.bytes, command.encoding, effective.catalog);
  const entries = await mapProducts(db, command.ownerCode, parsed);
  const mappedCount = entries.filter((entry) => entry.productId).length;
  const unmappedCount = entries.length - mappedCount;
  const input = {
    ownerCode: command.ownerCode,
    sha: bytesHash(command.bytes),
    encoding: command.encoding,
    fileName: command.fileName,
    rebuildOfVersionId: command.rebuildOfVersionId ?? null,
  };
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    // 旧幂等结果兼容（T8 F-01）：归一旧格式版本时间后再校验；新结果照常由现行契约写入。
    const old = await replayCommand(tx, 'catalog.upload', command.key, input, command.actor, persistedCatalogUploadResultSchema);
    if (old) return projectUploadResult(tx, old);
    const digest = contentHash(entries);
    const match = await tx.get(
      `SELECT version_id,owner_version_no FROM catalog_versions
      WHERE owner_code=? AND is_legacy=0 AND content_sha256=? AND status<>'staging'
      ORDER BY version_id DESC LIMIT 1`,
      [command.ownerCode, digest],
    );
    const result =
      match && !command.rebuildOfVersionId
        ? await duplicate(tx, command, Number(match.version_id), {
            mappedCount,
            unmappedCount,
            capabilityVersionId: effective.versionId,
          })
        : await createCandidate(tx, {
            command,
            entries,
            digest,
            effective,
            mappedCount,
            unmappedCount,
          });
    await saveCommand(tx, 'catalog.upload', command.key, input, command.actor, result);
    return result;
  });
}

async function mapProducts(db: Database, ownerCode: string, entries: CatalogEntry[]): Promise<CatalogEntry[]> {
  const codes = [...new Set(entries.map((entry) => entry.sourceProductCode).filter((code): code is string => !!code))];
  if (!codes.length) return entries.map((entry) => ({ ...entry, productId: null }));
  const rows = await db.all(
    `SELECT id,external_code,owner_code FROM master_products
    WHERE source_del_flag=0 AND external_code IN (${codes.map(() => '?').join(',')})`,
    codes,
  );
  const own = new Map<string, string>();
  const other = new Set<string>();
  for (const row of rows) {
    const code = String(row.external_code);
    if (String(row.owner_code) === ownerCode) own.set(code, String(row.id));
    else other.add(code);
  }
  for (const code of codes) {
    if (!own.has(code) && other.has(code))
      throw new AppError(
        'CATALOG_OWNER_MISMATCH',
        `第 ${entries.findIndex((entry) => entry.sourceProductCode === code) + 1} 行商品编码属于其他货主，整版未导入`,
        422,
      );
  }
  return entries.map((entry) =>
    entry.sourceProductCode && own.has(entry.sourceProductCode)
      ? { ...entry, productId: own.get(entry.sourceProductCode)! }
      : { ...entry, productId: null },
  );
}

async function duplicate(
  db: Database,
  command: UploadCommand,
  id: number,
  input: { mappedCount: number; unmappedCount: number; capabilityVersionId: string | null },
): Promise<CatalogUploadResult> {
  return projectUploadResult(db, {
    uploadId: command.key,
    duplicate: true,
    matchedVersionId: id,
    message: `与第 ${id} 版内容一致`,
    version: null,
    ownerCode: command.ownerCode,
    ownerVersionNo: null,
    ...input,
  });
}
async function createCandidate(
  db: Database,
  input: {
    command: UploadCommand;
    entries: CatalogEntry[];
    digest: string;
    effective: OwnerCapabilityEffective;
    mappedCount: number;
    unmappedCount: number;
  },
): Promise<CatalogUploadResult> {
  const { command, entries, digest, effective } = input;
  if (command.rebuildOfVersionId) {
    const rebuilt = await getVersion(db, command.rebuildOfVersionId);
    ensure(rebuilt.ownerCode === command.ownerCode, 'CATALOG_OWNER_MISMATCH', '只能重建本货主的历史版本');
    ensure(rebuilt.contentSha256 === digest, 'CATALOG_REBUILD_MISMATCH', '二次确认的历史版本与当前文件内容不一致');
  }
  const base = await ownerHead(db, command.ownerCode);
  const counts = diffCounts(catalogDiff(base ? await readEntries(db, base.versionId) : [], entries));
  const ownerVersionNo = await nextOwnerVersionNo(db, command.ownerCode);
  const id = await insertCandidate(db, {
    command,
    entries,
    digest,
    base,
    counts,
    ownerVersionNo,
    capabilityVersionId: effective.versionId,
  });
  await insertEntries(db, id, entries);
  await db.run("UPDATE catalog_versions SET status='validated' WHERE version_id=?", [id]);
  const version = await getVersion(db, id);
  await auditUpload(db, {
    command,
    version,
    baseVersion: base?.versionId ?? null,
    mappedCount: input.mappedCount,
    unmappedCount: input.unmappedCount,
  });
  return {
    uploadId: command.key,
    duplicate: false,
    matchedVersionId: null,
    message: '完整目录已检查，请核对差异后发布',
    version,
    ownerCode: command.ownerCode,
    ownerVersionNo,
    capabilityVersionId: effective.versionId,
    mappedCount: input.mappedCount,
    unmappedCount: input.unmappedCount,
  };
}
interface CandidateRow {
  command: UploadCommand;
  entries: CatalogEntry[];
  digest: string;
  base: { versionId: number; revision: number } | null;
  counts: ReturnType<typeof diffCounts>;
  ownerVersionNo: number;
  capabilityVersionId: string | null;
}
async function insertCandidate(db: Database, input: CandidateRow): Promise<number> {
  await db.run(
    `INSERT INTO catalog_versions(upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
    base_version_id,base_revision,status,source_kind,source_name,source_encoding,
    source_sha256,content_sha256,parser_version,source_bytes,entry_count,spec_count,diff_json,actor,created_at)
    VALUES(?,?,?,0,?,?,?,'staging','upload',?,?,?,?,'txt-v1',?,?,?,?,?,UTC_TIMESTAMP(3))`,
    candidateValues(input),
  );
  return Number(
    (await db.get('SELECT version_id FROM catalog_versions WHERE upload_uuid=?', [input.command.key]))!.version_id,
  );
}
function candidateValues({ command, entries, digest, base, counts, ownerVersionNo, capabilityVersionId }: CandidateRow) {
  return [
    command.key,
    command.ownerCode,
    ownerVersionNo,
    capabilityVersionId,
    base?.versionId ?? null,
    base?.revision ?? 0,
    command.fileName,
    command.encoding,
    bytesHash(command.bytes),
    digest,
    command.bytes,
    entries.length,
    new Set(entries.map((e) => e.sourceSpec)).size,
    JSON.stringify(counts),
    command.actor.username,
  ];
}
async function auditUpload(
  db: Database,
  {
    command,
    version,
    baseVersion,
    mappedCount,
    unmappedCount,
  }: {
    command: UploadCommand;
    version: NonNullable<CatalogUploadResult['version']>;
    baseVersion: number | null;
    mappedCount: number;
    unmappedCount: number;
  },
) {
  await audit(db, command.actor, {
    action: 'catalog.upload',
    targetId: String(version.versionId),
    before: { activeVersion: baseVersion },
    after: {
      versionId: version.versionId,
      ownerCode: command.ownerCode,
      ownerVersionNo: version.ownerVersionNo,
      capabilityVersionId: version.capabilityVersionId,
      entryCount: version.entryCount,
      mappedCount,
      unmappedCount,
      contentSha256: version.contentSha256,
      rebuildOfVersionId: command.rebuildOfVersionId ?? null,
    },
  });
}
