import { Children, cloneElement, isValidElement, useEffect, useMemo, useRef } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { useLocation } from '@umijs/max';
import type { MenuDataItem } from '@ant-design/pro-components';
import type { MenuProps } from 'antd';
import { z } from 'zod';
import { useSession } from '../../features/auth/use-session';
import { SIDEBAR_GROUPS, sidebarGroupKeyForPathname } from '../../features/shell/sidebar-groups';
import { sidebarItemIcon } from '../../features/shell/sidebar-item-icons';
import './style.css';

export { SIDEBAR_GROUPS } from '../../features/shell/sidebar-groups';
export type { SidebarGroup } from '../../features/shell/sidebar-groups';

const groupKeys = SIDEBAR_GROUPS.map((group) => group.key);
const openGroupsSchema = z.array(z.string()).max(groupKeys.length);
/** P12-2：仓管员只保留操作记录；服务端 403 仍是最终兜底。 */
const adminOnlyPaths = new Set(['/system/accounts', '/maintenance']);
export const POPUP_TITLE_SUFFIX = '--popup-title';

function storageKey(identity: string): string {
  return `web-sidebar-open-groups:${encodeURIComponent(identity)}:v1`;
}

function collapsedStorageKey(identity: string): string {
  return `web-sidebar-collapsed:${encodeURIComponent(identity)}:v1`;
}

function loadOpenKeys(identity: string | undefined): string[] | undefined {
  if (!identity) return undefined;
  try {
    const raw = localStorage.getItem(storageKey(identity));
    if (!raw) return undefined;
    return [...new Set(openGroupsSchema.parse(JSON.parse(raw)).filter((key) => groupKeys.includes(key)))];
  } catch {
    return undefined;
  }
}

function saveOpenKeys(identity: string, keys: string[]): void {
  try {
    localStorage.setItem(storageKey(identity), JSON.stringify(keys.filter((key) => groupKeys.includes(key))));
  } catch {
    /* Collapsing still works for this session when storage is unavailable. */
  }
}

function loadCollapsed(identity: string): boolean | undefined {
  try {
    const raw = localStorage.getItem(collapsedStorageKey(identity));
    return raw === 'true' ? true : raw === 'false' ? false : undefined;
  } catch {
    return undefined;
  }
}

function saveCollapsed(identity: string, collapsed: boolean): void {
  try {
    localStorage.setItem(collapsedStorageKey(identity), String(collapsed));
  } catch {
    /* The in-memory sider state still works when storage is unavailable. */
  }
}

export function sidebarMenuDataRender(menuData: MenuDataItem[]): MenuDataItem[] {
  const items = new Map(menuData.filter((item) => item.path).map((item) => [item.path!, item]));
  return SIDEBAR_GROUPS.map((group) => ({
    key: group.key,
    name: group.name,
    icon: group.icon,
    // P22: every expanded entry carries its semantic icon; a path without a mapping drops the
    // route's raw icon string instead of rendering it as text.
    children: group.paths.flatMap((path) => {
      const item = items.get(path);
      return item ? [{ ...item, icon: sidebarItemIcon(path) }] : [];
    }),
  }));
}

/**
 * P22: ProLayout's BaseMenu only renders an icon for level-0 group rows, so a level-1 item icon is
 * otherwise hidden. Insert the decorative icon into the item's official title container so it uses
 * the same icon + text flex row in the 208px inline menu and the 64px group popup.
 */
export function withSidebarItemIcon(dom: ReactNode, icon: ReactNode): ReactNode {
  if (!icon || !isValidElement(dom)) return dom;
  const element = dom as ReactElement<{ children?: ReactNode }>;
  return cloneElement(element, undefined, [
    <span key="sidebar-item-icon" className="sidebar-item-icon" aria-hidden="true">
      {icon}
    </span>,
    ...Children.toArray(element.props.children),
  ]);
}

function visibleMenuData(menuData: MenuDataItem[], admin: boolean, collapsed: boolean): MenuDataItem[] {
  return menuData.flatMap((group) => {
    const children = (group.children ?? []).filter((item) => admin || !item.path || !adminOnlyPaths.has(item.path));
    if (!children.length) return [];
    // The 64px rail opens an official antd submenu popup per group. Its panel needs the group title
    // (WEB_SHELL_REVIEW §4.2/§7.3), so a non-navigable first row carries the name only while collapsed.
    const panelTitle: MenuDataItem[] = collapsed
      ? [{ key: `${group.key ?? group.name}${POPUP_TITLE_SUFFIX}`, name: group.name, disabled: true }]
      : [];
    return [{ ...group, children: [...panelTitle, ...children] }];
  });
}

