import type { Detail, FactInput, ScanContextInput } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { gramsToDecimal, decimalToGrams } from '../../db/weight.ts';
import { sqlDate } from '../../db/dates.ts';
import { p51Ready, p53CatalogReady } from '../../db/schema-support.ts';
import { p24Columns } from './p24.ts';
import { lookupOwnerBarcode, requireScannableOwnerBarcode, type OwnerCatalogEntry } from './catalog-gate.ts';

/** 事实正文中描述的目录版本条目（用于校验正文不可变与保留原商品解释）。 */
export interface DeclaredFactCatalog {
  versionId: number;
  isLegacy: boolean;
  versionOwnerCode: string | null;
  publishKind: string | null;
  sourceSpec: string | null;
  weightGrams: number;
  sourceGroupKey: string | null;
  productId: string | null;
  productCode: string | null;
  productName: string | null;
  productModel: string | null;
  productExternalCode: string | null;
  productOwnerCode: string | null;
  productActive: boolean;
  productDeleted: boolean;
  productInventoryEligible: boolean;
  productNameSnapshot: string | null;
  productModelSnapshot: string | null;
  productExternalCodeSnapshot: string | null;
}

/**
 * 校验事实正文与其声明的历史目录版本一致（版本已发布、完整码在该版本、重量一致）。
 * 这里只判断“正文自身是否合法”；与当前单据/当前目录的冲突由 evaluateFact 判为待核对，不丢弃。
 */
