import { isValidElement, type ReactNode } from 'react';

/**
 * O2 / P0-7（OVR-6）：判断 Tooltip 的直接子元素是否已经可键盘聚焦。
 * - disabled 的 Button（antd 或原生 button）不可聚焦，需要外层可聚焦包装；
 * - 无 tabIndex 的非交互 span/div/Tag/Typography.Text/图标等不可聚焦，需要外层可聚焦包装；
 * - 已带 tabIndex>=0 或本身是可用表单控件/链接的不再重复包装（避免多一个 Tab 停靠点）。
 *
 * O6 F-01（t17）：非原生自定义组件默认「不可聚焦、需要包装」（如 antd `Tag`、`Typography.Text`、图标），
 * 只有明确可聚焦的情况才不包外层：
 * - 显式 `tabIndex >= 0`；
 * - 链接类组件带 `href`（如 antd Typography.Link）或带 `to`（Umi/react-router Link）；
 * - 已知的交互式 antd 控件名（`HINT_FOCUSABLE_COMPONENT_NAMES`，如 Button/Input/Select）。
 * 其它自带焦点的自定义组件请由调用方在 HintTooltip 上传 `focusable={false}`（已可聚焦、不包外层）；
 * 需要强制外包时传 `focusable`（true）。
 */
const FOCUSABLE_INTRINSIC = new Set(['button', 'input', 'select', 'textarea', 'a']);

/** 明确渲染出可聚焦交互控件的 antd 组件（按 displayName/函数名识别，不依赖 antd 运行时依赖）。 */
const HINT_FOCUSABLE_COMPONENT_NAMES = new Set([
  'Button',
  'Input',
  'InputNumber',
  'Select',
  'AutoComplete',
  'Cascader',
  'DatePicker',
  'TimePicker',
  'RangePicker',
  'TreeSelect',
  'Checkbox',
  'Radio',
  'Switch',
  'Slider',
  'Rate',
  'Segmented',
  'Upload',
  'Mentions',
  'Transfer',
]);

export function hintTooltipNeedsWrapper(children: ReactNode): boolean {
  return !hintChildFocusable(children);
}

/** 取自定义组件类型上的可读组件名（forwardRef 取 displayName/render.name，memo/lazy 递归展开）。 */
function hintComponentName(type: unknown): string | undefined {
  if (typeof type === 'function') {
    const fn = type as { displayName?: string; name?: string };
    return fn.displayName || fn.name || undefined;
  }
  if (type && typeof type === 'object') {
    const obj = type as { displayName?: string; render?: unknown; type?: unknown };
    if (typeof obj.displayName === 'string' && obj.displayName) return obj.displayName;
    if (typeof obj.render === 'function') {
      const render = obj.render as { displayName?: string; name?: string };
      const name = render.displayName || render.name;
      if (name) return name;
    }
    if (obj.type) return hintComponentName(obj.type);
  }
  return undefined;
}

export function hintChildFocusable(children: ReactNode): boolean {
  if (!isValidElement(children)) return false;
  const props = children.props as Record<string, unknown>;
  if (props.disabled === true) return false;
  const tabIndex = props.tabIndex;
  if (typeof tabIndex === 'number') return tabIndex >= 0;
  const { type } = children;
  if (typeof type === 'string') {
    if (!FOCUSABLE_INTRINSIC.has(type)) return false;
    if (type === 'a') return props.href !== undefined;
    return true;
  }
  // 自定义组件：链接类（href/to）明确可聚焦；其余仅已知交互控件可聚焦，未知/非交互组件（Tag 等）需包装。
  if (props.href !== undefined || props.to !== undefined) return true;
  const name = hintComponentName(type);
  return name !== undefined && HINT_FOCUSABLE_COMPONENT_NAMES.has(name);
}

/** 递归收集可见文本（跳过 aria-hidden 子树；忽略嵌套图标的 aria-label，避免图标提示与文本重复）。 */
function hintVisibleText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(hintVisibleText).join('');
  if (!isValidElement(node)) return '';
  const props = node.props as Record<string, unknown>;
  if (props['aria-hidden'] === true) return '';
  return hintVisibleText(props.children as ReactNode);
}

/**
 * 可聚焦外层（不可交互、不冒充 role=button）的可读名称：
 * 1) 子元素自身的 aria-label 优先；2) 其次递归提取内部可见文本（含元素子节点，如 `<span><Tag>待定价</Tag></span>`）；
 * 3) 调用方在 HintTooltip 上传 wrapperLabel 时以 wrapperLabel 为准（见 HintTooltip.tsx）。
 * 空白折叠为单个空格并 trim；纯装饰/无文本且无 aria-label 时返回 undefined（调用方应传 wrapperLabel）。
 */
export function hintChildLabel(children: ReactNode): string | undefined {
  if (isValidElement(children)) {
    const props = children.props as Record<string, unknown>;
    const label = props['aria-label'];
    if (typeof label === 'string' && label.trim()) return label.trim();
  }
  const text = hintVisibleText(children).replace(/\s+/g, ' ').trim();
  return text || undefined;
}
