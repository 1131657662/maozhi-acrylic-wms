import type { MutableRefObject } from 'react';
import type { BillingSettingsResponse } from './schema';

export interface WarehouseOption {
  code: string;
  name: string;
  active?: boolean;
}

export interface SettingsSaveHandle {
  save: () => Promise<void>;
}

export interface SettingsSectionProps {
  ownerCode: string;
  settings: BillingSettingsResponse;
  admin: boolean;
  readOnlyReason: string | null;
  warehouses: readonly WarehouseOption[];
  saveRef: MutableRefObject<SettingsSaveHandle | null>;
  onDirtyChange: (dirty: boolean) => void;
  onReload: () => Promise<unknown>;
}

export function warehouseDisplayName(
  code: string,
  warehouses: readonly WarehouseOption[],
  settings?: BillingSettingsResponse,
): string {
  return (
    warehouses.find((warehouse) => warehouse.code === code)?.name ??
    settings?.warehousePriorities.find((item) => item.warehouseCode === code)?.warehouseName ??
    settings?.packageAgreements.find((item) => item.warehouseCode === code)?.warehouseName ??
    '仓库'
  );
}