export async function loadDeclaredFactCatalog(db: Database, fact: FactInput): Promise<DeclaredFactCatalog> {
  const ownerAware = await p53CatalogReady(db);
  const versionCols = await p24Columns(db, 'catalog_versions');
  const entryCols = await p24Columns(db, 'catalog_entries');
  const publishKind = versionCols.has('publish_kind') ? 'v.publish_kind' : 'NULL';
  const version = await db.get(
    `SELECT v.version_id AS versionId,v.status,${ownerAware ? 'v.owner_code' : 'NULL'} AS ownerCode,
       ${ownerAware ? 'v.is_legacy' : '1'} AS isLegacy,${publishKind} AS publishKind
     FROM catalog_versions v WHERE v.version_id=?`,
    [fact.catalogVersion],
  );
  ensure(version && String(version.status) === 'published', 'CATALOG_VERSION_UNAVAILABLE', '所声明版本未发布或不存在');
  const weightGrams = entryCols.has('weight_grams') ? 'e.weight_grams' : 'NULL';
  const sourceGroupKey = entryCols.has('source_group_key') ? 'e.source_group_key' : 'NULL';
  const nameSnapshot = entryCols.has('product_name_snapshot') ? 'e.product_name_snapshot' : 'NULL';
  const modelSnapshot = entryCols.has('product_model_snapshot') ? 'e.product_model_snapshot' : 'NULL';
  const externalSnapshot = entryCols.has('product_external_code_snapshot')
    ? 'e.product_external_code_snapshot'
    : 'NULL';
  let row: Row | undefined;
  if (ownerAware) {
    row = await db.get(
      `SELECT e.barcode,e.weight_tonnes,e.source_spec,${weightGrams} AS weight_grams,${sourceGroupKey} AS source_group_key,
         ${nameSnapshot} AS product_name_snapshot,${modelSnapshot} AS product_model_snapshot,
         ${externalSnapshot} AS product_external_code_snapshot,
         e.product_id,e.legacy_product_code,
         p.id AS p_id,p.code AS p_code,p.name AS p_name,p.model AS p_model,
         p.external_code AS p_external_code,p.owner_code AS p_owner,p.active AS p_active,
         p.source_del_flag AS p_del,p.inventory_eligible AS p_eligible,
         p2.id AS p2_id,p2.code AS p2_code,p2.name AS p2_name,p2.model AS p2_model,
         p2.external_code AS p2_external_code,p2.owner_code AS p2_owner,p2.active AS p2_active,
         p2.source_del_flag AS p2_del,p2.inventory_eligible AS p2_eligible
       FROM catalog_entries e
       LEFT JOIN master_products p ON p.id=e.product_id
       LEFT JOIN master_products p2 ON p2.code=e.legacy_product_code
       WHERE e.version_id=? AND e.barcode=?`,
      [fact.catalogVersion, fact.barcode],
    );
  } else {
    row = await db.get(
      `SELECT e.barcode,e.weight_tonnes,e.source_spec,NULL AS weight_grams,NULL AS source_group_key,
         NULL AS product_name_snapshot,NULL AS product_model_snapshot,NULL AS product_external_code_snapshot,
         NULL AS product_id,e.legacy_product_code,
         NULL AS p_id,p.code AS p_code,p.name AS p_name,p.model AS p_model,
         NULL AS p_external_code,NULL AS p_owner,p.active AS p_active,
         p.source_del_flag AS p_del,p.inventory_eligible AS p_eligible,
         NULL AS p2_id,NULL AS p2_code,NULL AS p2_name,NULL AS p2_model,
         NULL AS p2_external_code,NULL AS p2_owner,NULL AS p2_active,NULL AS p2_del,NULL AS p2_eligible
       FROM catalog_entries e LEFT JOIN master_products p ON p.code=e.legacy_product_code
       WHERE e.version_id=? AND e.barcode=?`,
      [fact.catalogVersion, fact.barcode],
    );
  }
  ensure(row, 'UNKNOWN_BARCODE', '条码不在所声明的历史目录版本中');
  const grams =
    row!.weight_grams === null || row!.weight_grams === undefined
      ? decimalToGrams(row!.weight_tonnes)
      : Number(row!.weight_grams);
  ensure(grams === fact.weightGrams, 'WEIGHT_MISMATCH', '实重与所声明的历史目录版本不一致');
  // 优先 P24 product_id 指向的系统商品；product_id 为空时回退 legacy_product_code 对应的商品。
  const primary = {
    id: row!.p_id,
    code: row!.p_code,
    name: row!.p_name,
    model: row!.p_model,
    external: row!.p_external_code,
    owner: row!.p_owner,
    active: row!.p_active,
    del: row!.p_del,
    eligible: row!.p_eligible,
  };
  const legacy = {
    id: row!.p2_id,
    code: row!.p2_code,
    name: row!.p2_name,
    model: row!.p2_model,
    external: row!.p2_external_code,
    owner: row!.p2_owner,
    active: row!.p2_active,
    del: row!.p2_del,
    eligible: row!.p2_eligible,
  };
  // 货主目录条目一旦有 product_id，就以它为准（找不到商品不做 legacy 回退，避免静默换商品）。
  const useProductId = ownerAware && row!.product_id !== null && row!.product_id !== undefined;
  const chosen =
    useProductId ? primary : ownerAware && row!.p2_id != null ? legacy : ownerAware ? primary : primary;
  const str = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));
  const versionOwner = str(version.ownerCode);
  return {
    versionId: fact.catalogVersion,
    isLegacy: Number(version.isLegacy ?? 1) === 1 || !versionOwner,
    versionOwnerCode: versionOwner,
    publishKind: str(version.publishKind),
    sourceSpec: str(row!.source_spec),
    weightGrams: grams,
    sourceGroupKey: str(row!.source_group_key),
    productId: str(chosen.id),
    productCode: str(chosen.code),
    productName: str(chosen.name),
    productModel: str(chosen.model),
    productExternalCode: str(chosen.external),
    productOwnerCode: str(chosen.owner),
    productActive: Number(chosen.active ?? 0) === 1,
    productDeleted: Number(chosen.del ?? 0) !== 0,
    productInventoryEligible: Number(chosen.eligible ?? 0) === 1,
    productNameSnapshot: str(row!.product_name_snapshot),
    productModelSnapshot: str(row!.product_model_snapshot),
    productExternalCodeSnapshot: str(row!.product_external_code_snapshot),
  };
}

