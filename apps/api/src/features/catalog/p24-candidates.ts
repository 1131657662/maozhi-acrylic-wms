import {
  catalogCandidateClearMappingResultSchema,
  catalogCandidateDetailSchema,
  catalogCandidateGroupPageSchema,
  catalogCandidateMappingSaveResultSchema,
  catalogCandidateSubmitResultSchema,
  catalogPublishReadinessSchema,
  type CatalogCandidateDetail,
  type CatalogCandidateGroupItem,
  type CatalogCandidateGroupPage,
  type CatalogCandidateMappingSaveInput,
  type CatalogCandidateMappingSaveResult,
  type CatalogCandidateClearMappingResult,
  type CatalogCandidateSubmitResult,
  type CatalogGroupFilter,
  type CatalogGroupStatus,
  type CatalogMappingCounts,
  type CatalogPublishBlocker,
  type CatalogPublishReadiness,
  type CatalogVersion,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { p24CatalogReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure, ensureStatus } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { catalogDiff, diffCounts } from './diff.ts';
import { catalogContentHashV2 } from './hash.ts';
import { getVersion, ownerHead, readEntries } from './repository.ts';
import { activeRule, assertP24CatalogReady, getRule } from './rules.ts';
import type { RuleConfig } from './p24/source.ts';
import { normalizeSourceFields, sourceFieldViews } from './p24/source.ts';
import { businessProductCode, loadProducts, matchCandidateProducts, productSummary, type ProductRecord } from './p24/products.ts';
import { publicationGate } from './gate.ts';
import { effectiveOwnerCapability, loadOwnerPreferences } from '../owner-capability/service.ts';

export interface GroupState {
  sourceKeySha256: string;
  sourceFields: Record<string, string | null>;
  barcodeCount: number;
  sampleBarcodes: string[];
  mappingStatus: string | null;
  mappingSource: string | null;
  productId: string | null;
  product: ProductRecord | null;
  candidates: ProductRecord[];
  candidateReason: 'code_exact' | 'name_model_exact' | null;
  status: CatalogGroupStatus;
  updatedAt: string | null;
  updatedBy: string | null;
}

export function ruleConfigOf(rule: { format: string; fileOptions: unknown; columns: unknown; weightUnit: unknown; normalization: unknown; sourceKey: unknown }): RuleConfig {
  return {
    format: rule.format as RuleConfig['format'],
    fileOptions: rule.fileOptions as RuleConfig['fileOptions'],
    columns: rule.columns as RuleConfig['columns'],
    weightUnit: rule.weightUnit as RuleConfig['weightUnit'],
    normalization: rule.normalization as RuleConfig['normalization'],
    sourceKey: rule.sourceKey as RuleConfig['sourceKey'],
  };
}

export async function ruleForVersion(db: Database, version: CatalogVersion) {
  if (!version.ruleId) return null;
  const rule = await getRule(db, version.ruleId);
  if (!rule) return null;
  return { rule, config: ruleConfigOf(rule) };
}

async function loadMappingRows(db: Database, versionId: number) {
  const rows = await db.all('SELECT * FROM catalog_candidate_group_mappings WHERE version_id=?', [versionId]);
  return new Map(
    rows.map((row) => [
      String(row.source_key_sha256),
      {
        productId: row.product_id == null ? null : String(row.product_id),
        mappingStatus: String(row.mapping_status),
        mappingSource: row.mapping_source == null ? null : String(row.mapping_source),
        updatedAt: row.updated_at == null ? null : isoDate(row.updated_at),
        updatedBy: row.updated_by == null ? null : String(row.updated_by),
      },
    ]),
  );
}

/**
 * 计算候选来源组状态：候选草稿映射优先；pending/unmapped 按规则来源字段匹配首次唯一候选
 * （稳定编码精确唯一 → 名称+规格精确唯一，空规格只匹配空规格）；歧义/无候选/冲突/失效分别显示。
 */
export async function loadGroupStates(
  db: Database,
  version: CatalogVersion,
  ruleConfig: RuleConfig | null,
  products?: ProductRecord[],
): Promise<{ states: GroupState[]; products: ProductRecord[] }> {
  const ownerCode = version.ownerCode;
  if (!ownerCode) return { states: [], products: [] };
  const ownerProducts = products ?? (await loadProducts(db, ownerCode));
  const productById = new Map(ownerProducts.map((product) => [product.id, product]));
  const grouped = await db.all(
    `SELECT source_group_key AS groupKey,ANY_VALUE(source_fields_json) AS fieldsJson,COUNT(*) AS barcodeCount
     FROM catalog_entries WHERE version_id=? GROUP BY source_group_key ORDER BY source_group_key`,
    [version.versionId],
  );
  const mappings = await loadMappingRows(db, version.versionId);
  const states: GroupState[] = [];
  for (const row of grouped) {
    const key = row.groupKey == null ? '' : String(row.groupKey);
    const fields =
      row.fieldsJson == null || row.fieldsJson === ''
        ? {}
        : (typeof row.fieldsJson === 'string' ? JSON.parse(String(row.fieldsJson)) : row.fieldsJson) as Record<
            string,
            string | null
          >;
    const mapping = mappings.get(key) ?? null;
    let status: CatalogGroupStatus = 'no_candidate';
    let product: ProductRecord | null = null;
    let candidates: ProductRecord[] = [];
    let candidateReason: 'code_exact' | 'name_model_exact' | null = null;
    const mappedProduct = mapping?.productId ? productById.get(mapping.productId) ?? null : null;
    const mappedValid =
      mappedProduct !== null && mappedProduct.active && !mappedProduct.deleted && mappedProduct.ownerCode === ownerCode;
    if (mapping?.mappingStatus === 'conflict') {
      status = 'conflict';
    } else if (mapping?.mappingStatus === 'invalid') {
      status = 'invalid';
      product = mappedProduct;
    } else if (mapping?.productId && mappedValid) {
      status = 'mapped';
      product = mappedProduct;
    } else if (mapping?.productId && !mappedValid) {
      status = 'invalid';
      product = mappedProduct;
    } else {
      if (ruleConfig) {
        const normalized = normalizeSourceFields(fields, ruleConfig.normalization);
        const match = matchCandidateProducts(ownerProducts, normalized);
        candidates = match.products.slice(0, 5);
        candidateReason = match.reason;
        if (match.products.length === 1 && match.reason) status = 'unique_candidate';
        else if (match.products.length > 1) status = 'ambiguous';
        else status = 'no_candidate';
      } else status = 'no_candidate';
    }
    states.push({
      sourceKeySha256: key,
      sourceFields: fields,
      barcodeCount: Number(row.barcodeCount),
      sampleBarcodes: [],
      mappingStatus: mapping?.mappingStatus ?? null,
      mappingSource: mapping?.mappingSource ?? null,
      productId: mapping?.productId ?? null,
      product,
      candidates,
      candidateReason,
      status,
      updatedAt: mapping?.updatedAt ?? null,
      updatedBy: mapping?.updatedBy ?? null,
    });
  }
  return { states, products: ownerProducts };
}

export function mappingCounts(states: GroupState[]): CatalogMappingCounts {
  const count = (status: CatalogGroupStatus) => states.filter((item) => item.status === status).length;
  const totalBarcodes = states.reduce((sum, item) => sum + item.barcodeCount, 0);
  const mappedBarcodes = states.filter((item) => item.status === 'mapped').reduce((sum, item) => sum + item.barcodeCount, 0);
  return {
    totalGroups: states.length,
    mappedGroups: count('mapped'),
    uniqueCandidateGroups: count('unique_candidate'),
    noCandidateGroups: count('no_candidate'),
    ambiguousGroups: count('ambiguous'),
    conflictGroups: count('conflict'),
    reviewGroups: count('review'),
    invalidGroups: count('invalid'),
    totalBarcodes,
    mappedBarcodes,
    unmappedBarcodes: totalBarcodes - mappedBarcodes,
  };
}

async function samplesForGroups(db: Database, versionId: number, keys: string[]): Promise<Map<string, string[]>> {
  const result = new Map<string, string[]>();
  if (!keys.length) return result;
  const rows = await db.all(
    `SELECT groupKey,barcode FROM (
       SELECT source_group_key AS groupKey,barcode,ROW_NUMBER() OVER (PARTITION BY source_group_key ORDER BY barcode) AS rn
       FROM catalog_entries WHERE version_id=? AND source_group_key IN (${keys.map(() => '?').join(',')})
     ) ranked WHERE rn<=3 ORDER BY groupKey,barcode`,
    [versionId, ...keys],
  );
  for (const row of rows) {
    const key = String(row.groupKey);
    const list = result.get(key) ?? [];
    list.push(String(row.barcode));
    result.set(key, list);
  }
  return result;
}

function groupStatusFilter(state: GroupState, filter: CatalogGroupFilter): boolean {
  if (filter === 'all') return true;
  return state.status === filter;
}

function groupMatchesQuery(state: GroupState, q: string, ruleConfig: RuleConfig | null): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  const fields = Object.values(state.sourceFields ?? {}).filter((value): value is string => typeof value === 'string');
  const texts = [
    ...fields,
    state.product?.name ?? '',
    state.product?.model ?? '',
    state.product?.externalCode ?? '',
    ...state.candidates.flatMap((product) => [product.name, product.model ?? '', product.externalCode ?? '']),
  ];
  void ruleConfig;
  return texts.some((text) => text.toLowerCase().includes(needle));
}

