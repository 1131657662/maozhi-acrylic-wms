import { Alert, theme } from 'antd';
import { Link } from '@umijs/max';
import { tonnes, type StockOverview } from '@wms/contracts';
import { Card, SectionTitle } from '../../components/ui';
import { fontSize, lineHeight, spacing } from '../../theme/design-tokens';
import { overviewCopy } from './overview-copy';
import { overviewTime } from './overview-format';

type Alerts = StockOverview['alerts'];

/**
 * 顶部计划缺口摘要：跨仓净额为正时仍按「仓库 × 货主 × 商品」提示缺口行与涉及仓库数；
 * 点击只带到查询页的缺口筛选，不在概览调账、不跨仓抵销。
 */
export function OverviewGapNotice({
  alerts,
  gapSummary,
}: {
  alerts: Alerts;
  gapSummary: StockOverview['gapSummary'];
}) {
  const rows = alerts.planGapRows;
  const warehouses = alerts.gapWarehouseCount;
  if (rows <= 0 && warehouses <= 0) return null;
  return (
    <Alert
      type="warning"
      showIcon
      data-testid="overview-gap-notice"
      title={overviewCopy.gapNotice(rows, warehouses)}
      description={
        <span>
          {overviewCopy.gapDetail(gapSummary.packages, tonnes(gapSummary.weightGrams))} · {overviewCopy.gapGuide}
        </span>
      }
      action={
        <Link to="/stock/query?planGap=1" data-testid="overview-gap-link">
          {overviewCopy.gapLink} →
        </Link>
      }
    />
  );
}

/** 待确认单据：独立列出，按截止日口径核对，不计入截止库存与合计。 */
export function OverviewPendingRow({ alerts, asOf }: { alerts: Alerts; asOf: string }) {
  const { token } = theme.useToken();
  const inbound = alerts.pendingInboundCount;
  const outbound = alerts.pendingOutboundCount;
  if (inbound <= 0 && outbound <= 0) return null;
  const date = overviewTime(asOf).slice(0, 10);
  return (
    <section data-testid="overview-pending">
      <Card padding="compact">
        <div style={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[16], justifyContent: 'space-between' }}>
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[16], alignItems: 'baseline' }}>
            <strong>{overviewCopy.pendingRow}</strong>
            <Link to={`/stock/as-of?date=${date}&tab=pending-inbound`}>
              {overviewCopy.pendingInbound} {inbound} 张
            </Link>
            <Link to={`/stock/as-of?date=${date}&tab=pending-outbound`}>
              {overviewCopy.pendingOutbound} {outbound} 张
            </Link>
          </span>
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` }}>
            {overviewCopy.pendingNote}
          </span>
        </div>
      </Card>
    </section>
  );
}

/** 负库存提示：只提示行数与去核对入口，行数不是吨数，不在本页调整。 */
export function OverviewAlerts({ alerts }: { alerts: Alerts }) {
  if (alerts.negativeRows <= 0) return null;
  return (
    <section data-testid="overview-alerts">
      <Card title={<SectionTitle title={overviewCopy.alerts} />}>
        <div style={{ display: 'grid', gap: spacing[8] }}>
          <Alert
            type="warning"
            showIcon
            data-testid="overview-alert-negative"
            title={overviewCopy.negative(alerts.negativeRows)}
            description={overviewCopy.negativeGuide}
            action={<Link to="/stock/query?negativeStock=1">{overviewCopy.gapLink} →</Link>}
          />
        </div>
      </Card>
    </section>
  );
}