export interface FactEvaluation {
  status: 'valid' | 'pending';
  reasons: string[];
  /** 细粒度原因（仅服务端严格错误码映射用，不落库；落库只用 062 允许的 reason_code）。 */
  details: string[];
  declared: DeclaredFactCatalog;
  ownerCode: string;
  lineId: string | null;
  lineProductCode: string | null;
  context: ScanContextInput | null;
  current: OwnerCatalogEntry | null;
  productId: string | null;
  productCode: string | null;
  productName: string | null;
  productModel: string | null;
  productExternalCode: string | null;
  publishKind: string | null;
  sourceGroupKey: string | null;
  productNameSnapshot: string | null;
  productModelSnapshot: string | null;
  productExternalCodeSnapshot: string | null;
}

interface LineRow {
  id: string;
  productCode: string;
  productName: string;
  active: boolean;
  pendingClosed: boolean;
}

/** 从当前单据读取行（含已软删除的旧行，用于保留原行上下文而不重分配）。 */
async function loadOrderLine(
  db: Database,
  plan: Detail,
  lineId: string,
): Promise<{ line: LineRow | null; inOrder: boolean }> {
  const active = plan.lines.find((line) => line.id === lineId);
  if (active)
    return {
      inOrder: true,
      line: {
        id: active.id,
        productCode: active.productCode,
        productName: active.productName,
        active: true,
        pendingClosed: Boolean(active.pendingClosed),
      },
    };
  const row = await db.get(
    `SELECT l.id,l.product_code AS productCode,l.product_name AS productName,l.source_del_flag AS del,
       ${(await p51Ready(db)) ? 'COALESCE((SELECT 1 FROM outbound_line_closures c WHERE c.line_id=l.id LIMIT 1),0)' : '0'} AS closed
     FROM outbound_lines l WHERE l.id=? AND l.order_id=?`,
    [lineId, plan.id],
  );
  if (!row) return { line: null, inOrder: false };
  return {
    inOrder: false,
    line: {
      id: String(row.id),
      productCode: String(row.productCode),
      productName: String(row.productName),
      active: false,
      pendingClosed: Number(row.closed) === 1,
    },
  };
}

/**
 * F-09/A25：同品行变更痕迹探测。存在以下任一情形时，不得把无上下文旧事实自动绑到新建同品行：
 * - 同品已软删旧行（source_del_flag=1）；
 * - 当前唯一同品行本身是规划变更新增行（origin='added' / added_change_id 非空）；
 * - 同品旧行已结束待发（存在另一同品行的 line closure）。
 */
async function hasSameProductLineChangeTrace(
  db: Database,
  orderId: string,
  productCode: string,
  candidateLineId: string,
): Promise<boolean> {
  const deleted = await db.get(
    `SELECT 1 AS hit FROM outbound_lines WHERE order_id=? AND product_code=? AND source_del_flag=1 LIMIT 1`,
    [orderId, productCode],
  );
  if (deleted) return true;
  if (!(await p51Ready(db))) return false;
  const candidate = await db.get('SELECT origin,added_change_id AS addedChangeId FROM outbound_lines WHERE id=?', [
    candidateLineId,
  ]);
  if (candidate && (String(candidate.origin) === 'added' || candidate.addedChangeId != null)) return true;
  const closed = await db.get(
    `SELECT 1 AS hit FROM outbound_line_closures c JOIN outbound_lines l ON l.id=c.line_id
     WHERE c.order_id=? AND l.product_code=? AND c.line_id<>? LIMIT 1`,
    [orderId, productCode, candidateLineId],
  );
  return Boolean(closed);
}

/**
 * 回网/写入时的共享核验（不抛业务冲突，返回待核对原因）：
 * - 正文相对声明版本必须合法（硬错误抛 AppError：版本/条码/重量/规格）；
 * - 当前单据货主、当前有效计划行、当前货主当前目录映射；
 * - 未映射/歧义/目标失效/跨货主/错商品/旧行/歧义多行 → pending（原 UUID/正文/原行保留，不丢弃、不重分配）。
 */
