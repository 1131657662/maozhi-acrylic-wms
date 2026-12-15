import { tonnes, type StockProductDetail } from '@wms/contracts';
import { isNegative } from './overview-format';
import { over90Percent } from './overview-aging';
import { stockDetailCopy } from './stock-detail-copy';
import { DetailKpi, detailKpiStyles } from './detail-kpi';

/** 商品详情 KPI：全部仓库合计（含当前筛选），不是当前页累加；跨仓缺口单独提示。 */
export function ProductDetailKpi({ totals }: { totals: StockProductDetail['totals'] }) {
  const pendingEmpty = totals.pending.packages === 0 && totals.pending.weightGrams === 0;
  const gap = isNegative(totals.available);
  const percent = over90Percent(totals.aging, totals.onHand.weightGrams);
  const gapText =
    totals.gapWarehouseCount > 0 ? ` · ${stockDetailCopy.kpi.warehouseCount} ${totals.gapWarehouseCount} 个有缺口` : '';
  return (
    <div data-testid="product-detail-kpi" style={detailKpiStyles.grid}>
      <DetailKpi
        testId="product-kpi-onhand"
        label={stockDetailCopy.kpi.onHand}
        value={`${tonnes(totals.onHand.weightGrams)} ${stockDetailCopy.tonnesUnit}`}
        sub={`${totals.onHand.packages} ${stockDetailCopy.packagesUnit} · ${totals.warehouseCount} 个仓库`}
      />
      <DetailKpi
        testId="product-kpi-pending"
        label={stockDetailCopy.kpi.pending}
        value={
          pendingEmpty
            ? stockDetailCopy.pendingNone
            : `${tonnes(totals.pending.weightGrams)} ${stockDetailCopy.tonnesUnit}`
        }
        sub={pendingEmpty ? undefined : `${totals.pending.packages} ${stockDetailCopy.packagesUnit}`}
      />
      <DetailKpi
        testId="product-kpi-available"
        label={stockDetailCopy.kpi.available}
        value={
          gap
            ? `${stockDetailCopy.planGap} ${tonnes(totals.available.weightGrams)} ${stockDetailCopy.tonnesUnit}`
            : `${tonnes(totals.available.weightGrams)} ${stockDetailCopy.tonnesUnit}`
        }
        sub={`${totals.available.packages} ${stockDetailCopy.packagesUnit} · ${stockDetailCopy.availableFormula}${gapText}`}
        tone={gap ? 'error' : 'default'}
      />
      <DetailKpi
        testId="product-kpi-aging"
        label={stockDetailCopy.kpi.aging}
        value={percent === stockDetailCopy.missing ? stockDetailCopy.missing : stockDetailCopy.over90(percent)}
        sub={
          percent === stockDetailCopy.missing
            ? stockDetailCopy.agingUnavailable
            : stockDetailCopy.unaging(tonnes(totals.aging.unagingGrams))
        }
      />
    </div>
  );
}
