import type { CSSProperties, ReactNode } from 'react';
import { theme } from 'antd';
import type { CycleCountRow } from '@wms/contracts';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import { cyclePageCopy as copy, signedPackages, signedTonnes } from './copy';
import '../../styles/p20-visual.css';

function Kpi(props: {
  testId: string;
  label: string;
  value: ReactNode;
  sub?: string;
}) {
  const { token } = theme.useToken();
  return (
    <div data-testid={props.testId} className="wms-kpi-cell">
      <div style={styles.stack}>
        <span style={{ ...styles.label, color: token.colorTextSecondary }}>{props.label}</span>
        <div data-testid={`${props.testId}-value`} style={styles.valueRow}>
          {props.value}
        </div>
        {props.sub && (
          <span style={{ ...styles.sub, color: token.colorTextSecondary }}>{props.sub}</span>
        )}
      </div>
    </div>
  );
}

export function CycleCountKpi({ row }: { row: CycleCountRow }) {
  const bucket = row.inventoryLayer === 'bucket';
  const unit = bucket ? copy.detail.unitBucket : copy.detail.unitLine;
  const packageUnit = bucket ? copy.detail.unitPiece : copy.detail.unitPackage;
  const remaining = Math.max(row.lineCount - row.recordedCount, 0);
  return (
    <div className="wms-kpi-band" data-testid="cycle-kpi">
      <Kpi
        testId="cycle-kpi-progress"
        label={copy.detail.kpiProgress}
        value={
          <>
            <strong style={styles.number}>
              {row.recordedCount} / {row.lineCount}
            </strong>
            <span style={styles.unit}>{unit}</span>
          </>
        }
        sub={copy.detail.progressHint(row.recordedCount, remaining)}
      />
      <Kpi
        testId="cycle-kpi-changed"
        label={copy.detail.kpiChanged}
        value={
          <>
            <strong style={styles.number}>{row.changedCount}</strong>
            <span style={styles.unit}>{unit}</span>
          </>
        }
        sub={copy.detail.changedHint}
      />
      <Kpi
        testId="cycle-kpi-delta"
        label={copy.detail.kpiDelta}
        value={
          <span style={styles.delta}>
            <span>
              <strong style={styles.number}>{signedTonnes(row.weightDeltaGrams)}</strong>
              <span style={styles.unit}>{copy.detail.unitTonnes}</span>
            </span>
            <span>
              <strong style={styles.number}>{signedPackages(row.packagesDelta)}</strong>
              <span style={styles.unit}>{packageUnit}</span>
            </span>
          </span>
        }
      />
      <Kpi
        testId="cycle-kpi-locked"
        label={copy.detail.kpiLocked}
        value={
          <>
            <strong style={styles.number}>{row.lockedCellCount}</strong>
            <span style={styles.unit}>{copy.detail.unitCell}</span>
          </>
        }
        sub={copy.detail.lockedHint}
      />
    </div>
  );
}

const styles = {
  stack: { display: 'flex', flexDirection: 'column', gap: spacing[4], minWidth: 0 },
  label: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  valueRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: spacing[4], minWidth: 0 },
  number: {
    fontSize: fontSize.kpi,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.kpi}px`,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  unit: { fontSize: fontSize.body, lineHeight: `${lineHeight.body}px`, whiteSpace: 'nowrap' },
  sub: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  delta: { display: 'flex', flexDirection: 'column', minWidth: 0 },
} satisfies Record<string, CSSProperties>;
