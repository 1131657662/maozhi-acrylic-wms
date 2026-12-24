import type { CSSProperties } from 'react';
import { theme } from 'antd';
import { tonnes, type StockOverview } from '@wms/contracts';
import { chartTheme } from '../reports/chart-theme';
import { HintTooltip } from '../../components/HintTooltip';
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
  const unaging = aging.unagingGrams;
  // 分母 = 在库合计（五档已归龄 + 不可归龄），不可归龄以灰段参与分布，避免百分比虚高。
  const total = aged + unaging;
  const verifiable = agingVerifiable(aging);
  const bar = (
    <div
      aria-hidden
      data-testid="overview-aging-bar"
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
          style={{ width: total ? `${(grams / total) * 100}%` : 0, background: ages[index] }}
        />
      ))}
      {unaging > 0 && (
        <span
          data-testid="overview-aging-unaging"
          style={{ width: `${(unaging / total) * 100}%`, background: token.colorTextQuaternary }}
        />
      )}
    </div>
  );
  if (verifiable) return bar;
  return (
    <HintTooltip title="无可确认库龄（FIFO 证据不足）；不可归龄仍在在库合计中，不填 0。">
      <span data-testid="overview-aging-unknown" style={{ ...styles.noAging, color: token.colorTextSecondary }}>
        {overviewCopy.noAging}
      </span>
    </HintTooltip>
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
      <div data-testid="overview-aging-denominator">分母：在库合计（含不可归龄）</div>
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
