import type { CSSProperties } from 'react';
import { theme } from 'antd';
import { type StockAsOf } from '@wms/contracts';
import { Card } from '../../components/ui';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';
import { overviewTonnes } from './overview-format';

export function AsOfKpi({
  data,
  openTab,
}: {
  data: StockAsOf;
  openTab: (tab: 'result' | 'pending-inbound' | 'pending-outbound') => void;
}) {
  const { token } = theme.useToken();
  const items: {
    key: string;
    label: string;
    value: string;
    sub?: string;
    tone?: 'error';
    onClick?: () => void;
  }[] = [
    {
      key: 'onHand',
      label: asOfCopy.kpi.onHand,
      value: `${overviewTonnes(data.totals.weightGrams)} 吨`,
      sub: asOfCopy.kpiOnHandSub(data.totals.packages, data.totals.productCount),
    },
    {
      key: 'negativeRows',
      label: asOfCopy.kpi.negativeRows,
      value: `${data.negativeRows} 行`,
      tone: data.negativeRows > 0 ? 'error' : undefined,
      onClick: () => openTab('result'),
    },
    {
      key: 'pendingInbound',
      label: asOfCopy.kpi.pendingInbound,
      value: `${data.pending.inbound.total} 张`,
      sub: asOfCopy.pendingNotCounted,
      onClick: () => openTab('pending-inbound'),
    },
    {
      key: 'pendingOutbound',
      label: asOfCopy.kpi.pendingOutbound,
      value: `${data.pending.outbound.total} 张`,
      sub: asOfCopy.pendingNotCounted,
      onClick: () => openTab('pending-outbound'),
    },
  ];
  return (
    <div data-testid="as-of-kpi" style={styles.grid}>
      {items.map((item) => (
        <div
          key={item.key}
          data-testid={`as-of-kpi-${item.key}`}
          role={item.onClick ? 'button' : undefined}
          tabIndex={item.onClick ? 0 : undefined}
          onClick={item.onClick}
          onKeyDown={(event) => {
            if (item.onClick && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              item.onClick();
            }
          }}
          style={item.onClick ? styles.clickable : undefined}
        >
          <Card padding="compact">
            <div style={styles.stack}>
              <span style={{ ...styles.label, color: token.colorTextSecondary }}>{item.label}</span>
              <strong
                data-testid={`as-of-kpi-${item.key}-value`}
                style={{ ...styles.value, color: item.tone === 'error' ? token.colorError : token.colorText }}
              >
                {item.value}
              </strong>
              {item.sub && (
                <span data-testid={`as-of-kpi-${item.key}-sub`} style={{ ...styles.sub, color: token.colorTextSecondary }}>
                  {item.sub}
                </span>
              )}
            </div>
          </Card>
        </div>
      ))}
    </div>
  );
}

const styles = {
  grid: { display: 'grid', gap: spacing[16], gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', minWidth: 0 },
  stack: { display: 'flex', flexDirection: 'column', gap: spacing[4], minWidth: 0 },
  label: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  value: {
    fontSize: fontSize.cardTitle,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.cardTitle}px`,
    fontVariantNumeric: 'tabular-nums',
  },
  sub: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  clickable: { cursor: 'pointer', minWidth: 0 },
} satisfies Record<string, CSSProperties>;