export async function candidateGroupPage(
  db: Database,
  versionId: number,
  query: { status: CatalogGroupFilter; q: string; page: number; pageSize: number },
): Promise<CatalogCandidateGroupPage> {
  const version = await getVersion(db, versionId);
  if (version.isLegacy || !version.ownerCode)
    throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录只读，不能查看候选来源组', 422);
  await assertP24CatalogReady(db);
  const rule = await ruleForVersion(db, version);
  const { states } = await loadGroupStates(db, version, rule?.config ?? null);
  const counts = mappingCounts(states);
  const filtered = states
    .filter((state) => groupStatusFilter(state, query.status) && groupMatchesQuery(state, query.q, rule?.config ?? null))
    .sort((a, b) => a.sourceKeySha256.localeCompare(b.sourceKeySha256));
  const total = filtered.length;
  const pageItems = filtered.slice((query.page - 1) * query.pageSize, query.page * query.pageSize);
  const samples = await samplesForGroups(
    db,
    version.versionId,
    pageItems.map((item) => item.sourceKeySha256).filter(Boolean),
  );
  const items: CatalogCandidateGroupItem[] = pageItems.map((state) => ({
    sourceKeySha256: state.sourceKeySha256,
    status: state.status,
    sourceFields: rule ? sourceFieldViews(rule.config.columns, state.sourceFields) : Object.entries(state.sourceFields).map(([fieldKey, value]) => ({ fieldKey, label: fieldKey, value })),
    barcodeCount: state.barcodeCount,
    sampleBarcodes: samples.get(state.sourceKeySha256) ?? [],
    mappingStatus: (state.mappingStatus ?? null) as CatalogCandidateGroupItem['mappingStatus'],
    mappingSource: (state.mappingSource ?? null) as CatalogCandidateGroupItem['mappingSource'],
    product: state.product && version.ownerCode ? productSummary(state.product, version.ownerCode) : null,
    candidates: state.candidates.map((product) => productSummary(product, version.ownerCode!)),
    candidateReason: state.candidateReason,
    updatedAt: state.updatedAt,
    updatedBy: state.updatedBy,
  }));
  return catalogCandidateGroupPageSchema.parse({
    versionId: version.versionId,
    candidateRevision: version.candidateRevision,
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalBarcodes: counts.totalBarcodes,
    counts,
    items,
  });
}

