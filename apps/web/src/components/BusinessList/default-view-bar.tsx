import { Button, Tooltip, theme } from 'antd';
import { CloseOutlined } from '@ant-design/icons';
import type { CSSProperties } from 'react';
import { OverflowText } from '../OverflowText';
import { spacing } from '../../theme/design-tokens';
import { viewCopy } from './view-copy';

const nameStyle = { minWidth: 0 } satisfies CSSProperties;
const noticeStyle = { minWidth: 0, flex: '0 1 auto' } satisfies CSSProperties;

/**
 * P10 顶部「默认视图」条：默认态常显在筛选区之后、结果区之前。
 * 单行 32px、不换行、不挤压工具栏；无默认时完全不渲染（不发生布局位移）。
 * UI-CONSISTENCY：名称仅在真实截断时用 antd Tooltip 展示全名（测量式），未截断不弹，不使用原生 title。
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
      <OverflowText text={name} testId="default-view-name" style={nameStyle} />
      <span style={{ flex: '1 1 auto' }} />
      <Tooltip title={viewCopy.clearFilter} trigger={['hover', 'focus']}>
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

/** 默认视图失效/条件被忽略时的常显中文提示（不弹 message，不占位闪动）。仅真实截断时才提示全文。 */
export function DefaultViewNotice({ text }: { text: string }) {
  const { token } = theme.useToken();
  return (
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
      }}
    >
      <OverflowText text={text} style={noticeStyle} />
    </div>
  );
}
