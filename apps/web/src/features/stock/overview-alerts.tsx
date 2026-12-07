import { Alert } from 'antd';
import { Link } from '@umijs/max';
import { type StockOverview } from '@wms/contracts';
import { Card, SectionTitle } from '../../components/ui';
import { overviewCopy } from './overview-copy';

/** 库存提示：只在有异常时渲染，不展示空卡。 */
export function OverviewAlerts({ alerts }: { alerts: StockOverview['alerts'] }) {
  const negative = alerts.negativeRows > 0;
  const planGap = alerts.planGapRows > 0;
  const pending = alerts.pendingInboundCount > 0 || alerts.pendingOutboundCount > 0;
  if (!negative && !planGap && !pending) return null;
  return (
    <section data-testid="overview-alerts">
      <Card title={<SectionTitle title={overviewCopy.alerts} />}>
        <div style={{ display: 'grid', gap: 8 }}>
          {negative && (
            <Alert
              type="warning"
              showIcon
              data-testid="overview-alert-negative"
              title={overviewCopy.negative(alerts.negativeRows)}
              description={overviewCopy.negativeGuide}
            />
          )}
          {planGap && (
            <Alert
              type="warning"
              showIcon
              data-testid="overview-alert-plan-gap"
              title={overviewCopy.planGapRows(alerts.planGapRows)}
              description={overviewCopy.negativeGuide}
            />
          )}
          {pending && (
            <Alert
              type="info"
              showIcon
              data-testid="overview-alert-pending"
              title={
                <span>
                  {overviewCopy.pendingDocs(alerts.pendingInboundCount, alerts.pendingOutboundCount)}
                  {' · '}
                  <Link to={`/stock/as-of?date=${today()}&tab=pending-inbound`}>待确认入库</Link>
                  {' / '}
                  <Link to={`/stock/as-of?date=${today()}&tab=pending-outbound`}>待确认出库</Link>
                </span>
              }
            />
          )}
        </div>
      </Card>
    </section>
  );
}

function today(): string {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}