export function groupDiffCounts(before: Parameters<typeof catalogDiff>[0], after: Parameters<typeof catalogDiff>[1]) {
  const signature = (entries: typeof after, key: string) => {
    const list = entries.filter((entry) => (entry.sourceGroupKey ?? `legacy:${entry.sourceSpec ?? ''}`) === key);
    return JSON.stringify(
      list
        .map((entry) => [entry.barcode, entry.sourceSpec, entry.weightGrams, entry.productId ?? null, entry.sourceFields ?? null])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    );
  };
  const keys = (entries: typeof after) =>
    new Set(entries.map((entry) => entry.sourceGroupKey ?? `legacy:${entry.sourceSpec ?? ''}`));
  const oldKeys = keys(before);
  const newKeys = keys(after);
  let added = 0,
    removed = 0,
    changed = 0,
    unchanged = 0;
  for (const key of newKeys) {
    if (!oldKeys.has(key)) added += 1;
    else if (signature(before, key) !== signature(after, key)) changed += 1;
    else unchanged += 1;
  }
  for (const key of oldKeys) if (!newKeys.has(key)) removed += 1;
  return { added, removed, changed, unchanged };
}

export async function computeReadiness(
  db: Database,
  input: { version: CatalogVersion; enabled: boolean; ruleConfig: RuleConfig | null },
): Promise<{ reference: CatalogPublishReadiness; scanReady: CatalogPublishReadiness; counts: CatalogMappingCounts }> {
  const { version, ruleConfig } = input;
  const ownerCode = version.ownerCode;
  if (!ownerCode) throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录不能发布', 422);
  const { states } = await loadGroupStates(db, version, ruleConfig);
  const counts = mappingCounts(states);
  const invalidBarcodes = states
    .filter((state) => state.status === 'invalid')
    .reduce((sum, state) => sum + state.barcodeCount, 0);
  const blockers: CatalogPublishBlocker[] = [];
  const owner = await loadOwnerPreferences(db, ownerCode);
  if (!owner) blockers.push({ code: 'OWNER_NOT_FOUND', message: '货主不存在' });
  else if (!owner.active) blockers.push({ code: 'OWNER_INACTIVE', message: '货主已停用，不能发布目录' });
  const effective = await effectiveOwnerCapability(db, ownerCode);
  if (!effective.catalog.enabled) blockers.push({ code: 'OWNER_CATALOG_DISABLED', message: '该货主已关闭条码目录' });
  const currentHead = await ownerHead(db, ownerCode);
  if ((currentHead?.versionId ?? null) !== (version.baseVersionId ?? null) || (currentHead?.revision ?? 0) !== version.baseRevision)
    blockers.push({ code: 'CATALOG_BASE_CHANGED', message: '当前发布目录已变化，请重建新候选并重新核对' });
  if (version.status === 'abandoned') blockers.push({ code: 'CATALOG_ABANDONED', message: '该候选已放弃，请重建候选' });
  else if (version.status !== 'validated')
    blockers.push({ code: 'CATALOG_NOT_PUBLISHABLE', message: '该版本不可发布' });
  if (version.workflowStage === 'stale') blockers.push({ code: 'CATALOG_CANDIDATE_STALE', message: '候选已过期，请重新核对' });
  if (version.ruleId) {
    const active = await activeRule(db, ownerCode);
    if (!active || active.ruleId !== version.ruleId)
      blockers.push({ code: 'CATALOG_RULE_INACTIVE', message: '该候选的导入规则已被取代或停用，请管理员确认规则后重建候选' });
    const rule = await getRule(db, version.ruleId);
    if (rule && rule.sourceKeyDefSha256 !== (ruleConfig ? (await import('./p24/source.ts')).sourceKeyDefinitionSha256(ruleConfig.sourceKey, ruleConfig.normalization) : rule.sourceKeyDefSha256))
    blockers.push({ code: 'CATALOG_CANDIDATE_STALE', message: '候选的识别规则已变化，请重新生成待核对的目录。' });
  }
  const correction = await db.get('SELECT scope FROM catalog_corrections WHERE correction_version_id=?', [version.versionId]);
  if (correction?.scope === 'partial_barcodes')
    blockers.push({
      code: 'CATALOG_CORRECTION_REQUIRED',
      message: '部分条码来源描述错误需修正来源值或增加区分字段形成独立组后重新解析',
    });
  if (counts.conflictGroups > 0)
    blockers.push({
      code: 'CATALOG_CORRECTION_REQUIRED',
      message: `存在 ${counts.conflictGroups} 个归属冲突来源组，请先纠错或修文件`,
    });
  if (counts.invalidGroups > 0)
    blockers.push({
      code: 'CATALOG_MAPPING_TARGET_INVALID',
      message: `存在 ${counts.invalidGroups} 个失效对应来源组，请重新核对目标商品`,
    });
  const unconfirmedWeight = Number(
    (await db.get('SELECT COUNT(*) AS n FROM catalog_entries WHERE version_id=? AND weight_tonnes IS NULL', [version.versionId]))?.n ?? 0,
  );
  if (unconfirmedWeight > 0)
    blockers.push({
      code: 'CATALOG_WEIGHT_UNIT_UNKNOWN',
      message: `存在 ${unconfirmedWeight} 条重量单位未确认的条码，不能发布参考重量；请管理员确认单位后重建候选`,
    });
  const gate = await publicationGate(db, input.enabled);
  if (!gate.allowed)
    for (const reason of gate.reasons) blockers.push({ code: 'CATALOG_PUBLISH_BLOCKED', message: reason });
  const reference = catalogPublishReadinessSchema.parse({
    publishKind: 'reference',
    eligible: blockers.length === 0,
    blockers,
    totalBarcodes: counts.totalBarcodes,
    mappedBarcodes: counts.mappedBarcodes,
    unmappedBarcodes: counts.unmappedBarcodes,
    invalidBarcodes,
    totalGroups: counts.totalGroups,
  });
  const scanBlockers = [...blockers];
  if (counts.unmappedBarcodes > 0)
    scanBlockers.push({
      code: 'CATALOG_SCAN_NOT_READY',
      message: `商品扫码可用发布要求完整目录所有条码都唯一对应有效商品（当前未映射 ${counts.unmappedBarcodes} 条）`,
    });
  const scanReady = catalogPublishReadinessSchema.parse({
    publishKind: 'scan_ready',
    eligible: scanBlockers.length === 0,
    blockers: scanBlockers,
    totalBarcodes: counts.totalBarcodes,
    mappedBarcodes: counts.mappedBarcodes,
    unmappedBarcodes: counts.unmappedBarcodes,
    invalidBarcodes,
    totalGroups: counts.totalGroups,
  });
  return { reference, scanReady, counts };
}

