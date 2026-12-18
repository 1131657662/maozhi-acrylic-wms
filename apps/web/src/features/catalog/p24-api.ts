import { z } from 'zod';
import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  catalogCandidateDetailSchema,
  catalogCandidateGroupPageSchema,
  catalogCandidateGroupQuerySchema,
  catalogCandidateMappingSaveResultSchema,
  catalogCandidateClearMappingResultSchema,
  catalogCandidateClearMappingSchema,
  catalogCandidateSubmitResultSchema,
  catalogCandidateSubmitInputSchema,
  catalogCorrectionDetailSchema,
  catalogCorrectionListSchema,
  catalogImportRuleListSchema,
  catalogImportRuleSchema,
  catalogImportRuleActivateResultSchema,
  catalogRuleKeyImpactSchema,
  catalogPublishInputSchema,
  catalogPublishResultSchema,
  catalogP24UploadResultSchema,
  catalogTemplateApplyResultSchema,
  catalogTemplateCreateResultSchema,
  catalogTemplateCreateInputSchema,
  catalogTemplateErrorsSchema,
  catalogTemplateValidationSchema,
  catalogUploadListSchema,
  type CatalogCandidateMappingSaveInput,
  type CatalogCandidateMappingSaveResult,
  type CatalogCorrectionCreateInput,
  type CatalogCorrectionDetail,
  type CatalogImportRuleCreate,
  type CatalogImportRuleActivateInput,
  type CatalogP24UploadResult,
  type CatalogTemplateApplyInput,
  type CatalogTemplateApplyResult,
  type CatalogTemplateCreateResult,
  type CatalogTemplateErrors,
  type CatalogTemplateValidation,
} from '@wms/contracts';
import { request } from '../../api/client';
import { ownerQuery } from './keys';

export const catalogP24Paths = {
  rules: '/catalog/import-rules',
  ruleActivate: (ruleId: string) => `/catalog/import-rules/${ruleId}/activate`,
  uploads: '/catalog/uploads',
  candidate: (versionId: number) => `/catalog/candidates/${versionId}`,
  candidateSubmit: (versionId: number) => `/catalog/candidates/${versionId}/submit`,
  candidateGroups: (versionId: number) => `/catalog/candidates/${versionId}/groups`,
  candidateMappings: (versionId: number) => `/catalog/candidates/${versionId}/mappings`,
  candidateClearMapping: (versionId: number) => `/catalog/candidates/${versionId}/clear-mapping`,
  templates: (versionId: number) => `/catalog/candidates/${versionId}/templates`,
  templateValidate: (versionId: number, templateId: string) =>
    `/catalog/candidates/${versionId}/templates/${templateId}/validate`,
  templateApply: (versionId: number, templateId: string) =>
    `/catalog/candidates/${versionId}/templates/${templateId}/apply`,
  templateErrors: (versionId: number, runId: string) =>
    `/catalog/candidates/${versionId}/template-runs/${runId}/errors`,
  corrections: (versionId: number) => `/catalog/versions/${versionId}/corrections`,
  correction: (correctionId: string) => `/catalog/corrections/${correctionId}`,
} as const;

export const catalogP24Keys = createQueryKeys('catalogP24', {
  rules: (ownerCode: string) => ({
    queryKey: ['rules', ownerCode],
    queryFn: () => request(`${catalogP24Paths.rules}?${ownerQuery(ownerCode)}`, catalogImportRuleListSchema),
  }),
  uploads: (ownerCode: string) => ({
    queryKey: ['uploads', ownerCode],
    queryFn: () => request(`${catalogP24Paths.uploads}?${ownerQuery(ownerCode)}&limit=50`, catalogUploadListSchema),
  }),
  candidate: (versionId: number) => ({
    queryKey: ['candidate', versionId],
    queryFn: () => request(catalogP24Paths.candidate(versionId), catalogCandidateDetailSchema),
  }),
  groups: (versionId: number, query: z.infer<typeof catalogCandidateGroupQuerySchema>) => ({
    queryKey: ['groups', versionId, query],
    queryFn: () => {
      const params = new URLSearchParams({
        status: query.status,
        q: query.q,
        page: String(query.page),
        pageSize: String(query.pageSize),
      });
      return request(`${catalogP24Paths.candidateGroups(versionId)}?${params}`, catalogCandidateGroupPageSchema);
    },
  }),
  corrections: (versionId: number, page: number) => ({
    queryKey: ['corrections', versionId, page],
    queryFn: () =>
      request(`${catalogP24Paths.corrections(versionId)}?page=${page}&pageSize=20`, catalogCorrectionListSchema),
  }),
  correction: (correctionId: string) => ({
    queryKey: ['correction', correctionId],
    queryFn: () => request(catalogP24Paths.correction(correctionId), catalogCorrectionDetailSchema),
  }),
});

/* ---------------------------- 写命令（带幂等键） ---------------------------- */

function post(_path: string, body: unknown, key: string): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify(body),
  };
}

export function createImportRule(
  input: CatalogImportRuleCreate,
  key: string,
): Promise<{ rule: ReturnType<typeof catalogImportRuleSchema.parse>; headRevision: number }> {
  return request(
    catalogP24Paths.rules,
    z.object({ rule: catalogImportRuleSchema, headRevision: z.number().int().nonnegative() }),
    post(catalogP24Paths.rules, input, key),
  );
}

