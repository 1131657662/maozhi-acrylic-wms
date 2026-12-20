import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Select, Tag } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined } from '@ant-design/icons';
import { ApiError } from '../../api/errors';
import { saveOwnerSettings } from './api';
import { useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import {
  algorithmLabel,
  containerPricingText,
  precisionLabel,
  roundingScopeLabel,
} from './model';
import type {
  BillingAlgorithm,
  BillingPrecision,
  BillingRoundingScope,
  ContainerPricingMode,
} from './schema';
import { billingErrorText } from './shared';
import { warehouseDisplayName, type SettingsSectionProps } from './settings-shared';

interface PriorityDraft {
  warehouseCode: string;
  priorityNo: number;
}

interface OverviewDraft {
  defaultAlgorithm: BillingAlgorithm;
  precision: BillingPrecision;
  roundingScope: BillingRoundingScope;
  containerPricingMode: ContainerPricingMode;
  priorities: PriorityDraft[];
}

function renumber(list: PriorityDraft[]): PriorityDraft[] {
  return list.map((item, index) => ({ ...item, priorityNo: index + 1 }));
}

export function SettingsOverview({
  ownerCode,
  settings,
  readOnlyReason,
  warehouses,
  saveRef,
  onDirtyChange,
  onReload,
}: SettingsSectionProps) {
  const copy = t.settings.overviewSection;
  const { message } = App.useApp();
  const invalidate = useInvalidateBilling();
  const [draft, setDraft] = useState<OverviewDraft>(() => ({
    defaultAlgorithm: settings.settings.defaultAlgorithm,
    precision: settings.settings.precision,
    roundingScope: settings.settings.roundingScope,
    containerPricingMode: settings.settings.containerPricingMode,
    priorities: [...settings.warehousePriorities]
      .sort((left, right) => left.priorityNo - right.priorityNo)
      .map((item) => ({ warehouseCode: item.warehouseCode, priorityNo: item.priorityNo })),
  }));
  const [addCode, setAddCode] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  const saved = useMemo<OverviewDraft>(
    () => ({
      defaultAlgorithm: settings.settings.defaultAlgorithm,
      precision: settings.settings.precision,
      roundingScope: settings.settings.roundingScope,
      containerPricingMode: settings.settings.containerPricingMode,
      priorities: [...settings.warehousePriorities]
        .sort((left, right) => left.priorityNo - right.priorityNo)
        .map((item) => ({ warehouseCode: item.warehouseCode, priorityNo: item.priorityNo })),
    }),
    [settings.settings, settings.warehousePriorities],
  );
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  async function handleSave() {
    if (readOnlyReason) return;
    setError(null);
    setConflict(false);
    try {
      await saveOwnerSettings(ownerCode, {
        revision: settings.settings.revision,
        defaultAlgorithm: draft.defaultAlgorithm,
        precision: draft.precision,
        roundingScope: draft.roundingScope,
        containerPricingMode: draft.containerPricingMode,
        warehousePriorities: draft.priorities.map((item) => ({
          warehouseCode: item.warehouseCode,
          priorityNo: item.priorityNo,
        })),
      });
      await invalidate();
      message.success(copy.saved);
    } catch (caught) {
      setConflict(caught instanceof ApiError && caught.code === 'BILLING_REVISION_CONFLICT');
      setError(billingErrorText(caught));
    }
  }

  saveRef.current = { save: handleSave };

  const disabled = Boolean(readOnlyReason);
  const available = warehouses.filter(
    (warehouse) => warehouse.active && !draft.priorities.some((item) => item.warehouseCode === warehouse.code),
  );

  function move(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= draft.priorities.length) return;
    const next = [...draft.priorities];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item!);
    setDraft((current) => ({ ...current, priorities: renumber(next) }));
  }

  return (
    <div className="billing-stack" data-testid="settings-overview">
      {error ? (
        <Alert
          type="error"
          showIcon
          title={conflict ? t.settings.conflict : error}
          description={conflict ? error : undefined}
          action={
            <Button
              size="small"
              onClick={() => {
                setError(null);
                setConflict(false);
                void onReload();
              }}
            >
              {t.common.reload}
            </Button>
          }
        />
      ) : null}
      <div className="billing-form-grid">
        <label className="billing-field">
          <span className="billing-field-label">{copy.defaultAlgorithm}</span>
          <Select<BillingAlgorithm>
            value={draft.defaultAlgorithm}
            disabled={disabled}
            onChange={(value) => setDraft((current) => ({ ...current, defaultAlgorithm: value }))}
            options={[
              { value: 'tonnage', label: algorithmLabel('tonnage') },
              { value: 'model', label: algorithmLabel('model') },
            ]}
          />
          <span className="billing-hint">{copy.algorithmHint}</span>
        </label>
        <label className="billing-field">
          <span className="billing-field-label">{copy.precision}</span>
          <Select<BillingPrecision>
            value={draft.precision}
            disabled={disabled}
            onChange={(value) => setDraft((current) => ({ ...current, precision: value }))}
            options={([0, 1, 2] as const).map((value) => ({ value, label: precisionLabel(value) }))}
          />
        </label>
        <label className="billing-field">
          <span className="billing-field-label">{copy.roundingScope}</span>
          <Select<BillingRoundingScope>
            value={draft.roundingScope}
            disabled={disabled}
            onChange={(value) => setDraft((current) => ({ ...current, roundingScope: value }))}
            options={[
              { value: 'split', label: roundingScopeLabel('split') },
              { value: 'merge', label: roundingScopeLabel('merge') },
            ]}
          />
        </label>
        <label className="billing-field">
          <span className="billing-field-label">{copy.containerPricingMode}</span>
          <Select<ContainerPricingMode>
            value={draft.containerPricingMode}
            disabled={disabled}
            onChange={(value) => setDraft((current) => ({ ...current, containerPricingMode: value }))}
            options={[
              { value: 'uniform', label: containerPricingText('uniform') },
              { value: 'follow_warehouse', label: containerPricingText('follow_warehouse') },
            ]}
          />
        </label>
      </div>

      <section className="billing-drawer-section">
        <div className="billing-drawer-section-title">{copy.priorities}</div>
        <span className="billing-hint">{copy.prioritiesHint}</span>
        {draft.priorities.length === 0 ? (
          <span className="billing-muted">{copy.priorityEmpty}</span>
        ) : (
          <ol className="billing-priority-list" data-testid="priority-list">
            {draft.priorities.map((item, index) => (
              <li key={item.warehouseCode} className="billing-priority-item">
                <span className="billing-priority-name">
                  <Tag>{item.priorityNo}</Tag>
                  <span>{warehouseDisplayName(item.warehouseCode, warehouses, settings)}</span>
                </span>
                <span className="billing-inline-actions">
                  <Button
                    size="small"
                    type="text"
                    icon={<ArrowUpOutlined aria-hidden />}
                    aria-label={copy.moveUp}
                    disabled={disabled || index === 0}
                    onClick={() => move(index, -1)}
                  />
                  <Button
                    size="small"
                    type="text"
                    icon={<ArrowDownOutlined aria-hidden />}
                    aria-label={copy.moveDown}
                    disabled={disabled || index === draft.priorities.length - 1}
                    onClick={() => move(index, 1)}
                  />
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined aria-hidden />}
                    aria-label={copy.remove}
                    disabled={disabled}
                    onClick={() =>
                      setDraft((current) => ({
                        ...current,
                        priorities: renumber(current.priorities.filter((entry) => entry.warehouseCode !== item.warehouseCode)),
                      }))
                    }
                  />
                </span>
              </li>
            ))}
          </ol>
        )}
        <div className="billing-inline-actions">
          <Select<string>
            style={{ minWidth: 220 }}
            value={addCode}
            onChange={setAddCode}
            disabled={disabled || available.length === 0}
            placeholder={copy.addWarehousePlaceholder}
            options={available.map((warehouse) => ({ value: warehouse.code, label: warehouse.name }))}
          />
          <Button
            disabled={disabled || !addCode || !available.some((warehouse) => warehouse.code === addCode)}
            onClick={() => {
              if (!addCode) return;
              setDraft((current) => ({
                ...current,
                priorities: renumber([...current.priorities, { warehouseCode: addCode, priorityNo: current.priorities.length + 1 }]),
              }));
              setAddCode(undefined);
            }}
          >
            {copy.addWarehouse}
          </Button>
          {available.length === 0 ? <span className="billing-hint">{copy.noMoreWarehouses}</span> : null}
        </div>
      </section>
    </div>
  );
}
