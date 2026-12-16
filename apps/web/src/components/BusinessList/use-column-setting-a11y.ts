import { useEffect, type RefObject } from 'react';

const OVERLAY_SELECTOR = '.ant-pro-table-column-setting-overlay:not(.ant-popover-hidden)';
/** ProTable 默认「重置」入口是无 href 的 <a onClick>（checkedReset 默认 true），需补键盘语义。 */
const COLUMN_RESET_LINK_SELECTOR = '.ant-pro-table-column-setting-action-rest-button';
const FOCUSABLE_SELECTOR =
  `input:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"]), ${COLUMN_RESET_LINK_SELECTOR}`;

/** 关闭动画中的弹层已不再算「打开」：antd/rc-motion 在 leave 阶段加 `*-leave*` 类，动画结束才加 hidden 类。 */
function isLeavingOverlay(node: HTMLElement): boolean {
  return Array.from(node.classList).some((name) => /(?:^|-)leave(?:-|$)/.test(name));
}

/** 可见且真正打开的 ProTable 列设置弹层（隐藏态与关闭动画/leave 阶段不计）。 */
function activeColumnSettingOverlay(): HTMLElement | undefined {
  return Array.from(document.querySelectorAll<HTMLElement>(OVERLAY_SELECTOR)).find((node) => {
    if (isLeavingOverlay(node)) return false;
    const rect = node.getBoundingClientRect();
    const style = window.getComputedStyle(node);
    return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
  });
}

/**
 * T12-F-01：给 ProTable 默认「重置」链接补 tabIndex/role/可访问名，
 * 使其进入焦点循环并可由 Enter/Space 激活（不改 ColumnSetting 自身的重置逻辑）。
 */
function prepareOverlayControls(overlay: HTMLElement): void {
  overlay.querySelectorAll<HTMLElement>(COLUMN_RESET_LINK_SELECTOR).forEach((node) => {
    // 直接写 tabindex 属性：无 href 的 <a> 其 tabIndex 属性值可能仍为 0，但不能被 Tab 顺序访问。
    if (node.getAttribute('tabindex') !== '0') node.setAttribute('tabindex', '0');
    if (node.getAttribute('role') !== 'button') node.setAttribute('role', 'button');
    if (!node.hasAttribute('aria-label')) node.setAttribute('aria-label', '重置列设置');
  });
}

function overlayFocusables(overlay: HTMLElement): HTMLElement[] {
  prepareOverlayControls(overlay);
  return Array.from(overlay.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (node) => node.getClientRects().length > 0,
  );
}

/**
 * P20 Wave 7 F03-01：ProTable 列设置弹层的键盘可达性。
 * - 触发按钮（真实 button，中文可访问名）点击/Enter/Space 打开后把焦点移入弹层首个可聚焦控件；
 * - Tab/Shift+Tab 在弹层内循环，Esc 关闭弹层并把焦点还给触发按钮；
 * - 不接管列设置显隐/拖拽/重置逻辑（仍由 ProTable ColumnSetting 处理）。
 */
export function useColumnSettingA11y(triggerRef: RefObject<HTMLButtonElement | null>, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    let frame = 0;
    // 仅处理由本触发按钮打开的弹层（同页多表时避免多个实例同时响应 Esc/Tab）。
    let ownedOverlay: HTMLElement | null = null;
    const focusEdge = (overlay: HTMLElement, edge: 'first' | 'last') => {
      const items = overlayFocusables(overlay);
      (edge === 'last' ? items[items.length - 1] : items[0])?.focus({ preventScroll: true });
    };
    const onClick = () => {
      // 弹层已可见时的这次点击是「关闭」，不抢焦点。
      if (activeColumnSettingOverlay()) return;
      cancelAnimationFrame(frame);
      let attempts = 0;
      const waitForOverlay = () => {
        const overlay = activeColumnSettingOverlay();
        if (overlay) {
          ownedOverlay = overlay;
          focusEdge(overlay, 'first');
          return;
        }
        if (attempts++ < 30) frame = requestAnimationFrame(waitForOverlay);
      };
      frame = requestAnimationFrame(waitForOverlay);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const overlay = activeColumnSettingOverlay();
      if (!overlay) {
        ownedOverlay = null;
        return;
      }
      if (overlay !== ownedOverlay) return;
      const active = document.activeElement as HTMLElement | null;
      // 只有焦点确实在弹层内时才接管键盘：关闭动画中/已隐藏/焦点在视图菜单等其他控件时
      // 不拦截事件、不 preventDefault/stopPropagation、不合成 click、不移动焦点（FL-05）。
      if (!active || !overlay.contains(active)) return;
      prepareOverlayControls(overlay);
      // T12-F-01：Enter/Space 激活弹层内被补语义的「重置」入口（无 href 的 a 原生不响应键盘）。
      if ((event.key === 'Enter' || event.key === ' ') && active.matches(COLUMN_RESET_LINK_SELECTOR)) {
        event.preventDefault();
        event.stopPropagation();
        active.click();
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        // 合成一次触发按钮点击以关闭 Popover（保持 ProTable 自身开关状态），再归还焦点。
        trigger.click();
        ownedOverlay = null;
        trigger.focus({ preventScroll: true });
        return;
      }
      if (event.key !== 'Tab') return;
      const items = overlayFocusables(overlay);
      if (!items.length) return;
      const current = document.activeElement as HTMLElement | null;
      const index = current ? items.indexOf(current) : -1;
      if (index === -1) {
        event.preventDefault();
        focusEdge(overlay, event.shiftKey ? 'last' : 'first');
      } else if (event.shiftKey && index === 0) {
        event.preventDefault();
        items[items.length - 1]?.focus({ preventScroll: true });
      } else if (!event.shiftKey && index === items.length - 1) {
        event.preventDefault();
        items[0]?.focus({ preventScroll: true });
      }
    };
    trigger.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancelAnimationFrame(frame);
      trigger.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [enabled, triggerRef]);
}
