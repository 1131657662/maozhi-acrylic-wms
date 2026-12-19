import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, AutoComplete, Button, DatePicker, Drawer, Form, Input, InputNumber, Modal, Radio, Tag } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useIsAdmin } from '../auth/role-gate';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { createFeeEvent, updateFeeEvent, type FeeEventInput } from './api';
import { useBillingSettings, useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import { OwnerPicker, WarehousePicker, billingErrorText, useWarehouseDirectory } from './shared';
import type { FeeEvent } from './schema';

export interface FeeFormSeed {
  ownerCode?: string;
  warehouseCode?: string;
  occurredOn?: string;
  sourceType?: string;
  sourceDocumentId?: string;
  sourceTripId?: string;
}

interface FeeFormValues {
  ownerCode?: string;
  warehouseCode?: string;
  occurredOn?: Dayjs;
  name?: string;
  reason?: string;
  pricing: 'determined' | 'pending';
  method: 'fixed_amount' | 'quantity_times_unit_price';
  receivable?: string | null;
  quantity?: string | null;
  unit?: string | null;
  unitPrice?: string | null;
  externalNote?: string;
  internalNote?: string;
}

function initialValues(event: FeeEvent | null | undefined, seed: FeeFormSeed | undefined): FeeFormValues {
  if (event) {
    return {
      ownerCode: event.ownerCode,
      warehouseCode: event.warehouseCode,
      occurredOn: dayjs(event.occurredOn),
      name: event.name,
      reason: event.reason,
      pricing: event.pricingState === 'pending_price' ? 'pending' : 'determined',
      method: event.method,
      receivable: event.receivable ?? null,
      quantity: event.quantity ?? null,
      unit: event.unit ?? null,
      unitPrice: event.unitPrice ?? null,
      externalNote: event.externalNote ?? '',
      internalNote: event.internalNote ?? '',
    };
  }
  return {
    ownerCode: seed?.ownerCode,
    warehouseCode: seed?.warehouseCode,
    occurredOn: seed?.occurredOn ? dayjs(seed.occurredOn) : dayjs(),
    name: '',
    reason: '',
    pricing: 'determined',
    method: 'fixed_amount',
    receivable: null,
    quantity: null,
    unit: null,
    unitPrice: null,
    externalNote: '',
    internalNote: '',
  };
}

function textOrNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? '').trim();
  return trimmed ? trimmed : null;
}

export interface FeeFormDrawerProps {
  open: boolean;
  event?: FeeEvent | null;
  seed?: FeeFormSeed;
  onClose: () => void;
  onSaved: (event: FeeEvent) => void;
}

