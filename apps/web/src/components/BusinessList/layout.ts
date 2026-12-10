import type { ExportKind } from '@wms/contracts';
import type { ComponentType, ReactNode } from 'react';

export interface BusinessListLayoutProps {
  name: ExportKind;
  title: string;
  icon?: ReactNode;
  description: ReactNode;
  actions?: ReactNode;
  filters: ReactNode;
  /** P10：默认视图顶部条/失效提示；无默认时不渲染，不占位。 */
  defaultBar?: ReactNode;
  ownerBar?: ReactNode;
  beforeResults?: ReactNode;
  chart?: ReactNode;
  results: ReactNode;
}

export type BusinessListLayout = ComponentType<BusinessListLayoutProps>;
