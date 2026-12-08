import type { CSSProperties } from 'react';
import { theme, Tooltip } from 'antd';
import { tonnes } from '@wms/contracts';
import { chartTheme } from '../reports/chart-theme';
import { fontSize, spacing } from '../../theme/design-tokens';
import { stockPageCopy } from './stock-copy';
import { stockDetailCopy } from './stock-detail-copy';

type AgingRow = { buckets: readonly number[]; unagingGrams: number };

/** 导出用库龄文本：五档档名 + 不可归龄，与屏幕库龄列同源。 */
export function agingExportText(aging: AgingRow): string {
  return [
    ...aging.buckets.map((grams, index) => `${stockPageCopy.agingBands[index]} ${tonnes(grams)} ${stockDetailCopy.tonnesUnit}`),
    `${stockPageCopy.unaging} ${tonnes(aging.unagingGrams)} ${stockDetailCopy.tonnesUnit}`,
  ].join('；');
}

/**
 * 库龄分布：五档固定顺序 + 不可归龄；条/吨/百分比。
 * 不可验证（没有任何可归龄吨数）时显示「— + 原因」，不画 0。
 */
export function AgingDistribution({ aging, onHandGrams, testId }: { aging: AgingRow; onHandGrams: number; testId: string }) {
  const { token } = theme.useToken();
  const colors = chartTheme(token).ages;
  const aged = aging.buckets.reduce((sum, grams) => sum + grams, 0);
  const verifiable = aged > 0;
  const percent = (grams: number) => {
    if (!onHandGrams) return '—';
    return `${((grams / onHandGrams) * 100).toFixed(1)}%`;
  };
  if (!verifiable) {
    return (
      <div data-testid={testId} style={styles.empty}>
        <Tooltip title={stockPageCopy.agingBasis}>
          <span style={{ color: token.colorTextSecondary }}>{stockDetailCopy.missing}</span>
        </Tooltip>
        <span style={{ color: token.colorTextSecondary }}>{stockDetailCopy.agingUnavailable}</span>
      </div>
    );
  }
  return (
    <div data-testid={testId} style={styles.list}>
      {aging.buckets.map((grams, index) => (
        <div key={stockPageCopy.agingBands[index]} data-aging-band={index} style={styles.row}>
          <span style={{ color: token.colorTextSecondary }}>{stockPageCopy.agingBands[index]}</span>
          <span aria-hidden style={{ ...styles.track, background: token.colorFillSecondary, borderRadius: token.borderRadiusSM }}>
            <span style={{ ...styles.fill, width: `${aged ? (grams / aged) * 100 : 0}%`, background: colors[index] }} />
          </span>
          <span style={styles.value}>
            {tonnes(grams)} {stockDetailCopy.tonnesUnit} · {percent(grams)}
          </span>
        </div>
      ))}
      <div data-testid={`${testId}-unaging`} style={styles.row}>
        <span style={{ color: token.colorWarningText }}>{stockPageCopy.unaging}</span>
        <span aria-hidden style={styles.track} />
        <span style={styles.value}>
          {tonnes(aging.unagingGrams)} {stockDetailCopy.tonnesUnit}
        </span>
      </div>
      <span style={{ ...styles.basis, color: token.colorTextSecondary }}>{stockDetailCopy.warehouseAgingHint}</span>
    </div>
  );
}

const styles = {
  list: { display: 'grid', gap: spacing[8], minWidth: 0 },
  row: {
    alignItems: 'center',
    display: 'grid',
    gap: spacing[8],
    gridTemplateColumns: '112px minmax(80px, 1fr) 190px',
    minWidth: 0,
  },
  track: {
    display: 'block',
    height: 8,
    overflow: 'hidden',
  },
  fill: { display: 'block', height: '100%' },
  value: { fontSize: fontSize.auxiliary, fontVariantNumeric: 'tabular-nums', textAlign: 'right' },
  basis: { fontSize: fontSize.auxiliary },
  empty: { display: 'flex', gap: spacing[8], fontSize: fontSize.auxiliary, flexWrap: 'wrap' },
} satisfies Record<string, CSSProperties>;
