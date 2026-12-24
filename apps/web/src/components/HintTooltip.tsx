import { Tooltip, type TooltipProps } from 'antd';
import { createElement, type ReactNode } from 'react';
import { hintChildLabel, hintTooltipNeedsWrapper } from './hint-tooltip-model';

export interface HintTooltipProps extends Omit<TooltipProps, 'title' | 'children'> {
  /** 提示内容；空值时只渲染（必要时可聚焦的）子元素，不显示气泡。 */
  title?: ReactNode;
  children: ReactNode;
  /**
   * 覆盖自动判定：true 强制加可聚焦外层（不可聚焦的自定义组件/装饰性 span/图标）；
   * false 禁止加外层（调用方保证子元素本身可聚焦，如其它交互式自定义控件）。
   * 缺省自动判断：disabled Button、无 tabIndex 的 span/Tag/Typography.Text 等非交互元素 → 包外层；
   * 已带 tabIndex>=0、可用原生控件、带 href/to 的链接、已知交互控件（Button/Input/Select 等）→ 不加外层。
   */
  focusable?: boolean;
  /**
   * 可聚焦外层的可读 aria-label（优先级最高）。
   * 缺省沿用子元素 aria-label，其次递归提取其内部可见文本（含嵌套元素）；图标等无文本子元素请传本项。
   */
  wrapperLabel?: string;
}

/**
 * O2 / P0-7（OVR-6）：唯一共享的可访问 Tooltip 包装。
 * - 默认 trigger=['hover','focus']：hover 与键盘 focus 都可见，Esc 由 rc-trigger 关闭；
 * - disabled Button / 无 tabIndex 的非交互 span、antd Tag、Typography.Text、图标等外包一层 tabIndex=0 的 span
 *   （不设 role=button，不伪装可点击；t17/F-01 起非原生自定义组件默认需要包装，不再误当成可聚焦）；
 *   键盘 Tab 可聚焦、触屏点按聚焦即可显示提示；
 * - 外层 aria-label 取 wrapperLabel → 子元素 aria-label → 递归可见文本（t17/F-02，元素子节点也能取到）；
 * - 打开时由 rc-tooltip 给直接子元素（可聚焦外层或控件本身）注入 aria-describedby 指向气泡；
 * - 不改颜色/字体/动画/token/布局，不新增依赖。
 * 用法：<HintTooltip title={hint}><Button disabled>…</Button></HintTooltip>
 *       <HintTooltip title={hint}><Tag color="warning">待定价</Tag></HintTooltip>
 */
export function HintTooltip({
  title,
  children,
  focusable,
  wrapperLabel,
  trigger = ['hover', 'focus'],
  ...rest
}: HintTooltipProps) {
  const needsWrapper = focusable ?? hintTooltipNeedsWrapper(children);
  const target = needsWrapper
    ? createElement(
        'span',
        {
          tabIndex: 0,
          'aria-label': wrapperLabel ?? hintChildLabel(children),
          'data-hint-focusable': '',
        },
        children,
      )
    : children;
  return createElement(Tooltip, { title, trigger, ...rest }, target);
}
