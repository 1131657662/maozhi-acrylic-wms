import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  CATALOG_REVIEW_REASONS,
  SCAN_FACT_CONFLICT_REASONS,
  catalogCandidateClearMappingSchema,
  catalogCandidateMappingSaveSchema,
  catalogCorrectionCreateInputSchema,
  catalogImportRuleActivateInputSchema,
  catalogImportRuleCreateSchema,
  catalogImportRuleListSchema,
  catalogManifestSchema,
  catalogP24UploadResultSchema,
  catalogPublishInputSchema,
  catalogTemplateCreateInputSchema,
  catalogTemplateValidationSchema,
  catalogVersionSchema,
  scanFactConflictReasonSchema,
} from '@wms/contracts';

const sha = (c: string) => c.repeat(64);
const ownerCode = 'DEMO-SUPPLIER';

test('P24 契约：导入规则结构化校验（列/来源键/表头/分隔符/默认值）', () => {
  const base = {
    ownerCode,
    format: 'xlsx_v1',
    fileOptions: { sheetName: 'Sheet1', hasHeader: false },
    columns: { barcode: 3, weight: 4, description: 1, productName: 2 },
    weightUnit: 'kg',
    sourceKey: { fields: ['description', 'productName'] },
  } as const;
  const parsed = catalogImportRuleCreateSchema.parse(base);
  assert.equal(parsed.normalization.descriptionWhitespace, 'preserve');
  assert.equal(parsed.columns.productCode, null);
  assert.equal(parsed.fileOptions.headerRow, null);
  assert.deepEqual(parsed.sourceKey, { keyVersion: 1, fields: ['description', 'productName'] });

  const csv = catalogImportRuleCreateSchema.parse({
    ...base,
    format: 'csv_v1',
    fileOptions: { encoding: 'gb18030', delimiter: ';', hasHeader: true, headerRow: 1 },
  });
  assert.equal(csv.fileOptions.delimiter, ';');

  // 条码/重量不加入商品身份
  assert.equal(
    catalogImportRuleCreateSchema.safeParse({ ...base, sourceKey: { fields: ['barcode'] } }).success,
    false,
  );
  // 来源键字段未映射列
  assert.equal(
    catalogImportRuleCreateSchema.safeParse({ ...base, sourceKey: { fields: ['productCode'] } }).success,
    false,
  );
  // 列位置重复
  assert.equal(
    catalogImportRuleCreateSchema.safeParse({ ...base, columns: { barcode: 3, weight: 3 } }).success,
    false,
  );
  // 有表头必须给表头行；CSV 必须确认分隔符/编码；XLSX 不得带编码/分隔符
  assert.equal(
    catalogImportRuleCreateSchema.safeParse({ ...base, fileOptions: { sheetName: 'S', hasHeader: true } }).success,
    false,
  );
  assert.equal(
    catalogImportRuleCreateSchema.safeParse({
      ...base,
      format: 'csv_v1',
      fileOptions: { hasHeader: false },
    }).success,
    false,
  );
  assert.equal(
    catalogImportRuleCreateSchema.safeParse({
      ...base,
      fileOptions: { sheetName: 'S', hasHeader: false, encoding: 'utf-8' },
    }).success,
    false,
  );
  // 缺少来源键字段
  assert.equal(catalogImportRuleCreateSchema.safeParse({ ...base, sourceKey: { fields: [] } }).success, false);

  // 输出 schema 解析（含摘要字段与附加字段）
  const rule = {
    ruleId: randomUUID(),
    ownerCode,
    ruleVersion: 1,
    status: 'active',
    format: 'csv_v1',
    fileOptions: { encoding: 'utf-8', delimiter: ',', hasHeader: true, headerRow: 1 },
    columns: { barcode: 3, weight: 4, description: 1, productName: 2 },
    weightUnit: null,
    normalization: { descriptionWhitespace: 'trim' },
    sourceKey: { keyVersion: 1, fields: ['productName', 'description'] },
    sourceKeyDefSha256: sha('a'),
    configSha256: sha('b'),
    note: null,
    createdBy: 'owner',
    createdAt: '2026-12-18T00:00:00.000Z',
    supersededAt: null,
  };
  assert.equal(catalogImportRuleListSchema.parse({ ownerCode, activeRuleId: rule.ruleId, headRevision: 1, items: [rule] }).items.length, 1);
  assert.equal(catalogImportRuleActivateInputSchema.parse({ expectedRevision: 0 }).confirmEquivalent, false);
});

