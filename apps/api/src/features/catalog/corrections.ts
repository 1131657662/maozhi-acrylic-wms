import { randomUUID } from 'node:crypto';
import {
  catalogCorrectionDetailSchema,
  catalogCorrectionListSchema,
  catalogCorrectionSchema,
  type CatalogCorrection,
  type CatalogCorrectionCreateInput,
  type CatalogCorrectionDetail,
  type CatalogCorrectionImpact,
  type CatalogCorrectionList,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { catalogDiff, diffCounts } from './diff.ts';
import { catalogContentHashV2, type CatalogEntry } from './hash.ts';
import { getVersion, insertEntries, nextOwnerVersionNo, ownerHead, readEntries } from './repository.ts';
import { assertP24CatalogReady } from './rules.ts';
import { computeReadiness, loadGroupStates, mappingCounts, ruleForVersion } from './p24-candidates.ts';
import { businessProductCode, loadProducts } from './p24/products.ts';

function parseJson(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? JSON.parse(value) : value;
}

function correctionFromRow(row: Record<string, unknown>): CatalogCorrection {
  return catalogCorrectionSchema.parse({
    correctionId: String(row.correction_id),
    ownerCode: String(row.owner_code),
    baseVersionId: Number(row.base_version_id),
    correctionVersionId: Number(row.correction_version_id),
    reason: String(row.reason),
    scope: String(row.scope),
    impact: parseJson(row.impact_json) as CatalogCorrectionImpact,
    createdBy: String(row.created_by),
    createdAt: isoDate(row.created_at),
  });
}

async function affectedFacts(
  tx: Database,
  ownerCode: string,
  baseVersionId: number,
  barcodes: string[],
): Promise<{ pendingScanFacts: number; pendingJobItems: number; oldVersionFacts: number }> {
  if (!barcodes.length) return { pendingScanFacts: 0, pendingJobItems: 0, oldVersionFacts: 0 };
  const placeholders = barcodes.map(() => '?').join(',');
  const pending = await tx.get(
    `SELECT COUNT(DISTINCT f.id) AS n FROM scan_facts f
     LEFT JOIN scan_fact_context c ON c.fact_id=f.id
     WHERE f.revoked_at IS NULL AND c.catalog_version_id=? AND c.barcode IN (${placeholders})
       AND NOT EXISTS (SELECT 1 FROM outbound_trips t WHERE t.id=f.trip_id AND t.status='confirmed')
       AND EXISTS (SELECT 1 FROM outbound_orders o WHERE o.id=f.plan_id AND o.status<>'confirmed')`,
    [baseVersionId, ...barcodes],
  );
  const old = await tx.get(
    `SELECT COUNT(DISTINCT c.fact_id) AS n FROM scan_fact_context c WHERE c.catalog_version_id=? AND c.barcode IN (${placeholders})`,
    [baseVersionId, ...barcodes],
  );
  let jobItems = 0;
  if (await tx.get("SHOW TABLES LIKE 'outbound_work_items'")) {
    const items = await tx.get(
      `SELECT COUNT(DISTINCT i.id) AS n FROM outbound_work_items i JOIN outbound_work_sessions s ON s.id=i.session_id
       WHERE i.status='active' AND s.status='open' AND i.catalog_version=? AND i.barcode IN (${placeholders})`,
      [baseVersionId, ...barcodes],
    );
    jobItems = Number(items?.n ?? 0);
  }
  void ownerCode;
  return {
    pendingScanFacts: Number(pending?.n ?? 0),
    pendingJobItems: jobItems,
    oldVersionFacts: Number(old?.n ?? 0),
  };
}

async function insertBaseMappingRows(
  tx: Database,
  versionId: number,
  entries: CatalogEntry[],
  actor: string,
  override?: { sourceKeySha256: string; productId: string },
): Promise<void> {
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of entries) {
    const key = entry.sourceGroupKey ?? '';
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  for (const [key, list] of groups) {
    if (override && override.sourceKeySha256 === key) {
      await tx.run(
        `INSERT INTO catalog_candidate_group_mappings(version_id,source_key_sha256,product_id,mapping_status,mapping_source,updated_by,updated_at,revision)
         VALUES(?,?,?,'mapped','correction',?,UTC_TIMESTAMP(3),0)
         ON DUPLICATE KEY UPDATE product_id=VALUES(product_id),mapping_status='mapped',mapping_source='correction',updated_by=VALUES(updated_by),updated_at=VALUES(updated_at)`,
        [versionId, key, override.productId, actor],
      );
      continue;
    }
    const products = new Set(list.map((entry) => entry.productId).filter((id): id is string => !!id));
    if (products.size > 1) {
      await tx.run(
        `INSERT INTO catalog_candidate_group_mappings(version_id,source_key_sha256,product_id,mapping_status,mapping_source,updated_by,updated_at,revision)
         VALUES(?,?,NULL,'conflict','legacy_copy',?,UTC_TIMESTAMP(3),0)
         ON DUPLICATE KEY UPDATE product_id=NULL,mapping_status='conflict',mapping_source='legacy_copy',updated_by=VALUES(updated_by),updated_at=VALUES(updated_at)`,
        [versionId, key, actor],
      );
    } else if (products.size === 1) {
      await tx.run(
        `INSERT INTO catalog_candidate_group_mappings(version_id,source_key_sha256,product_id,mapping_status,mapping_source,updated_by,updated_at,revision)
         VALUES(?,?,?,'mapped','reuse',?,UTC_TIMESTAMP(3),0)
         ON DUPLICATE KEY UPDATE product_id=VALUES(product_id),mapping_status='mapped',mapping_source='reuse',updated_by=VALUES(updated_by),updated_at=VALUES(updated_at)`,
        [versionId, key, [...products][0]!, actor],
      );
    } else {
      await tx.run(
        `INSERT INTO catalog_candidate_group_mappings(version_id,source_key_sha256,product_id,mapping_status,mapping_source,updated_by,updated_at,revision)
         VALUES(?,?,NULL,'unmapped','manual',?,UTC_TIMESTAMP(3),0)
         ON DUPLICATE KEY UPDATE product_id=NULL,mapping_status='unmapped',mapping_source='manual',updated_by=VALUES(updated_by),updated_at=VALUES(updated_at)`,
        [versionId, key, actor],
      );
    }
  }
}

export async function createCorrection(
  db: Database,
  command: { versionId: number; input: CatalogCorrectionCreateInput; key: string; actor: Actor },
): Promise<CatalogCorrectionDetail> {
  await assertP24CatalogReady(db);
  const { versionId, input } = command;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const idemInput = { versionId, ...input };
    const replay = await replayCommand(tx, 'catalog.correction.create', command.key, idemInput, command.actor, catalogCorrectionDetailSchema);
    if (replay) return replay;
    const base = await getVersion(tx, versionId);
    if (base.isLegacy || !base.ownerCode) throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录只读', 422);
    if (base.status !== 'published')
      throw new AppError('CATALOG_CORRECTION_REQUIRED', '只有已发布目录版本可以创建纠错候选', 409);
    const ownerCode = base.ownerCode;
    await tx.get('SELECT code FROM master_owners WHERE code=? FOR UPDATE', [ownerCode]);
    const head = await ownerHead(tx, ownerCode);
    if (!head || head.versionId !== base.versionId)
      throw new AppError('CATALOG_BASE_CHANGED', '只能从当前已发布目录创建纠错候选，请刷新后重试', 409);
    if (!base.ruleId || !base.sourceSnapshotSha256)
      throw new AppError('CATALOG_RULE_INACTIVE', '当前发布版本缺少 P24 导入规则/来源快照，不能直接纠错；请先重建候选', 409);
    const rule = await ruleForVersion(tx, base);
    if (!rule) throw new AppError('CATALOG_RULE_INACTIVE', '导入规则不存在，不能纠错', 409);
    const baseRaw = await tx.get('SELECT * FROM catalog_versions WHERE version_id=?', [versionId]);
    const baseEntries = await readEntries(tx, versionId);
    const newEntries = baseEntries.map((entry) => ({ ...entry }));
    let affectedGroups = 0;
    let affectedBarcodes = 0;
    let sampleBarcodes: string[] = [];
    let productTargetId: string | null = null;
    if (input.scope === 'source_group') {
      const key = input.sourceKeySha256!;
      const groupEntries = newEntries.filter((entry) => entry.sourceGroupKey === key);
      if (!groupEntries.length)
        throw new AppError('CATALOG_MAPPING_TARGET_INVALID', '来源组不存在于当前发布目录', 422, { sourceKeySha256: key });
      const products = await loadProducts(tx, ownerCode);
      const product = products.find((item) => item.id === input.newProductId);
      if (!product || product.deleted || !product.active)
        throw new AppError('CATALOG_MAPPING_TARGET_INVALID', '纠错目标必须是同货主有效系统商品', 422, {
          productId: input.newProductId,
        });
      const oldProducts = new Set(groupEntries.map((entry) => entry.productId ?? null));
      for (const entry of groupEntries) {
        entry.productId = product.id;
        entry.productNameSnapshot = product.name;
        entry.productModelSnapshot = product.model;
        entry.productExternalCodeSnapshot = product.externalCode;
        entry.productCodeSnapshot = businessProductCode(product.code);
        entry.mappingSource = 'correction';
      }
      affectedGroups = 1;
      affectedBarcodes = groupEntries.length;
      sampleBarcodes = groupEntries.slice(0, 20).map((entry) => entry.barcode);
      productTargetId = product.id;
      void oldProducts;
    } else {
      const wanted = new Set(input.barcodes);
      const hits = baseEntries.filter((entry) => wanted.has(entry.barcode));
      if (hits.length !== wanted.size)
        throw new AppError('CATALOG_MAPPING_TARGET_INVALID', '部分条码不在当前发布目录中', 422, {
          missing: [...wanted].filter((barcode) => !hits.some((entry) => entry.barcode === barcode)).slice(0, 20),
        });
      affectedBarcodes = hits.length;
      affectedGroups = new Set(hits.map((entry) => entry.sourceGroupKey ?? '')).size;
      sampleBarcodes = hits.slice(0, 20).map((entry) => entry.barcode);
    }
    const affectedList =
      input.scope === 'source_group'
        ? newEntries.filter((entry) => entry.sourceGroupKey === input.sourceKeySha256).map((entry) => entry.barcode)
        : [...input.barcodes];
    const exactFacts = await affectedFacts(tx, ownerCode, versionId, affectedList);
    const impact: CatalogCorrectionImpact = {
      affectedGroups,
      affectedBarcodes,
      sampleBarcodes,
      pendingJobItems: exactFacts.pendingJobItems,
      pendingScanFacts: exactFacts.pendingScanFacts,
      oldVersionFacts: exactFacts.oldVersionFacts,
      oldVersionUsageKnown: false,
      oldVersionUsageNote: '设备是否在线及未登记离线记录无法核实，显示为未知',
    };
    const correctionVersionId = await nextOwnerVersionNo(tx, ownerCode);
    const uploadUuid = randomUUID();
    await tx.run(
      `INSERT INTO catalog_versions(upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
        rule_id,rule_version,import_scope,candidate_revision,source_snapshot_sha256,merged_base_version_id,
        base_version_id,base_revision,status,source_kind,source_name,source_encoding,source_sha256,content_sha256,
        parser_version,source_bytes,entry_count,spec_count,diff_json,actor,created_at,correction_of_version_id,
        correction_reason,workflow_stage,content_schema_version)
       VALUES(?,?,?,0,?,?,?,?,0,?,NULL,?,?,'validated','correction',?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),?,?,'awaiting_mapping',?)`,
      [
        uploadUuid,
        ownerCode,
        correctionVersionId,
        base.capabilityVersionId,
        base.ruleId,
        base.ruleVersion,
        base.importScope ?? 'full',
        base.sourceSnapshotSha256,
        base.versionId,
        head.revision,
        String(baseRaw?.source_name ?? base.sourceName),
        String(baseRaw?.source_encoding ?? 'utf-8'),
        String(baseRaw?.source_sha256 ?? base.sourceSha256),
        base.contentSha256,
        String(baseRaw?.parser_version ?? 'p24'),
        baseRaw && Buffer.isBuffer(baseRaw.source_bytes) ? baseRaw.source_bytes : Buffer.from('[]'),
        newEntries.length,
        new Set(newEntries.map((entry) => entry.sourceSpec)).size,
        JSON.stringify(base.diffCounts),
        command.actor.username,
        base.versionId,
        input.reason,
        base.contentSchemaVersion ?? 'p24-content-v1',
      ],
    );
    const inserted = await tx.get('SELECT version_id FROM catalog_versions WHERE upload_uuid=?', [uploadUuid]);
    const newVersionId = Number(inserted!.version_id);
    await insertEntries(tx, newVersionId, newEntries);
    await insertBaseMappingRows(
      tx,
      newVersionId,
      newEntries,
      command.actor.username,
      input.scope === 'source_group' ? { sourceKeySha256: input.sourceKeySha256!, productId: productTargetId! } : undefined,
    );
    const content = catalogContentHashV2(newEntries, {
      ownerCode,
      ruleId: base.ruleId,
      ruleVersion: base.ruleVersion,
      sourceKeyDefSha256: rule.rule.sourceKeyDefSha256,
      contentSchemaVersion: base.contentSchemaVersion ?? 'p24-content-v1',
    });
    const diff = diffCounts(catalogDiff(baseEntries, newEntries));
    const version = await getVersion(tx, newVersionId);
    const { states } = await loadGroupStates(tx, version, rule.config);
    const counts = mappingCounts(states);
    const stage =
      input.scope === 'source_group' &&
      counts.totalGroups > 0 &&
      counts.mappedGroups === counts.totalGroups &&
      counts.conflictGroups === 0 &&
      counts.invalidGroups === 0
        ? 'awaiting_review'
        : 'awaiting_mapping';
    await tx.run('UPDATE catalog_versions SET content_sha256=?,diff_json=?,workflow_stage=? WHERE version_id=?', [
      content,
      JSON.stringify(diff),
      stage,
      newVersionId,
    ]);
    const correctionId = randomUUID();
    await tx.run(
      `INSERT INTO catalog_corrections(correction_id,owner_code,base_version_id,correction_version_id,reason,scope,impact_json,created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [correctionId, ownerCode, versionId, newVersionId, input.reason, input.scope, JSON.stringify(impact), command.actor.username],
    );
    const detail = await buildCorrectionDetail(tx, correctionId, true);
    await audit(tx, command.actor, {
      action: 'catalog.correction.create',
      targetId: correctionId,
      before: { ownerCode, baseVersionId: versionId, activeVersion: head.versionId },
      after: {
        correctionId,
        ownerCode,
        baseVersionId: versionId,
        correctionVersionId: newVersionId,
        reason: input.reason,
        scope: input.scope,
        sourceKeySha256: input.sourceKeySha256,
        barcodes: input.scope === 'partial_barcodes' ? input.barcodes.slice(0, 50) : undefined,
        newProductId: productTargetId,
        impact,
      },
    });
    await saveCommand(tx, 'catalog.correction.create', command.key, idemInput, command.actor, detail);
    return detail;
  });
}

async function buildCorrectionDetail(tx: Database, correctionId: string, enabled: boolean): Promise<CatalogCorrectionDetail> {
  const row = await tx.get('SELECT * FROM catalog_corrections WHERE correction_id=?', [correctionId]);
  if (!row) throw new AppError('NOT_FOUND', '纠错记录不存在', 404);
  const base = correctionFromRow(row);
  const version = await getVersion(tx, base.correctionVersionId);
  const rule = await ruleForVersion(tx, version);
  const { reference, scanReady } = await computeReadiness(tx, {
    version,
    enabled,
    ruleConfig: rule?.config ?? null,
  });
  return catalogCorrectionDetailSchema.parse({
    ...base,
    version,
    ownerVersionNo: version.ownerVersionNo,
    readiness: { reference, scanReady },
  });
}

export async function correctionDetail(db: Database, correctionId: string, enabled: boolean): Promise<CatalogCorrectionDetail> {
  await assertP24CatalogReady(db);
  return buildCorrectionDetail(db, correctionId, enabled);
}

export async function listCorrections(
  db: Database,
  versionId: number,
  query: { page: number; pageSize: number },
): Promise<CatalogCorrectionList> {
  await assertP24CatalogReady(db);
  await getVersion(db, versionId);
  const total = Number(
    (await db.get('SELECT COUNT(*) AS n FROM catalog_corrections WHERE base_version_id=?', [versionId]))?.n ?? 0,
  );
  const rows = await db.all(
    'SELECT * FROM catalog_corrections WHERE base_version_id=? ORDER BY created_at DESC,correction_id DESC LIMIT ? OFFSET ?',
    [versionId, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return catalogCorrectionListSchema.parse({ items: rows.map(correctionFromRow), total });
}
