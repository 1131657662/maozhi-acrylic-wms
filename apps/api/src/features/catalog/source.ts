import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';

export interface CatalogSource {
  versionId: number;
  bytes: Buffer;
  name: string;
  encoding: string;
  sha256: string;
}

/** 原文件下载（owner/legacy 版本均可读）：只读 source_bytes，不推导、不改写。 */
export async function readCatalogSource(db: Database, versionId: number): Promise<CatalogSource> {
  const row = await db.get(
    `SELECT version_id,source_bytes,source_name,source_encoding,source_sha256 FROM catalog_versions
    WHERE version_id=? AND status<>'staging'`,
    [versionId],
  );
  if (!row || !Buffer.isBuffer(row.source_bytes) || row.source_bytes.length === 0)
    throw new AppError('CATALOG_VERSION_UNAVAILABLE', '该目录版本没有可下载的原始文件', 404);
  return {
    versionId: Number(row.version_id),
    bytes: row.source_bytes,
    name: String(row.source_name),
    encoding: String(row.source_encoding),
    sha256: String(row.source_sha256),
  };
}

/** 文件名安全化：只保留字母/数字/汉字/点/短横/下划线，避免响应头注入。 */
export function safeDownloadName(name: string): string {
  const cleaned = name.replace(/[^\w.\-\u4e00-\u9fa5]/g, '_').slice(0, 120);
  return cleaned || 'catalog.txt';
}
