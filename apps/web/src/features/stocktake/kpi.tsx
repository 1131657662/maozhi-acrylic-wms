import type { CSSProperties, ReactNode } from 'react';
import { theme } from 'antd';
import type { PublicStocktake } from '@wms/contracts';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import { stocktakePageCopy as copy } from './copy';
import { signed, signedTonnes } from './bucket-copy';
import '../../styles/p20-visual.css';

function Kpi({ testId, label, value, sub }: { testId: string; label: string; value: ReactNode; sub?: ReactNode }) {
  const { token } = theme.useToken();
  return (
    <div data-testid={testId} className="wms-kpi-cell">
      <div style={styles.stack}>
        <span style={{ ...styles.label, color: token.colorTextSecondary }}>{label}</span>
        <div style={styles.valueRow}>{value}</div>
        {sub && <span style={{ ...styles.sub, color: token.colorTextSecondary }}>{sub}</span>}
      </div>
    </div>
  );
}

/**
 * 盘点详情 4 KPI：已盘进度 / 差异行数 / 净差异 / 范围；盲盘未揭示不展示差异。
 * P20-27 V09：净差异吨主包副；件重桶层吨主件数辅（区分包与件），盲盘保持隐藏，不改数值。
 */
export function StocktakeKpi({ take }: { take: PublicStocktake }) {
  const bucket = take.inventoryLayer === 'bucket';
  const unit = bucket ? '桶' : '行';
  const packageUnit = bucket ? '件' : '包';
  const hidden = take.visibility === 'hidden';
  const visible = take.visibility === 'visible' ? take : undefined;
  const remaining = Math.max(take.lineCount - take.recordedCount, 0);
  return (
    <div className="wms-kpi-band" data-testid="stocktake-kpi">
      <Kpi
        testId="stocktake-kpi-progress"
        label={copy.kpi.progress}
        value={
          <span style={styles.valueText}>
            {take.recordedCount} / {take.lineCount}
            <span style={styles.unit}>{unit}</span>
          </span>
        }
        sub={remaining === 0 ? copy.kpi.recordedAll : copy.kpi.remaining(remaining, unit)}
      />
      <Kpi
        testId="stocktake-kpi-changed"
        label={copy.kpi.changed}
        value={<span style={styles.valueText}>{visible ? `${visible.changedCount}${unit}` : '—'}</span>}
        sub={hidden ? copy.kpi.blindHidden : copy.kpi.changedHint}
      />
      <Kpi
        testId="stocktake-kpi-delta"
        label={copy.kpi.delta}
        value={
          !visible ? (
            <span style={styles.valueText}>—</span>
          ) : (
            <span style={styles.delta}>
              <span style={styles.valueText}>
                {signedTonnes(visible.weightDeltaGrams)}
                <span style={styles.unit}>吨</span>
              </span>
              <span style={styles.valueText}>
                {signed(visible.packagesDelta)}
                <span style={styles.unit}>{packageUnit}</span>
              </span>
            </span>
          )
        }
        sub={hidden ? copy.kpi.blindHidden : undefined}
      />
      <Kpi
        testId="stocktake-kpi-scope"
        label={copy.kpi.scope}
        value={<span style={styles.scopeText}>{bucket ? copy.kpi.scopeBucket : copy.kpi.scopeWarehouse}</span>}
        sub={bucket ? copy.kpi.scopeBucketHint : copy.kpi.scopeWarehouseHint}
      />
    </div>
  );
}

const styles = {
  stack: { display: 'flex', flexDirection: 'column', gap: spacing[4], minWidth: 0 },
  label: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  valueRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing[4], minWidth: 0 },
  valueText: {
    display: 'inline-flex',
    alignItems: 'baseline',
    gap: spacing[4],
    fontSize: fontSize.kpi,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.kpi}px`,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  scopeText: {
    fontSize: fontSize.cardTitle,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.cardTitle}px`,
    whiteSpace: 'nowrap',
  },
  unit: { fontSize: fontSize.body, fontWeight: fontWeight.regular, lineHeight: `${lineHeight.body}px` },
  sub: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px`, overflowWrap: 'anywhere' },
  delta: { display: 'flex', flexDirection: 'column', minWidth: 0 },
} satisfies Record<string, CSSProperties>;