export async function evaluateFact(
  db: Database,
  input: { plan: Detail; fact: FactInput; context?: ScanContextInput | null },
): Promise<FactEvaluation> {
  const { plan, fact } = input;
  const explicit = input.context ?? null;
  const declared = await loadDeclaredFactCatalog(db, fact);
  if (explicit) ensure(explicit.sourceSpec === declared.sourceSpec, 'FACT_CONTEXT_MISMATCH', '规格与所声明的历史目录版本不一致');
  const ownerCode = plan.ownerCode ?? '';
  const reasons: string[] = [];
  const details: string[] = [];
  const addReason = (reason: string, detail?: string) => {
    if (!reasons.includes(reason)) reasons.push(reason);
    if (detail && !details.includes(detail)) details.push(detail);
  };
  const ownerAware = await p53CatalogReady(db);
  const lookup = ownerAware && ownerCode ? await lookupOwnerBarcode(db, ownerCode, fact.barcode) : null;
  const hasOwnerCatalog = Boolean(lookup && lookup.versionId != null);
  let current: OwnerCatalogEntry | null = null;
  let currentProductCode: string | null = null;
  let publishKind: string | null = declared.publishKind;
  let sourceGroupKey: string | null = declared.sourceGroupKey;
  if (hasOwnerCatalog) {
    publishKind = lookup!.publishKind ?? publishKind;
    if (!lookup!.found) {
      addReason('unmapped', lookup!.otherOwner ? 'owner_mismatch' : 'barcode_removed');
    } else {
      current = lookup!.entry!;
      sourceGroupKey = current.sourceGroupKey ?? sourceGroupKey;
      if (current.state === 'unmapped') addReason('unmapped', 'unmapped');
      else if (current.state === 'ambiguous') addReason('unmapped', 'ambiguous');
      else if (current.state === 'invalid')
        addReason('product_changed', current.reason === 'owner_mismatch' ? 'owner_mismatch' : 'invalid_target');
      else currentProductCode = current.product!.code;
      if (current.state === 'mapped' && declared.productCode && declared.productCode !== current.product!.code) {
        const correction = await isCorrectionVersion(db, current.versionId);
        addReason(correction ? 'directory_corrected' : 'product_changed', 'product_changed');
      }
    }
  } else if (ownerCode && declared.productCode) {
    // 旧库/旧全局目录兼容：仅当货主还没有当前已发布目录时回退声明版本的原始商品解释。
    if (!declared.isLegacy && ownerAware) addReason('unmapped', 'barcode_removed');
  }
  // 声明版本里的原始商品解释本身也要有有效目标（未映射/失效/跨货主不得有效）；
  // 但旧事实在原版未归属时，若当前货主目录已明确映射到有效商品，以当前目录为准确认目标。
  if (!declared.productCode && !(hasOwnerCatalog && currentProductCode != null)) addReason('unmapped', 'unmapped');
  if (declared.productOwnerCode && ownerCode && declared.productOwnerCode !== ownerCode)
    addReason('unmapped', 'owner_mismatch');
  if (declared.productCode && !declared.isLegacy) {
    if (!declared.productActive || declared.productDeleted) addReason('product_changed', 'invalid_target');
  }
  // 归行：显式上下文优先；无上下文时仅在同商品唯一有效行时可绑定，绝不取首行。
  let contextOut: ScanContextInput | null = null;
  let line: LineRow | null = null;
  let inOrder = false;
  if (explicit && explicit.outboundLineId) {
    const loaded = await loadOrderLine(db, plan, explicit.outboundLineId);
    line = loaded.line;
    inOrder = loaded.inOrder;
    if (!line) addReason('line_missing', 'line_missing');
    else {
      contextOut = { ...explicit, sourceSpec: declared.sourceSpec };
      if (!inOrder) addReason('line_missing', 'line_missing');
      if (line.pendingClosed) addReason('line_cancelled', 'line_cancelled');
    }
  } else if (reasons.length === 0) {
    // 无上下文只按事实声明版本的原始商品查找同品唯一有效行；不按前缀/不按当前目录猜行、不取首行。
    const target = declared.productCode;
    const candidates = target ? plan.lines.filter((item) => item.productCode === target) : [];
    const candidate = candidates.length === 1 ? candidates[0]! : null;
    if (candidate && candidate.pendingClosed) {
      line = {
        id: candidate.id,
        productCode: candidate.productCode,
        productName: candidate.productName,
        active: true,
        pendingClosed: true,
      };
      inOrder = true;
      contextOut = { outboundLineId: line.id, sourceSpec: declared.sourceSpec, resolvedAt: null };
      addReason('line_cancelled', 'line_cancelled');
    } else if (candidate && (await hasSameProductLineChangeTrace(db, plan.id, candidate.productCode, candidate.id))) {
      // F-09/A25：同品存在软删旧行/取消旧行/新建行痕迹时，不得仅凭“当前唯一同品行”自动绑到新建同品行。
      addReason('line_changed', 'line_changed');
    } else if (candidate) {
      line = {
        id: candidate.id,
        productCode: candidate.productCode,
        productName: candidate.productName,
        active: true,
        pendingClosed: false,
      };
      inOrder = true;
      contextOut = { outboundLineId: line.id, sourceSpec: declared.sourceSpec, resolvedAt: null };
    } else if (candidates.length > 1) addReason('line_missing', 'line_ambiguous');
    else addReason('line_missing', 'line_missing');
  }
  if (line) {
    const expectedProduct = currentProductCode ?? declared.productCode;
    if (expectedProduct && line.productCode !== expectedProduct) addReason('line_changed', 'product_mismatch');
    // 旧行未变更保留；旧行删除/取消不得被新行继承（这里 line 仍是原记录行，不迁移）。
    const eligible = await db.get('SELECT inventory_eligible AS eligible FROM master_products WHERE code=?', [
      line.productCode,
    ]);
    if (eligible && Number(eligible.eligible) !== 1) addReason('product_changed', 'product_mismatch');
  }
  const product = current?.product ?? null;
  const status = reasons.length ? 'pending' : 'valid';
  return {
    status,
    reasons,
    details,
    declared,
    ownerCode,
    lineId: line?.id ?? null,
    lineProductCode: line?.productCode ?? null,
    context: line && contextOut ? { ...contextOut, outboundLineId: line.id } : null,
    current,
    productId: declared.productId ?? product?.id ?? null,
    productCode: product?.code ?? declared.productCode ?? null,
    productName: declared.productNameSnapshot ?? declared.productName ?? product?.name ?? null,
    productModel: declared.productModelSnapshot ?? declared.productModel ?? product?.model ?? null,
    productExternalCode: declared.productExternalCodeSnapshot ?? declared.productExternalCode ?? product?.externalCode ?? null,
    publishKind,
    sourceGroupKey,
    productNameSnapshot: declared.productNameSnapshot ?? declared.productName ?? product?.name ?? null,
    productModelSnapshot: declared.productModelSnapshot ?? declared.productModel ?? product?.model ?? null,
    productExternalCodeSnapshot:
      declared.productExternalCodeSnapshot ?? declared.productExternalCode ?? product?.externalCode ?? null,
  };
}

