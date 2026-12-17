import { Button, theme } from 'antd';
import type { ListState } from '../../components/BusinessList/use-list-state';
import { spacing } from '../../theme/design-tokens';
import { reportInteractionCopy as copy } from './interaction-copy';

/**
 * N13：固定快照（asOf）提示与显式清除入口。
 * 非报表目标（库存查询、原单详情等）在 asOf 下隐藏或禁用，不静默回到当前快照；
 * 只有用户显式清除 asOf 后才恢复普通跳转。
 */
export function ReportAsOfNotice({ state }: { state: ListState }) {
  const { token } = theme.useToken();
  if (!state.params.asOf) return null;
  return (
    <div
      role="status"
      data-testid="report-asof-notice"
      aria-label={copy.asOfNoticeTitle}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: spacing[8],
        padding: `${spacing[4]}px ${spacing[8]}px`,
        marginBottom: spacing[8],
        background: token.colorInfoBg,
        border: `1px solid ${token.colorInfoBorder}`,
        borderRadius: token.borderRadius,
        color: token.colorText,
        fontSize: token.fontSizeSM,
      }}
    >
      <strong>{copy.asOfNoticeTitle}</strong>
      <span>{copy.asOfNoticeBody}</span>
      <Button
        size="small"
        type="link"
        style={{ paddingInline: 0, height: 'auto' }}
        onClick={() => state.change({ asOf: '', page: '1' })}
      >
        {copy.asOfClear}
      </Button>
    </div>
  );
}
