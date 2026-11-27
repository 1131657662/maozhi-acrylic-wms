import { Badge } from 'antd';
import type { ReactNode } from 'react';
import { useWorkbench } from '../workbench/use-workbench';

/**
 * Count badge for the 库存盘点 menu item (WEB_UX_SPEC §1.2).
 * Reuses the workbench pending aggregate, so no extra request is issued and the source matches the
 * workbench 「进行中盘点」 todo. Loading, unknown, zero and failed reads all hide the badge.
 */
export function StocktakeMenuLabel({ collapsed, children }: { collapsed?: boolean; children: ReactNode }) {
  const { data } = useWorkbench(true);
  const count = data?.pending.data?.stocktake.count.value;
  if (!count || count <= 0) return <>{children}</>;
  if (collapsed)
    return (
      <span className="stocktake-menu-collapsed">
        {children}
        <span
          className="stocktake-menu-collapsed-badge"
          data-testid="stocktake-menu-badge"
          aria-label={`进行中盘点 ${count} 单`}
        >
          {count}
        </span>
      </span>
    );
  return (
    <span className="stocktake-menu-label">
      {children}
      <span data-testid="stocktake-menu-badge" aria-label={`进行中盘点 ${count} 单`}>
        <Badge count={count} size="small" overflowCount={99} />
      </span>
    </span>
  );
}
