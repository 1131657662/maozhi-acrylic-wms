import { Router } from 'express';
import {
  PRINT_BUTTONS,
  printJobAcceptedSchema,
  printJobSchema,
  printTemplatePublishSchema,
  sessionSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../middleware/http.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { createPrintContext, type PrintRuntime } from './runtime.ts';
import {
  createTemplate,
  listTemplates,
  publishTemplate,
  requirePrint,
  templateCatalog,
  updateTemplate,
  validateTemplateForApi,
} from './templates.ts';
import { getSettings, testSettings, updateSettings } from './settings.ts';
import {
  aliasImportTemplate,
  commitAliasImport,
  listAliases,
  previewAliasImport,
  saveAlias,
} from './aliases.ts';
import {
  cancelJob,
  createJob,
  downloadJobFile,
  getJob,
  listJobs,
  printableButtonList,
  reprintJob,
  retryJob,
  startPrintMaintenance,
  type JobCreateOutcome,
} from './jobs.ts';

function sendAccepted(res: Parameters<typeof ok>[0], outcome: JobCreateOutcome): void {
  if (outcome.kind === 'file') {
    const encoded = encodeURIComponent(outcome.fileName).replace(/['()]/g, escape);
    res.status(200);
    res.set('Content-Type', outcome.mediaType);
    res.set('Content-Disposition', `attachment; filename*=UTF-8''${encoded}`);
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Print-Job-Id', outcome.jobId);
    res.set('X-Print-Job-No', outcome.jobNo);
    res.send(outcome.bytes);
    return;
  }
  res.status(202).json({
    code: 'OK',
    message: '打印任务已创建',
    data: outcome.accepted,
    traceId: res.locals.traceId,
  });
}

export function printRouter(db: Database, origins: string[], runtime?: PrintRuntime): Router {
  const router = Router();
  const web = requireChannel('web', origins);
  const admin = requireRole('admin');
  let context: Promise<Awaited<ReturnType<typeof createPrintContext>>> | null = null;
  const ctx = () => (context ??= createPrintContext(db, runtime));
  // V-02：打印服务启动即注册统一维护任务（快照/文件 24h 清理，不依赖请求触发）。
  void ctx()
    .then((current) => {
      startPrintMaintenance(current);
    })
    .catch(() => undefined);
  const roleOf = (res: Parameters<typeof ok>[0]) => sessionSchema.parse(res.locals.session).role;

  // ---- 设置与连接检查（仅 admin；不返回/不接受 Token、内网地址、只读账号）----
  router.get('/print/settings', web, admin, async (_req, res) => ok(res, await getSettings(db, (await ctx()).jimu)));
  router.put('/print/settings', web, admin, async (req, res) =>
    ok(res, await updateSettings(db, req.body, actorFrom(res), (await ctx()).jimu)),
  );
  router.post('/print/settings/test', web, admin, async (_req, res) =>
    ok(res, await testSettings(db, (await ctx()).jimu, actorFrom(res))),
  );

  // ---- 入口注册表 / 中文字段目录 / 模板 ----
  router.get('/print/buttons', web, async (_req, res) => {
    await requirePrint(db);
    const result = printableButtonList();
    const counts = await db.all(
      'SELECT button_key,COUNT(*) AS n FROM print_templates WHERE enabled=1 AND published_version_id IS NOT NULL GROUP BY button_key',
    );
    const byKey = new Map(counts.map((row) => [String(row.button_key), Number(row.n)]));
    ok(res, {
      items: result.items.map((item) => {
        const templateCount = byKey.get(item.key) ?? 0;
        return { ...item, templateCount, available: templateCount > 0 };
      }),
    });
  });
  router.get('/print/catalog', web, async (_req, res) => {
    await requirePrint(db);
    ok(res, templateCatalog());
  });
  router.get('/print/templates', web, async (req, res) =>
    ok(res, await listTemplates(db, req.query, roleOf(res))),
  );
  router.post('/print/templates/validate', web, admin, async (req, res) => {
    const settings = await getSettings(db, (await ctx()).jimu);
    ok(
      res,
      await validateTemplateForApi(
        db,
        (await ctx()).jimu,
        req.body,
        settings.timeoutSeconds * 1000,
        actorFrom(res),
      ),
      '模板检查完成',
    );
  });
  router.post('/print/templates', web, admin, async (req, res) =>
    ok(res, await createTemplate(db, req.body, actorFrom(res))),
  );
  router.put('/print/templates/:id', web, admin, async (req, res) =>
    ok(res, await updateTemplate(db, String(req.params.id), req.body, actorFrom(res))),
  );
  router.post('/print/templates/:id/publish', web, admin, async (req, res) => {
    const settings = await getSettings(db, (await ctx()).jimu);
    ok(
      res,
      await publishTemplate(db, (await ctx()).jimu, String(req.params.id), actorFrom(res), settings.timeoutSeconds * 1000),
      '模板已发布',
    );
  });

  // ---- 任务 ----
  router.post('/print/jobs', web, async (req, res) =>
    sendAccepted(res, await createJob(db, req.body, req.get('idempotency-key'), actorFrom(res), runtime)),
  );
  router.get('/print/jobs', web, async (req, res) =>
    ok(res, await listJobs(db, req.query, actorFrom(res))),
  );
  router.get('/print/jobs/:id', web, async (req, res) =>
    ok(res, await getJob(db, String(req.params.id), actorFrom(res))),
  );
  router.get('/print/jobs/:id/file', web, async (req, res) => {
    const file = await downloadJobFile(db, String(req.params.id), actorFrom(res), runtime);
    const encoded = encodeURIComponent(file.fileName).replace(/['()]/g, escape);
    res.set('Content-Type', file.mediaType);
    res.set('Content-Disposition', `attachment; filename*=UTF-8''${encoded}`);
    res.set('Cache-Control', 'no-store');
    res.set('X-Content-Type-Options', 'nosniff');
    res.send(file.bytes);
  });
  router.post('/print/jobs/:id/retry', web, async (req, res) => {
    const id = String(req.params.id);
    const actor = actorFrom(res);
    const key = req.get('idempotency-key');
    if (key) {
      const replayed = await replayCommand(db, 'print.job.retry', key, { jobId: id }, actor, printJobAcceptedSchema);
      if (replayed) {
        res.status(202).json({ code: 'OK', message: '打印任务已重试', data: replayed, traceId: res.locals.traceId });
        return;
      }
    }
    const result = await retryJob(db, id, actor, runtime);
    if (key) await saveCommand(db, 'print.job.retry', key, { jobId: id }, actor, result);
    res.status(202).json({ code: 'OK', message: '已重试失败子项', data: result, traceId: res.locals.traceId });
  });
  router.post('/print/jobs/:id/reprints', web, async (req, res) =>
    sendAccepted(
      res,
      await reprintJob(db, String(req.params.id), req.body, req.get('idempotency-key'), actorFrom(res), runtime),
    ),
  );
  router.post('/print/jobs/:id/cancel', web, async (req, res) => {
    const id = String(req.params.id);
    const actor = actorFrom(res);
    const key = req.get('idempotency-key');
    if (key) {
      const replayed = await replayCommand(db, 'print.job.cancel', key, { jobId: id }, actor, printJobSchema);
      if (replayed) {
        ok(res, replayed, '已请求取消');
        return;
      }
    }
    const result = await cancelJob(db, id, actor);
    if (key) await saveCommand(db, 'print.job.cancel', key, { jobId: id }, actor, result);
    ok(res, result, '已请求取消');
  });

  // ---- 别名 ----
  router.get('/print/aliases/template', web, async (_req, res) => {
    await requirePrint(db);
    const bytes = await aliasImportTemplate();
    const encoded = encodeURIComponent('打印别名导入模板.xlsx').replace(/['()]/g, escape);
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.set('Content-Disposition', `attachment; filename*=UTF-8''${encoded}`);
    res.set('Cache-Control', 'no-store');
    res.send(bytes);
  });
  router.get('/print/aliases', web, async (req, res) => ok(res, await listAliases(db, req.query)));
  router.post('/print/aliases', web, admin, async (req, res) =>
    ok(res, await saveAlias(db, req.body, actorFrom(res), 'create')),
  );
  router.put('/print/aliases', web, admin, async (req, res) =>
    ok(res, await saveAlias(db, req.body, actorFrom(res), 'update')),
  );
  router.post('/print/aliases/import/preview', web, admin, async (req, res) =>
    ok(res, await previewAliasImport(db, req.body, actorFrom(res)), '预览检查完成'),
  );
  router.post('/print/aliases/import/commit', web, admin, async (req, res) =>
    ok(res, await commitAliasImport(db, req.body, actorFrom(res)), '导入完成'),
  );

  return router;
}

export { PRINT_BUTTONS, printTemplatePublishSchema };
