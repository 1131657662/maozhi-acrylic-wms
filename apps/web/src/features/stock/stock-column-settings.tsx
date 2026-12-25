import { App, Button, theme } from 'antd';
import type { WebStockQueryRow } from '@wms/contracts';
import type { ListColumnPreferences } from '../../components/BusinessList/use-list-columns';
import { stockRecommendedColumns } from './stock-column-layout';
import { stockPageCopy } from './stock-copy';

const copy = stockPageCopy.columnLayout;

/**
 * P25 §3.2：现有列设置面板的附加动作。
 * 「应用推荐核对布局」必须由用户主动确认，只写当前用户的 stock 列偏好（show/order/width）；
 * 当前处于默认视图覆盖时禁用并说明，由用户先退出默认视图，绝不自动清除默认视图。
 */
export function StockColumnSettingsExtra({
  columns,
  defaultViewName,
}: {
  columns: ListColumnPreferences<WebStockQueryRow>;
  /** 处于默认视图覆盖时为默认视图名；否则为 undefined。 */
  defaultViewName?: string;
}) {
  const { modal, message } = App.useApp();
  const { token } = theme.useToken();
  const disabled = Boolean(defaultViewName);
  const disabledReason = defaultViewName ? copy.defaultViewDisabled(defaultViewName) : undefined;
  function confirmApply() {
    if (disabled) return;
    modal.confirm({
      title: copy.confirmTitle,
      content: copy.confirmContent,
      okText: copy.confirmOk,
      cancelText: copy.confirmCancel,
      onOk: () => {
        columns.apply(stockRecommendedColumns(columns.read()));
        message.success(copy.applied);
      },
    });
  }
  return (
    <div data-testid="stock-column-settings-extra" style={{ display: 'grid', gap: 4, justifyItems: 'start' }}>
      <Button
        type="link"
        size="small"
        disabled={disabled}
        onClick={confirmApply}
        data-testid="stock-apply-recommended-layout"
      >
        {copy.action}
      </Button>
      {disabledReason && (
        <span
          data-testid="stock-apply-recommended-disabled-reason"
          role="note"
          style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}
        >
          {disabledReason}
        </span>
      )}
    </div>
  );
}