export async function candidateDetail(db: Database, versionId: number, enabled: boolean): Promise<CatalogCandidateDetail> {
  await assertP24CatalogReady(db);
  const version = await getVersion(db, versionId);
  if (version.isLegacy || !version.ownerCode)
    throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录只读，无候选详情', 422);
  const rule = await ruleForVersion(db, version);
  const ownerCode = version.ownerCode!;
  const owner = await loadOwnerPreferences(db, ownerCode);
  const effective = await effectiveOwnerCapability(db, ownerCode);
  const head = await ownerHead(db, ownerCode);
  const { reference, scanReady, counts } = await computeReadiness(db, {
    version,
    enabled,
    ruleConfig: rule?.config ?? null,
  });
  const entries = await readEntries(db, version.versionId);
  const baseEntries = version.baseVersionId ? await readEntries(db, version.baseVersionId) : [];
  const diff = catalogDiff(baseEntries, entries);
  const removedBarcodeSamples = diff
    .filter((row) => row.kind === 'removed')
    .slice(0, 20)
    .map((row) => row.barcode);
  const taskRow = await db.get(
    `SELECT t.*,r.rule_version AS rule_version FROM catalog_import_tasks t
     LEFT JOIN catalog_import_rules r ON r.id=t.rule_id WHERE t.version_id=? ORDER BY t.created_at DESC LIMIT 1`,
    [version.versionId],
  );
  const task = taskRow ? (await import('./p24-tasks.ts')).taskFromRow(taskRow) : null;
  return catalogCandidateDetailSchema.parse({
    version,
    candidateRevision: version.candidateRevision,
    workflowStage: version.workflowStage,
    headRevision: head?.revision ?? 0,
    ownerActive: owner?.active ?? false,
    ownerCatalogEnabled: effective.catalog.enabled,
    ruleId: version.ruleId,
    ruleVersion: version.ruleVersion,
    ruleStatus: rule?.rule.status ?? null,
    importScope: version.importScope,
    sourceSnapshotSha256: version.sourceSnapshotSha256,
    mergedBaseVersionId: version.mergedBaseVersionId,
    task,
    counts,
    groupDiffCounts: groupDiffCounts(baseEntries, entries),
    removedBarcodeSamples,
    readiness: { reference, scanReady },
  });
}

