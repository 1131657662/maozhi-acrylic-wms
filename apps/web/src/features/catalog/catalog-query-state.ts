import {
  CATALOG_BARCODE_MAX_LENGTH,
  type CatalogLookupResult,
  type CatalogOwnerOverview,
} from '@wms/contracts';
import { catalogQueryCopy } from './query-copy';

/** 目录版本上下文的公共形状（概览、查码、搜索、规格分组共用）。 */
export interface CatalogVersionStamp {
  versionId: number;
  revision: number;
}

export type CatalogLookupViewState =
  | 'unpublished'
  | 'idle'
  | 'invalid'
  | 'dirty'
  | 'loading'
  | 'error'
  | 'conflict'
  | 'hit'
  | 'miss'
  | 'other-owner';

export type CatalogGateState = 'loading' | 'unverified' | 'allowed' | 'blocked';

export interface CatalogWriteContext {
  ownerActive: boolean;
  ownerCatalogEnabled: boolean;
  gate: { allowed: boolean; reasons: string[] };
}

/**
 * 结果版本只有在与概览当前版本、revision 都一致时才可关联为该货主当前 vN。
 * 概览尚未核实/无当前版时一律视为不匹配；禁止用全局 versionId 冒充货主 vN。
 */
export function catalogVersionMatches(
  version: CatalogVersionStamp | null | undefined,
  overview: Pick<CatalogOwnerOverview, 'current' | 'revision'> | null | undefined,
): boolean {
  if (!version || !overview?.current) return false;
  return version.versionId === overview.current.versionId && version.revision === overview.revision;
}

/** 查码还要求响应归属货主与当前货主一致，避免跨货主缓存/旧响应被当成当前结果。 */
export function catalogLookupVersionMatches(
  data: CatalogLookupResult | undefined,
  overview: Pick<CatalogOwnerOverview, 'current' | 'revision'> | null | undefined,
  ownerCode: string,
): boolean {
  if (!data || !ownerCode || data.ownerCode !== ownerCode) return false;
  return catalogVersionMatches(data.version, overview);
}

/** trim 后校验完整码；>80 字符明确拒绝并给出上限，不静默截断。 */
export function validateCatalogBarcode(raw: string): { value: string; error: string | null } {
  const value = raw.trim();
  if (value.length > CATALOG_BARCODE_MAX_LENGTH) {
    return {
      value,
      error: catalogQueryCopy.lookupTooLong(CATALOG_BARCODE_MAX_LENGTH, value.length),
    };
  }
  return { value, error: null };
}

/**
 * 查码结果区状态机：输入校验 > 待查 > 输入已变更 > 查询中 > 失败 > 版本冲突 > 命中/未命中/其他货主。
 * 任何编辑都会通过 dirty 或 draft!==submitted 让旧结果失效；查询中/失败/冲突时不展示旧重量。
 */
export function deriveCatalogLookupState(input: {
  hasCurrent?: boolean;
  draft: string;
  submitted: string;
  dirty: boolean;
  inputError: string | null;
  fetching: boolean;
  failed: boolean;
  data?: CatalogLookupResult;
  versionMatches: boolean;
}): CatalogLookupViewState {
  if (input.hasCurrent === false) return 'unpublished';
  if (input.inputError) return 'invalid';
  if (!input.submitted) return 'idle';
  if (input.dirty || input.draft.trim() !== input.submitted) return 'dirty';
  if (input.fetching) return 'loading';
  if (input.failed) return 'error';
  if (!input.data) return 'loading';
  if (!input.versionMatches) return 'conflict';
  if (!input.data.found) return input.data.otherOwner ? 'other-owner' : 'miss';
  return 'hit';
}

/** 发布检查读取态：只有成功获得概览时才给出允许/阻断；失败或未取到显示未核实。 */
export function deriveCatalogGateState(input: {
  hasOverview: boolean;
  isLoading: boolean;
  isError: boolean;
  allowed?: boolean;
}): CatalogGateState {
  if (input.isError) return 'unverified';
  if (input.hasOverview) return input.allowed ? 'allowed' : 'blocked';
  return input.isLoading ? 'loading' : 'unverified';
}

/**
 * A-01 写入口守卫：owner 启用 + 目录启用 + 发布门禁允许（且概览已核实）。
 * 返回 null 表示可写；否则返回可直接展示的中文原因。
 */
export function catalogWriteBlockedReason(
  overview: CatalogWriteContext | null | undefined,
  verified: boolean,
): string | null {
  if (!verified || !overview) return '目录状态尚未核实，暂不能上传、复制或发布目录';
  if (!overview.ownerActive) return '货主已停用，不能上传、复制或发布目录';
  if (!overview.ownerCatalogEnabled) return '该货主已关闭条码目录，不能上传、复制或发布目录';
  if (!overview.gate.allowed)
    return overview.gate.reasons.length > 0
      ? `发布检查未通过：${overview.gate.reasons.join('；')}`
      : '发布检查未通过，暂不能上传、复制或发布目录';
  return null;
}

export function catalogCanWrite(overview: CatalogWriteContext | null | undefined, verified: boolean): boolean {
  return catalogWriteBlockedReason(overview, verified) === null;
}

/**
 * 发布基准（原版）判断：必须同时满足 baseVersionId 与 baseRevision 匹配当前概览。
 * 不匹配时只显示“基准版本待核实”，不泄露 baseVersionId 等内部编号。
 */
export function catalogCandidateBaseState(input: {
  baseVersionId: number | null;
  baseRevision: number;
  currentVersion?: { versionId: number; ownerVersionNo?: number | null } | null;
  overviewRevision?: number;
  initialLabel: string;
  unknownLabel: string;
}): { matches: boolean; label: string } {
  const current = input.currentVersion ?? null;
  const matches =
    input.baseVersionId === (current?.versionId ?? null) &&
    input.baseRevision === (input.overviewRevision ?? 0);
  if (!matches) return { matches: false, label: input.unknownLabel };
  if (input.baseVersionId === null) return { matches: true, label: input.initialLabel };
  return {
    matches: true,
    label: current?.ownerVersionNo ? `v${current.ownerVersionNo}` : input.unknownLabel,
  };
}

/** 管理目录顶部只有“已校验、非当前版”的候选才显示“候选进行中”。 */
export function catalogCandidateInProgress(
  version: { versionId: number; status: 'validated' | 'published' | 'abandoned' } | null | undefined,
  currentVersionId?: number | null,
): boolean {
  return Boolean(version && version.status === 'validated' && version.versionId !== currentVersionId);
}
