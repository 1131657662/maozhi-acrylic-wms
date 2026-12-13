import { Link, useLocation } from '@umijs/max';
import { Tooltip } from 'antd';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { STOCK_DETAIL_FALLBACK, stockReturnTarget } from './stock-return';

const RETURN_HOVER_DELAY_SECONDS = 0.3;

/** 详情返回目标：只接受白名单来源（概览/查询/详情），保留 query 与 hash。 */
export function useStockDetailReturn(): string {
  const { state }: { state: unknown } = useLocation();
  const listReturn = state && typeof state === 'object' && 'listReturn' in state ? state.listReturn : undefined;
  return stockReturnTarget(listReturn) ?? STOCK_DETAIL_FALLBACK;
}

/**
 * 库存详情返回箭头：只在列表/详情来源白名单内回原页（含 query/hash）。
 * 直接访问或来源不在白名单时才回库存查询。
 */
export function StockDetailBackArrow({ label }: { label: string }) {
  const to = useStockDetailReturn();
  return (
    <Tooltip title={label} placement="bottom" mouseEnterDelay={RETURN_HOVER_DELAY_SECONDS} trigger={['hover', 'focus']}>
      <Link className="document-back-arrow" to={to} aria-label={label} data-testid="stock-detail-back">
        <ArrowLeftOutlined aria-hidden />
      </Link>
    </Tooltip>
  );
}
