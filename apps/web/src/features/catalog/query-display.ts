import {
  listTime,
  type CatalogBarcodeTraceResult,
  type CatalogEntryMappingStatus,
  type CatalogGroupStatus,
  type CatalogPublishKind,
  type CatalogVersion,
  type CatalogWorkflowStage,
} from '@wms/contracts';
import type { StatusTagType } from '../../components/ui/StatusTag';
import { catalogQueryCopy } from './query-copy';
import { candidateCopy } from './candidate-copy';

type CatalogVersionStatus = CatalogBarcodeTraceResult['versions'][number]['status'];

const weightFormatter = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export function formatCatalogWeight(weightGrams: number): string {
  return `${weightFormatter.format(weightGrams / 1000)} ${catalogQueryCopy.kilogram}`;
}

/**
 * handoff 时间统一展示（F-01）：T2 t24 已将 lastSeen/confirmedAt/resolvedAt 统一为 ISO-8601 UTC，
 * Web 直接消费 ISO 交由 listTime（Asia/Shanghai）展示；空值不伪造，异常值不抛 Invalid Date。
 */
export function catalogHandoffTimeLabel(value: string | null | undefined): string {
  if (!value) return '—';
  try {
    const formatted = listTime(value);
    return formatted.includes('Invalid') || formatted.includes('NaN') ? '时间待核实' : formatted;
  } catch {
    return '时间待核实';
  }
}

/** 货主目录显示货主内版本号 vN；旧全局目录保留全局版本号并显式标注 legacy。 */
export function catalogVersionLabel(
  version: Pick<CatalogVersion, 'versionId' | 'ownerVersionNo' | 'isLegacy'>,
): string {
  if (version.isLegacy) return `历史全局 v${version.versionId}`;
  return version.ownerVersionNo ? `v${version.ownerVersionNo}` : catalogQueryCopy.versionUnknown;
}

/** 轨迹行/首末版本号：货主模式只用 ownerVersionNo，legacy 沿用全局版本号。 */
export function catalogTraceVersionLabel(
  version: { versionId: number; ownerVersionNo?: number | null },
  ownerAware: boolean,
): string {
  if (!ownerAware) return `第 ${version.versionId} 版`;
  return version.ownerVersionNo ? `v${version.ownerVersionNo}` : catalogQueryCopy.versionUnknown;
}

export function catalogTraceRangeLabel(
  kind: 'first' | 'last',
  version: { versionId: number; ownerVersionNo?: number | null },
  ownerAware: boolean,
): string {
  return `${kind === 'first' ? catalogQueryCopy.firstVersion : catalogQueryCopy.lastVersion} · ${catalogTraceVersionLabel(version, ownerAware)}`;
}

export function catalogStatusPresentation(status: CatalogVersionStatus): { label: string; tone: StatusTagType } {
  if (status === 'abandoned') return { label: candidateCopy.abandoned, tone: 'warning' };
  return status === 'published'
    ? { label: catalogQueryCopy.published, tone: 'success' }
    : { label: catalogQueryCopy.validated, tone: 'default' };
}

export function catalogPublishKindLabel(kind: CatalogPublishKind | null | undefined): string {
  if (kind === 'reference') return catalogQueryCopy.publishKindReference;
  if (kind === 'scan_ready') return catalogQueryCopy.publishKindScanReady;
  return catalogQueryCopy.publishKindUnknown;
}

/** 已映射条码在任何发布态都可作为有效扫码项；其余状态一律仅资料。 */
export function catalogEntryScanState(
  status: CatalogEntryMappingStatus | null | undefined,
): { label: string; tone: StatusTagType } {
  if (status === 'mapped') return { label: catalogQueryCopy.scanAvailable, tone: 'success' };
  if (status === 'unmapped') return { label: catalogQueryCopy.scanUnavailable, tone: 'warning' };
  if (status === 'invalid' || status === 'ambiguous')
    return { label: catalogQueryCopy.scanUnavailable, tone: 'warning' };
  return { label: catalogQueryCopy.scanUnknown, tone: 'default' };
}

export function catalogMappingStatusLabel(status: CatalogEntryMappingStatus | null | undefined): string {
  if (status === 'mapped') return catalogQueryCopy.mappingMapped;
  if (status === 'unmapped') return catalogQueryCopy.mappingUnmapped;
  if (status === 'invalid') return catalogQueryCopy.mappingInvalid;
  if (status === 'ambiguous') return catalogQueryCopy.mappingAmbiguous;
  return catalogQueryCopy.mappingUnknown;
}

export function catalogWorkflowStageLabel(stage: CatalogWorkflowStage | null | undefined): string {
  const labels: Record<CatalogWorkflowStage, string> = {
    parsing: '解析中',
    parse_failed: '解析失败',
    awaiting_mapping: '待对应商品',
    awaiting_review: '待核对',
    submitted: '已提交管理员',
    stale: '已过期（需重新核对）',
  };
  return stage ? labels[stage] : '—';
}

/**
 * F-10：上传结果/候选状态标签统一随服务端最新状态变化：
 * 已发布/已放弃不再显示“待发布”；stale 显示“已过期（需重新核对）”。
 */
export function catalogUploadResultPresentation(
  version: Pick<CatalogVersion, 'status' | 'workflowStage'> | null | undefined,
): { label: string; tone: StatusTagType } {
  if (!version) return { label: '候选 · 待发布', tone: 'processing' };
  if (version.status === 'published') return { label: '已发布当前版本', tone: 'success' };
  if (version.status === 'abandoned') return { label: '已放弃', tone: 'warning' };
  if (version.workflowStage === 'stale') return { label: '已过期（需重新核对）', tone: 'warning' };
  if (version.workflowStage === 'submitted') return { label: '已提交管理员', tone: 'processing' };
  return { label: '候选 · 待发布', tone: 'processing' };
}

export function catalogGroupStatusLabel(status: CatalogGroupStatus | null | undefined): string {
  const labels: Record<CatalogGroupStatus, string> = {
    mapped: '已确认映射',
    unique_candidate: '首次唯一候选',
    no_candidate: '无候选',
    ambiguous: '歧义',
    conflict: '归属冲突',
    review: '待核对',
    invalid: '对应失效',
  };
  return status ? labels[status] : '—';
}

export function catalogGroupStatusTone(status: CatalogGroupStatus | null | undefined): StatusTagType {
  if (status === 'mapped') return 'success';
  if (status === 'unique_candidate') return 'processing';
  if (status === 'conflict') return 'error';
  if (status === 'ambiguous' || status === 'invalid' || status === 'review') return 'warning';
  return 'default';
}
