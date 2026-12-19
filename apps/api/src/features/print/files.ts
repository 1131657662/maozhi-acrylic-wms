import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PRINT_TEXT } from '@wms/contracts';
import { AppError } from '../../shared/errors.ts';
import { validateFileSignature } from './jimu.ts';

export interface StoredPrintFile {
  fileName: string;
  sha256: string;
  bytes: number;
  mediaType: string;
}

/**
 * 打印临时文件：仅使用服务端生成的 UUID 文件名（不接受任何用户路径），24 小时后由任务服务清理。
 * 下载与生成后都校验文件签名与 hash；不把路径、原始异常返回给浏览器。
 */
export class PrintFiles {
  constructor(readonly root: string) {}
  private pathFor(id: string, format: 'pdf' | 'xlsx'): string {
    if (!/^[a-f0-9-]{36}$/.test(id) || !['pdf', 'xlsx'].includes(format))
      throw new AppError('PRINT_FILE_INVALID', PRINT_TEXT.fileMissing, 409);
    return path.join(this.root, `${id}.${format}`);
  }
  async save(id: string, format: 'pdf' | 'xlsx', bytes: Buffer): Promise<StoredPrintFile> {
    const verified = validateFileSignature(format, bytes);
    if (!verified.ok) throw new AppError('PRINT_FILE_INVALID', PRINT_TEXT.fileSignatureInvalid, 422);
    const target = this.pathFor(id, format);
    const temp = `${target}.tmp`;
    await mkdir(this.root, { recursive: true });
    await writeFile(temp, bytes);
    await rename(temp, target);
    return {
      fileName: `${id}.${format}`,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: bytes.length,
      mediaType: verified.mediaType,
    };
  }
  async read(id: string, format: 'pdf' | 'xlsx', expectedSha: string, expectedBytes: number): Promise<Buffer> {
    const target = this.pathFor(id, format);
    let bytes: Buffer;
    try {
      const info = await stat(target);
      if (info.size !== expectedBytes) throw new Error('size');
      bytes = await readFile(target);
    } catch {
      throw new AppError('PRINT_FILE_MISSING', PRINT_TEXT.fileMissing, 409);
    }
    if (createHash('sha256').update(bytes).digest('hex') !== expectedSha)
      throw new AppError('PRINT_FILE_MISSING', PRINT_TEXT.fileMissing, 409);
    if (!validateFileSignature(format, bytes).ok)
      throw new AppError('PRINT_FILE_MISSING', PRINT_TEXT.fileMissing, 409);
    return bytes;
  }
  async remove(id: string, format: 'pdf' | 'xlsx'): Promise<void> {
    try {
      await rm(this.pathFor(id, format), { force: true });
    } catch {
      /* 清理失败不阻断下载/过期标记 */
    }
  }
}
