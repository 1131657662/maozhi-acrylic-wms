import { Link } from '@umijs/max';
import { Alert, Tag, Tooltip } from 'antd';
import { tonnes } from '@wms/contracts';
import { stockDetailCopy } from './stock-detail-copy';

/**
 * 分仓缺口提示（§2-09 / §4.8）：按仓库×货主×商品格判断，跨仓净额为正也照实提示；
 * 只提供核对入口，不提供跨仓抵销或直接调账。
 */
export function DetailGapNotice({
  warehouseCount,
  packages,
  weightGrams,
  href,
  testId,
}: {
  warehouseCount: number;
  packages: number;
  weightGrams: number;
  href: string;
  testId: string;
}) {
  if (warehouseCount <= 0) return null;
  return (
    <Alert
      type="warning"
      showIcon
      data-testid={testId}
      title={stockDetailCopy.warehouseGapNotice(warehouseCount)}
      description={stockDetailCopy.gapQuantity(packages, tonnes(weightGrams))}
      action={
        <Link to={href} data-testid={`${testId}-link`}>
          {stockDetailCopy.gapLink} →
        </Link>
      }
    />
  );
}

/** 单仓缺口标签：分仓行级提示，不替代可发净值。 */
export function DetailGapTag({
  hasGap,
  packages,
  weightGrams,
}: {
  hasGap: boolean;
  packages: number;
  weightGrams: number;
}) {
  if (!hasGap) return null;
  return (
    <Tooltip title={stockDetailCopy.gapQuantity(packages, tonnes(weightGrams))} trigger={['hover', 'focus']}>
      <Tag color="error" tabIndex={0} data-testid="product-warehouse-gap">
        {stockDetailCopy.gapRow}
      </Tag>
    </Tooltip>
  );
}
