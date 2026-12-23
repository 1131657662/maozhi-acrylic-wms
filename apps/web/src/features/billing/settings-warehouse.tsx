import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, Checkbox, DatePicker, Drawer, Form, InputNumber, Popconfirm, Radio, Select, Table, Tag } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import { PlusOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { ApiError } from '../../api/errors';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useBillingDirtyClose } from './use-billing-dirty-close';
import {
  createPackageAgreement,
  saveWarehouseMonthRule,
  updatePackageAgreement,
  type PackageAgreementInput,
} from './api';
import { useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import {
  formatAmount,
  formatDecimal,
  rentDispositionLabels,
  rentMethodLabels,
  warehouseModeLabels,
} from './model';
import type { PackageAgreement } from './schema';
import { billingErrorText } from './shared';
import { warehouseDisplayName, type SettingsSectionProps, type WarehouseOption } from './settings-shared';

interface RuleDraft {
  mode: 'ton_day' | 'package';
  packageAgreementId?: string;
}

function agreementAmountLabel(agreement: PackageAgreement): string {
  if (agreement.rentMethod === 'fixed_monthly') return `月租 ${formatAmount(agreement.monthlyRent)}`;
  return `面积 ${agreement.area ?? '—'} × 单价 ${formatDecimal(agreement.unitPrice)}`;
}

function agreementOptionLabel(agreement: PackageAgreement): string {
  return `${agreement.startMonth} 至 ${agreement.endMonth} · ${rentMethodLabels[agreement.rentMethod]} · ${agreementAmountLabel(
    agreement,
  )}${agreement.enabled ? '' : '（已停用）'}`;
}

interface AgreementFormValues {
  warehouseCode: string;
  startMonth: Dayjs;
  endMonth: Dayjs;
  rentMethod: 'fixed_monthly' | 'area_unit_price';
  monthlyRent?: string | null;
  area?: string | null;
  unitPrice?: string | null;
  rentDisposition: 'on_statement' | 'separate';
  checkDate?: Dayjs | null;
  enabled: boolean;
}

function AgreementDrawer({
  open,
  ownerCode,
  warehouses,
  onClose,
}: {
  open: boolean;
  ownerCode: string;
  warehouses: readonly WarehouseOption[];
  onClose: () => void;
}) {
  const copy = t.settings.agreementSection;
  const { message } = App.useApp();
  const [form] = Form.useForm<AgreementFormValues>();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const [error, setError] = useState<string | null>(null);
  const rentMethod = Form.useWatch('rentMethod', form);
  const handleClose = useBillingDirtyClose(form, onClose);

  useEffect(() => {
    if (!open) return;
    setError(null);
    intent.clear();
    form.resetFields();
    form.setFieldsValue({ rentMethod: 'fixed_monthly', rentDisposition: 'on_statement', enabled: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form]);

  const create = useMutation({
    mutationFn: (input: PackageAgreementInput) => createPackageAgreement(input, intent.value()),
    onSuccess: async () => {
      intent.clear();
      await invalidate();
      message.success(copy.created);
      onClose();
    },
    onError: (caught) => setError(billingErrorText(caught)),
  });

  async function submit() {
    setError(null);
    let values: AgreementFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    create.mutate({
      ownerCode,
      warehouseCode: values.warehouseCode,
      startMonth: values.startMonth.format('YYYY-MM'),
      endMonth: values.endMonth.format('YYYY-MM'),
      rentMethod: values.rentMethod,
      monthlyRent: values.rentMethod === 'fixed_monthly' ? String(values.monthlyRent ?? '') : null,
      area: values.rentMethod === 'area_unit_price' ? String(values.area ?? '') : null,
      unitPrice: values.rentMethod === 'area_unit_price' ? String(values.unitPrice ?? '') : null,
      rentDisposition: values.rentDisposition,
      checkDate: values.checkDate?.format('YYYY-MM-DD') ?? null,
      enabled: values.enabled,
    });
  }

  return (
    <Drawer
      open={open}
      width={600}
      title={copy.add}
      onClose={handleClose}
      destroyOnHidden
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={handleClose}>{t.common.cancel}</Button>
          <Button type="primary" loading={create.isPending} onClick={() => void submit()}>
            {copy.submit}
          </Button>
        </div>
      }
    >
      <div className="billing-drawer-body">
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <Alert type="info" showIcon title={copy.overlapHint} />
        <Form form={form} layout="vertical" requiredMark>
          <div className="billing-form-grid">
            <Form.Item name="warehouseCode" label={copy.warehouse} rules={[{ required: true, message: copy.warehouseRequired }]}>
              <Select options={warehouses.filter((item) => item.active).map((item) => ({ value: item.code, label: item.name }))} />
            </Form.Item>
            <Form.Item name="rentMethod" label={copy.rentMethod}>
              <Radio.Group
                optionType="button"
                options={Object.entries(rentMethodLabels).map(([value, label]) => ({ value, label }))}
              />
            </Form.Item>
            <Form.Item name="startMonth" label={copy.startMonth} rules={[{ required: true, message: copy.periodRequired }]}>
              <DatePicker picker="month" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="endMonth"
              label={copy.endMonth}
              dependencies={['startMonth']}
              rules={[
                { required: true, message: copy.periodRequired },
                ({ getFieldValue }) => ({
                  validator: async (_, value: Dayjs | undefined) => {
                    const start = getFieldValue('startMonth') as Dayjs | undefined;
                    if (value && start && value.format('YYYY-MM') < start.format('YYYY-MM')) {
                      throw new Error(copy.periodOrder);
                    }
                  },
                }),
              ]}
            >
              <DatePicker picker="month" style={{ width: '100%' }} />
            </Form.Item>
            {rentMethod === 'area_unit_price' ? (
              <>
                <Form.Item
                  name="area"
                  label={copy.area}
                  rules={[{ required: true, message: copy.areaRequired }]}
                >
                  <InputNumber stringMode min="0" precision={4} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item
                  name="unitPrice"
                  label={copy.unitPrice}
                  rules={[{ required: true, message: copy.areaRequired }]}
                >
                  <InputNumber stringMode min="0" precision={4} style={{ width: '100%' }} />
                </Form.Item>
              </>
            ) : (
              <Form.Item
                name="monthlyRent"
                label={copy.monthlyRent}
                rules={[{ required: true, message: copy.rentRequired }]}
              >
                <InputNumber stringMode min="0" precision={2} style={{ width: '100%' }} />
              </Form.Item>
            )}
            <Form.Item name="rentDisposition" label={copy.rentDisposition}>
              <Select
                options={Object.entries(rentDispositionLabels).map(([value, label]) => ({ value, label }))}
              />
            </Form.Item>
            <Form.Item name="checkDate" label={copy.checkDate}>
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="enabled" valuePropName="checked" label={copy.enabledField}>
              <Checkbox>{copy.enabledField}</Checkbox>
            </Form.Item>
          </div>
        </Form>
      </div>
    </Drawer>
  );
}

export function SettingsWarehouse({
  ownerCode,
  settings,
  readOnlyReason,
  warehouses,
  saveRef,
  onDirtyChange,
  onReload,
}: SettingsSectionProps) {
  const copy = t.settings.warehouseSection;
  const agreementCopy = t.settings.agreementSection;
  const { message } = App.useApp();
  const invalidate = useInvalidateBilling();
  const firstWarehouse = settings.warehousePriorities[0]?.warehouseCode ?? warehouses.find((item) => item.active)?.code ?? '';
  const [warehouseCode, setWarehouseCode] = useState(firstWarehouse);
  const [month, setMonth] = useState(dayjs().format('YYYY-MM'));
  const [drafts, setDrafts] = useState<Record<string, RuleDraft>>({});
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [agreementOpen, setAgreementOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const toggleTrigger = useRef<HTMLElement | null>(null);
  const returnToggleFocus = () => {
    requestAnimationFrame(() => {
      const node = toggleTrigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };

  const ruleFor = (warehouse: string, targetMonth: string) =>
    settings.warehouseMonthRules.find(
      (rule) => rule.warehouseCode === warehouse && rule.month === targetMonth,
    );
  const savedDraft = (warehouse: string, targetMonth: string): RuleDraft => {
    const rule = ruleFor(warehouse, targetMonth);
    return rule
      ? { mode: rule.mode, packageAgreementId: rule.packageAgreementId ?? undefined }
      : { mode: 'ton_day', packageAgreementId: undefined };
  };
  const key = `${warehouseCode}:${month}`;
  const draft = drafts[key] ?? savedDraft(warehouseCode, month);
  const dirty = useMemo(
    () =>
      Object.entries(drafts).some(
        ([draftKey, value]) => JSON.stringify(value) !== JSON.stringify(savedDraft(...(draftKey.split(':') as [string, string]))),
      ),
    // drafts 与 settings 变化时重新比较
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [drafts, settings.warehouseMonthRules],
  );
  useEffect(() => {
    onDirtyChange(dirty);
    return () => onDirtyChange(false);
  }, [dirty, onDirtyChange]);

  const warehouseAgreements = settings.packageAgreements.filter((agreement) => agreement.warehouseCode === warehouseCode);
  const warehouseRules = settings.warehouseMonthRules
    .filter((rule) => rule.warehouseCode === warehouseCode)
    .slice()
    .sort((left, right) => right.month.localeCompare(left.month));

  function updateDraft(patch: Partial<RuleDraft>) {
    setLocalError(null);
    setDrafts((current) => ({ ...current, [key]: { ...draft, ...patch } }));
  }

  async function handleSave() {
    if (readOnlyReason) return;
    setError(null);
    setConflict(false);
    setLocalError(null);
    if (!warehouseCode) {
      setLocalError(copy.warehouseRequired);
      return;
    }
    if (!month) {
      setLocalError(copy.monthRequired);
      return;
    }
    if (!(key in drafts) || !dirty) return;
    if (draft.mode === 'package' && !draft.packageAgreementId) {
      setLocalError(copy.agreementRequired);
      return;
    }
    const rule = ruleFor(warehouseCode, month);
    try {
      await saveWarehouseMonthRule(ownerCode, warehouseCode, month, {
        revision: rule?.revision ?? 0,
        mode: draft.mode,
        ...(draft.mode === 'package' && draft.packageAgreementId ? { packageAgreementId: draft.packageAgreementId } : {}),
      });
      setDrafts((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      await invalidate();
      message.success(copy.saved);
    } catch (caught) {
      setConflict(caught instanceof ApiError && caught.code === 'BILLING_REVISION_CONFLICT');
      setError(billingErrorText(caught));
    }
  }
  saveRef.current = { save: handleSave };

  async function toggleAgreement(agreement: PackageAgreement) {
    setTogglingId(agreement.id);
    try {
      await updatePackageAgreement(agreement.id, { revision: agreement.revision, enabled: !agreement.enabled });
      await invalidate();
      message.success(agreement.enabled ? agreementCopy.disabledDone : agreementCopy.enabledDone);
    } catch (caught) {
      message.error(billingErrorText(caught));
    } finally {
      setTogglingId(null);
    }
  }

  const disabled = Boolean(readOnlyReason);
  const warehouseOptions = warehouses
    .filter(
      (warehouse) =>
        warehouse.active ||
        settings.warehouseMonthRules.some((rule) => rule.warehouseCode === warehouse.code) ||
        warehouse.code === warehouseCode,
    )
    .map((warehouse) => ({ value: warehouse.code, label: warehouse.name }));

  return (
    <div className="billing-stack" data-testid="settings-warehouse">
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
                setDrafts({});
                void onReload();
              }}
            >
              {t.common.reload}
            </Button>
          }
        />
      ) : null}
      {localError ? <Alert type="error" showIcon title={localError} /> : null}

      <div className="billing-form-grid billing-form-grid--three">
        <label className="billing-field">
          <span className="billing-field-label">{copy.warehouse}</span>
          <Select value={warehouseCode || undefined} onChange={setWarehouseCode} options={warehouseOptions} />
        </label>
        <label className="billing-field">
          <span className="billing-field-label">{copy.month}</span>
          <DatePicker
            picker="month"
            value={month ? dayjs(`${month}-01`) : null}
            onChange={(value) => setMonth(value ? value.format('YYYY-MM') : '')}
            allowClear={false}
            style={{ width: '100%' }}
          />
        </label>
        <div className="billing-field">
          <span className="billing-field-label">{copy.mode}</span>
          <Radio.Group
            optionType="button"
            value={draft.mode}
            disabled={disabled}
            onChange={(event) => updateDraft({ mode: event.target.value as RuleDraft['mode'] })}
            options={[
              { value: 'ton_day', label: warehouseModeLabels.ton_day },
              { value: 'package', label: warehouseModeLabels.package },
            ]}
          />
        </div>
      </div>
      {draft.mode === 'package' ? (
        <label className="billing-field">
          <span className="billing-field-label">{copy.agreement}</span>
          <Select<string>
            value={draft.packageAgreementId}
            onChange={(value) => updateDraft({ packageAgreementId: value })}
            disabled={disabled}
            placeholder={copy.agreementPlaceholder}
            options={warehouseAgreements.map((agreement) => ({
              value: agreement.id,
              label: agreementOptionLabel(agreement),
              disabled: !agreement.enabled,
            }))}
          />
          {warehouseAgreements.length === 0 ? <span className="billing-hint">{copy.noAgreements}</span> : null}
          <span className="billing-hint">{copy.packageHint}</span>
        </label>
      ) : (
        <span className="billing-hint">{copy.tonDayHint}</span>
      )}
      <span className="billing-hint">{copy.saveHint}</span>

      <section className="billing-drawer-section">
        <div className="billing-drawer-section-title">{copy.existing}</div>
        <Table
          size="small"
          rowKey="id"
          pagination={false}
          scroll={{ x: 560 }}
          dataSource={warehouseRules}
          locale={{ emptyText: copy.existingEmpty }}
          columns={[
            { title: copy.columns.month, dataIndex: 'month', width: 90 },
            { title: copy.columns.mode, dataIndex: 'mode', width: 110, render: (value: string) => <Tag>{warehouseModeLabels[value] ?? '—'}</Tag> },
            {
              title: copy.columns.agreement,
              key: 'agreement',
              render: (_, rule) => {
                const agreement = settings.packageAgreements.find((item) => item.id === rule.packageAgreementId);
                return agreement ? `${agreement.startMonth} 至 ${agreement.endMonth}` : rule.packageAgreementId ? '协议' : '—';
              },
            },
            {
              title: copy.columns.updated,
              key: 'updated',
              width: 170,
              render: (_, rule) => (
                <div className="billing-agent-note">
                  <span>{rule.updatedBy || '—'}</span>
                  <span className="billing-muted">{rule.updatedAt || '—'}</span>
                </div>
              ),
            },
            {
              title: '',
              key: 'action',
              width: 64,
              render: (_, rule) => (
                <Button type="link" size="small" onClick={() => setMonth(rule.month)}>
                  {t.settings.baselineSection.view}
                </Button>
              ),
            },
          ]}
          data-testid="warehouse-rules-table"
        />
      </section>

      <section className="billing-drawer-section">
        <div className="billing-inline-actions" style={{ justifyContent: 'space-between' }}>
          <div className="billing-drawer-section-title">{agreementCopy.title}</div>
          {readOnlyReason ? (
            <HintTooltip title={readOnlyReason}>
              <span className="billing-disabled-wrap">
                <Button icon={<PlusOutlined aria-hidden />} disabled>
                  {agreementCopy.add}
                </Button>
              </span>
            </HintTooltip>
          ) : (
            <Button icon={<PlusOutlined aria-hidden />} onClick={() => setAgreementOpen(true)}>
              {agreementCopy.add}
            </Button>
          )}
        </div>
        <Table<PackageAgreement>
          size="small"
          rowKey="id"
          pagination={false}
          scroll={{ x: 760 }}
          dataSource={settings.packageAgreements}
          locale={{ emptyText: agreementCopy.empty }}
          columns={[
            {
              title: agreementCopy.columns.warehouse,
              dataIndex: 'warehouseCode',
              width: 110,
              render: (value: string) => warehouseDisplayName(value, warehouses, settings),
            },
            {
              title: agreementCopy.columns.period,
              key: 'period',
              width: 140,
              render: (_, row) => `${row.startMonth} 至 ${row.endMonth}`,
            },
            {
              title: agreementCopy.columns.method,
              dataIndex: 'rentMethod',
              width: 108,
              render: (value: string) => rentMethodLabels[value] ?? '—',
            },
            { title: agreementCopy.columns.amount, key: 'amount', width: 180, render: (_, row) => agreementAmountLabel(row) },
            {
              title: agreementCopy.columns.disposition,
              dataIndex: 'rentDisposition',
              width: 96,
              render: (value: string) => rentDispositionLabels[value] ?? '—',
            },
            {
              title: agreementCopy.columns.enabled,
              dataIndex: 'enabled',
              width: 84,
              render: (value: boolean) => <Tag color={value ? 'success' : 'default'}>{value ? agreementCopy.enabled : agreementCopy.disabled}</Tag>,
            },
            {
              title: agreementCopy.columns.action,
              key: 'action',
              width: 84,
              render: (_, row) =>
                readOnlyReason ? (
                  <HintTooltip title={readOnlyReason}>
                    <span className="billing-disabled-wrap">
                      <Button type="link" size="small" disabled>
                        {row.enabled ? agreementCopy.disable : agreementCopy.enable}
                      </Button>
                    </span>
                  </HintTooltip>
                ) : (
                  <Popconfirm
                    title={row.enabled ? agreementCopy.disable : agreementCopy.enable}
                    description={agreementCopy.overlapHint}
                    okText={row.enabled ? agreementCopy.disable : agreementCopy.enable}
                    cancelText={t.common.cancel}
                    onConfirm={() => {
                      returnToggleFocus();
                      return toggleAgreement(row);
                    }}
                    onOpenChange={(next) => {
                      if (!next) returnToggleFocus();
                    }}
                  >
                    <Button
                      type="link"
                      size="small"
                      loading={togglingId === row.id}
                      onClick={(event) => {
                        toggleTrigger.current = event.currentTarget;
                      }}
                    >
                      {row.enabled ? agreementCopy.disable : agreementCopy.enable}
                    </Button>
                  </Popconfirm>
                ),
            },
          ]}
          data-testid="package-agreements-table"
        />
      </section>
      <AgreementDrawer open={agreementOpen} ownerCode={ownerCode} warehouses={warehouses} onClose={() => setAgreementOpen(false)} />
    </div>
  );
}