async function lockCandidate(tx: Database, versionId: number, expectedRevision: number): Promise<CatalogVersion> {
  await tx.get('SELECT version_id FROM catalog_versions WHERE version_id=? FOR UPDATE', [versionId]);
  const version = await getVersion(tx, versionId);
  if (version.isLegacy || !version.ownerCode)
    throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录只读', 422);
  if (version.status === 'abandoned') throw new AppError('CATALOG_ABANDONED', '该候选已放弃，请重建候选', 422);
  if (version.status !== 'validated') throw new AppError('CATALOG_NOT_PUBLISHABLE', '该版本不可修改', 422);
  ensureStatus(version.workflowStage !== 'stale', 'CATALOG_CANDIDATE_STALE', '候选已过期，请重新核对', 409);
  ensureStatus(
    version.candidateRevision === expectedRevision,
    'CATALOG_CANDIDATE_REVISION_CONFLICT',
    '候选修订已被他人修改，请刷新后重试',
    409,
  );
  return version;
}

async function refreshCandidateIntegrity(
  tx: Database,
  version: CatalogVersion,
  workflowStage: string,
  nextRevision: number,
): Promise<CatalogMappingCounts> {
  const rule = await ruleForVersion(tx, version);
  const ownerCode = version.ownerCode!;
  const entries = await readEntries(tx, version.versionId);
  const content = catalogContentHashV2(entries, {
    ownerCode,
    ruleId: version.ruleId,
    ruleVersion: version.ruleVersion,
    sourceKeyDefSha256: rule?.rule.sourceKeyDefSha256 ?? null,
    contentSchemaVersion: version.contentSchemaVersion ?? undefined,
  });
  const baseEntries = version.baseVersionId ? await readEntries(tx, version.baseVersionId) : [];
  const counts = diffCounts(catalogDiff(baseEntries, entries));
  await tx.run(
    `UPDATE catalog_versions SET content_sha256=?,diff_json=?,entry_count=?,spec_count=?,candidate_revision=?,workflow_stage=?,content_schema_version=COALESCE(content_schema_version,'p24-content-v1')
     WHERE version_id=?`,
    [content, JSON.stringify(counts), entries.length, new Set(entries.map((entry) => entry.sourceSpec)).size, nextRevision, workflowStage, version.versionId],
  );
  const { states } = await loadGroupStates(tx, { ...version, candidateRevision: nextRevision }, rule?.config ?? null);
  return mappingCounts(states);
}

function updatedWorkflowStage(counts: CatalogMappingCounts): string {
  return counts.totalGroups > 0 &&
    counts.mappedGroups === counts.totalGroups &&
    counts.conflictGroups === 0 &&
    counts.invalidGroups === 0
    ? 'awaiting_review'
    : 'awaiting_mapping';
}

