import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, Checkbox, Modal } from 'antd';
import { useNavigate } from '@umijs/max';
import { ApiError } from '../../api/errors';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { confirmSettlement } from './api';
import { useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import { algorithmLabel, formatAmount, precisionLabel, roundingScopeLabel } from './model';
import { billingErrorText } from './shared';
import type { SettlementConfirmResult, SettlementPreview } from './schema';

export function SettlementConfirmModal({
  preview,
  open,
  onClose,
  onConfirmed,
}: {
  preview: SettlementPreview | null;
  open: boolean;
  onClose: () => void;
  onConfirmed: (result: SettlementConfirmResult) => void;
}) {
  const copy = t.settlement.confirm;
  const { message } = App.useApp();
  const navigate = useNavigate();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (!open) return;
    setChecked(false);
    setError(null);
    setConflict(false);
    intent.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preview?.previewDigest]);

  const mutation = useMutation({
    mutationFn: () => {
      if (!preview) throw new Error('missing preview');
      return confirmSettlement(
        {
          ownerCode: preview.ownerCode,
          fromMonth: preview.fromMonth,
          toMonth: preview.toMonth,
          algorithm: preview.algorithm,
          precision: preview.precision,
          roundingScope: preview.roundingScope,
          previewDigest: preview.previewDigest,
        },
        intent.value(),
      );
    },
    onSuccess: async (result) => {
      intent.clear();
      await invalidate();
      message.success(copy.success);
      onConfirmed(result);
    },
    onError: (caught) => {
      const status = caught instanceof ApiError ? caught.status : 0;
      setConflict(status === 409);
      setError(billingErrorText(caught, copy.stale));
    },
  });

  if (!preview) return null;
  const invoiceCount = preview.selected.invoices.length || preview.invoices.length;
  return (
    <Modal
      open={open}
      title={copy.modalTitle}
      onCancel={() => (!mutation.isPending ? onClose() : undefined)}
      destroyOnHidden
      width={600}
      maskClosable={false}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={onClose} disabled={mutation.isPending}>
            {t.common.cancel}
          </Button>
          <Button
            type="primary"
            disabled={!checked}
            loading={mutation.isPending}
            onClick={() => mutation.mutate()}
            data-testid="settlement-confirm-submit"
          >
            {mutation.isPending ? copy.submitting : copy.confirmButton}
          </Button>
        </div>
      }
    >
      <div className="billing-drawer-body" data-testid="settlement-confirm-modal">
        <Alert type="warning" showIcon title={copy.warning} />
        {error ? (
          <Alert
            type="error"
            showIcon
            title={error}
            description={
              conflict ? (
                <Button type="link" size="small" style={{ paddingInline: 0 }} onClick={() => navigate('/billing/invoices')}>
                  {copy.viewInvoices}
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <dl className="billing-preview-meta">
          <div>
            <dt>{copy.owner}</dt>
            <dd>{preview.ownerName || '—'}</dd>
          </div>
          <div>
            <dt>{copy.range}</dt>
            <dd>{preview.fromMonth === preview.toMonth ? preview.fromMonth : `${preview.fromMonth} 至 ${preview.toMonth}`}</dd>
          </div>
          <div>
            <dt>{copy.algorithm}</dt>
            <dd>{algorithmLabel(preview.algorithm)}</dd>
          </div>
          <div>
            <dt>{copy.precision}</dt>
            <dd>{precisionLabel(preview.precision)}</dd>
          </div>
          <div>
            <dt>{copy.scope}</dt>
            <dd>{roundingScopeLabel(preview.roundingScope)}</dd>
          </div>
          <div>
            <dt>{copy.invoices}</dt>
            <dd>{copy.invoicesValue(invoiceCount)}</dd>
          </div>
          <div>
            <dt>{copy.rounding}</dt>
            <dd>{formatAmount(preview.selected.totals.roundingAdjustment)}</dd>
          </div>
          <div>
            <dt>{copy.receivable}</dt>
            <dd>
              <strong>{formatAmount(preview.selected.totals.finalReceivable)}</strong>
            </dd>
          </div>
        </dl>
        <Checkbox checked={checked} onChange={(event) => setChecked(event.target.checked)}>
          {copy.checkbox}
        </Checkbox>
        {!checked ? <span className="billing-hint">{copy.checkboxRequired}</span> : null}
      </div>
    </Modal>
  );
}
