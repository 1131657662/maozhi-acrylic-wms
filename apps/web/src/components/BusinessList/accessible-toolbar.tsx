import { forwardRef, useRef, type ComponentProps } from 'react';
import { Button, Tooltip } from 'antd';
import { ReloadOutlined, SettingOutlined } from '@ant-design/icons';
import { useColumnSettingA11y } from './use-column-setting-a11y';

type ColumnSettingButtonProps = Omit<
  ComponentProps<typeof Button>,
  'type' | 'size' | 'className' | 'icon' | 'aria-label' | 'data-testid'
> & { testId?: string };

/**
 * P20 Wave 7 F03-01：ProTable 工具栏的可访问触发按钮。
 * - 列设置：真实 button（aria-label「列设置」/键盘 Enter/Space 打开），作为 ProTable ColumnSetting 的 children，
 *   保留其显隐/拖拽/重置能力；forwardRef + 透传 props 让 ColumnSetting 的 Popover 仍能绑定点击与定位；
 *   打开后焦点进入弹层（useColumnSettingA11y）。
 * - 刷新：真实 button（aria-label「刷新」），替代 ProTable 内置的 span 图标。
 * 图标仍由 antd 渲染为 role="img"（name setting/reload），既有以图标名定位的测试/脚本保持兼容。
 */
export const ColumnSettingButton = forwardRef<HTMLButtonElement, ColumnSettingButtonProps>(
  function ColumnSettingButton({ testId, ...rest }, forwardedRef) {
    const ref = useRef<HTMLButtonElement>(null);
    useColumnSettingA11y(ref);
    const assignRef = (node: HTMLButtonElement | null) => {
      ref.current = node;
      if (typeof forwardedRef === 'function') forwardedRef(node);
      else if (forwardedRef) forwardedRef.current = node;
    };
    return (
      <Tooltip title="列设置" trigger={['hover', 'focus']}>
        <Button
          {...rest}
          ref={assignRef}
          type="text"
          size="small"
          className="business-list-toolbar-button"
          icon={<SettingOutlined />}
          aria-label="列设置"
          data-testid={testId}
        />
      </Tooltip>
    );
  },
);

export function ReloadButton({ testId, onClick }: { testId?: string; onClick: () => void }) {
  return (
    <Tooltip title="刷新" trigger={['hover', 'focus']}>
      <Button
        type="text"
        size="small"
        className="business-list-toolbar-button"
        icon={<ReloadOutlined />}
        aria-label="刷新"
        data-testid={testId}
        onClick={onClick}
      />
    </Tooltip>
  );
}