export function FeeFormDrawer({ open, event, seed, onClose, onSaved }: FeeFormDrawerProps) {
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const [form] = Form.useForm<FeeFormValues>();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const { warehouses } = useWarehouseDirectory();
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [surchargeItemId, setSurchargeItemId] = useState<string | null>(null);
  const editing = Boolean(event);
  const seedKey = seed ? JSON.stringify(seed) : '';
  const lockedSource = Boolean(seed?.sourceType) && !editing;
  const operatorPending = !admin && event?.pricingState === 'pending_price';
  const operatorQty = !admin && event?.method === 'quantity_times_unit_price' && event?.pricingState === 'priced';

  const ownerCode = Form.useWatch('ownerCode', form);
  const pricing = Form.useWatch('pricing', form);
  const method = Form.useWatch('method', form);
  const settings = useBillingSettings(open ? ownerCode : undefined, open);
  const surchargeNames = useMemo(
    () => (settings.data?.surchargeItems ?? []).filter((item) => item.enabled).map((item) => item.name),
    [settings.data],
  );

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(initialValues(event, seed));
    setError(null);
    setOwnerError(null);
    setSurchargeItemId(event?.surchargeItemId ?? null);
    // seedKey 稳定后不随父级重渲染重置输入。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, event?.id, seedKey, form]);

  const save = useMutation({
    mutationFn: async (values: FeeFormValues) => {
      const occurredOn = values.occurredOn?.format('YYYY-MM-DD') ?? '';
      const common = {
        name: values.name!.trim(),
        reason: values.reason!.trim(),
        occurredOn,
        externalNote: textOrNull(values.externalNote),
        internalNote: textOrNull(values.internalNote),
      };
      if (event) {
        const input: Partial<FeeEventInput> & { version: number } = { version: event.version, ...common };
        if (admin) {
          input.ownerCode = values.ownerCode;
          input.warehouseCode = values.warehouseCode;
          if (event.pricingState === 'priced') {
            input.method = values.method;
            if (values.method === 'fixed_amount') input.receivable = String(values.receivable ?? '');
            else {
              input.quantity = String(values.quantity ?? '');
              input.unit = textOrNull(values.unit);
              input.unitPrice = String(values.unitPrice ?? '');
            }
          }
        } else if (event.pricingState === 'priced') {
          if (event.method === 'fixed_amount') input.receivable = String(values.receivable ?? '');
          else input.quantity = String(values.quantity ?? '');
        }
        return updateFeeEvent(event.id, input, intent.value());
      }
      const input: FeeEventInput = {
        ownerCode: values.ownerCode!,
        warehouseCode: values.warehouseCode!,
        name: common.name,
        reason: common.reason,
        occurredOn,
        externalNote: common.externalNote,
        internalNote: common.internalNote,
        method: values.method,
        ...(seed?.sourceType ? { sourceType: seed.sourceType } : {}),
        ...(seed?.sourceDocumentId ? { sourceDocumentId: seed.sourceDocumentId } : {}),
        ...(seed?.sourceTripId ? { sourceTripId: seed.sourceTripId } : {}),
        ...(surchargeItemId ? { surchargeItemId } : {}),
      };
      if (values.pricing === 'determined') {
        if (values.method === 'fixed_amount') input.receivable = String(values.receivable ?? '');
        else {
          input.quantity = String(values.quantity ?? '');
          input.unit = textOrNull(values.unit);
          input.unitPrice = String(values.unitPrice ?? '');
        }
      }
      return createFeeEvent(input, intent.value());
    },
    onSuccess: async (saved) => {
      intent.clear();
      form.resetFields();
      await invalidate();
      message.success(editing ? t.fees.drawer.updated : t.fees.drawer.created);
      onSaved(saved);
    },
    onError: (caught) => setError(billingErrorText(caught)),
  });

  function handleOwnerChange(next: string | undefined) {
    const current = form.getFieldValue('ownerCode') as string | undefined;
    if (next === current) return;
    setOwnerError(null);
    setSurchargeItemId(null);
    if (form.isFieldsTouched() && form.getFieldValue('name')) {
      Modal.confirm({
        title: t.fees.drawer.ownerSwitchTitle,
        content: t.fees.drawer.ownerSwitchBody,
        okText: t.fees.drawer.unsavedDiscard,
        cancelText: t.fees.drawer.unsavedKeep,
        onOk: () => form.setFieldsValue({ ownerCode: next, ...(editing ? {} : { name: '' }) }),
      });
      return;
    }
    form.setFieldsValue({ ownerCode: next });
  }

  function handleClose() {
    if (form.isFieldsTouched()) {
      Modal.confirm({
        title: t.fees.drawer.unsavedTitle,
        content: t.fees.drawer.unsavedBody,
        okText: t.fees.drawer.unsavedDiscard,
        cancelText: t.fees.drawer.unsavedKeep,
        onOk: onClose,
      });
      return;
    }
    onClose();
  }

  async function submit() {
    setError(null);
    let values: FeeFormValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    if (!values.ownerCode) {
      setOwnerError(t.fees.drawer.ownerRequired);
      return;
    }
    save.mutate(values);
  }

  const qtyMethod = method === 'quantity_times_unit_price';

  return (
    <Drawer
      open={open}
      width={640}
      title={editing ? t.fees.drawer.editTitle : t.fees.drawer.createTitle}
      onClose={handleClose}
      destroyOnHidden
      className="billing-fee-drawer"
      styles={{ body: { overflowY: 'auto' } }}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={handleClose}>{t.common.cancel}</Button>
          <Button type="primary" loading={save.isPending} onClick={() => void submit()} data-testid="fee-save">
            {editing ? t.fees.drawer.saveEdit : t.fees.drawer.save}
          </Button>
        </div>
      }
    >
      <Form form={form} layout="vertical" requiredMark initialValues={initialValues(event, seed)}>
        <div className="billing-drawer-body">
          {error ? <Alert type="error" showIcon title={error} /> : null}
          {!admin ? <Alert type="info" showIcon title={t.common.operatorEditHint} /> : null}
          {operatorPending ? <Alert type="warning" showIcon title={t.fees.drawer.operatorPendingLocked} /> : null}
          {!admin && operatorQty ? <Alert type="info" showIcon title={t.fees.drawer.operatorQuantityHint} /> : null}

          <section className="billing-drawer-section">
            <div className="billing-drawer-section-title">{t.fees.drawer.sections.attribution}</div>
            <div className="billing-form-grid">
              <Form.Item
                label={t.fees.drawer.owner}
                required
                validateStatus={ownerError ? 'error' : undefined}
                help={ownerError ?? undefined}
              >
                <OwnerPicker
                  value={ownerCode}
                  onChange={handleOwnerChange}
                  disabled={lockedSource || (editing && !admin)}
                  allowClear={false}
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <Form.Item
                name="warehouseCode"
                label={t.fees.drawer.warehouse}
                rules={[{ required: true, message: t.fees.drawer.warehouseRequired }]}
              >
                <WarehousePicker
                  warehouses={warehouses}
                  disabled={lockedSource || (editing && !admin)}
                  allowClear={false}
                  style={{ width: '100%' }}
                />
              </Form.Item>
              <Form.Item
                name="occurredOn"
                label={t.fees.drawer.occurredOn}
                rules={[{ required: true, message: t.fees.drawer.occurredRequired }]}
              >
                <DatePicker style={{ width: '100%' }} disabled={lockedSource} allowClear={false} />
              </Form.Item>
              <Form.Item label={t.fees.drawer.source}>
                <span className="billing-inline-field" data-testid="fee-source">
                  <Tag>{seed?.sourceType ? t.fees.drawer.sourceLocked : t.fees.drawer.sourceIndependent}</Tag>
                  {editing && event ? <Tag>{event.eventNo}</Tag> : null}
                </span>
              </Form.Item>
            </div>
          </section>

          <section className="billing-drawer-section">
            <div className="billing-drawer-section-title">{t.fees.drawer.sections.item}</div>
            <Form.Item
              name="name"
              label={t.fees.drawer.name}
              rules={[{ required: true, whitespace: true, message: t.fees.drawer.nameRequired }]}
            >
              <AutoComplete
                options={surchargeNames.map((name) => ({ value: name }))}
                placeholder={t.fees.drawer.namePlaceholder}
                filterOption={(input, option) => String(option?.value ?? '').includes(input.trim())}
                onChange={(value: string) => {
                  const item = settings.data?.surchargeItems.find((candidate) => candidate.name === value);
                  setSurchargeItemId(item?.id ?? null);
                }}
              />
            </Form.Item>
            <Form.Item
              name="reason"
              label={t.fees.drawer.reason}
              rules={[{ required: true, whitespace: true, message: t.fees.drawer.reasonRequired }]}
            >
              <Input.TextArea rows={2} maxLength={500} placeholder={t.fees.drawer.reasonPlaceholder} />
            </Form.Item>
          </section>

          <section className="billing-drawer-section">
            <div className="billing-drawer-section-title">{t.fees.drawer.sections.amount}</div>
            <Form.Item name="pricing" label={t.fees.drawer.pricingMode}>
              <Radio.Group
                disabled={editing || operatorPending}
                options={[
                  { value: 'determined', label: t.fees.drawer.determined },
                  { value: 'pending', label: t.fees.drawer.pending },
                ]}
                optionType="button"
              />
            </Form.Item>
            {pricing === 'pending' ? (
              <Alert type="warning" showIcon title={t.fees.drawer.pendingHint} />
            ) : (
              <>
                <Form.Item name="method" label={t.fees.drawer.method}>
                  <Radio.Group
                    disabled={editing && (!admin || event?.pricingState === 'pending_price')}
                    options={[
                      { value: 'fixed_amount', label: t.fees.drawer.methodFixed },
                      { value: 'quantity_times_unit_price', label: t.fees.drawer.methodQty },
                    ]}
                    optionType="button"
                  />
                </Form.Item>
                {qtyMethod ? (
                  <>
                    <div className="billing-form-grid billing-form-grid--three">
                      <Form.Item
                        name="quantity"
                        label={t.fees.drawer.quantity}
                        rules={[{ required: true, message: t.fees.drawer.quantityRequired }]}
                      >
                        <InputNumber stringMode min="0" precision={4} style={{ width: '100%' }} disabled={operatorPending} />
                      </Form.Item>
                      <Form.Item name="unit" label={t.fees.drawer.unit}>
                        <Input maxLength={16} placeholder="吨 / 车 / 次" disabled={!admin && editing} />
                      </Form.Item>
                      <Form.Item
                        name="unitPrice"
                        label={t.fees.drawer.unitPrice}
                        rules={[{ required: true, message: t.fees.drawer.unitPriceRequired }]}
                      >
                        <InputNumber
                          stringMode
                          min="0"
                          precision={4}
                          style={{ width: '100%' }}
                          disabled={!admin && editing}
                        />
                      </Form.Item>
                    </div>
                    {!admin && editing ? <Alert type="info" showIcon title={t.fees.drawer.operatorLockedMethod} /> : null}
                    <p className="billing-hint">{t.fees.drawer.qtyHint}</p>
                  </>
                ) : (
                  <Form.Item
                    name="receivable"
                    label={t.fees.drawer.directAmount}
                    rules={[{ required: true, message: t.fees.drawer.directAmountRequired }]}
                  >
                    <InputNumber stringMode min="0" precision={2} style={{ width: '100%' }} />
                  </Form.Item>
                )}
              </>
            )}
          </section>

          <section className="billing-drawer-section">
            <div className="billing-drawer-section-title">{t.fees.drawer.sections.notes}</div>
            <Form.Item name="externalNote" label={t.fees.drawer.externalNote}>
              <Input.TextArea rows={2} maxLength={1000} placeholder={t.fees.drawer.externalNotePlaceholder} />
            </Form.Item>
            <Form.Item name="internalNote" label={t.fees.drawer.internalNote} extra={t.fees.drawer.internalNoteHint}>
              <Input.TextArea rows={2} maxLength={1000} placeholder={t.fees.drawer.internalNotePlaceholder} />
            </Form.Item>
          </section>
        </div>
      </Form>
    </Drawer>
  );
}