/** F-05：启用规则前只读预演来源键影响（按货主+规则）；不写映射、不改目录。 */
export function fetchRuleKeyImpact(
  ruleId: string,
  ownerCode: string,
): Promise<z.infer<typeof catalogRuleKeyImpactSchema>> {
  return request(
    `/catalog/import-rules/${ruleId}/key-impact?${ownerQuery(ownerCode)}`,
    catalogRuleKeyImpactSchema,
  );
}

export interface P24UploadInput {
  ownerCode: string;
  file: File;
  fileName: string;
  size: number;
  lastModified: number;
  importScope: 'full' | 'incremental';
  ruleId?: string | null;
  encoding?: string;
  rebuildOfVersionId?: number;
}

/** 新规则上传（ruleId+importScope）与旧 txt 兼容路径（无 ruleId，必须 encoding）共用。 */
export function uploadCatalogP24(input: P24UploadInput, key: string): Promise<CatalogP24UploadResult> {
  const params = new URLSearchParams({
    ownerCode: input.ownerCode,
    fileName: input.fileName,
  });
  if (input.ruleId) {
    params.set('ruleId', input.ruleId);
    params.set('importScope', input.importScope);
  } else if (input.encoding) {
    params.set('encoding', input.encoding);
  }
  if (input.rebuildOfVersionId) params.set('rebuildOfVersionId', String(input.rebuildOfVersionId));
  return request(`/catalog/uploads?${params}`, catalogP24UploadResultSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'Idempotency-Key': key },
    body: input.file,
  });
}

export function activateImportRule(
  ruleId: string,
  input: CatalogImportRuleActivateInput,
  key: string,
): Promise<z.infer<typeof catalogImportRuleActivateResultSchema>> {
  return request(
    catalogP24Paths.ruleActivate(ruleId),
    catalogImportRuleActivateResultSchema,
    post(catalogP24Paths.ruleActivate(ruleId), input, key),
  );
}

export function saveCandidateMappings(
  versionId: number,
  input: CatalogCandidateMappingSaveInput,
  key: string,
): Promise<CatalogCandidateMappingSaveResult> {
  return request(
    catalogP24Paths.candidateMappings(versionId),
    catalogCandidateMappingSaveResultSchema,
    post(catalogP24Paths.candidateMappings(versionId), input, key),
  );
}

export function clearCandidateMappings(
  versionId: number,
  input: z.infer<typeof catalogCandidateClearMappingSchema>,
  key: string,
): Promise<z.infer<typeof catalogCandidateClearMappingResultSchema>> {
  return request(
    catalogP24Paths.candidateClearMapping(versionId),
    catalogCandidateClearMappingResultSchema,
    post(catalogP24Paths.candidateClearMapping(versionId), input, key),
  );
}

export function submitCandidate(
  versionId: number,
  input: z.infer<typeof catalogCandidateSubmitInputSchema>,
  key: string,
): Promise<z.infer<typeof catalogCandidateSubmitResultSchema>> {
  return request(
    catalogP24Paths.candidateSubmit(versionId),
    catalogCandidateSubmitResultSchema,
    post(catalogP24Paths.candidateSubmit(versionId), input, key),
  );
}

export function createTemplate(
  versionId: number,
  input: z.infer<typeof catalogTemplateCreateInputSchema>,
  key: string,
): Promise<CatalogTemplateCreateResult> {
  return request(
    catalogP24Paths.templates(versionId),
    catalogTemplateCreateResultSchema,
    post(catalogP24Paths.templates(versionId), input, key),
  );
}

export function validateTemplate(
  versionId: number,
  templateId: string,
  file: File,
  key: string,
): Promise<CatalogTemplateValidation> {
  const path = `${catalogP24Paths.templateValidate(versionId, templateId)}?fileName=${encodeURIComponent(file.name)}`;
  return request(path, catalogTemplateValidationSchema, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream', 'Idempotency-Key': key },
    body: file,
  });
}

export function applyTemplate(
  versionId: number,
  templateId: string,
  input: CatalogTemplateApplyInput,
  key: string,
): Promise<CatalogTemplateApplyResult> {
  return request(
    catalogP24Paths.templateApply(versionId, templateId),
    catalogTemplateApplyResultSchema,
    post(catalogP24Paths.templateApply(versionId, templateId), input, key),
  );
}

export function readTemplateErrors(
  versionId: number,
  runId: string,
): Promise<CatalogTemplateErrors> {
  return request(
    `${catalogP24Paths.templateErrors(versionId, runId)}?format=json`,
    catalogTemplateErrorsSchema,
  );
}

export function createCorrection(
  versionId: number,
  input: CatalogCorrectionCreateInput,
  key: string,
): Promise<CatalogCorrectionDetail> {
  return request(
    catalogP24Paths.corrections(versionId),
    catalogCorrectionDetailSchema,
    post(catalogP24Paths.corrections(versionId), input, key),
  );
}

export function publishCatalogVersion(
  versionId: number,
  input: z.infer<typeof catalogPublishInputSchema>,
  key: string,
): Promise<z.infer<typeof catalogPublishResultSchema>> {
  return request(
    `/catalog/versions/${versionId}/publish`,
    catalogPublishResultSchema,
    post(`/catalog/versions/${versionId}/publish`, input, key),
  );
}
