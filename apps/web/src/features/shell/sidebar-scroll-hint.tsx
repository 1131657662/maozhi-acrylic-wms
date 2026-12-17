import { useEffect, useRef, useState } from 'react';
import { ColumnHeightOutlined } from '@ant-design/icons';
import { shellCopy } from './copy';

/**
 * The real ProLayout menu viewport is the nearest vertically scrollable ancestor of
 * `.ant-pro-sider-menu` (an unclassed wrapper div inside `.ant-layout-sider-children`);
 * relying on a generated wrapper class is not portable, so resolve it from the menu itself.
 */
function menuScrollerFor(menu: HTMLElement | null, sider: Element): HTMLElement | null {
  for (let node = menu?.parentElement ?? null; node && sider.contains(node); node = node.parentElement) {
    const overflowY = window.getComputedStyle(node).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
}

/**
 * P22: the 208px sider menu scrolls inside ProLayout's menu viewport while the collapse
 * control stays fixed in the footer. The thin scrollbar is easy to miss (and hidden under overlay
 * or headless scrollbar setups), so the fixed footer overlays a non-interactive hint on its free
 * right side only while more menu content is below. It never covers the menu, never shifts layout
 * (absolute, pointer-events none) and uses tokens; it hides at the scroll end and when collapsed.
 */
export function SidebarScrollHint({ collapsed }: { collapsed?: boolean }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);

  useEffect(() => {
    const sider = anchor.current?.closest('aside.ant-layout-sider');
    const menu = sider?.querySelector<HTMLElement>('.ant-pro-sider-menu') ?? null;
    const scroller = sider && menu ? menuScrollerFor(menu, sider) : null;
    if (!scroller) return;
    const measure = () => {
      const overflowing = scroller.scrollHeight > scroller.clientHeight + 1;
      const next = overflowing && scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - 1;
      setHasMoreBelow((previous) => (previous === next ? previous : next));
    };
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(scroller);
    // The menu content (which rc-menu remounts on route/collapse changes) is the element whose
    // height actually changes; keep observing the current child so motion frames are measured too.
    let content: Element | null = null;
    const syncContent = () => {
      const next = scroller.firstElementChild;
      if (next === content) return;
      if (content) resize.unobserve(content);
      content = next;
      if (content) resize.observe(content);
    };
    syncContent();
    // Opening/closing a group changes the content height without resizing the scroll viewport, so
    // re-measure on subtree/style updates as well.
    const mutations = new MutationObserver(() => {
      syncContent();
      measure();
    });
    mutations.observe(scroller, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class'],
    });
    scroller.addEventListener('scroll', measure, { passive: true });
    return () => {
      resize.disconnect();
      mutations.disconnect();
      scroller.removeEventListener('scroll', measure);
    };
  }, []);

  return (
    <>
      {/* Always mounted so the observer is attached even when the sider first loads collapsed. */}
      <span ref={anchor} hidden />
      {!collapsed && hasMoreBelow && (
        <span className="sidebar-scroll-hint" data-testid="sidebar-scroll-hint" aria-hidden="true">
          <ColumnHeightOutlined aria-hidden />
          <span>{shellCopy.scrollHint}</span>
        </span>
      )}
    </>
  );
}
