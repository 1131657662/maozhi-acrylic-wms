import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, Checkbox, DatePicker, Drawer, Form, Input, InputNumber, Popconfirm, Radio, Select, Space, Table, Tag } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useBillingDirtyClose } from './use-billing-dirty-close';
import { createSurchargeItem, updateSurchargeItem, type SurchargePriceInput } from './api';
import { useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import { billingMethodLabels, formatAmount, formatDecimal } from './model';
import type { SurchargeItem, SurchargePrice } from './schema';
import { billingErrorText } from './shared';
import { warehouseDisplayName, type SettingsSectionProps, type WarehouseOption } from './settings-shared';

interface PriceRowValues {
  warehouseCode?: string;
  value?: string | null;
  effectiveFrom: Dayjs;
  effectiveTo?: Dayjs | null;
  enabled?: boolean;
}

interface SurchargeFormValues {
  name: string;
  method: 'fixed_amount' | 'quantity_times_unit_price';
  unit?: string;
  enabled: boolean;
  prices?: PriceRowValues[];
}

function priceLabel(price: SurchargePrice, method: string, warehouses: readonly { code: string; name: string; active?: boolean }[]): string {
  const scope = price.warehouseCode ? warehouseDisplayName(price.warehouseCode, warehouses) : t.settings.surchargeSection.common;
  const amount =
    method === 'fixed_amount' ? `直接金额 ${formatAmount(price.fixedAmount)}` : `单价 ${formatDecimal(price.unitPrice)}`;
  return `${scope} · ${amount} · ${price.effectiveFrom} 至 ${price.effectiveTo ?? t.settings.priceSection.longTerm}${price.enabled === false ? '（已停用）' : ''}`;
}

function SurchargeDrawer({
  open,
  ownerCode,
  item,
  warehouses,
  onClose,
}: {
  open: boolean;
  ownerCode: string;
  item: SurchargeItem | null;
  warehouses: readonly WarehouseOption[];
  onClose: () => void;
}) {
  const copy = t.settings.surchargeSection;
  const { message } = App.useApp();
  const [form] = Form.useForm<SurchargeFormValues>();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const [error, setError] = useState<string | null>(null);
  const handleClose = useBillingDirtyClose(form, onClose);
  const method = Form.useWatch('method', form);

  useEffect(() => {
    if (!open) return;
    setError(null);
    intent.clear();
    form.resetFields();
    if (item) {
      form.setFieldsValue({
        name: item.name,
        method: item.method,
        unit: item.unit ?? '',
        enabled: item.enabled,
        prices: item.prices.map((price) => ({
          warehouseCode: price.warehouseCode ?? undefined,
          value: item.method === 'fixed_amount' ? price.fixedAmount ?? '' : price.unitPrice ?? '',
          effectiveFrom: dayjs(price.effectiveFrom),
          effectiveTo: price.effectiveTo ? dayjs(price.effectiveTo) : null,
          enabled: price.enabled !== false,
        })),
      });
    } else {
      form.setFieldsValue({ method: 'fixed_amount', enabled: true, unit: '', prices: [] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, item?.id, form]);

  const mutation = useMutation({
    mutationFn: async (values: SurchargeFormValues) => {
      const prices: SurchargePriceInput[] = (values.prices ?? []).map((row) => ({
        warehouseCode: row.warehouseCode || null,
        ...(values.method === 'fixed_amount'
          ? { fixedAmount: String(row.value ?? ''), unitPrice: null }
          : { unitPrice: String(row.value ?? ''), fixedAmount: null }),
        effectiveFrom: row.effectiveFrom.format('YYYY-MM-DD'),
        effectiveTo: row.effectiveTo?.format('YYYY-MM-DD') ?? null,
        enabled: row.enabled !== false,
      }));
      if (item) {
        const original = JSON.stringify(item.prices.map((price) => ({
          warehouseCode: price.warehouseCode ?? null,
          value: item.method === 'fixed_amount' ? price.fixedAmount ?? '' : price.unitPrice ?? '',
          effectiveFrom: price.effectiveFrom,
          effectiveTo: price.effectiveTo ?? null,
          enabled: price.enabled !== false,
        })));
        const next = JSON.stringify(
          (values.prices ?? []).map((row) => ({
            warehouseCode: row.warehouseCode || null,
            value: String(row.value ?? ''),
            effectiveFrom: row.effectiveFrom.format('YYYY-MM-DD'),
            effectiveTo: row.effectiveTo?.format('YYYY-MM-DD') ?? null,
            enabled: row.enabled !== false,
          })),
        );
        return updateSurchargeItem(
          item.id,
          {
            revision: item.revision,
            name: values.name.trim(),
            unit: values.unit?.trim() || null,
            ...(original !== next ? { prices } : {}),
          },
          intent.value(),
        );
      }
      return createSurchargeItem(
        {
          ownerCode,
          name: values.name.trim(),
          method: values.method,
          unit: values.unit?.trim() || null,
          enabled: values.enabled,
          prices,
        },
        intent.value(),
      );
    },
    onSuccess: async () => {
      intent.clear();
      await invalidate();
      message.success(item ? copy.updated : copy.created);
      onClose();
    },
    onError: (caught) => setError(billingErrorText(caught)),
  });

  async function submit() {
    setError(null);
    try {
      const values = await form.validateFields();
      mutation.mutate(values);
    } catch {
      return;
    }
  }

  const qty = method === 'quantity_times_unit_price';
  return (
    <Drawer
      open={open}
      width={680}
      title={item ? copy.drawerTitleEdit : copy.drawerTitleCreate}
      onClose={handleClose}
      destroyOnHidden
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={handleClose}>{t.common.cancel}</Button>
          <Button type="primary" loading={mutation.isPending} onClick={() => void submit()}>
            {mutation.isPending ? copy.submitting : copy.submit}
          </Button>
        </div>
      }
    >
      <div className="billing-drawer-body">
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <Form form={form} layout="vertical" requiredMark>
          <div className="billing-form-grid">
            <Form.Item name="name" label={copy.name} rules={[{ required: true, whitespace: true, message: copy.nameRequired }]}>
              <Input maxLength={120} />
            </Form.Item>
            <Form.Item name="method" label={copy.method}>
              <Radio.Group
                disabled={Boolean(item)}
                optionType="button"
                options={Object.entries(billingMethodLabels).map(([value, label]) => ({ value, label }))}
              />
            </Form.Item>
            <Form.Item name="unit" label={copy.unit}>
              <Input maxLength={16} disabled={!qty} />
            </Form.Item>
            {!item ? (
              <Form.Item name="enabled" valuePropName="checked" label={copy.enabledField}>
                <Checkbox>{copy.enabledField}</Checkbox>
              </Form.Item>
            ) : null}
          </div>
          <div className="billing-drawer-section-title">{copy.prices}</div>
          <span className="billing-hint">{copy.pricesHint}</span>
          <Form.List name="prices">
            {(fields, { add, remove }) => (
              <div className="billing-line-list">
                {fields.length === 0 ? <span className="billing-muted">{copy.pricesEmpty}</span> : null}
                {fields.map((field) => (
                  <div key={field.key} className="billing-price-row">
                    <Form.Item name={[field.name, 'warehouseCode']} label={copy.warehouse} style={{ marginBottom: 0 }}>
                      <Select
                        allowClear
                        placeholder={copy.common}
                        options={warehouses.filter((row) => row.active).map((row) => ({ value: row.code, label: row.name }))}
                      />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, 'value']}
                      label={qty ? copy.value + '（单价）' : copy.value + '（金额）'}
                      style={{ marginBottom: 0 }}
                      rules={[{ required: true, message: copy.priceRequired }]}
                    >
                      <InputNumber stringMode min="0" precision={qty ? 4 : 2} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item
                      name={[field.name, 'effectiveFrom']}
                      label={copy.effectiveFrom}
                      style={{ marginBottom: 0 }}
                      rules={[{ required: true, message: copy.priceRequired }]}
                    >
                      <DatePicker style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name={[field.name, 'effectiveTo']} label={copy.effectiveTo} style={{ marginBottom: 0 }}>
                      <DatePicker style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name={[field.name, 'enabled']} valuePropName="checked" label={copy.enabled} style={{ marginBottom: 0 }}>
                      <Checkbox />
                    </Form.Item>
                    <Button
                      type="text"
                      danger
                      icon={<MinusCircleOutlined aria-hidden />}
                      aria-label={copy.remove}
                      onClick={() => remove(field.name)}
                    />
                  </div>
                ))}
                <Space>
                  <Button
                    icon={<PlusOutlined aria-hidden />}
                    onClick={() => add({ warehouseCode: undefined, effectiveFrom: dayjs(), effectiveTo: null, enabled: true })}
                  >
                    {copy.addPrice}
                  </Button>
                </Space>
              </div>
            )}
          </Form.List>
        </Form>
      </div>
    </Drawer>
  );
}

export function SettingsSurcharges({
  ownerCode,
  settings,
  readOnlyReason,
  warehouses,
}: SettingsSectionProps) {
  const copy = t.settings.surchargeSection;
  const { message } = App.useApp();
  const invalidate = useInvalidateBilling();
  const [drawer, setDrawer] = useState<{ open: boolean; item: SurchargeItem | null }>({ open: false, item: null });
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const toggleTrigger = useRef<HTMLElement | null>(null);
  const returnToggleFocus = () => {
    requestAnimationFrame(() => {
      const node = toggleTrigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };

  async function toggle(item: SurchargeItem) {
    setTogglingId(item.id);
    try {
      await updateSurchargeItem(item.id, { revision: item.revision, enabled: !item.enabled });
      await invalidate();
      message.success(item.enabled ? copy.disabledDone : copy.enabledDone);
    } catch (caught) {
      message.error(billingErrorText(caught));
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="billing-stack" data-testid="settings-surcharges">
      <div className="billing-inline-actions" style={{ justifyContent: 'space-between' }}>
        <span className="billing-hint">{t.settings.sectionHints.surcharge}</span>
        {readOnlyReason ? (
          <HintTooltip title={readOnlyReason}>
            <span className="billing-disabled-wrap">
              <Button icon={<PlusOutlined aria-hidden />} disabled>
                {copy.add}
              </Button>
            </span>
          </HintTooltip>
        ) : (
          <Button icon={<PlusOutlined aria-hidden />} onClick={() => setDrawer({ open: true, item: null })}>
            {copy.add}
          </Button>
        )}
      </div>
      <Table<SurchargeItem>
        size="small"
        rowKey="id"
        pagination={false}
        scroll={{ x: 900 }}
        dataSource={settings.surchargeItems}
        locale={{ emptyText: copy.empty }}
        columns={[
          { title: copy.columns.name, dataIndex: 'name', width: 150 },
          {
            title: copy.columns.method,
            dataIndex: 'method',
            width: 120,
            render: (value: string) => billingMethodLabels[value] ?? '—',
          },
          { title: copy.columns.unit, dataIndex: 'unit', width: 70, render: (value: string | null) => value || '—' },
          {
            title: copy.columns.prices,
            key: 'prices',
            render: (_, row) =>
              row.prices.length === 0 ? (
                <span className="billing-muted">{copy.noPrices}</span>
              ) : (
                <div className="billing-agent-note">
                  {row.prices.map((price, index) => (
                    <span key={price.id ?? index} className="billing-agent-note-main">
                      {priceLabel(price, row.method, warehouses)}
                    </span>
                  ))}
                </div>
              ),
          },
          {
            title: copy.columns.enabled,
            dataIndex: 'enabled',
            width: 84,
            render: (value: boolean) => <Tag color={value ? 'success' : 'default'}>{value ? copy.enabled : copy.disabled}</Tag>,
          },
          {
            title: copy.columns.action,
            key: 'action',
            width: 128,
            render: (_, row) =>
              readOnlyReason ? (
                <HintTooltip title={readOnlyReason}>
                  <span className="billing-disabled-wrap">
                    <Button type="link" size="small" disabled>
                      {copy.edit}
                    </Button>
                  </span>
                </HintTooltip>
              ) : (
                <div className="billing-row-actions">
                  <Button type="link" size="small" onClick={() => setDrawer({ open: true, item: row })}>
                    {copy.edit}
                  </Button>
                  <Popconfirm
                    title={row.enabled ? copy.disable : copy.enable}
                    description={row.enabled ? copy.disabledDone : copy.enabledDone}
                    okText={row.enabled ? copy.disable : copy.enable}
                    cancelText={t.common.cancel}
                    onConfirm={() => {
                      returnToggleFocus();
                      return toggle(row);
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
                      {row.enabled ? copy.disable : copy.enable}
                    </Button>
                  </Popconfirm>
                </div>
              ),
          },
        ]}
        data-testid="surcharge-items-table"
      />
      <SurchargeDrawer
        open={drawer.open}
        ownerCode={ownerCode}
        item={drawer.item}
        warehouses={warehouses}
        onClose={() => setDrawer({ open: false, item: null })}
      />
    </div>
  );
}
