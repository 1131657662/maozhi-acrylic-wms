import type { CSSProperties } from 'react';
import { Button, theme } from 'antd';
import { tonnes, type StockAsOf } from '@wms/contracts';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import type { AsOfTab } from './as-of-keys';

/**
 * 截止库存 4 项指标（P17 §4.3，P20 V04）：期末库存、库存范围、负库存行数与待确认未计入。
 * 数量全部取服务端同一响应；待确认入口只切页签，不改变范围。
 * 1280/1440 均为紧凑四列指标条（≤1100 由样式回退两列），不缩小字号与口径。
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
  return (
    <div data-testid="as-of-kpi" className="wms-kpi-band">
      <div className="wms-kpi-cell">
        <div style={styles.stack}>
          <span style={{ ...styles.label, color: token.colorTextSecondary }}>{asOfCopy.kpi.onHand(data.date)}</span>
          <strong data-testid="as-of-kpi-onHand-value" style={{ ...styles.value, color: token.colorText }}>
            {tonnes(data.totals.weightGrams)} 吨
          </strong>
          <span data-testid="as-of-kpi-onHand-sub" style={{ ...styles.sub, color: token.colorTextSecondary }}>
            {asOfCopy.kpi.onHandSub(data.totals.packages)}
          </span>
        </div>
      </div>
      <div className="wms-kpi-cell">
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
      </div>
      <div className="wms-kpi-cell">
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
      </div>
      <div className="wms-kpi-cell">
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
      </div>
    </div>
  );
}

const styles = {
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
