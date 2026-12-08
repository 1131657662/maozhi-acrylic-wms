import { tonnes, type StockWarehouseDetail } from '@wms/contracts';
import { isNegative } from './overview-format';
import { stockDetailCopy } from './stock-detail-copy';
import { DetailKpi, detailKpiStyles } from './detail-kpi';

/** 仓库详情 KPI：全部来自详情响应的全仓汇总（含当前筛选），不是当前页累加。 */
export function WarehouseDetailKpi({ totals }: { totals: StockWarehouseDetail['totals'] }) {
  const pendingEmpty = totals.pending.packages === 0 && totals.pending.weightGrams === 0;
  const gap = isNegative(totals.available);
  return (
    <div data-testid="warehouse-detail-kpi" style={detailKpiStyles.grid}>
      <DetailKpi
        testId="warehouse-kpi-onhand"
        label={stockDetailCopy.kpi.onHand}
        value={`${tonnes(totals.onHand.weightGrams)} ${stockDetailCopy.tonnesUnit}`}
        sub={`${totals.onHand.packages} ${stockDetailCopy.packagesUnit} · ${totals.productCount} 种商品`}
      />
      <DetailKpi
        testId="warehouse-kpi-product-owner"
        label={stockDetailCopy.kpi.productOwner}
        value={`${totals.productCount} 种`}
        sub={`${totals.ownerCount} 个货主`}
      />
      <DetailKpi
        testId="warehouse-kpi-pending"
        label={stockDetailCopy.kpi.pending}
        value={
          pendingEmpty
            ? stockDetailCopy.pendingNone
            : `${totals.pending.packages} ${stockDetailCopy.packagesUnit}`
        }
        sub={pendingEmpty ? undefined : `${tonnes(totals.pending.weightGrams)} ${stockDetailCopy.tonnesUnit}`}
      />
      <DetailKpi
        testId="warehouse-kpi-available"
        label={stockDetailCopy.kpi.available}
        value={
          gap
            ? `${stockDetailCopy.planGap} ${totals.available.packages} ${stockDetailCopy.packagesUnit}`
            : `${totals.available.packages} ${stockDetailCopy.packagesUnit}`
        }
        sub={`${tonnes(totals.available.weightGrams)} ${stockDetailCopy.tonnesUnit} · ${stockDetailCopy.availableFormula}`}
        tone={gap ? 'error' : 'default'}
      />
    </div>
  );
}