/** 将待核对原因映射为严格绑定路径（交接/Web）的稳定错误码；不吞掉冲突。 */
export function assertFactValid(evaluation: FactEvaluation): void {
  if (evaluation.status === 'valid') return;
  const reasons = evaluation.reasons;
  const details = evaluation.details;
  if (details.includes('directory_corrected') || details.includes('product_changed'))
    throw new AppError('CATALOG_CORRECTION_REQUIRED', '目录商品已纠正，旧记录须保留原解释并待核对，不能自动绑定新商品', 409, {
      reasons,
    });
  if (details.includes('owner_mismatch'))
    throw new AppError('OWNER_MISMATCH', '条码或商品不属于当前单据货主，不能跨货主登记', 422, { reasons });
  if (details.includes('ambiguous') || details.includes('invalid_target'))
    throw new AppError('CATALOG_SCAN_UNMAPPED', '条码在当前货主目录不能有效映射到系统商品，不能作为有效扫码项', 422, {
      reasons,
    });
  if (details.includes('barcode_removed'))
    throw new AppError('UNKNOWN_BARCODE', '当前货主目录无此条码，不能作为有效扫码项', 422, { reasons });
  if (details.includes('unmapped'))
    throw new AppError('CATALOG_SCAN_UNMAPPED', '条码在当前货主目录不能有效映射到系统商品，不能作为有效扫码项', 422, {
      reasons,
    });
  if (details.includes('product_mismatch'))
    throw new AppError('PRODUCT_MISMATCH', '条码商品与所选计划行商品不一致，不能自动换行', 422, { reasons });
  if (details.includes('line_cancelled'))
    throw new AppError('LINE_ALREADY_CLOSED', '该行已结束待发，不能继续登记', 409, { reasons });
  if (details.includes('line_changed'))
    throw new AppError(
      'FACT_CONTEXT_REQUIRED',
      '原计划行已变更，缺少可靠原行，不能自动关联到新建同品行',
      409,
      { reasons },
    );
  if (details.includes('line_missing') || details.includes('line_ambiguous'))
    throw new AppError(
      'FACT_CONTEXT_REQUIRED',
      details.includes('line_ambiguous')
        ? '本单存在多个同商品行，缺少可靠原行，不能自动取首行'
        : '必须选择原单内有效的商品作业行；旧事实保留原记录并完成设备交接',
      409,
      { reasons },
    );
  throw new AppError('CATALOG_REVIEW_REQUIRED', '该记录存在待核对事项，暂不能作为有效扫码项', 409, { reasons });
}

