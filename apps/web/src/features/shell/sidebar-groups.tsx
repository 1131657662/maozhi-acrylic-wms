import type { ReactNode } from 'react';
import {
  AccountBookOutlined,
  AppstoreOutlined,
  BarChartOutlined,
  DatabaseOutlined,
  ProfileOutlined,
  SettingOutlined,
  SwapOutlined,
} from '@ant-design/icons';

export interface SidebarGroup {
  key: string;
  name: string;
  icon: ReactNode;
  paths: readonly string[];
}

/**
 * Fixed seven-group navigation (WEB_UX_SPEC §1.1 / §14.21 / P12D-13).
 * Group order, names, item order and icons are part of the shell spec; the group icon is shown only
 * in the 64px collapsed rail. Expanded group titles stay text-only.
 */
export const SIDEBAR_GROUPS: readonly SidebarGroup[] = [
  { key: 'group-overview', name: '总览', icon: <AppstoreOutlined aria-hidden />, paths: ['/', '/dashboard'] },
  {
    key: 'group-operations',
    name: '出入库作业',
    icon: <SwapOutlined aria-hidden />,
    paths: ['/inbound', '/outbound'],
  },
  {
    key: 'group-inventory',
    name: '库存',
    icon: <DatabaseOutlined aria-hidden />,
    paths: ['/stock', '/stock/query', '/stock/as-of', '/stocktakes', '/cycle-counts', '/exceptions'],
  },
  {
    key: 'group-billing',
    name: '费用管理',
    icon: <AccountBookOutlined aria-hidden />,
    paths: ['/billing/settlement', '/billing/fees', '/billing/invoices', '/billing/settings'],
  },
  {
    key: 'group-reports',
    name: '报表分析',
    icon: <BarChartOutlined aria-hidden />,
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
  {
    key: 'group-master',
    name: '资料与配置',
    icon: <ProfileOutlined aria-hidden />,
    paths: ['/master-data', '/configuration', '/catalog', '/print-config'],
  },
  {
    key: 'group-system',
    name: '系统管理',
    icon: <SettingOutlined aria-hidden />,
    paths: ['/audit', '/system/accounts', '/maintenance'],
  },
];

const groupByKey = new Map(SIDEBAR_GROUPS.map((group) => [group.key, group]));

/** Hidden routes that still belong to a business group in breadcrumbs and menu state. */
const hiddenPrefixGroups: readonly (readonly [string, string])[] = [
  ['/reports/', 'group-reports'],
  ['/system/', 'group-system'],
];

/**
 * Resolves the group that owns a route. Shared by the sider (open/active group) and the header
 * breadcrumb (§7.4: 业务组与 SIDEBAR_GROUPS 共用映射) so the two can never drift.
 */
export function sidebarGroupForPathname(pathname: string): SidebarGroup | undefined {
  const exact = SIDEBAR_GROUPS.find((group) => group.paths.includes(pathname));
  if (exact) return exact;
  let prefix: SidebarGroup | undefined;
  let prefixLength = -1;
  for (const group of SIDEBAR_GROUPS) {
    for (const path of group.paths) {
      if (path === '/' || !pathname.startsWith(`${path}/`)) continue;
      if (path.length > prefixLength) {
        prefix = group;
        prefixLength = path.length;
      }
    }
  }
  if (prefix) return prefix;
  const hidden = hiddenPrefixGroups.find(([path]) => pathname.startsWith(path));
  return hidden ? groupByKey.get(hidden[1]) : undefined;
}

export function sidebarGroupKeyForPathname(pathname: string): string | undefined {
  return sidebarGroupForPathname(pathname)?.key;
}
