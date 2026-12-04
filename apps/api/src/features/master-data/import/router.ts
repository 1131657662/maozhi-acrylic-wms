import { Router, raw } from 'express';
import { z } from 'zod';
import { masterImportKindSchema, type MasterImportKind } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { actorFrom, ok, requireRole } from '../../../middleware/http.ts';
import { AppError } from '../../../shared/errors.ts';
import { MASTER_IMPORT_RAW_LIMIT } from './constants.ts';
import { confirmMasterImport } from './confirm.ts';
import { previewMasterImport } from './preview.ts';
import { masterImportTemplate } from './template.ts';

function parseKind(value: unknown): MasterImportKind {
  const parsed = masterImportKindSchema.safeParse(value);
  if (!parsed.success) throw new AppError('MASTER_IMPORT_KIND_INVALID', '导入类型不正确', 422);
  return parsed.data;
}

function parseFileName(value: unknown): string {
  const fileName = typeof value === 'string' ? value.trim() : '';
  if (!fileName || fileName.length > 255)
    throw new AppError('MASTER_IMPORT_FILE_INVALID', '请选择完整的表格文件', 422);
  return fileName;
}

function parseJobId(value: unknown): string {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new AppError('MASTER_IMPORT_JOB_NOT_FOUND', '导入任务不存在或已清理，请重新上传并预览', 404);
  return parsed.data;
}

/**
 * P2-6 导入路由（挂在 /master/import，注册在 /:catalog 之前）：
 * 模板下载、上传预览、确认落库；三个端点仅管理员，沿用主数据 Web 同源渠道。
 */
export function masterImportRouter(db: Database): Router {
  const router = Router(),
    admin = requireRole('admin');
  router.get('/:kind/template', admin, async (req, res) => {
    const file = await masterImportTemplate(db, parseKind(req.params.kind));
    res.set('Cache-Control', 'no-store').attachment(file.fileName).type(file.mediaType).send(file.buffer);
  });
  router.post(
    '/:kind/preview',
    admin,
    raw({ type: 'application/octet-stream', limit: MASTER_IMPORT_RAW_LIMIT }),
    async (req, res) => {
      const kind = parseKind(req.params.kind);
      const fileName = parseFileName(req.query.fileName);
      if (!Buffer.isBuffer(req.body))
        throw new AppError('MASTER_IMPORT_FILE_INVALID', '请选择完整的表格文件', 422);
      ok(res, await previewMasterImport(db, kind, { fileName, bytes: req.body, actor: actorFrom(res) }));
    },
  );
  router.post('/:kind/:jobId/confirm', admin, async (req, res) => {
    const kind = parseKind(req.params.kind);
    const jobId = parseJobId(req.params.jobId);
    z.strictObject({}).parse(req.body ?? {});
    ok(res, await confirmMasterImport(db, kind, jobId, actorFrom(res)));
  });
  return router;
}
