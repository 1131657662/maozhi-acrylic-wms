import { WarningOutlined } from '@ant-design/icons';
import { theme, Tooltip } from 'antd';
import { tonnes, type StockAging } from '@wms/contracts';
import { chartTheme } from '../reports/chart-theme';
import { stockPageCopy } from './stock-copy';

function AgingDetails({ agingBuckets, unagingGrams }: StockAging) {
  return (
    <div>
      {agingBuckets.map((grams, index) => (
        <div key={stockPageCopy.agingBands[index]}>
          {stockPageCopy.agingBands[index]}：{tonnes(grams)} {stockPageCopy.tonnes}
        </div>
      ))}
      <div>
        {stockPageCopy.unaging}：{tonnes(unagingGrams)} {stockPageCopy.tonnes}
      </div>
      <div>{stockPageCopy.agingBasis}</div>
    </div>
  );
}

export function StockAgingCell(props: StockAging) {
  const { token } = theme.useToken();
  const colors = chartTheme(token).ages;
  const aged = props.agingBuckets.reduce((sum, grams) => sum + grams, 0);
  return (
    <Tooltip title={<AgingDetails {...props} />} trigger={['hover', 'focus']}>
      <div
        tabIndex={0}
        data-testid="stock-aging"
        aria-label={stockPageCopy.aging}
        style={{ display: 'grid', gap: token.marginXXS, minWidth: 0 }}
      >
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
          {props.agingBuckets.map((grams, index) => (
            <span
              key={stockPageCopy.agingBands[index]}
              data-aging-band={index}
              style={{ width: aged ? `${(grams / aged) * 100}%` : 0, background: colors[index] }}
            />
          ))}
        </div>
        {props.unagingGrams !== 0 && (
          <span
            data-testid="stock-unaging"
            style={{
              color: token.colorWarningText,
              // P25-14：不可归龄是主状态信息，保持 14px；140px 列内允许「状态」与「吨数」分两行完整显示（不缩字号、不省略）。
              fontSize: token.fontSize,
              lineHeight: '18px',
              whiteSpace: 'normal',
              overflowWrap: 'anywhere',
            }}
          >
            <WarningOutlined /> {stockPageCopy.unaging}{' '}
            <span
              style={{
                display: 'inline-block',
                maxWidth: '100%',
                whiteSpace: 'normal',
                overflowWrap: 'anywhere',
              }}
            >
              {tonnes(props.unagingGrams)} {stockPageCopy.tonnes}
            </span>
          </span>
        )}
      </div>
    </Tooltip>
  );
}
