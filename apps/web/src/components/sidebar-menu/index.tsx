import { cloneElement, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import type { MenuDataItem } from '@ant-design/pro-components';
import type { MenuProps } from 'antd';
import { z } from 'zod';
import { useSession } from '../../features/auth/use-session';
import './style.css';

interface SidebarGroup {
  key: string;
  name: string;
  paths: readonly string[];
}

// Fixed six-group navigation (WEB_UX_SPEC §1.1). Group order, names and item order are part of the spec.
export const SIDEBAR_GROUPS: readonly SidebarGroup[] = [
  { key: 'group-overview', name: '总览', paths: ['/', '/dashboard'] },
  { key: 'group-operations', name: '出入库作业', paths: ['/inbound', '/outbound'] },
  {
    key: 'group-inventory',
    name: '库存',
    paths: ['/stock', '/stock/query', '/stock/as-of', '/stocktakes', '/cycle-counts', '/exceptions'],
  },
  {
    key: 'group-reports',
    name: '报表分析',
    paths: [
      '/reports/details',
      '/reports/stock-summary',
      '/reports/stock-ledger',
      '/reports/aging',
      '/reports/turnover',
      '/reports/count-variance',
      '/statements',
    ],
  },
  { key: 'group-master', name: '资料与配置', paths: ['/master-data', '/catalog', '/system/document-numbering'] },
  { key: 'group-system', name: '系统管理', paths: ['/audit', '/maintenance'] },
];

const groupKeys = SIDEBAR_GROUPS.map((group) => group.key);
const allOpenKeys = groupKeys;
const openGroupsSchema = z.array(z.string()).max(groupKeys.length);

function storageKey(identity: string): string {
  return `web-sidebar-open-groups:${encodeURIComponent(identity)}:v1`;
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

export function sidebarMenuDataRender(menuData: MenuDataItem[]): MenuDataItem[] {
  const items = new Map(menuData.filter((item) => item.path).map((item) => [item.path!, item]));
  return SIDEBAR_GROUPS.map((group) => ({
    key: group.key,
    name: group.name,
    children: group.paths.flatMap((path) => (items.has(path) ? [items.get(path)!] : [])),
  }));
}

interface BaseMenuProps {
  menu?: Record<string, unknown>;
  menuProps?: MenuProps;
  openKeys?: string[] | false;
}

/**
 * Seeds the sider group open state from storage and persists user toggles (WEB_UX_SPEC §1.1).
 * ProLayout renders its own BaseMenu through `menuContentRender`; the persisted defaults are injected by
 * cloning that element, keeping ProLayout's menu behaviour (links, collapsed mode, keyboard) intact.
 * The menu stays uncontrolled on purpose: controlling `openKeys` breaks rc-menu's inline submenu toggle.
 */
export function SidebarMenuHost({ collapsed, children }: { collapsed?: boolean; children: ReactNode }) {
  const { data: session } = useSession();
  const identity = session?.username;
  if (!isValidElement(children)) return <>{children}</>;
  const child = children as ReactElement<BaseMenuProps>;
  const menu = child.props.menu ?? {};
  const menuProps = child.props.menuProps ?? {};
  const persistKeys = (keys: string[]) => {
    // A 64px sider flattens the groups and rc-menu reports an empty open-key list while collapsed;
    // persisting that would erase the user's remembered groups on the next reload.
    if (identity && !collapsed) saveOpenKeys(identity, keys);
  };
  return cloneElement(child, {
    // Remount once the login identity is known so its stored open state becomes the initial state.
    key: identity ?? 'anonymous',
    // The menu stays uncontrolled: controlling `openKeys` breaks rc-menu's inline submenu toggle.
    openKeys: false,
    menuProps: {
      ...menuProps,
      defaultOpenKeys: loadOpenKeys(identity) ?? allOpenKeys,
      onOpenChange: persistKeys,
    },
    // A 64px sider has no room for group titles: group mode flattens the same data to item icons.
    ...(collapsed ? { menu: { ...menu, type: 'group' } } : {}),
  });
}