export async function refreshCandidateIntegrityForTemplate(
  tx: Database,
  version: CatalogVersion,
  nextRevision: number,
): Promise<CatalogMappingCounts> {
  const rule = await ruleForVersion(tx, version);
  const ownerCode = version.ownerCode!;
  const entries = await readEntries(tx, version.versionId);
  const content = catalogContentHashV2(entries, {
    ownerCode,
    ruleId: version.ruleId,
    ruleVersion: version.ruleVersion,
    sourceKeyDefSha256: rule?.rule.sourceKeyDefSha256 ?? null,
    contentSchemaVersion: version.contentSchemaVersion ?? undefined,
  });
  const baseEntries = version.baseVersionId ? await readEntries(tx, version.baseVersionId) : [];
  const diff = diffCounts(catalogDiff(baseEntries, entries));
  const { states } = await loadGroupStates(tx, { ...version, candidateRevision: nextRevision }, rule?.config ?? null);
  const counts = mappingCounts(states);
  const stage = updatedWorkflowStage(counts);
  await tx.run(
    `UPDATE catalog_versions SET content_sha256=?,diff_json=?,entry_count=?,spec_count=?,candidate_revision=?,workflow_stage=?,content_schema_version=COALESCE(content_schema_version,'p24-content-v1')
     WHERE version_id=?`,
    [content, JSON.stringify(diff), entries.length, new Set(entries.map((entry) => entry.sourceSpec)).size, nextRevision, stage, version.versionId],
  );
  return counts;
}

/** 普通更新不得静默改变已有条码的商品归属；纠错候选（correction_of_version_id 非空）例外。 */
export async function assertNoOwnershipChange(
  tx: Database,
  version: CatalogVersion,
  items: Array<{ sourceKeySha256: string; productId: string; barcodes: string[] }>,
): Promise<void> {
  if (version.correctionOfVersionId !== null) return;
  const ownerCode = version.ownerCode!;
  const head = await ownerHead(tx, ownerCode);
  if (!head) return;
  const barcodes = [...new Set(items.flatMap((item) => item.barcodes))];
  if (!barcodes.length) return;
  const rows = await tx.all(
    `SELECT barcode,product_id FROM catalog_entries WHERE version_id=? AND barcode IN (${barcodes.map(() => '?').join(',')})`,
    [head.versionId, ...barcodes],
  );
  const oldByBarcode = new Map(rows.map((row) => [String(row.barcode), row.product_id == null ? null : String(row.product_id)]));
  for (const item of items) {
    for (const barcode of item.barcodes) {
      const old = oldByBarcode.get(barcode);
      if (old && old !== item.productId)
        throw new AppError(
          'CATALOG_CORRECTION_REQUIRED',
          '该条码已有历史商品归属，普通更新不能静默换商品；请使用管理员纠错',
          409,
          { barcode, sourceKeySha256: item.sourceKeySha256 },
        );
    }
  }
}

