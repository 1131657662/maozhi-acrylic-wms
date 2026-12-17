import type { CSSProperties, ReactNode } from 'react';
import { useNavigate } from '@umijs/max';
import { theme } from 'antd';
import { WarningOutlined } from '@ant-design/icons';
import { type StockOverview } from '@wms/contracts';
import { Card } from '../../components/ui';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import { overviewCopy } from './overview-copy';
import { overviewTonnes, isNegative } from './overview-format';
import { over90Percent } from './overview-aging';

export function OverviewKpi({ data }: { data: StockOverview }) {
  const navigate = useNavigate();
  const { totals, aging } = data;
  const pendingEmpty = totals.pending.packages === 0 && totals.pending.weightGrams === 0;
  const availableGap = isNegative(totals.available);
  const agingText = over90Percent(aging, totals.onHand.weightGrams);
  return (
    <div style={styles.grid} data-testid="overview-kpi">
      <Kpi
        testId="overview-kpi-onhand"
        label={overviewCopy.kpi.onHand}
        value={`${overviewTonnes(totals.onHand.weightGrams)} ${overviewCopy.tonnesUnit}`}
        sub={`${totals.onHand.packages} ${overviewCopy.packagesUnit} · ${totals.warehouseCount} 个仓库 · ${totals.productCount} 种商品`}
      />
      <Kpi
        testId="overview-kpi-pending"
        label={overviewCopy.kpi.pending}
        value={pendingEmpty ? overviewCopy.pendingNone : `${overviewTonnes(totals.pending.weightGrams)} ${overviewCopy.tonnesUnit}`}
        sub={
          pendingEmpty
            ? undefined
            : `${totals.pending.packages} ${overviewCopy.packagesUnit} · 涉及 ${totals.pendingDocumentCount} 张出库单`
        }
        onClick={() => navigate(`/stock/as-of?date=${today()}&tab=pending-outbound`)}
      />
      <Kpi
        testId="overview-kpi-available"
        label={overviewCopy.kpi.available}
        value={
          availableGap
            ? `${overviewCopy.planGap} ${overviewTonnes(totals.available.weightGrams)} ${overviewCopy.tonnesUnit}`
            : `${overviewTonnes(totals.available.weightGrams)} ${overviewCopy.tonnesUnit}`
        }
        sub={`${totals.available.packages} ${overviewCopy.packagesUnit} · ${overviewCopy.availableFormula}`}
        tone={availableGap ? 'error' : 'default'}
      />
      <Kpi
        testId="overview-kpi-aging"
        label={overviewCopy.kpi.aging}
        value={agingText === '—' ? overviewCopy.noAging : overviewCopy.agingOver90(agingText)}
        sub={overviewCopy.unaging(overviewTonnes(aging.unagingGrams))}
        onClick={() => navigate(`/reports/aging?band=over90&cutoffDay=${today()}`)}
      />
    </div>
  );
}

/**
 * F-07R：概览 totals 含「停用但有库存」的货主/仓库，库存查询默认只查启用货主；
 * 在合计旁显式给出停用数量与跨页差异说明，避免对账时被当成漏数。
 */
export function OverviewInactiveNote({ data }: { data: StockOverview }) {
  const inactiveOwners = data.owners.filter((owner) => !owner.active).length;
  const inactiveWarehouses = data.warehouses.filter((warehouse) => !warehouse.active).length;
  if (!inactiveOwners && !inactiveWarehouses) return null;
  const { token } = theme.useToken();
  return (
    <div
      data-testid="overview-inactive-note"
      role="note"
      style={{
        alignItems: 'flex-start',
        color: token.colorWarningText,
        display: 'flex',
        fontSize: token.fontSizeSM,
        gap: spacing[8],
        lineHeight: token.lineHeightSM,
      }}
    >
      <WarningOutlined aria-hidden style={{ marginTop: spacing[4] }} />
      <span>{overviewCopy.inactiveNote(inactiveOwners, inactiveWarehouses)}</span>
    </div>
  );
}

function today(): string {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

function Kpi(props: {
  testId: string;
  label: string;
  value: string;
  sub?: ReactNode;
  tone?: 'default' | 'error';
  onClick?: () => void;
}) {
  const { token } = theme.useToken();
  const color = props.tone === 'error' ? token.colorError : token.colorText;
  return (
    <div
      data-testid={props.testId}
      role={props.onClick ? 'button' : undefined}
      tabIndex={props.onClick ? 0 : undefined}
      onClick={props.onClick}
      onKeyDown={(event) => {
        if (props.onClick && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          props.onClick();
        }
      }}
      style={props.onClick ? styles.clickable : undefined}
    >
      <Card padding="compact">
        <div style={styles.stack}>
          <span style={{ ...styles.label, color: token.colorTextSecondary }}>{props.label}</span>
          <strong data-testid={`${props.testId}-value`} style={{ ...styles.value, color }}>
            {props.value}
          </strong>
          {props.sub && (
            <span data-testid={`${props.testId}-sub`} style={{ ...styles.sub, color: token.colorTextSecondary }}>
              {props.sub}
            </span>
          )}
        </div>
      </Card>
    </div>
  );
}

const styles = {
  grid: {
    display: 'grid',
    gap: spacing[16],
    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
    minWidth: 0,
  },
  stack: { display: 'flex', flexDirection: 'column', gap: spacing[4], minWidth: 0 },
  label: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  value: {
    fontSize: fontSize.cardTitle,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.cardTitle}px`,
    fontVariantNumeric: 'tabular-nums',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  sub: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  clickable: { cursor: 'pointer', minWidth: 0 },
} satisfies Record<string, CSSProperties>;
