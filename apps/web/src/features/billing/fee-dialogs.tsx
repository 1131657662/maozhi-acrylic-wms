import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Drawer, Form, Input, InputNumber, Modal, Radio, Tag, Timeline } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { priceFeeEvent, transferFeeEvent } from './api';
import { useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import { billingErrorText } from './shared';
import {
  billingMethodLabels,
  feeEventEditable,
  feeEventStatusLabels,
  feeEventStatusTone,
  formatAmount,
  formatQuantity,
  sourceTypeLabel,
} from './model';
import type { FeeEvent } from './schema';
import { StatusTag } from '../../components/ui';

function isZero(value: string | null | undefined): boolean {
  if (value === null || value === undefined || value === '') return false;
  return /^-?0+(?:\.0+)?$/.test(String(value).trim());
}

function decimalOk(value: string | null | undefined): boolean {
  return value !== null && value !== undefined && /^\d+(?:\.\d{1,4})?$/.test(String(value).trim());
}

export function FeeDetailDrawer({
  event,
  onClose,
  onEdit,
}: {
  event: FeeEvent | null;
  onClose: () => void;
  onEdit?: (event: FeeEvent) => void;
}) {
  if (!event) return null;
  const editable = feeEventEditable(event);
  const pending = event.pricingState === 'pending_price';
  return (
    <Drawer
      open={Boolean(event)}
      width={640}
      title={t.fees.drawer.detailTitle}
      onClose={onClose}
      destroyOnHidden
      data-testid="fee-detail-drawer"
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={onClose}>{t.common.close}</Button>
          {editable && onEdit ? (
            <Button type="primary" onClick={() => onEdit(event)}>
              {t.fees.edit}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="billing-drawer-body">
        <div className="billing-tag-row">
          <StatusTag status={feeEventStatusLabels[event.status]} type={feeEventStatusTone[event.status]} />
          <Tag>{event.eventNo}</Tag>
          {event.kind === 'adjustment' ? <Tag color="warning">调整事项</Tag> : null}
          {!editable ? <Tag>只读</Tag> : null}
        </div>
        <dl className="billing-preview-meta">
          <div>
            <dt>{t.fees.columns.occurredOn}</dt>
            <dd>{event.occurredOn}</dd>
          </div>
          <div>
            <dt>{t.fees.columns.allocationMonth}</dt>
            <dd>{event.allocationMonth}</dd>
          </div>
          <div>
            <dt>{t.fees.columns.name}</dt>
            <dd>{event.name}</dd>
          </div>
          <div>
            <dt>{t.fees.columns.reason}</dt>
            <dd>{event.reason}</dd>
          </div>
          <div>
            <dt>{t.fees.columns.source}</dt>
            <dd>{sourceTypeLabel(event.sourceType)}</dd>
          </div>
          <div>
            <dt>{t.fees.columns.pricing}</dt>
            <dd>{event.pricingState === 'pending_price' ? t.fees.pendingPrice : billingMethodLabels[event.method]}</dd>
          </div>
          <div>
            <dt>{t.fees.columns.method}</dt>
            <dd>
              {event.method === 'quantity_times_unit_price'
                ? t.fees.qtyPrice(formatQuantity(event.quantity), event.unit, event.unitPrice)
                : event.receivable !== null
                  ? formatAmount(event.receivable)
                  : '—'}
            </dd>
          </div>
          <div>
            <dt>{t.fees.columns.receivable}</dt>
            <dd>{pending ? t.fees.pendingPrice : formatAmount(event.receivable)}</dd>
          </div>
        </dl>
        {pending ? <Alert type="warning" showIcon title={t.fees.pendingPriceHint} /> : null}
        <section className="billing-drawer-section">
          <div className="billing-drawer-section-title">{t.fees.columns.externalNote}</div>
          <div>{event.externalNote || '—'}</div>
        </section>
        <section className="billing-drawer-section">
          <div className="billing-drawer-section-title">{t.fees.drawer.internalNote}</div>
          <div>{event.internalNote || '—'}</div>
          <span className="billing-hint">{t.fees.drawer.internalNoteHint}</span>
        </section>
        {event.billedInvoice ? (
          <Alert
            type="info"
            showIcon
            title={`已入账费用单：${event.billedInvoice.invoiceNo} · v${event.billedInvoice.versionNo}`}
          />
        ) : null}
        <section className="billing-drawer-section">
          <div className="billing-drawer-section-title">{t.fees.transferChain}</div>
          {event.transfers.length === 0 ? (
            <span className="billing-muted">{t.fees.transferEmpty}</span>
          ) : (
            <Timeline
              items={event.transfers.map((transfer) => ({
                content: (
                  <div className="billing-agent-note">
                    <span className="billing-agent-note-main">
                      {transfer.fromMonth} → {transfer.toMonth}
                    </span>
                    <span className="billing-muted">{transfer.reason}</span>
                    <span className="billing-hint">
                      {transfer.actor} · {transfer.createdAt}
                    </span>
                  </div>
                ),
              }))}
            />
          )}
        </section>
      </div>
    </Drawer>
  );
}

interface PriceFormValues {
  method: 'fixed_amount' | 'quantity_times_unit_price';
  receivable?: string | null;
  quantity?: string | null;
  unit?: string | null;
  unitPrice?: string | null;
  reason?: string;
}

export function FeePriceModal({
  event,
  onClose,
  onDone,
}: {
  event: FeeEvent | null;
  onClose: () => void;
  onDone: (event: FeeEvent) => void;
}) {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<PriceFormValues>();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const [error, setError] = useState<string | null>(null);
  const method = Form.useWatch('method', form);

  useEffect(() => {
    if (!event) return;
    setError(null);
    intent.clear();
    form.resetFields();
    form.setFieldsValue({
      method: event.method === 'quantity_times_unit_price' ? 'quantity_times_unit_price' : 'fixed_amount',
      receivable: null,
      quantity: event.quantity ?? null,
      unit: event.unit ?? null,
      unitPrice: event.unitPrice ?? null,
      reason: '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id, form]);

  const mutation = useMutation({
    mutationFn: (values: PriceFormValues) =>
      priceFeeEvent(
        event!.id,
        {
          version: event!.version,
          method: values.method,
          ...(values.method === 'fixed_amount'
            ? { receivable: String(values.receivable ?? '') }
            : {
                quantity: String(values.quantity ?? ''),
                unit: values.unit?.trim() || undefined,
                unitPrice: String(values.unitPrice ?? ''),
              }),
          ...(values.reason?.trim() ? { reason: values.reason.trim() } : {}),
        },
        intent.value(),
      ),
    onSuccess: async (saved) => {
      intent.clear();
      await invalidate();
      message.success(t.fees.price.success);
      onDone(saved);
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
    const zero =
      values.method === 'fixed_amount'
        ? isZero(values.receivable)
        : isZero(values.quantity) || isZero(values.unitPrice);
    if (zero && !values.reason?.trim()) {
      form.setFields([{ name: 'reason', errors: [t.fees.price.reasonRequiredZero] }]);
      return;
    }
    mutation.mutate(values);
  }

  const qty = method === 'quantity_times_unit_price';
  function handleClose() {
    if (mutation.isPending) return;
    if (!form.isFieldsTouched()) {
      onClose();
      return;
    }
    modal.confirm({
      title: t.fees.drawer.unsavedTitle,
      content: t.fees.drawer.unsavedBody,
      okText: t.fees.drawer.unsavedDiscard,
      cancelText: t.fees.drawer.unsavedKeep,
      onOk: () => {
        form.resetFields();
        onClose();
      },
    });
  }
  return (
    <Modal
      open={Boolean(event)}
      title={t.fees.price.title}
      onCancel={handleClose}
      destroyOnHidden
      width={560}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={handleClose}>{t.common.cancel}</Button>
          <Button type="primary" loading={mutation.isPending} onClick={() => void submit()}>
            {t.fees.price.submit}
          </Button>
        </div>
      }
    >
      {event ? (
        <div className="billing-drawer-body">
          {error ? <Alert type="error" showIcon title={error} /> : null}
          <Alert type="info" showIcon title={`${event.eventNo} · ${event.name}`} description={t.fees.price.hint} />
          <Form form={form} layout="vertical" requiredMark>
            <Form.Item name="method" label={t.fees.price.method}>
              <Radio.Group
                optionType="button"
                options={[
                  { value: 'fixed_amount', label: billingMethodLabels.fixed_amount },
                  { value: 'quantity_times_unit_price', label: billingMethodLabels.quantity_times_unit_price },
                ]}
              />
            </Form.Item>
            {qty ? (
              <div className="billing-form-grid billing-form-grid--three">
                <Form.Item
                  name="quantity"
                  label={t.fees.price.quantity}
                  rules={[
                    { required: true, message: t.fees.price.amountRequired },
                    {
                      validator: async (_, value) => {
                        if (value === null || value === undefined || value === '') return;
                        if (!decimalOk(String(value))) throw new Error(t.fees.price.invalid);
                      },
                    },
                  ]}
                >
                  <InputNumber stringMode min="0" precision={4} style={{ width: '100%' }} />
                </Form.Item>
                <Form.Item name="unit" label={t.fees.price.unit}>
                  <Input maxLength={16} />
                </Form.Item>
                <Form.Item
                  name="unitPrice"
                  label={t.fees.price.unitPrice}
                  rules={[
                    { required: true, message: t.fees.price.amountRequired },
                    {
                      validator: async (_, value) => {
                        if (value === null || value === undefined || value === '') return;
                        if (!decimalOk(String(value))) throw new Error(t.fees.price.invalid);
                      },
                    },
                  ]}
                >
                  <InputNumber stringMode min="0" precision={4} style={{ width: '100%' }} />
                </Form.Item>
              </div>
            ) : (
              <Form.Item
                name="receivable"
                label={t.fees.price.receivable}
                rules={[
                  { required: true, message: t.fees.price.amountRequired },
                  {
                    validator: async (_, value) => {
                      if (value === null || value === undefined || value === '') return;
                      if (!/^\d+(?:\.\d{1,2})?$/.test(String(value))) throw new Error(t.fees.price.invalid);
                    },
                  },
                ]}
              >
                <InputNumber stringMode min="0" precision={2} style={{ width: '100%' }} />
              </Form.Item>
            )}
            <Form.Item name="reason" label={t.fees.price.reason} extra={t.fees.price.reasonHint}>
              <Input.TextArea rows={2} maxLength={500} />
            </Form.Item>
          </Form>
        </div>
      ) : null}
    </Modal>
  );
}

interface TransferFormValues {
  targetMonth: Dayjs;
  reason: string;
}

export function FeeTransferModal({
  event,
  onClose,
  onDone,
}: {
  event: FeeEvent | null;
  onClose: () => void;
  onDone: (event: FeeEvent) => void;
}) {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<TransferFormValues>();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!event) return;
    setError(null);
    intent.clear();
    form.resetFields();
    form.setFieldsValue({ targetMonth: dayjs(`${event.allocationMonth}-01`).add(1, 'month'), reason: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id, form]);

  const mutation = useMutation({
    mutationFn: (values: TransferFormValues) =>
      transferFeeEvent(
        event!.id,
        {
          version: event!.version,
          targetMonth: values.targetMonth.format('YYYY-MM'),
          reason: values.reason.trim(),
        },
        intent.value(),
      ),
    onSuccess: async (saved) => {
      intent.clear();
      await invalidate();
      message.success(t.fees.transfer.success);
      onDone(saved);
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

  const current = event?.allocationMonth ?? '';
  function handleClose() {
    if (mutation.isPending) return;
    if (!form.isFieldsTouched()) {
      onClose();
      return;
    }
    modal.confirm({
      title: t.fees.drawer.unsavedTitle,
      content: t.fees.drawer.unsavedBody,
      okText: t.fees.drawer.unsavedDiscard,
      cancelText: t.fees.drawer.unsavedKeep,
      onOk: () => {
        form.resetFields();
        onClose();
      },
    });
  }
  return (
    <Modal
      open={Boolean(event)}
      title={t.fees.transfer.title}
      onCancel={handleClose}
      destroyOnHidden
      width={560}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={handleClose}>{t.common.cancel}</Button>
          <Button type="primary" loading={mutation.isPending} onClick={() => void submit()}>
            {t.fees.transfer.submit}
          </Button>
        </div>
      }
    >
      {event ? (
        <div className="billing-drawer-body">
          {error ? <Alert type="error" showIcon title={error} /> : null}
          <Alert type="info" showIcon title={`${event.eventNo} · ${event.name}`} description={t.fees.transfer.hint} />
          <span className="billing-muted">
            {t.fees.transfer.currentMonth}：{event.allocationMonth}
          </span>
          <Form form={form} layout="vertical" requiredMark>
            <Form.Item
              name="targetMonth"
              label={t.fees.transfer.targetMonth}
              rules={[
                { required: true, message: t.fees.transfer.targetRequired },
                {
                  validator: async (_, value: Dayjs | undefined) => {
                    if (!value) return;
                    if (value.format('YYYY-MM') <= current) throw new Error(t.fees.transfer.targetLater);
                  },
                },
              ]}
            >
              <DatePicker
                picker="month"
                style={{ width: '100%' }}
                disabledDate={(date) => date.format('YYYY-MM') <= current}
              />
            </Form.Item>
            <Form.Item
              name="reason"
              label={t.fees.transfer.reason}
              rules={[{ required: true, whitespace: true, message: t.fees.transfer.reasonRequired }]}
            >
              <Input.TextArea rows={3} maxLength={500} placeholder={t.fees.transfer.reasonPlaceholder} />
            </Form.Item>
          </Form>
        </div>
      ) : null}
    </Modal>
  );
}