export async function saveCandidateMappings(
  db: Database,
  command: { versionId: number; input: CatalogCandidateMappingSaveInput; key: string; actor: Actor; isAdmin?: boolean },
): Promise<CatalogCandidateMappingSaveResult> {
  await assertP24CatalogReady(db);
  const { versionId, input } = command;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const idemInput = { versionId, ...input };
    const replay = await replayCommand(
      tx,
      'catalog.candidate.mapping',
      command.key,
      idemInput,
      command.actor,
      catalogCandidateMappingSaveResultSchema,
    );
    if (replay) return replay;
    const version = await lockCandidate(tx, versionId, input.expectedRevision);
    const ownerCode = version.ownerCode!;
    const products = await loadProducts(tx, ownerCode);
    const productById = new Map(products.map((product) => [product.id, product]));
    const keys = [...new Set(input.items.map((item) => item.sourceKeySha256))];
    const groupRows = await tx.all(
      `SELECT source_group_key AS groupKey,COUNT(*) AS n FROM catalog_entries WHERE version_id=?
       AND source_group_key IN (${keys.map(() => '?').join(',')}) GROUP BY source_group_key`,
      [versionId, ...keys],
    );
    const existing = new Set(groupRows.map((row) => String(row.groupKey)));
    const updatedProducts = new Map<string, ProductRecord>();
    for (const item of input.items) {
      if (!existing.has(item.sourceKeySha256))
        throw new AppError('CATALOG_MAPPING_TARGET_INVALID', '来源组不存在于当前候选', 422, {
          sourceKeySha256: item.sourceKeySha256,
        });
      const product = productById.get(item.productId);
      if (!product || product.deleted || !product.active || product.ownerCode !== ownerCode)
        throw new AppError(
          'CATALOG_MAPPING_TARGET_INVALID',
          '请选择这位货主名下可用的库存商品，再核对条码对应关系。',
          422,
          {
          productId: item.productId,
          },
        );
      updatedProducts.set(item.sourceKeySha256, product);
    }
    const groupBarcodes = await tx.all(
      `SELECT source_group_key AS groupKey,barcode FROM catalog_entries WHERE version_id=? AND source_group_key IN (${keys.map(() => '?').join(',')})`,
      [versionId, ...keys],
    );
    const barcodesByKey = new Map<string, string[]>();
    for (const row of groupBarcodes) {
      const key = String(row.groupKey);
      const list = barcodesByKey.get(key) ?? [];
      list.push(String(row.barcode));
      barcodesByKey.set(key, list);
    }
    await assertNoOwnershipChange(
      tx,
      version,
      input.items.map((item) => ({
        sourceKeySha256: item.sourceKeySha256,
        productId: item.productId,
        barcodes: barcodesByKey.get(item.sourceKeySha256) ?? [],
      })),
    );
    const source = input.items.length > 1 ? 'bulk_candidate' : 'manual';
    const beforeCounts = mappingCounts((await loadGroupStates(tx, version, (await ruleForVersion(tx, version))?.config ?? null)).states);
    let updatedBarcodes = 0;
    for (const item of input.items) {
      const product = updatedProducts.get(item.sourceKeySha256)!;
      await tx.run(
        `INSERT INTO catalog_candidate_group_mappings(version_id,source_key_sha256,product_id,mapping_status,mapping_source,updated_by,updated_at,revision)
         VALUES(?,?,?,'mapped',?,?,UTC_TIMESTAMP(3),1)
         ON DUPLICATE KEY UPDATE product_id=VALUES(product_id),mapping_status='mapped',mapping_source=VALUES(mapping_source),
           updated_by=VALUES(updated_by),updated_at=VALUES(updated_at),revision=revision+1`,
        [versionId, item.sourceKeySha256, product.id, source, command.actor.username],
      );
      const result = await tx.run(
        `UPDATE catalog_entries SET product_id=?,product_name_snapshot=?,product_model_snapshot=?,product_external_code_snapshot=?,product_code_snapshot=?,mapping_source=?
         WHERE version_id=? AND source_group_key=? AND (product_id IS NULL OR product_id<>? OR mapping_source IS NULL OR mapping_source<>?)`,
        [
          product.id,
          product.name,
          product.model,
          product.externalCode,
          businessProductCode(product.code),
          source,
          versionId,
          item.sourceKeySha256,
          product.id,
          source,
        ],
      );
      updatedBarcodes += result.changes;
    }
    const nextRevision = version.candidateRevision + 1;
    const counts = await refreshCandidateIntegrity(tx, version, 'awaiting_mapping', nextRevision);
    const stage = updatedWorkflowStage(counts);
    await tx.run('UPDATE catalog_versions SET workflow_stage=? WHERE version_id=?', [stage, versionId]);
    const result = catalogCandidateMappingSaveResultSchema.parse({
      versionId,
      candidateRevision: nextRevision,
      workflowStage: stage,
      updatedGroups: input.items.length,
      updatedBarcodes,
      counts,
    });
    await audit(tx, command.actor, {
      action: 'catalog.candidate.mapping',
      targetId: String(versionId),
      before: { ownerCode, candidateRevision: version.candidateRevision, counts: beforeCounts },
      after: {
        ownerCode,
        candidateRevision: nextRevision,
        updatedGroups: input.items.length,
        updatedBarcodes,
        sourceGroups: input.items.map((item) => item.sourceKeySha256),
        counts,
      },
    });
    await saveCommand(tx, 'catalog.candidate.mapping', command.key, idemInput, command.actor, result);
    return result;
  });
}

