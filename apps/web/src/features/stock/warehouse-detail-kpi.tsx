import { tonnes, type StockWarehouseDetail } from '@wms/contracts';
import { isNegative } from './overview-format';
import { stockDetailCopy } from './stock-detail-copy';
import { DetailKpi, detailKpiStyles } from './detail-kpi';

/**
 * 仓库详情 KPI：全部来自详情响应的全仓汇总（含当前筛选），不是当前页累加。
 * 商品数与货主数放在「在库」副行与页头范围标签，第四卡按设计稿展示不可归龄。
 */
export function WarehouseDetailKpi({ totals }: { totals: StockWarehouseDetail['totals'] }) {
  const pendingEmpty = totals.pending.packages === 0 && totals.pending.weightGrams === 0;
  const gap = isNegative(totals.available);
  return (
    <div data-testid="warehouse-detail-kpi" style={detailKpiStyles.grid}>
      <DetailKpi
        testId="warehouse-kpi-onhand"
        label={stockDetailCopy.kpi.onHand}
        value={`${tonnes(totals.onHand.weightGrams)} ${stockDetailCopy.tonnesUnit}`}
        sub={`${totals.onHand.packages} ${stockDetailCopy.packagesUnit} · ${totals.productCount} 种商品 · ${totals.ownerCount} 个货主`}
      />
      <DetailKpi
        testId="warehouse-kpi-pending"
        label={stockDetailCopy.kpi.pending}
        value={pendingEmpty ? stockDetailCopy.pendingNone : `${tonnes(totals.pending.weightGrams)} ${stockDetailCopy.tonnesUnit}`}
        sub={pendingEmpty ? undefined : `${totals.pending.packages} ${stockDetailCopy.packagesUnit}`}
      />
      <DetailKpi
        testId="warehouse-kpi-available"
        label={stockDetailCopy.kpi.available}
        value={
          gap
            ? `${stockDetailCopy.planGap} ${totals.available.packages} ${stockDetailCopy.packagesUnit}`
            : `${tonnes(totals.available.weightGrams)} ${stockDetailCopy.tonnesUnit}`
        }
        sub={
          gap
            ? `${totals.available.packages} ${stockDetailCopy.packagesUnit} · ${stockDetailCopy.availableFormula}`
            : `${totals.available.packages} ${stockDetailCopy.packagesUnit} · ${stockDetailCopy.availableFormula}`
        }
        tone={gap ? 'error' : 'default'}
      />
      <DetailKpi
        testId="warehouse-kpi-unaging"
        label={stockDetailCopy.kpi.unaging}
        value={`${tonnes(totals.aging.unagingGrams)} ${stockDetailCopy.tonnesUnit}`}
        sub={
          totals.aging.unagingGrams === 0
            ? '当前范围已归龄'
            : stockDetailCopy.agingUnavailable
        }
        tone={totals.aging.unagingGrams === 0 ? 'default' : 'error'}
      />
    </div>
  );
}
