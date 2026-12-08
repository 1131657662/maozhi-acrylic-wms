import { theme, Tooltip } from 'antd';
import { tonnes, type StockAging } from '@wms/contracts';
import { chartTheme } from '../reports/chart-theme';
import { stockPageCopy } from './stock-copy';
import { stockDetailCopy } from './stock-detail-copy';

/**
 * P6-5 库龄列：五档档名/微条；不可归龄统一显示「—」，原因与吨数放 Tooltip。
 * 查询/列表页继续复用 StockAgingCell，不改变其显式告警文案。
 */
export function DetailAgingCell({ agingBuckets, unagingGrams }: StockAging) {
  const { token } = theme.useToken();
  const colors = chartTheme(token).ages;
  const aged = agingBuckets.reduce((sum, grams) => sum + grams, 0);
  const reason = `不可归龄 ${tonnes(unagingGrams)} 吨：缺少可核对的入账依据`;
  return (
    <Tooltip
      trigger={['hover', 'focus']}
      title={
        <div>
          {agingBuckets.map((grams, index) => (
            <div key={stockPageCopy.agingBands[index]}>
              {stockPageCopy.agingBands[index]}：{tonnes(grams)} {stockDetailCopy.tonnesUnit}
            </div>
          ))}
          <div data-testid="detail-aging-tooltip-reason">{reason}</div>
          <div>{stockPageCopy.agingBasis}</div>
        </div>
      }
    >
      <div data-testid="detail-aging-cell" tabIndex={0} aria-label={reason} style={{ display: 'grid', gap: token.marginXXS }}>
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
          {agingBuckets.map((grams, index) => (
            <span
              key={stockPageCopy.agingBands[index]}
              data-aging-band={index}
              style={{ width: aged ? `${(grams / aged) * 100}%` : 0, background: colors[index] }}
            />
          ))}
        </div>
        {unagingGrams !== 0 && (
          <span data-testid="detail-aging-unaging" style={{ color: token.colorTextSecondary, whiteSpace: 'nowrap' }}>
            {stockDetailCopy.missing}
          </span>
        )}
      </div>
    </Tooltip>
  );
}