export async function clearCandidateMappings(
  db: Database,
  command: { versionId: number; input: { expectedRevision: number; sourceKeySha256: string[] | null }; key: string; actor: Actor },
): Promise<CatalogCandidateClearMappingResult> {
  await assertP24CatalogReady(db);
  const { versionId, input } = command;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const idemInput = { versionId, ...input };
    const replay = await replayCommand(
      tx,
      'catalog.candidate.mapping',
      command.key,
      idemInput,
      command.actor,
      catalogCandidateClearMappingResultSchema,
    );
    if (replay) return replay;
    const version = await lockCandidate(tx, versionId, input.expectedRevision);
    const where = input.sourceKeySha256 ? ` AND source_group_key IN (${input.sourceKeySha256.map(() => '?').join(',')})` : '';
    const params: Array<string | number> = [versionId, ...(input.sourceKeySha256 ?? [])];
    const before = await tx.all(
      `SELECT source_group_key AS groupKey,COUNT(*) AS n FROM catalog_entries WHERE version_id=?${where}
       AND product_id IS NOT NULL GROUP BY source_group_key`,
      params,
    );
    const clearedGroups = before.length;
    const clearedBarcodes = before.reduce((sum, row) => sum + Number(row.n), 0);
    if (clearedGroups > 0) {
      const keys = before.map((row) => String(row.groupKey));
      await tx.run(
        `UPDATE catalog_entries SET product_id=NULL,product_name_snapshot=NULL,product_model_snapshot=NULL,product_external_code_snapshot=NULL,product_code_snapshot=NULL,mapping_source=NULL
         WHERE version_id=? AND source_group_key IN (${keys.map(() => '?').join(',')})`,
        [versionId, ...keys],
      );
      await tx.run(
        `UPDATE catalog_candidate_group_mappings SET product_id=NULL,mapping_status='unmapped',mapping_source='manual',updated_by=?,updated_at=UTC_TIMESTAMP(3),revision=revision+1
         WHERE version_id=? AND source_key_sha256 IN (${keys.map(() => '?').join(',')})`,
        [command.actor.username, versionId, ...keys],
      );
    }
    const nextRevision = version.candidateRevision + 1;
    const counts = await refreshCandidateIntegrity(tx, version, 'awaiting_mapping', nextRevision);
    const stage = clearedGroups > 0 ? 'awaiting_mapping' : version.workflowStage;
    await tx.run('UPDATE catalog_versions SET workflow_stage=? WHERE version_id=?', [stage, versionId]);
    const result = catalogCandidateClearMappingResultSchema.parse({
      versionId,
      candidateRevision: nextRevision,
      clearedGroups: Math.max(0, clearedGroups),
      clearedBarcodes,
      counts,
    });
    await audit(tx, command.actor, {
      action: 'catalog.candidate.mapping',
      targetId: String(versionId),
      before: { ownerCode: version.ownerCode, candidateRevision: version.candidateRevision },
      after: {
        ownerCode: version.ownerCode,
        operation: 'clear',
        candidateRevision: nextRevision,
        clearedGroups,
        clearedBarcodes,
        sourceKeySha256: input.sourceKeySha256,
        counts,
      },
    });
    await saveCommand(tx, 'catalog.candidate.mapping', command.key, idemInput, command.actor, result);
    return result;
  });
}

export async function submitCandidate(
  db: Database,
  command: { versionId: number; input: { expectedRevision: number }; key: string; actor: Actor },
): Promise<CatalogCandidateSubmitResult> {
  await assertP24CatalogReady(db);
  const { versionId, input } = command;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const idemInput = { versionId, ...input };
    const replay = await replayCommand(
      tx,
      'catalog.candidate.submit',
      command.key,
      idemInput,
      command.actor,
      catalogCandidateSubmitResultSchema,
    );
    if (replay) return replay;
    const version = await lockCandidate(tx, versionId, input.expectedRevision);
    const nextRevision = version.candidateRevision + 1;
    await tx.run(
      `UPDATE catalog_versions SET workflow_stage='submitted',candidate_revision=?,submitted_by=?,submitted_at=UTC_TIMESTAMP(3) WHERE version_id=?`,
      [nextRevision, command.actor.username, versionId],
    );
    const rule = await ruleForVersion(tx, version);
    const { states } = await loadGroupStates(tx, { ...version, candidateRevision: nextRevision }, rule?.config ?? null);
    const counts = mappingCounts(states);
    const updated = await getVersion(tx, versionId);
    const result = catalogCandidateSubmitResultSchema.parse({
      versionId,
      candidateRevision: nextRevision,
      workflowStage: 'submitted',
      submittedAt: updated.submittedAt ?? isoDate(new Date().toISOString()),
      submittedBy: command.actor.username,
      counts,
    });
    await audit(tx, command.actor, {
      action: 'catalog.candidate.submit',
      targetId: String(versionId),
      before: { ownerCode: version.ownerCode, candidateRevision: version.candidateRevision, workflowStage: version.workflowStage },
      after: { ownerCode: version.ownerCode, candidateRevision: nextRevision, workflowStage: 'submitted', counts },
    });
    await saveCommand(tx, 'catalog.candidate.submit', command.key, idemInput, command.actor, result);
    return result;
  });
}

export async function assertCandidateIsP24(db: Database, version: CatalogVersion): Promise<void> {
  ensure(
    version.contentSchemaVersion !== null || version.ruleId !== null || version.importScope !== null || (await p24CatalogReady(db)),
    'SCHEMA_NOT_MIGRATED',
    '条码目录还需完成升级，请联系系统维护人员处理后再试',
  );
}
