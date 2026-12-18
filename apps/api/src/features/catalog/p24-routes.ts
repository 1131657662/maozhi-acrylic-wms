import express, { type RequestHandler, type Router } from 'express';
import { z } from 'zod';
import {
  catalogCandidateClearMappingSchema,
  catalogCandidateGroupQuerySchema,
  catalogCandidateMappingSaveSchema,
  catalogCandidateSubmitInputSchema,
  catalogCorrectionCreateInputSchema,
  catalogCorrectionListQuerySchema,
  catalogImportRuleActivateInputSchema,
  catalogImportRuleCreateSchema,
  catalogImportRuleListQuerySchema,
  catalogRuleKeyImpactQuerySchema,
  catalogTemplateApplyInputSchema,
  catalogTemplateCreateInputSchema,
  catalogTemplateErrorsQuerySchema,
  catalogTemplateValidateQuerySchema,
  catalogUploadListQuerySchema,
  idSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireRole } from '../../middleware/http.ts';
import { AppError } from '../../shared/errors.ts';
import { activateImportRule, createImportRule, listImportRules, ruleKeyImpact } from './rules.ts';
import { listUploadTasks, uploadTaskResult } from './p24-tasks.ts';
import {
  candidateDetail,
  candidateGroupPage,
  clearCandidateMappings,
  saveCandidateMappings,
  submitCandidate,
} from './p24-candidates.ts';
import { applyTemplate, createTemplate, downloadTemplate, templateRunErrors, validateTemplate } from './p24-templates.ts';
import { correctionDetail, createCorrection, listCorrections } from './corrections.ts';

const versionId = z.coerce.number().int().positive();
const templateId = z.uuid();
const runId = z.uuid();
const rawBody = express.raw({ type: 'application/octet-stream', limit: '10mb' });

