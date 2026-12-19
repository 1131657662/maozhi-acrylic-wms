import { useState, type CSSProperties, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Checkbox, Select, Tag, Tooltip, Typography, type ButtonProps } from 'antd';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { masterDataKeys } from '../master-data/keys';
import { ApiError, safeBusinessMessage } from '../../api/errors';
import { formatAmount } from './model';
import { billingCopy as t } from './copy';
import type { MasterItem } from '@wms/contracts';
import './billing.css';

/** 计费错误提示优先展示服务端中文业务原因（经统一文案归一），避免只显示通用 409。 */
export function billingErrorText(error: unknown, fallback = '操作未完成，请稍后重试'): string {
  if (error instanceof ApiError) {
    const server = safeBusinessMessage(error.serverMessage, '');
    if (server) return server;
    return error.message || fallback;
  }
  if (error instanceof Error) {
    const server = safeBusinessMessage(error.message, '');
    if (server) return server;
  }
  return fallback;
}

export function useWarehouseDirectory() {
  const query = useQuery({
    ...masterDataKeys.list('warehouses', { page: 1, pageSize: 200, status: 'all' }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  const warehouses = query.data?.items ?? [];
  const byCode = new Map(warehouses.map((warehouse) => [warehouse.code, warehouse]));
  return { query, warehouses, byCode };
}

export function useProductDirectory() {
  const query = useQuery({
    ...masterDataKeys.list('products', { page: 1, pageSize: 200, status: 'all' }),
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
  return { query, products: query.data?.items ?? [] };
}

export interface OwnerPickerProps {
  id?: string;
  value?: string;
  onChange?: (value: string | undefined) => void;
  disabled?: boolean;
  placeholder?: string;
  allowClear?: boolean;
  style?: CSSProperties;
  'aria-label'?: string;
}

/** 单货主选择：默认只列启用货主；显式勾选后可查看已停用货主的历史数据。不展示货主编码。 */
export function OwnerPicker({
  id,
  value,
  onChange,
  disabled,
  placeholder,
  allowClear = true,
  style,
  ...rest
}: OwnerPickerProps) {
  const { owners, query } = useOwnerDirectory();
  const [showInactive, setShowInactive] = useState(false);
  const candidates = owners.filter((owner) => showInactive || owner.active || owner.code === value);
  return (
    <Select<string>
      id={id}
      allowClear={allowClear}
      showSearch
      disabled={disabled}
      value={value}
      onChange={(next) => onChange?.((next as string | undefined) || undefined)}
      placeholder={placeholder ?? t.common.ownerPlaceholder}
      loading={query.isFetching}
      aria-label={rest['aria-label'] ?? t.common.owner}
      style={style}
      filterOption={(input, option) =>
        String((option as { searchText?: string } | undefined)?.searchText ?? '')
          .toLowerCase()
          .includes(input.trim().toLowerCase())
      }
      options={candidates.map((owner) => ({
        value: owner.code,
        label: owner.name,
        searchText: [owner.name, owner.contact, owner.phone].filter(Boolean).join(' '),
      }))}
      optionRender={(option) => {
        const owner = owners.find((candidate) => candidate.code === option.value);
        return (
          <span className="billing-owner-option">
            <span>{owner?.name ?? String(option.label ?? '')}</span>
            {owner && !owner.active ? <Tag>{t.common.inactiveTag}</Tag> : null}
          </span>
        );
      }}
      popupRender={(menu) => (
        <div>
          {menu}
          <div className="billing-owner-popup-footer">
            <Checkbox
              checked={showInactive}
              onChange={(event) => setShowInactive(event.target.checked)}
            >
              {t.common.showInactive}
            </Checkbox>
          </div>
        </div>
      )}
      notFoundContent={query.error ? '货主加载失败，请稍后重试' : '没有匹配的货主'}
    />
  );
}

export interface WarehousePickerProps {
  id?: string;
  value?: string;
  onChange?: (value: string | undefined) => void;
  warehouses: readonly MasterItem[];
  disabled?: boolean;
  placeholder?: string;
  allowClear?: boolean;
  onlyActive?: boolean;
  style?: CSSProperties;
  'aria-label'?: string;
}

export function WarehousePicker({
  id,
  value,
  onChange,
  warehouses,
  disabled,
  placeholder,
  allowClear = true,
  onlyActive = true,
  style,
  ...rest
}: WarehousePickerProps) {
  const candidates = warehouses.filter((warehouse) => (!onlyActive || warehouse.active || warehouse.code === value));
  return (
    <Select<string>
      id={id}
      allowClear={allowClear}
      showSearch
      disabled={disabled}
      value={value}
      onChange={(next) => onChange?.((next as string | undefined) || undefined)}
      placeholder={placeholder ?? t.common.warehousePlaceholder}
      aria-label={rest['aria-label'] ?? t.common.warehouse}
      style={style}
      filterOption={(input, option) =>
        String((option as { searchText?: string } | undefined)?.searchText ?? '')
          .toLowerCase()
          .includes(input.trim().toLowerCase())
      }
      options={candidates.map((warehouse) => ({
        value: warehouse.code,
        label: warehouse.name,
        searchText: warehouse.name,
      }))}
    />
  );
}

export function Money({ value, strong = false }: { value: string | null | undefined; strong?: boolean }) {
  return (
    <span className={strong ? 'billing-money billing-money-strong' : 'billing-money'}>{formatAmount(value)}</span>
  );
}

export function SectionCard({
  title,
  extra,
  children,
  className,
  testId,
}: {
  title?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <section className={className ? `billing-card ${className}` : 'billing-card'} data-testid={testId}>
      {(title || extra) && (
        <header className="billing-card-head">
          <div className="billing-card-title">{title}</div>
          {extra ? <div className="billing-card-extra">{extra}</div> : null}
        </header>
      )}
      <div className="billing-card-body">{children}</div>
    </section>
  );
}

export function GuardedButton({
  reason,
  children,
  disabled,
  ...rest
}: ButtonProps & { reason?: string | null }) {
  const button = (
    <Button {...rest} disabled={disabled || Boolean(reason)}>
      {children}
    </Button>
  );
  if (!reason) return button;
  return (
    <Tooltip title={reason}>
      <span className="billing-disabled-wrap">{button}</span>
    </Tooltip>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return (
    <Typography.Text type="secondary" className="billing-hint">
      {children}
    </Typography.Text>
  );
}

export function FieldLabel({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <span className="billing-field-label">
      {children}
      {required ? <span className="billing-required"> *</span> : null}
    </span>
  );
}
