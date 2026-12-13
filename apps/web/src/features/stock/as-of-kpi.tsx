import { useSyncExternalStore, type CSSProperties } from 'react';
import { Button, theme } from 'antd';
import { tonnes, type StockAsOf } from '@wms/contracts';
import { Card } from '../../components/ui';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import type { AsOfTab } from './as-of-keys';

const WIDE_QUERY = '(min-width: 1360px)';

function subscribe(onChange: () => void): () => void {
  const media = window.matchMedia(WIDE_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** 1440 四列、1280 两列（2×2）：只用视口宽度决定列数，不影响任何数值。 */
function useFourColumn(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE_QUERY).matches,
    () => true,
  );
}

/**
 * 截止库存 4 项指标（P17 §4.3）：期末库存、库存范围、负库存行数与待确认未计入。
 * 数量全部取服务端同一响应；待确认入口只切页签，不改变范围。
 */
export function AsOfKpi({
  data,
  ownerCount,
  openTab,
}: {
  data: StockAsOf;
  ownerCount?: number;
  openTab: (tab: AsOfTab) => void;
}) {
  const { token } = theme.useToken();
  const four = useFourColumn();
  return (
    <div
      data-testid="as-of-kpi"
      style={{ ...styles.grid, gridTemplateColumns: four ? 'repeat(4, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))' }}
    >
      <Card padding="compact">
        <div style={styles.stack}>
          <span style={{ ...styles.label, color: token.colorTextSecondary }}>{asOfCopy.kpi.onHand(data.date)}</span>
          <strong data-testid="as-of-kpi-onHand-value" style={{ ...styles.value, color: token.colorText }}>
            {tonnes(data.totals.weightGrams)} 吨
          </strong>
          <span data-testid="as-of-kpi-onHand-sub" style={{ ...styles.sub, color: token.colorTextSecondary }}>
            {asOfCopy.kpi.onHandSub(data.totals.packages)}
          </span>
        </div>
      </Card>
      <Card padding="compact">
        <div style={styles.stack}>
          <span style={{ ...styles.label, color: token.colorTextSecondary }}>{asOfCopy.kpi.scope}</span>
          <strong data-testid="as-of-kpi-scope-value" style={{ ...styles.value, color: token.colorText }}>
            {ownerCount === undefined
              ? asOfCopy.kpi.scopeUnknown
              : asOfCopy.kpi.scopeValue(ownerCount, data.totals.productCount)}
          </strong>
          <span data-testid="as-of-kpi-scope-sub" style={{ ...styles.sub, color: token.colorTextSecondary }}>
            {asOfCopy.kpi.scopeSub(data.total, data.warehouseTotals.length)}
          </span>
        </div>
      </Card>
      <Card padding="compact">
        <div style={styles.stack}>
          <span style={{ ...styles.label, color: token.colorTextSecondary }}>{asOfCopy.kpi.negative}</span>
          <strong
            data-testid="as-of-kpi-negativeRows-value"
            style={{ ...styles.value, color: data.negativeRows > 0 ? token.colorError : token.colorText }}
          >
            {asOfCopy.kpi.negativeValue(data.negativeRows)}
          </strong>
          <span style={{ ...styles.sub, color: token.colorTextSecondary }}>{asOfCopy.kpi.negativeSub}</span>
        </div>
      </Card>
      <Card padding="compact">
        <div style={styles.stack}>
          <span style={{ ...styles.label, color: token.colorTextSecondary }}>{asOfCopy.kpi.pending}</span>
          <div style={styles.pendingRow}>
            <Button
              type="link"
              size="small"
              style={styles.pendingLink}
              data-testid="as-of-kpi-pendingInbound"
              onClick={() => openTab('pending-inbound')}
            >
              {asOfCopy.kpi.pendingInboundValue(data.pending.inbound.total)}
            </Button>
            <Button
              type="link"
              size="small"
              style={styles.pendingLink}
              data-testid="as-of-kpi-pendingOutbound"
              onClick={() => openTab('pending-outbound')}
            >
              {asOfCopy.kpi.pendingOutboundValue(data.pending.outbound.total)}
            </Button>
          </div>
          <span style={{ ...styles.sub, color: token.colorTextSecondary }}>{asOfCopy.kpi.pendingSub}</span>
        </div>
      </Card>
    </div>
  );
}

const styles = {
  grid: { display: 'grid', gap: spacing[16], minWidth: 0 },
  stack: { display: 'flex', flexDirection: 'column', gap: spacing[4], minWidth: 0 },
  label: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  value: {
    fontSize: fontSize.cardTitle,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.cardTitle}px`,
    fontVariantNumeric: 'tabular-nums',
  },
  sub: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  pendingRow: { display: 'flex', flexWrap: 'wrap', gap: spacing[8], minWidth: 0 },
  pendingLink: { padding: 0, height: 'auto', fontSize: fontSize.cardTitle, fontWeight: fontWeight.semibold },
} satisfies Record<string, CSSProperties>;
