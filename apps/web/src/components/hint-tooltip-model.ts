import { isValidElement, type ReactNode } from 'react';

/**
 * O2 / P0-7：判断 Tooltip 的直接子元素是否已经可键盘聚焦。
 * - disabled 的 Button（antd 或原生 button）不可聚焦，需要外层可聚焦包装；
 * - 无 tabIndex 的非交互 span/div 等不可聚焦，需要外层可聚焦包装；
 * - 已带 tabIndex>=0 或本身是可用表单控件/链接的不再重复包装（避免多一个 Tab 停靠点）。
 * 未知自定义组件默认视为可聚焦（仅当其显式 disabled 时需要包装）；可用 HintTooltip 的 focusable 覆盖。
 */
export function hintTooltipNeedsWrapper(children: ReactNode): boolean {
  return !hintChildFocusable(children);
}

export function hintChildFocusable(children: ReactNode): boolean {
  if (!isValidElement(children)) return false;
  const props = children.props as Record<string, unknown>;
  if (props.disabled === true) return false;
  const tabIndex = props.tabIndex;
  if (typeof tabIndex === 'number') return tabIndex >= 0;
  if (typeof children.type !== 'string') return true;
  if (children.type === 'a') return props.href !== undefined;
  return children.type === 'button' || children.type === 'input' || children.type === 'select' || children.type === 'textarea';
}

/** 可聚焦外层（不可交互、不冒充 role=button）的可读名称：优先子元素 aria-label，其次其可见文本。 */
export function hintChildLabel(children: ReactNode): string | undefined {
  if (typeof children === 'string' || typeof children === 'number') {
    const text = String(children).trim();
    return text || undefined;
  }
  if (!isValidElement(children)) return undefined;
  const props = children.props as Record<string, unknown>;
  const label = props['aria-label'];
  if (typeof label === 'string' && label.trim()) return label;
  const inner = props.children;
  if (typeof inner === 'string' && inner.trim()) return inner.trim();
  return undefined;
}
