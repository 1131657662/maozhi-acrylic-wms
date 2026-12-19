import type { ExportKind } from '@wms/contracts';
import type { ComponentType, ReactNode } from 'react';

export interface BusinessListLayoutProps {
  name: ExportKind;
  title: string;
  icon?: ReactNode;
  description: ReactNode;
  actions?: ReactNode;
  /** B9：页头选区动作（列表已选单据打印、报表导出模板）。 */
  headerActions?: ReactNode;
  filters: ReactNode;
  /** P10：默认视图顶部条/失效提示；无默认时不渲染，不占位。 */
  defaultBar?: ReactNode;
  ownerBar?: ReactNode;
  beforeResults?: ReactNode;
  chart?: ReactNode;
  /** 结果区之后的可展开内容（如报表趋势面板）；加载/错误时仍可渲染。 */
  afterResults?: ReactNode;
  results: ReactNode;
}

export type BusinessListLayout = ComponentType<BusinessListLayoutProps>;
