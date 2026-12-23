import { Button, type ButtonProps } from 'antd';
import { createElement } from 'react';
import { HintTooltip } from './HintTooltip';

/**
 * 纯图标按钮 + 提示（O2 / P0-7 统一包装）：
 * - 非 disabled 时 Tooltip 直接挂在 Button 上（hover/focus 可见，打开时按钮带 aria-describedby）；
 * - disabled 时由 HintTooltip 自动外包 tabIndex=0、aria-label=按钮可读名的 span，键盘可聚焦并显示提示；
 * - hideHint 只隐藏气泡文案，不取消 disabled 时的可聚焦外层。
 */
export function HintIconButton({ hideHint, ...props }: ButtonProps & { 'aria-label': string; hideHint?: boolean }) {
  return createElement(HintTooltip, {
    title: hideHint ? undefined : props['aria-label'],
    wrapperLabel: props['aria-label'],
    children: createElement(Button, props),
  });
}
