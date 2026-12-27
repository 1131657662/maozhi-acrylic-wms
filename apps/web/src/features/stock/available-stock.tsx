import { Tooltip, theme } from 'antd';
import { stockBalanceCopy, tonnes, type WebStockRow } from '@wms/contracts';

export function AvailableStock({
  quantity,
  tonnesFirst = false,
}: {
  quantity: WebStockRow['available'];
  /** P20 独立审查 02/V09：仓库/商品详情可发列吨主包副；查询页保持包上吨下分列。 */
  tonnesFirst?: boolean;
}) {
  const { token } = theme.useToken();
  const shortage = quantity.packages < 0 || quantity.weightGrams < 0;
  // P25 §3.1.7：可发视觉权重大于待发；有效 0 用次色 token 弱化但不隐藏，负数仍用错误色。
  const tone = (value: number) => (value < 0 ? token.colorError : value === 0 ? token.colorTextSecondary : undefined);
  const packages = (
    <span
      data-testid="stock-available-packages"
      style={{ color: tone(quantity.packages), whiteSpace: 'nowrap' }}
    >
      {quantity.packages} {stockBalanceCopy.packages}
    </span>
  );
  const tonnesValue = (
    <span
      data-testid="stock-available-tonnes"
      style={{ color: tone(quantity.weightGrams), whiteSpace: 'nowrap' }}
    >
      {tonnes(quantity.weightGrams)} {stockBalanceCopy.tonnes}
    </span>
  );
  return (
    <Tooltip title={shortage ? stockBalanceCopy.shortage : undefined} trigger={['hover', 'focus']}>
      <span
        data-testid="stock-available"
        tabIndex={shortage ? 0 : undefined}
        style={{ fontSize: token.fontSize, fontVariantNumeric: 'tabular-nums', fontWeight: token.fontWeightStrong }}
      >
        {tonnesFirst ? tonnesValue : packages}
        <br />
        {tonnesFirst ? packages : tonnesValue}
      </span>
    </Tooltip>
  );
}