async function isCorrectionVersion(db: Database, versionId: number): Promise<boolean> {
  const columns = await p24Columns(db, 'catalog_versions');
  if (!columns.has('correction_of_version_id')) return false;
  const row = await db.get('SELECT correction_of_version_id AS correctionOf FROM catalog_versions WHERE version_id=?', [
    versionId,
  ]);
  return row?.correctionOf != null;
}

export interface ResolvedContext extends ScanContextInput {
  productCode: string;
  productId?: string | null;
  bindingSource: string;
  attribution: 'catalog' | 'manual';
  publishKind?: string | null;
  sourceGroupKey?: string | null;
  snapshotProductId?: string | null;
  snapshotProductName?: string | null;
  snapshotProductModel?: string | null;
  snapshotProductExternalCode?: string | null;
}

/**
 * 严格路径（交接收录/绑定）：必须给出当前有效原行，且正文、当前目录、当前计划行全一致；
 * 冲突不绑定（抛错），由 Web 或业务更正处理。不自动取首行、不自动换商品。
 */
export async function resolveContext(
  db: Database,
  input: { planId: string; fact: FactInput; context?: ScanContextInput },
): Promise<ResolvedContext> {
  const { planId, fact } = input;
  const plan = await getOrderForContext(db, planId);
  const context = input.context;
  if (!context) {
    const evaluation = await evaluateFact(db, { plan, fact });
    if (evaluation.status === 'valid' && evaluation.context) return toResolved(evaluation, 'legacy-exact');
    assertFactValid(evaluation);
    throw new AppError('FACT_CONTEXT_REQUIRED', '旧事实缺少可靠 ERP 作业行，请保留原记录并完成设备交接', 409, {
      reasons: evaluation.reasons,
    });
  }
  const evaluation = await evaluateFact(db, { plan, fact, context });
  if (evaluation.status !== 'valid' || !evaluation.context) {
    assertFactValid(evaluation);
    throw new AppError('FACT_CONTEXT_REQUIRED', '旧事实缺少可靠 ERP 作业行，请保留原记录并完成设备交接', 409, {
      reasons: evaluation.reasons,
    });
  }
  return toResolved(evaluation, 'explicit-line');
}

