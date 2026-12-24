import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Drawer, Form, Input, InputNumber, Popconfirm, Select, Table, Tag } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import { PlusOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useBillingDirtyClose } from './use-billing-dirty-close';
import { createPriceVersion, updatePriceVersion } from './api';
import { useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import { feeTypeLabel, formatDecimal } from './model';
import type { PriceVersion } from './schema';
import { billingErrorText } from './shared';
import { warehouseDisplayName, type SettingsSectionProps, type WarehouseOption } from './settings-shared';

const HANDLING_TYPES = ['inbound_handling', 'outbound_handling'] as const;
const CONTAINER_TYPES = ['container_large', 'container_small'] as const;
type PriceFeeType = PriceVersion['feeType'];

function isZeroPrice(value: string | null | undefined): boolean {
  return value !== null && value !== undefined && /^0+(?:\.0+)?$/.test(String(value).trim());
}

interface PriceFormValues {
  feeType: PriceFeeType;
  warehouseCode?: string;
  appliesCategory?: string;
  appliesModel?: string;
  unit: string;
  unitPrice?: string | null;
  effectiveFrom: Dayjs;
  effectiveTo?: Dayjs | null;
  zeroPriceReason?: string;
}

function PriceDrawer({
  open,
  ownerCode,
  feeTypes,
  warehouses,
  onClose,
}: {
  open: boolean;
  ownerCode: string;
  feeTypes: readonly PriceFeeType[];
  warehouses: readonly WarehouseOption[];
  onClose: () => void;
}) {
  const copy = t.settings.priceSection;
  const { message } = App.useApp();
  const [form] = Form.useForm<PriceFormValues>();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const [error, setError] = useState<string | null>(null);
  const handleClose = useBillingDirtyClose(form, onClose);
  const feeType = Form.useWatch('feeType', form);
  const unitPrice = Form.useWatch('unitPrice', form);
  const isContainer = feeType === 'container_large' || feeType === 'container_small';

  useEffect(() => {
    if (!open) return;
    setError(null);
    intent.clear();
    form.resetFields();
    const first = feeTypes[0]!;
    form.setFieldsValue({
      feeType: first,
      unit: first === 'container_large' || first === 'container_small' ? '柜' : '吨',
      effectiveFrom: dayjs(),
      effectiveTo: null,
      unitPrice: null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form]);

  const create = useMutation({
    mutationFn: (values: PriceFormValues) =>
      createPriceVersion(
        {
          ownerCode,
          warehouseCode: values.warehouseCode || null,
          feeType: values.feeType,
          appliesCategory: values.appliesCategory?.trim() || null,
          appliesModel: values.appliesModel?.trim() || null,
          unit: values.unit.trim(),
          unitPrice: String(values.unitPrice ?? ''),
          effectiveFrom: values.effectiveFrom.format('YYYY-MM-DD'),
          effectiveTo: values.effectiveTo?.format('YYYY-MM-DD') ?? null,
          zeroPriceReason: isZeroPrice(values.unitPrice) ? values.zeroPriceReason?.trim() || null : null,
        },
        intent.value(),
      ),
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
    let values: PriceFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    if (isZeroPrice(values.unitPrice) && !values.zeroPriceReason?.trim()) {
      form.setFields([{ name: 'zeroPriceReason', errors: [copy.zeroReasonRequired] }]);
      return;
    }
    create.mutate(values);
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
          <Button onClick={handleClose}>{copy.cancel}</Button>
          <Button type="primary" loading={create.isPending} onClick={() => void submit()}>
            {create.isPending ? copy.submitting : copy.submit}
          </Button>
        </div>
      }
    >
      <div className="billing-drawer-body">
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <Alert type="info" showIcon title={copy.drawerHint} />
        <Form form={form} layout="vertical" requiredMark>
          <div className="billing-form-grid">
            <Form.Item name="feeType" label={copy.feeType}>
              <Select options={feeTypes.map((value) => ({ value, label: feeTypeLabel(value) }))} />
            </Form.Item>
            <Form.Item name="warehouseCode" label={copy.scope}>
              <Select
                allowClear
                placeholder={copy.scopeCommon}
                options={warehouses.filter((item) => item.active).map((item) => ({ value: item.code, label: item.name }))}
              />
            </Form.Item>
            <Form.Item name="appliesCategory" label={copy.appliesCategory}>
              <Input maxLength={100} placeholder={copy.optional} />
            </Form.Item>
            <Form.Item name="appliesModel" label={copy.appliesModel}>
              <Input maxLength={100} placeholder={copy.optional} />
            </Form.Item>
            <Form.Item
              name="unit"
              label={copy.unit}
              rules={[{ required: true, whitespace: true, message: copy.unitPlaceholder }]}
            >
              <Input maxLength={16} placeholder={isContainer ? '柜' : '吨'} />
            </Form.Item>
            <Form.Item
              name="unitPrice"
              label={copy.unitPrice}
              rules={[
                { required: true, message: copy.unitPriceRequired },
                {
                  validator: async (_, value) => {
                    if (value === null || value === undefined || value === '') return;
                    if (!/^\d+(?:\.\d{1,4})?$/.test(String(value))) throw new Error(copy.priceInvalid);
                  },
                },
              ]}
            >
              <InputNumber stringMode min="0" precision={4} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="effectiveFrom"
              label={copy.effectiveFrom}
              rules={[{ required: true, message: copy.effectiveRequired }]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item
              name="effectiveTo"
              label={copy.effectiveTo}
              dependencies={['effectiveFrom']}
              rules={[
                ({ getFieldValue }) => ({
                  validator: async (_, value: Dayjs | null | undefined) => {
                    const from = getFieldValue('effectiveFrom') as Dayjs | undefined;
                    if (value && from && value.format('YYYY-MM-DD') < from.format('YYYY-MM-DD')) {
                      throw new Error(copy.effectiveOrder);
                    }
                  },
                }),
              ]}
            >
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            {isZeroPrice(unitPrice) ? (
              <Form.Item
                name="zeroPriceReason"
                label={copy.zeroReason}
                extra={copy.zeroReasonHint}
                rules={[{ required: true, whitespace: true, message: copy.zeroReasonRequired }]}
                style={{ gridColumn: '1 / -1' }}
              >
                <Input.TextArea rows={2} maxLength={300} />
              </Form.Item>
            ) : null}
          </div>
        </Form>
      </div>
    </Drawer>
  );
}

export function SettingsPrices({
  ownerCode,
  settings,
  readOnlyReason,
  warehouses,
  kind,
}: SettingsSectionProps & { kind: 'handling' | 'container' }) {
  const copy = t.settings.priceSection;
  const { message } = App.useApp();
  const invalidate = useInvalidateBilling();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const toggleTrigger = useRef<HTMLElement | null>(null);
  const returnToggleFocus = () => {
    requestAnimationFrame(() => {
      const node = toggleTrigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };
  const feeTypes = kind === 'handling' ? HANDLING_TYPES : CONTAINER_TYPES;
  const rows = settings.priceVersions.filter((row) => (feeTypes as readonly string[]).includes(row.feeType));

  async function toggle(row: PriceVersion) {
    setTogglingId(row.id);
    try {
      await updatePriceVersion(row.id, { revision: row.revision, enabled: !row.enabled });
      await invalidate();
      message.success(row.enabled ? copy.disabledDone : copy.enabledDone);
    } catch (caught) {
      message.error(billingErrorText(caught));
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="billing-stack" data-testid={`settings-prices-${kind}`}>
      <div className="billing-inline-actions" style={{ justifyContent: 'space-between' }}>
        <span className="billing-hint">{t.settings.sectionHints[kind === 'handling' ? 'handling' : 'container']}</span>
        {readOnlyReason ? (
          <HintTooltip title={readOnlyReason}>
            <span className="billing-disabled-wrap">
              <Button icon={<PlusOutlined aria-hidden />} disabled>
                {kind === 'handling' ? copy.addHandling : copy.addContainer}
              </Button>
            </span>
          </HintTooltip>
        ) : (
          <Button icon={<PlusOutlined aria-hidden />} onClick={() => setDrawerOpen(true)}>
            {kind === 'handling' ? copy.addHandling : copy.addContainer}
          </Button>
        )}
      </div>
      <Table<PriceVersion>
        size="small"
        rowKey="id"
        loading={false}
        pagination={false}
        scroll={{ x: 980 }}
        dataSource={rows}
        locale={{ emptyText: copy.empty }}
        columns={[
          { title: copy.columns.feeType, dataIndex: 'feeType', width: 118, render: (value: string) => feeTypeLabel(value) },
          {
            title: copy.columns.scope,
            key: 'scope',
            width: 190,
            render: (_, row) => (
              <div className="billing-agent-note">
                <span>{row.warehouseCode ? warehouseDisplayName(row.warehouseCode, warehouses, settings) : copy.common}</span>
                {row.appliesCategory || row.appliesModel ? (
                  <span className="billing-muted">{[row.appliesCategory, row.appliesModel].filter(Boolean).join(' / ')}</span>
                ) : null}
              </div>
            ),
          },
          { title: copy.columns.unit, dataIndex: 'unit', width: 64 },
          {
            title: copy.columns.unitPrice,
            dataIndex: 'unitPrice',
            width: 104,
            align: 'right',
            render: (value: string) => formatDecimal(value),
          },
          {
            title: copy.columns.effective,
            key: 'effective',
            width: 184,
            render: (_, row) => `${row.effectiveFrom} 至 ${row.effectiveTo ?? copy.longTerm}`,
          },
          {
            title: copy.columns.zeroReason,
            dataIndex: 'zeroPriceReason',
            width: 140,
            render: (value: string | null) => value || '—',
          },
          {
            title: copy.columns.status,
            dataIndex: 'enabled',
            width: 84,
            render: (value: boolean) => <Tag color={value ? 'success' : 'default'}>{value ? copy.enabled : copy.disabled}</Tag>,
          },
          {
            title: copy.columns.action,
            key: 'action',
            width: 84,
            render: (_, row) =>
              readOnlyReason ? (
                <HintTooltip title={readOnlyReason}>
                  <span className="billing-disabled-wrap">
                    <Button type="link" size="small" disabled>
                      {row.enabled ? copy.disable : copy.enable}
                    </Button>
                  </span>
                </HintTooltip>
              ) : (
                <Popconfirm
                  title={row.enabled ? copy.disable : copy.enable}
                  description={row.enabled ? copy.disableConfirm : copy.enableConfirm}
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
              ),
          },
        ]}
        data-testid={`price-table-${kind}`}
      />
      <PriceDrawer
        open={drawerOpen}
        ownerCode={ownerCode}
        feeTypes={feeTypes}
        warehouses={warehouses}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
