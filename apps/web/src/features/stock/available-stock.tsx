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
  const packages = (
    <span
      data-testid="stock-available-packages"
      style={{ color: quantity.packages < 0 ? token.colorError : undefined, whiteSpace: 'nowrap' }}
    >
      {quantity.packages} {stockBalanceCopy.packages}
    </span>
  );
  const tonnesValue = (
    <span
      data-testid="stock-available-tonnes"
      style={{ color: quantity.weightGrams < 0 ? token.colorError : undefined, whiteSpace: 'nowrap' }}
    >
      {tonnes(quantity.weightGrams)} {stockBalanceCopy.tonnes}
    </span>
  );
  return (
    <Tooltip title={shortage ? stockBalanceCopy.shortage : undefined} trigger={['hover', 'focus']}>
      <span data-testid="stock-available" tabIndex={shortage ? 0 : undefined}>
        {tonnesFirst ? tonnesValue : packages}
        <br />
        {tonnesFirst ? packages : tonnesValue}
      </span>
    </Tooltip>
  );
}
