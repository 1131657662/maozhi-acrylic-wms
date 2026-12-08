import type { CSSProperties } from 'react';
import { theme, Tooltip } from 'antd';
import { tonnes, type StockOverview } from '@wms/contracts';
import { chartTheme } from '../reports/chart-theme';
import { fontSize, spacing } from '../../theme/design-tokens';
import { stockPageCopy } from './stock-copy';
import { overviewCopy } from './overview-copy';

type Aging = StockOverview['aging'];

export function agingAgedGrams(aging: Aging): number {
  return aging.buckets.reduce((sum, grams) => sum + grams, 0);
}

export function agingVerifiable(aging: Aging): boolean {
  return agingAgedGrams(aging) > 0;
}

export function over90Percent(aging: Aging, onHandGrams: number): string {
  if (!onHandGrams || !agingVerifiable(aging)) return '—';
  return `${(((aging.buckets[3] + aging.buckets[4]) / onHandGrams) * 100).toFixed(1)}%`;
}

export function AgingBar({ aging }: { aging: Aging }) {
  const { token } = theme.useToken();
  const ages = chartTheme(token).ages;
  const aged = agingAgedGrams(aging);
  const verifiable = agingVerifiable(aging);
  const bar = (
    <div
      aria-hidden
      style={{
        display: 'flex',
        height: token.sizeXS,
        borderRadius: token.borderRadiusSM,
        overflow: 'hidden',
        background: token.colorFillSecondary,
      }}
    >
      {aging.buckets.map((grams, index) => (
        <span
          key={stockPageCopy.agingBands[index]}
          style={{ width: aged ? `${(grams / aged) * 100}%` : 0, background: ages[index] }}
        />
      ))}
    </div>
  );
  if (verifiable) return bar;
  return (
    <Tooltip title="无可确认库龄（FIFO 证据不足）">
      <span style={{ ...styles.noAging, color: token.colorTextSecondary }}>{overviewCopy.noAging}</span>
    </Tooltip>
  );
}

export function AgingTooltip({ aging }: { aging: Aging }) {
  return (
    <div>
      {aging.buckets.map((grams, index) => (
        <div key={stockPageCopy.agingBands[index]}>
          {stockPageCopy.agingBands[index]}：{tonnes(grams)} {overviewCopy.tonnesUnit}
        </div>
      ))}
      <div>
        {stockPageCopy.unaging}：{tonnes(aging.unagingGrams)} {overviewCopy.tonnesUnit}
      </div>
      <div>{stockPageCopy.agingBasis}</div>
    </div>
  );
}

const styles = {
  noAging: {
    display: 'inline-flex',
    alignItems: 'center',
    fontSize: fontSize.auxiliary,
    minHeight: spacing[8],
  },
} satisfies Record<string, CSSProperties>;