function toResolved(evaluation: FactEvaluation, bindingSource: string): ResolvedContext {
  const context = evaluation.context!;
  return {
    ...context,
    productCode: evaluation.lineProductCode ?? evaluation.productCode ?? '',
    productId: evaluation.productId,
    bindingSource,
    attribution: 'catalog',
    publishKind: evaluation.publishKind,
    sourceGroupKey: evaluation.sourceGroupKey,
    snapshotProductId: evaluation.productId,
    snapshotProductName: evaluation.productNameSnapshot,
    snapshotProductModel: evaluation.productModelSnapshot,
    snapshotProductExternalCode: evaluation.productExternalCodeSnapshot,
  };
}

async function getOrderForContext(db: Database, planId: string): Promise<Detail> {
  const { getOrder } = await import('../outbound/repository.ts');
  return getOrder(db, planId);
}

export function contextHash(context: ScanContextInput): string {
  return hash(
    JSON.stringify({
      outboundLineId: context.outboundLineId,
      sourceSpec: context.sourceSpec,
      resolvedAt: context.resolvedAt,
    }),
  );
}

/**
 * 保存事实上下文快照（新事实记录当时目录版本/发布态/商品快照/来源组，旧事实保持 NULL 不改写）。
 * 原行上下文与正文保持不变；即使待核对也保留原行（不重分配到新行/新商品）。
 */
export async function saveFactContext(
  db: Database,
  fact: FactInput,
  context: ResolvedContext,
  options: { publishKind?: string | null; productId?: string | null; productName?: string | null; productModel?: string | null; sourceGroupKey?: string | null } = {},
): Promise<void> {
  const columns = await p24Columns(db, 'scan_fact_context');
  const base = [
    'fact_id',
    'catalog_version_id',
    'barcode',
    'outbound_line_id',
    'erp_product_code',
    'source_spec',
    'weight_tonnes',
    'resolved_at',
    'binding_source',
    'context_hash',
  ];
  const values: unknown[] = [
    fact.id,
    fact.catalogVersion,
    fact.barcode,
    context.outboundLineId,
    context.productCode,
    context.sourceSpec,
    gramsToDecimal(fact.weightGrams),
    context.resolvedAt ? sqlDate(context.resolvedAt) : null,
    context.bindingSource,
    contextHash(context),
  ];
  const extras: [string, unknown][] = [
    ['catalog_publish_kind', options.publishKind ?? context.publishKind ?? null],
    ['catalog_product_id', options.productId ?? context.productId ?? null],
    [
      'catalog_product_name_snapshot',
      options.productName ?? context.snapshotProductName ?? null,
    ],
    [
      'catalog_product_model_snapshot',
      options.productModel ?? context.snapshotProductModel ?? null,
    ],
    ['catalog_source_group_key', options.sourceGroupKey ?? context.sourceGroupKey ?? null],
  ];
  for (const [column, value] of extras) {
    if (columns.has(column)) {
      base.push(column);
      values.push(value);
    }
  }
  await db.run(
    `INSERT INTO scan_fact_context(${base.join(',')}) VALUES(${base.map(() => '?').join(',')})`,
    values as (string | number | null)[],
  );
}

/** 供调用方判断当前事实是否可进入有效扫码项（否则保留并标待核对）。 */
export async function requireCurrentScannableBarcode(
  db: Database,
  ownerCode: string,
  barcode: string,
): Promise<OwnerCatalogEntry> {
  return requireScannableOwnerBarcode(db, ownerCode, barcode);
}