export function attachP24Routes(router: Router, db: Database, web: RequestHandler, enabled: boolean): void {
  const admin = requireRole('admin');
  // 货主版本化导入规则（读=登录；写=admin）。
  router.get('/catalog/import-rules', web, async (req, res) =>
    ok(res, await listImportRules(db, catalogImportRuleListQuerySchema.parse(req.query).ownerCode)),
  );
  router.post('/catalog/import-rules', web, admin, async (req, res) =>
    ok(
      res,
      await createImportRule(db, {
        input: catalogImportRuleCreateSchema.parse(req.body),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
  router.post('/catalog/import-rules/:ruleId/activate', web, admin, async (req, res) =>
    ok(
      res,
      await activateImportRule(db, {
        ruleId: z.uuid().parse(req.params.ruleId),
        input: catalogImportRuleActivateInputSchema.parse(req.body),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
  router.get('/catalog/import-rules/:ruleId/key-impact', web, async (req, res) =>
    ok(
      res,
      await ruleKeyImpact(db, {
        ruleId: z.uuid().parse(req.params.ruleId),
        ownerCode: catalogRuleKeyImpactQuerySchema.parse(req.query).ownerCode,
      }),
    ),
  );
  // 上传任务恢复列表与查询（成功/失败均可查；兼容旧幂等结果）。
  router.get('/catalog/uploads', web, async (req, res) =>
    ok(res, await listUploadTasks(db, catalogUploadListQuerySchema.parse(req.query))),
  );
  router.get('/catalog/uploads/:id', web, async (req, res) =>
    ok(res, await uploadTaskResult(db, z.uuid().parse(req.params.id), actorFrom(res).username)),
  );
  // 候选详情 / 来源组 / 映射草稿 / 提交。
  router.get('/catalog/candidates/:versionId', web, async (req, res) =>
    ok(res, await candidateDetail(db, versionId.parse(req.params.versionId), enabled)),
  );
  router.get('/catalog/candidates/:versionId/groups', web, async (req, res) =>
    ok(
      res,
      await candidateGroupPage(db, versionId.parse(req.params.versionId), catalogCandidateGroupQuerySchema.parse(req.query)),
    ),
  );
  router.post('/catalog/candidates/:versionId/mappings', web, async (req, res) =>
    ok(
      res,
      await saveCandidateMappings(db, {
        versionId: versionId.parse(req.params.versionId),
        input: catalogCandidateMappingSaveSchema.parse(req.body),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
  router.post('/catalog/candidates/:versionId/clear-mapping', web, admin, async (req, res) =>
    ok(
      res,
      await clearCandidateMappings(db, {
        versionId: versionId.parse(req.params.versionId),
        input: catalogCandidateClearMappingSchema.parse(req.body),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
  router.post('/catalog/candidates/:versionId/submit', web, async (req, res) =>
    ok(
      res,
      await submitCandidate(db, {
        versionId: versionId.parse(req.params.versionId),
        input: catalogCandidateSubmitInputSchema.parse(req.body),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
  // 模板生成/下载/校验/应用/错误清单。
  router.post('/catalog/candidates/:versionId/templates', web, async (req, res) =>
    ok(
      res,
      await createTemplate(db, {
        versionId: versionId.parse(req.params.versionId),
        input: catalogTemplateCreateInputSchema.parse(req.body),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
  router.get('/catalog/candidates/:versionId/templates/:templateId/download', web, async (req, res) => {
    const format = z.enum(['xlsx', 'csv']).default('xlsx').parse(req.query.format);
    const file = await downloadTemplate(db, {
      versionId: versionId.parse(req.params.versionId),
      templateId: templateId.parse(req.params.templateId),
      format,
    });
    res.set('Cache-Control', 'private, no-store');
    res.set('Content-Type', file.contentType);
    res.attachment(file.fileName);
    res.send(file.bytes);
  });
  router.post(
    '/catalog/candidates/:versionId/templates/:templateId/validate',
    web,
    rawBody,
    async (req, res) => {
      if (!Buffer.isBuffer(req.body)) throw new AppError('CATALOG_IMPORT_INVALID', '请选择填写后的模板文件', 422);
      const query = catalogTemplateValidateQuerySchema.parse(req.query);
      ok(
        res,
        await validateTemplate(db, {
          versionId: versionId.parse(req.params.versionId),
          templateId: templateId.parse(req.params.templateId),
          fileName: query.fileName,
          bytes: req.body,
          key: z.uuid().parse(req.get('Idempotency-Key')),
          actor: actorFrom(res),
        }),
      );
    },
  );
  router.post('/catalog/candidates/:versionId/templates/:templateId/apply', web, async (req, res) =>
    ok(
      res,
      await applyTemplate(db, {
        versionId: versionId.parse(req.params.versionId),
        templateId: templateId.parse(req.params.templateId),
        input: catalogTemplateApplyInputSchema.parse(req.body),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
  router.get('/catalog/candidates/:versionId/template-runs/:runId/errors', web, async (req, res) => {
    const format = catalogTemplateErrorsQuerySchema.parse(req.query).format;
    const result = await templateRunErrors(db, {
      versionId: versionId.parse(req.params.versionId),
      runId: runId.parse(req.params.runId),
      format,
    });
    if (format === 'json') {
      ok(res, result);
      return;
    }
    const file = result as { bytes: Buffer; fileName: string; contentType: string };
    res.set('Cache-Control', 'private, no-store');
    res.set('Content-Type', file.contentType);
    res.attachment(file.fileName);
    res.send(file.bytes);
  });
  // 已发布纠错（admin 写；读=登录）。
  router.post('/catalog/versions/:versionId/corrections', web, admin, async (req, res) =>
    ok(
      res,
      await createCorrection(db, {
        versionId: versionId.parse(req.params.versionId),
        input: catalogCorrectionCreateInputSchema.parse(req.body),
        key: z.uuid().parse(req.get('Idempotency-Key')),
        actor: actorFrom(res),
      }),
    ),
  );
  router.get('/catalog/versions/:versionId/corrections', web, async (req, res) =>
    ok(
      res,
      await listCorrections(db, versionId.parse(req.params.versionId), catalogCorrectionListQuerySchema.parse(req.query)),
    ),
  );
  router.get('/catalog/corrections/:id', web, async (req, res) =>
    ok(res, await correctionDetail(db, idSchema.parse(req.params.id), enabled)),
  );
}
