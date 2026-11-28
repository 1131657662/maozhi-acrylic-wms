import type { ExportKind } from '@wms/contracts';
import type { ComponentType, ReactNode } from 'react';

export interface BusinessListLayoutProps {
  name: ExportKind;
  title: string;
  icon?: ReactNode;
  description: ReactNode;
  actions?: ReactNode;
  filters: ReactNode;
  ownerBar?: ReactNode;
  beforeResults?: ReactNode;
  chart?: ReactNode;
  results: ReactNode;
}

export type BusinessListLayout = ComponentType<BusinessListLayoutProps>;
