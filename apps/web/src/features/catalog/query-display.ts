import type { CatalogBarcodeTraceResult, CatalogVersion } from '@wms/contracts';
import type { StatusTagType } from '../../components/ui/StatusTag';
import { catalogQueryCopy } from './query-copy';
import { candidateCopy } from './candidate-copy';

type CatalogVersionStatus = CatalogBarcodeTraceResult['versions'][number]['status'];

const weightFormatter = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export function formatCatalogWeight(weightGrams: number): string {
  return `${weightFormatter.format(weightGrams / 1000)} ${catalogQueryCopy.kilogram}`;
}

/** 货主目录显示货主内版本号 vN；旧全局目录保留全局版本号并显式标注 legacy。 */
export function catalogVersionLabel(
  version: Pick<CatalogVersion, 'versionId' | 'ownerVersionNo' | 'isLegacy'>,
): string {
  if (version.isLegacy) return `历史全局 v${version.versionId}`;
  return version.ownerVersionNo ? `v${version.ownerVersionNo}` : `v?`;
}

export function catalogStatusPresentation(status: CatalogVersionStatus): { label: string; tone: StatusTagType } {
  if (status === 'abandoned') return { label: candidateCopy.abandoned, tone: 'warning' };
  return status === 'published'
    ? { label: catalogQueryCopy.published, tone: 'success' }
    : { label: catalogQueryCopy.validated, tone: 'default' };
}