test('P24 契约：任务/上传结果/模板/映射/纠错/发布/版本扩展兼容旧调用', () => {
  const versionId = 3;
  const legacyVersion = {
    versionId,
    uploadId: randomUUID(),
    status: 'validated',
    baseVersionId: null,
    baseRevision: 0,
    contentSha256: sha('1'),
    sourceSha256: sha('2'),
    entryCount: 2,
    specCount: 2,
    sourceName: 'sku.txt',
    createdAt: '2026-12-18T00:00:00.000Z',
    publishedAt: null,
    diffCounts: { added: 2, removed: 0, weight: 0, spec: 0, changed: 0, unchanged: 0 },
  };
  // 旧响应/旧幂等结果（无 P24 字段）仍按默认值解析。
  const parsed = catalogVersionSchema.parse(legacyVersion);
  assert.equal(parsed.candidateRevision, 0);
  assert.equal(parsed.importScope, null);
  assert.equal(parsed.publishKind, null);
  assert.equal(parsed.workflowStage, null);
  assert.equal(parsed.mappedCount, null);
  // 新响应
  const p24Version = catalogVersionSchema.parse({
    ...legacyVersion,
    candidateRevision: 2,
    importScope: 'incremental',
    ruleId: randomUUID(),
    ruleVersion: 1,
    sourceSnapshotSha256: sha('3'),
    mergedBaseVersionId: 1,
    publishKind: 'scan_ready',
    workflowStage: 'awaiting_review',
    contentSchemaVersion: 'p24-content-v1',
    mappedCount: 2,
    unmappedCount: 0,
  });
  assert.equal(p24Version.publishKind, 'scan_ready');
  assert.equal(p24Version.workflowStage, 'awaiting_review');

  // 上传结果：旧结果 task 默认 null；失败任务也可带 task（version=null）
  const oldUpload = catalogP24UploadResultSchema.parse({
    uploadId: randomUUID(),
    duplicate: false,
    matchedVersionId: null,
    message: 'ok',
    version: legacyVersion,
  });
  assert.equal(oldUpload.task, null);
  const failedUpload = catalogP24UploadResultSchema.parse({
    uploadId: randomUUID(),
    duplicate: false,
    matchedVersionId: null,
    message: '解析失败',
    version: null,
    task: {
      taskId: randomUUID(),
      ownerCode,
      fileName: 'sku.xlsx',
      fileSha256: sha('4'),
      format: 'xlsx_v1',
      ruleId: randomUUID(),
      ruleVersion: 1,
      importScope: 'full',
      status: 'failed',
      versionId: null,
      error: { message: '解析失败', errors: [{ line: 3, column: 2, reason: '条码不合法' }], truncated: false },
      createdBy: 'owner',
      createdAt: '2026-12-18T00:00:00.000Z',
      updatedAt: '2026-12-18T00:00:01.000Z',
    },
  });
  assert.equal(failedUpload.task?.status, 'failed');
  assert.equal(failedUpload.task?.error?.errors[0]?.line, 3);

  // 模板/映射/清空/纠错输入校验
  assert.equal(catalogTemplateCreateInputSchema.parse({}).scope, 'pending');
  assert.equal(catalogTemplateCreateInputSchema.safeParse({ scope: 'selected' }).success, false);
  assert.equal(
    catalogCandidateMappingSaveSchema.safeParse({
      expectedRevision: 0,
      items: [{ sourceKeySha256: sha('5'), productId: randomUUID() }],
    }).success,
    true,
  );
  assert.equal(
    catalogCandidateMappingSaveSchema.safeParse({ expectedRevision: 0, items: [] }).success,
    false,
  );
  assert.equal(catalogCandidateClearMappingSchema.parse({ expectedRevision: 1 }).sourceKeySha256, null);
  assert.equal(
    catalogCorrectionCreateInputSchema.safeParse({
      reason: '纠正',
      scope: 'source_group',
      sourceKeySha256: sha('6'),
      newProductId: randomUUID(),
    }).success,
    true,
  );
  assert.equal(
    catalogCorrectionCreateInputSchema.safeParse({
      reason: '纠正',
      scope: 'source_group',
      sourceKeySha256: sha('6'),
      newProductId: randomUUID(),
      barcodes: ['X'],
    }).success,
    false,
  );
  assert.equal(
    catalogCorrectionCreateInputSchema.safeParse({ reason: '纠正', scope: 'partial_barcodes', barcodes: ['X'] }).success,
    true,
  );
  assert.equal(
    catalogCorrectionCreateInputSchema.safeParse({ reason: '纠正', scope: 'partial_barcodes' }).success,
    false,
  );

  // 发布输入：旧调用（只有 baseRevision/contentSha256）兼容；P24 扩展可选。
  assert.equal(catalogPublishInputSchema.safeParse({ baseRevision: 1, contentSha256: sha('7') }).success, true);
  const publish = catalogPublishInputSchema.parse({
    baseRevision: 1,
    contentSha256: sha('7'),
    publishKind: 'reference',
    expectedRevision: 2,
  });
  assert.equal(publish.publishKind, 'reference');
  assert.equal(publish.expectedRevision, 2);
  assert.equal(
    catalogPublishInputSchema.safeParse({ baseRevision: 1, contentSha256: sha('7'), publishKind: 'invalid' }).success,
    false,
  );

  // 模板校验响应
  const validation = catalogTemplateValidationSchema.parse({
    runId: randomUUID(),
    templateId: randomUUID(),
    versionId,
    baseRevision: 2,
    templateRevision: 1,
    templateVersion: 'p24-map-v1',
    sourceSnapshotSha256: sha('8'),
    sourceKeyDefSha256: sha('9'),
    summary: {
      totalRows: 2,
      uniqueGroups: 2,
      passedGroups: 1,
      passedBarcodes: 3,
      conflictGroups: 0,
      conflictBarcodes: 0,
      errorGroups: 1,
      errorBarcodes: 1,
      duplicateRows: 0,
    },
    conflicts: [],
    errors: [{ row: 2, reason: '目标商品不存在', code: 'CATALOG_MAPPING_TARGET_INVALID' }],
    canApply: true,
  });
  assert.equal(validation.errors[0]?.row, 2);
});