interface BaseMenuProps {
  menu?: Record<string, unknown>;
  menuProps?: MenuProps;
  openKeys?: string[] | false;
  menuData?: MenuDataItem[];
}

interface SidebarMenuHostProps {
  collapsed?: boolean;
  onCollapse?: (collapsed: boolean) => void;
  children: ReactNode;
}

/**
 * Seeds the sider open state from storage and persists user toggles (WEB_UX_SPEC §1.1 / P12-6):
 * with no stored state only the current route group opens; route changes add the current group while
 * keeping groups the user opened. The 64px sider remembers its collapsed state per login identity.
 * ProLayout renders its own BaseMenu through `menuContentRender`; cloning keeps its links, collapsed
 * popups and keyboard handling intact.
 */
export function SidebarMenuHost({ collapsed, onCollapse, children }: SidebarMenuHostProps) {
  const { data: session } = useSession();
  const identity = session?.username;
  const { pathname } = useLocation();
  const restoredIdentity = useRef<string | null>(null);
  const pendingCollapsed = useRef<boolean | null>(null);
  const persistedCollapsed = useRef<boolean | null>(null);

  const defaultOpenKeys = useMemo(() => {
    const remembered = loadOpenKeys(identity) ?? [];
    const currentGroup = sidebarGroupKeyForPathname(pathname);
    return currentGroup && !remembered.includes(currentGroup) ? [currentGroup, ...remembered] : remembered;
  }, [identity, pathname]);

  useEffect(() => {
    if (!identity || restoredIdentity.current === identity) return;
    restoredIdentity.current = identity;
    const stored = loadCollapsed(identity);
    if (stored === undefined) {
      persistedCollapsed.current = collapsed ?? false;
      saveCollapsed(identity, collapsed ?? false);
      return;
    }
    if (stored === collapsed) {
      persistedCollapsed.current = stored;
      return;
    }
    pendingCollapsed.current = stored;
    onCollapse?.(stored);
  }, [identity, collapsed, onCollapse]);

  useEffect(() => {
    if (!identity || restoredIdentity.current !== identity) return;
    if (pendingCollapsed.current !== null) {
      if (collapsed === pendingCollapsed.current) {
        pendingCollapsed.current = null;
        persistedCollapsed.current = collapsed;
      }
      return;
    }
    if (persistedCollapsed.current === collapsed) return;
    persistedCollapsed.current = collapsed ?? false;
    saveCollapsed(identity, collapsed ?? false);
  }, [identity, collapsed]);

  useEffect(() => {
    // rc-menu opens vertical submenus with Enter/Arrow keys but not Space; translate Space on a
    // side-menu group title into the Enter the official menu already understands (WEB_SHELL_REVIEW §7.3).
    const spaceOpensGroup = (event: KeyboardEvent) => {
      if (event.key !== ' ' && event.key !== 'Spacebar') return;
      const title = (document.activeElement as HTMLElement | null)?.closest('.ant-menu-submenu-title');
      if (!title || !title.closest('aside.ant-layout-sider')) return;
      event.preventDefault();
      event.stopPropagation();
      const enter = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true });
      Object.defineProperties(enter, { which: { value: 13 }, keyCode: { value: 13 } });
      title.dispatchEvent(enter);
    };
    document.addEventListener('keydown', spaceOpensGroup, true);
    return () => document.removeEventListener('keydown', spaceOpensGroup, true);
  }, []);

  if (!isValidElement(children)) return <>{children}</>;
  const child = children as ReactElement<BaseMenuProps>;
  const menu = child.props.menu ?? {};
  const menuProps = child.props.menuProps ?? {};
  const menuData = visibleMenuData(child.props.menuData ?? [], session?.role === 'admin', Boolean(collapsed));
  const persistKeys = (keys: string[]) => {
    // A 64px sider reports an empty open-key list; persisting that would erase the remembered groups.
    if (identity && !collapsed) saveOpenKeys(identity, keys);
  };
  return cloneElement(child, {
    // Remount on identity, route and collapse changes so the computed defaults and group popups apply.
    key: `${identity ?? 'anonymous'}:${pathname}:${collapsed ? '64' : '208'}`,
    // The menu stays uncontrolled: controlling `openKeys` breaks rc-menu's inline submenu toggle.
    openKeys: false,
    menuProps: {
      ...menuProps,
      // A collapsed rail must start with no popup open; its popups are hover/focus/click driven.
      defaultOpenKeys: collapsed ? [] : defaultOpenKeys,
      onOpenChange: persistKeys,
    },
    menuData,
    // The 64px rail must keep the six group submenus; do not flatten them into item icons.
    menu,
  });
}
