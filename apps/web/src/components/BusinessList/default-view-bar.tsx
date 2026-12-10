import { Button, Tooltip, theme } from 'antd';
import { CloseOutlined } from '@ant-design/icons';
import { spacing } from '../../theme/design-tokens';
import { viewCopy } from './view-copy';

/**
 * P10 顶部「默认视图」条：默认态常显在筛选区之后、结果区之前。
 * 单行 32px、不换行、不挤压工具栏；无默认时完全不渲染（不发生布局位移）。
 */
export function DefaultViewBar({ name, viewAll }: { name: string; viewAll: () => void }) {
  const { token } = theme.useToken();
  return (
    <section
      data-testid="default-view-bar"
      aria-label={viewCopy.barLabel}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: spacing[8],
        minHeight: 32,
        paddingInline: token.paddingSM,
        background: token.colorPrimaryBg,
        borderBlockEnd: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadius,
        color: token.colorText,
      }}
    >
      <span style={{ color: token.colorTextSecondary, whiteSpace: 'nowrap' }}>{viewCopy.barPrefix}</span>
      <Tooltip title={name}>
        <span
          data-testid="default-view-name"
          style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          {name}
        </span>
      </Tooltip>
      <span style={{ flex: '1 1 auto' }} />
      <Tooltip title={viewCopy.clearFilter}>
        <Button
          type="text"
          size="small"
          icon={<CloseOutlined aria-hidden />}
          aria-label={viewCopy.clearFilter}
          onClick={viewAll}
        />
      </Tooltip>
      <Button type="link" size="small" onClick={viewAll} style={{ paddingInline: 0 }}>
        {viewCopy.viewAll}
      </Button>
    </section>
  );
}

/** 默认视图失效/条件被忽略时的常显中文提示（不弹 message，不占位闪动）。 */
export function DefaultViewNotice({ text }: { text: string }) {
  const { token } = theme.useToken();
  return (
    <Tooltip title={text}>
      <div
        role="status"
        data-testid="default-view-notice"
        style={{
          display: 'flex',
          alignItems: 'center',
          minHeight: 32,
          paddingInline: token.paddingSM,
          background: token.colorWarningBg,
          border: `1px solid ${token.colorWarningBorder}`,
          borderRadius: token.borderRadius,
          color: token.colorText,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}
      >
        {text}
      </div>
    </Tooltip>
  );
}
