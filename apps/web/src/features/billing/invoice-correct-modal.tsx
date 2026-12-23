import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, Drawer, Input, Table, Tag } from 'antd';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { ApiError } from '../../api/errors';
import { correctInvoice } from './api';
import { useFeeEvents, useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import { feeEventStatusLabels, formatAmount, sumAmounts } from './model';
import type { FeeEvent, InvoiceDetail } from './schema';
import { Money, billingErrorText } from './shared';

export function InvoiceCorrectDrawer({
  detail,
  onClose,
  onDone,
}: {
  detail: InvoiceDetail | null;
  onClose: () => void;
  onDone: (detail: InvoiceDetail) => void;
}) {
  const copy = t.invoices.correct;
  const { message, modal } = App.useApp();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const open = Boolean(detail);

  const pendingBilling = useFeeEvents(
    { ownerCode: detail?.ownerCode ?? '', status: 'pending_billing', page: 1, pageSize: 100 },
    open,
  );
  const transferred = useFeeEvents(
    { ownerCode: detail?.ownerCode ?? '', status: 'transferred', page: 1, pageSize: 100 },
    open,
  );

  useEffect(() => {
    if (!detail) return;
    setReason('');
    setReasonError(null);
    setSelectedIds([]);
    setError(null);
    setConflict(false);
    intent.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail?.id]);

  const candidates = (() => {
    if (!detail) return [] as FeeEvent[];
    const byId = new Map<string, FeeEvent>();
    for (const event of [...(pendingBilling.data?.items ?? []), ...(transferred.data?.items ?? [])]) {
      if (event.pricingState !== 'priced' || event.receivable === null || event.billedInvoice) continue;
      if (event.allocationMonth < detail.fromMonth || event.allocationMonth > detail.toMonth) continue;
      byId.set(event.id, event);
    }
    return [...byId.values()];
  })();

  const selectedEvents = candidates.filter((event) => selectedIds.includes(event.id));
  const delta = sumAmounts(selectedEvents.map((event) => event.receivable));
  const current = detail?.finalReceivable ?? '0.00';
  const expected = sumAmounts([current, delta]);
  const candidatesLoading = pendingBilling.isLoading || transferred.isLoading;
  const candidatesError = pendingBilling.isError && transferred.isError;

  const mutation = useMutation({
    mutationFn: () => {
      if (!detail) throw new Error('missing invoice');
      return correctInvoice(
        detail.id,
        {
          reason: reason.trim(),
          expectedCurrentVersionId: detail.id,
          ...(selectedIds.length ? { addEventIds: selectedIds } : {}),
        },
        intent.value(),
      );
    },
    onSuccess: async (created) => {
      intent.clear();
      await invalidate();
      message.success(copy.success);
      onDone(created);
    },
    onError: (caught) => {
      setConflict(
        caught instanceof ApiError && ['BILLING_VERSION_CONFLICT', 'BILLING_REVISION_CONFLICT'].includes(caught.code),
      );
      setError(billingErrorText(caught));
    },
  });

  function submit() {
    setError(null);
    setConflict(false);
    if (!reason.trim()) {
      setReasonError(copy.reasonRequired);
      return;
    }
    setReasonError(null);
    modal.confirm({
      title: copy.confirmTitle,
      content: copy.confirmBody(formatAmount(delta), formatAmount(expected)),
      okText: copy.confirmOk,
      cancelText: t.common.cancel,
      onOk: () => {
        mutation.mutate();
      },
    });
  }

  function handleClose() {
    if (mutation.isPending) return;
    if (!reason.trim() && selectedIds.length === 0) {
      onClose();
      return;
    }
    modal.confirm({
      title: t.fees.drawer.unsavedTitle,
      content: t.fees.drawer.unsavedBody,
      okText: t.fees.drawer.unsavedDiscard,
      cancelText: t.fees.drawer.unsavedKeep,
      onOk: () => {
        setReason('');
        setSelectedIds([]);
        setReasonError(null);
        setError(null);
        setConflict(false);
        onClose();
      },
    });
  }

  return (
    <Drawer
      open={open}
      title={detail ? `${copy.title} · ${detail.invoiceNo} v${detail.versionNo}` : copy.title}
      onClose={handleClose}
      destroyOnHidden
      width={720}
      className="billing-invoice-correct-drawer"
      data-testid="invoice-correct-drawer"
      styles={{ body: { overflowY: 'auto' } }}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={handleClose} disabled={mutation.isPending} data-testid="invoice-correct-cancel">
            {t.common.cancel}
          </Button>
          <Button
            type="primary"
            loading={mutation.isPending}
            onClick={submit}
            data-testid="invoice-correct-submit"
          >
            {mutation.isPending ? copy.submitting : copy.submit}
          </Button>
        </div>
      }
    >
      {detail ? (
        <div className="billing-drawer-body" data-testid="invoice-correct-modal">
          <Alert type="warning" showIcon title={copy.warning} />
          {error ? (
            <Alert
              type="error"
              showIcon
              title={conflict ? copy.conflictTitle : error}
              description={
                conflict ? (
                  <>
                    {error}
                    <div>{copy.conflictHint}</div>
                  </>
                ) : undefined
              }
            />
          ) : null}
          <div className="billing-compare-stats">
            <div className="billing-compare-stat">
              <span className="billing-stat-label">{copy.currentReceivable}</span>
              <Money value={current} strong />
            </div>
            <div className="billing-compare-stat">
              <span className="billing-stat-label">{copy.selectedDelta}</span>
              <Money value={delta} strong />
            </div>
            <div className="billing-compare-stat">
              <span className="billing-stat-label">{copy.expectedReceivable}</span>
              <Money value={expected} strong />
            </div>
          </div>
          <span className="billing-hint">{copy.estimateHint}</span>
          <section className="billing-drawer-section">
            <div className="billing-drawer-section-title">{copy.eventsTitle}</div>
            {candidatesError ? (
              <Alert type="error" showIcon title={t.common.loadFailed} />
            ) : (
              <Table<FeeEvent>
                size="small"
                rowKey="id"
                loading={candidatesLoading}
                pagination={false}
                scroll={{ x: 620 }}
                dataSource={candidates}
                locale={{ emptyText: candidatesLoading ? copy.eventsLoading : copy.eventsEmpty }}
                rowSelection={{
                  selectedRowKeys: selectedIds,
                  onChange: (keys) => setSelectedIds(keys as string[]),
                  getCheckboxProps: (row) => ({ disabled: row.pricingState !== 'priced' }),
                }}
                columns={[
                  { title: copy.eventsColumns.occurredOn, dataIndex: 'occurredOn', width: 104 },
                  { title: copy.eventsColumns.name, dataIndex: 'name', width: 130 },
                  { title: copy.eventsColumns.reason, dataIndex: 'reason', width: 150 },
                  { title: copy.eventsColumns.allocationMonth, dataIndex: 'allocationMonth', width: 96 },
                  {
                    title: copy.eventsColumns.receivable,
                    dataIndex: 'receivable',
                    width: 104,
                    align: 'right',
                    render: (value: string | null) => <Money value={value} />,
                  },
                ]}
              />
            )}
          </section>
          {selectedEvents.length ? (
            <div className="billing-tag-row">
              {selectedEvents.map((event) => (
                <Tag key={event.id}>
                  {event.name} · {feeEventStatusLabels[event.status]}
                </Tag>
              ))}
            </div>
          ) : null}
          <label className="billing-field">
            <span className="billing-field-label">
              {copy.reason} <span className="billing-required">*</span>
            </span>
            <Input.TextArea
              rows={3}
              maxLength={500}
              value={reason}
              status={reasonError ? 'error' : undefined}
              placeholder={copy.reasonPlaceholder}
              onChange={(event) => {
                setReason(event.target.value);
                setReasonError(null);
                setError(null);
              }}
            />
            {reasonError ? <span className="billing-required">{reasonError}</span> : null}
          </label>
        </div>
      ) : null}
    </Drawer>
  );
}
