import type { CSSProperties } from 'react';
import { theme, Tooltip } from 'antd';
import { tonnes } from '@wms/contracts';
import { chartTheme } from '../reports/chart-theme';
import { fontSize, spacing } from '../../theme/design-tokens';
import { stockPageCopy } from './stock-copy';
import { stockDetailCopy } from './stock-detail-copy';

type AgingRow = { buckets: readonly number[]; unagingGrams: number };

/** 导出用库龄文本：五档档名 + 不可归龄，与屏幕库龄同源。 */
export function agingExportText(aging: AgingRow): string {
  return [
    ...aging.buckets.map((grams, index) => `${stockPageCopy.agingBands[index]} ${tonnes(grams)} ${stockDetailCopy.tonnesUnit}`),
    `${stockPageCopy.unaging} ${tonnes(aging.unagingGrams)} ${stockDetailCopy.tonnesUnit}`,
  ].join('；');
}

/**
 * 库龄构成（P17 §4.7/§4.8）：五档 + 不可归龄一条合计色带，图例带吨数与占比；
 * 占比分母 = 在库总重量（含不可归龄），不可归龄单独列，不并入任何档，也不填 0。
 * 没有任何可确认库龄时显示「— + 原因」，不画 0 条形。
 */
export function AgingComposition({
  aging,
  onHandGrams,
  testId,
}: {
  aging: AgingRow;
  onHandGrams: number;
  testId: string;
}) {
  const { token } = theme.useToken();
  const colors = chartTheme(token).ages;
  const aged = aging.buckets.reduce((sum, grams) => sum + grams, 0);
  const verifiable = aged > 0;
  const percent = (grams: number) => {
    if (!onHandGrams) return stockDetailCopy.missing;
    return `${((grams / onHandGrams) * 100).toFixed(1)}%`;
  };
  const unagingPercent = onHandGrams ? `${((aging.unagingGrams / onHandGrams) * 100).toFixed(1)}%` : stockDetailCopy.missing;
  if (!verifiable) {
    return (
      <div data-testid={testId} style={styles.emptyBlock}>
        <Tooltip title={stockDetailCopy.agingUnavailable} trigger={['hover', 'focus']}>
          <span data-testid={`${testId}-unavailable`} style={{ color: token.colorTextSecondary }} tabIndex={0}>
            {stockDetailCopy.missing}
          </span>
        </Tooltip>
        <span style={{ color: token.colorTextSecondary }}>{stockDetailCopy.agingUnavailable}</span>
        {aging.unagingGrams !== 0 && (
          <span data-testid={`${testId}-unaging`} style={{ color: token.colorWarningText }}>
            {stockDetailCopy.unagingReason(tonnes(aging.unagingGrams))}
          </span>
        )}
        <span style={{ ...styles.basis, color: token.colorTextSecondary }}>{stockDetailCopy.agingCompositionNote}</span>
      </div>
    );
  }
  const segments = [
    ...aging.buckets.map((grams, index) => ({
      key: `band-${index}`,
      label: stockPageCopy.agingBands[index]!,
      grams,
      percent: percent(grams),
      background: colors[index],
    })),
    {
      key: 'unaging',
      label: stockPageCopy.unaging,
      grams: aging.unagingGrams,
      percent: unagingPercent,
      background: `repeating-linear-gradient(45deg, ${token.colorTextTertiary} 0 3px, ${token.colorFillSecondary} 3px 6px)`,
    },
  ];
  return (
    <div data-testid={testId} style={styles.list}>
      <div
        aria-hidden
        style={{ ...styles.bar, background: token.colorFillSecondary, borderRadius: token.borderRadiusSM }}
      >
        {segments.map((segment) => (
          <span
            key={segment.key}
            data-aging-band={segment.key === 'unaging' ? undefined : segment.key}
            style={{
              background: segment.background,
              display: 'block',
              height: '100%',
              width: onHandGrams ? `${(segment.grams / onHandGrams) * 100}%` : 0,
            }}
          />
        ))}
      </div>
      <div style={styles.legend}>
        {segments.map((segment) => (
          <span
            key={segment.key}
            data-testid={segment.key === 'unaging' ? `${testId}-unaging` : `${testId}-${segment.key}`}
            style={styles.legendItem}
          >
            <span
              aria-hidden
              style={{
                ...styles.swatch,
                background: segment.background,
                border: `1px solid ${token.colorBorderSecondary}`,
                borderRadius: token.borderRadiusSM,
              }}
            />
            <span style={{ color: token.colorTextSecondary }}>{segment.label}</span>
            <span data-testid={`${testId}-${segment.key}-value`} style={styles.legendValue}>
              {tonnes(segment.grams)} {stockDetailCopy.tonnesUnit} · {segment.percent}
            </span>
          </span>
        ))}
      </div>
      <span style={{ ...styles.basis, color: token.colorTextSecondary }}>
        {stockDetailCopy.agingCompositionNote} · {stockDetailCopy.warehouseAgingHint}
      </span>
    </div>
  );
}

const styles = {
  list: { display: 'grid', gap: spacing[8], minWidth: 0 },
  bar: { display: 'flex', height: 8, overflow: 'hidden', width: '100%' },
  legend: { display: 'grid', gap: spacing[8], gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' },
  legendItem: { alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: spacing[4], minWidth: 0 },
  swatch: { display: 'inline-block', height: 8, width: 8 },
  legendValue: { fontSize: fontSize.auxiliary, fontVariantNumeric: 'tabular-nums' },
  basis: { fontSize: fontSize.auxiliary },
  emptyBlock: { display: 'flex', flexWrap: 'wrap', gap: spacing[8], fontSize: fontSize.auxiliary },
} satisfies Record<string, CSSProperties>;
