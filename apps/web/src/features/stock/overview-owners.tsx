import type { StockOverview, StockOverviewOwner } from '@wms/contracts';
import { overviewCopy } from './overview-copy';
import { OverviewGroups, type OverviewGroupView } from './overview-warehouse';

/**
 * 货主视角：与仓库视角同字段（吨/包、商品数、对端数、待发/可发、库龄、Top 2、缺口）。
 * 货主是来货方，界面只显示名称；货主编码只用于 URL 定位，不进主标签。
 */
export function overviewGroupFromOwner(owner: StockOverviewOwner): OverviewGroupView {
  return {
    code: owner.ownerCode,
    name: owner.ownerName,
    warehouseCode: '',
    ownerCode: owner.ownerCode,
    active: owner.active,
    packages: owner.packages,
    weightGrams: owner.weightGrams,
    productCount: owner.productCount,
    peerCount: owner.warehouseCount,
    peerLabel: '仓库数',
    pending: owner.pending,
    available: owner.available,
    aging: owner.aging,
    topProducts: owner.topProducts,
    gap: owner.gap,
    gapCount: owner.gapProductCount,
    queryHref: `/stock/query?owner=${encodeURIComponent(owner.ownerCode)}`,
    asOfHref: `/stock/as-of?owner=${encodeURIComponent(owner.ownerCode)}`,
    cardTestId: 'overview-owner-card',
    onHandTestId: 'overview-owner-onhand',
    codeAttr: 'data-owner-code',
    emptyText: overviewCopy.emptyOwner,
  };
}

export function OverviewOwners({
  data,
  onCompose,
}: {
  data: StockOverview;
  onCompose: (group: OverviewGroupView) => void;
}) {
  const groups = data.owners.map(overviewGroupFromOwner);
  return (
    <OverviewGroups
      sectionTestId="overview-owners"
      title={overviewCopy.ownerSection}
      extra={overviewCopy.owners(groups.length)}
      groups={groups}
      totalGrams={data.totals.onHand.weightGrams}
      gridTestId="overview-owner-grid"
      compactTestId="overview-owner-compact"
      onCompose={onCompose}
    />
  );
}
