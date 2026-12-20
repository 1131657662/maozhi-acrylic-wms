import type { ReactNode } from 'react';
import {
  AccountBookOutlined,
  AppstoreOutlined,
  AuditOutlined,
  BarChartOutlined,
  BarcodeOutlined,
  CalendarOutlined,
  CalculatorOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  DiffOutlined,
  ExportOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  HistoryOutlined,
  ImportOutlined,
  PrinterOutlined,
  ProfileOutlined,
  ScheduleOutlined,
  SearchOutlined,
  SettingOutlined,
  SwapOutlined,
  ToolOutlined,
  UserOutlined,
  WarningOutlined,
} from '@ant-design/icons';

/**
 * P22: semantic icon for each expanded sidebar entry (B9 adds 打印配置 → 24 entries; 计费新增费用管理 4 项 → 28).
 * The paths follow SIDEBAR_GROUPS and reuse the route icon meaning from apps/web/config/routes.ts;
 * 盘点差异 uses DiffOutlined to stay distinct from 库存盘点/操作记录 (both AuditOutlined).
 * Icons are decorative: the link text (or the collapsed aria-label) keeps the accessible name.
 */
export const SIDEBAR_ITEM_ICONS: Readonly<Record<string, ReactNode>> = {
  '/': <AppstoreOutlined aria-hidden />,
  '/dashboard': <BarChartOutlined aria-hidden />,
  '/inbound': <ImportOutlined aria-hidden />,
  '/outbound': <ExportOutlined aria-hidden />,
  '/stock': <DatabaseOutlined aria-hidden />,
  '/stock/query': <SearchOutlined aria-hidden />,
  '/stock/as-of': <CalendarOutlined aria-hidden />,
  '/stocktakes': <AuditOutlined aria-hidden />,
  '/cycle-counts': <ScheduleOutlined aria-hidden />,
  '/exceptions': <WarningOutlined aria-hidden />,
  '/reports/details': <ProfileOutlined aria-hidden />,
  '/reports/stock-summary': <BarChartOutlined aria-hidden />,
  '/reports/stock-ledger': <SwapOutlined aria-hidden />,
  '/reports/aging': <HistoryOutlined aria-hidden />,
  '/reports/turnover': <DashboardOutlined aria-hidden />,
  '/reports/count-variance': <DiffOutlined aria-hidden />,
  '/statements': <FileTextOutlined aria-hidden />,
  '/master-data': <AppstoreOutlined aria-hidden />,
  '/configuration': <SettingOutlined aria-hidden />,
  '/catalog': <BarcodeOutlined aria-hidden />,
  '/print-config': <PrinterOutlined aria-hidden />,
  '/billing/settlement': <CalculatorOutlined aria-hidden />,
  '/billing/fees': <AccountBookOutlined aria-hidden />,
  '/billing/invoices': <FileDoneOutlined aria-hidden />,
  '/billing/settings': <SettingOutlined aria-hidden />,
  '/audit': <AuditOutlined aria-hidden />,
  '/system/accounts': <UserOutlined aria-hidden />,
  '/maintenance': <ToolOutlined aria-hidden />,
};

export function sidebarItemIcon(path: string | undefined): ReactNode {
  return path ? SIDEBAR_ITEM_ICONS[path] : undefined;
}