test('P24 契约：待核对/冲突原因枚举与 manifest 字段', () => {
  for (const reason of [
    'directory_corrected',
    'line_changed',
    'product_changed',
    'line_cancelled',
    'unmapped',
    'line_missing',
    'device_mismatch',
    'plan_changed',
  ])
    assert.ok((CATALOG_REVIEW_REASONS as readonly string[]).includes(reason));
  assert.deepEqual([...SCAN_FACT_CONFLICT_REASONS], ['payload_mismatch', 'context_mismatch']);
  assert.equal(scanFactConflictReasonSchema.safeParse('payload_mismatch').success, true);
  assert.equal(scanFactConflictReasonSchema.safeParse('other').success, false);

  const manifest = catalogManifestSchema.parse({
    versionId: 5,
    entryCount: 10,
    contentSha256: sha('a'),
    entriesSha256: sha('a'),
    hashVersion: 'json-entries-v1',
    ownerCode,
    ownerVersionNo: 2,
    publishKind: 'scan_ready',
    publishedAt: '2026-12-18T00:00:00.000Z',
    mappedCount: 10,
    unmappedCount: 0,
    sourceKeyDefSha256: sha('b'),
    contentSchemaVersion: 'p24-content-v1',
    syncedAt: '2026-12-18T00:01:00.000Z',
  });
  assert.equal(manifest.hashVersion, 'json-entries-v1');
  assert.equal(manifest.publishKind, 'scan_ready');
  // 旧全局只读入口响应（无 owner/publishKind 等）可按默认值解析。
  const legacy = catalogManifestSchema.parse({
    versionId: 1,
    entryCount: 2,
    contentSha256: sha('c'),
    entriesSha256: sha('c'),
    hashVersion: 'json-entries-v1',
    syncedAt: '2026-12-18T00:01:00.000Z',
  });
  assert.equal(legacy.ownerCode, null);
  assert.equal(legacy.publishKind, null);
});
