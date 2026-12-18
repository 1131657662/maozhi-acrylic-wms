import { listTime, type CatalogBarcodeTraceResult, type CatalogVersion } from '@wms/contracts';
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
