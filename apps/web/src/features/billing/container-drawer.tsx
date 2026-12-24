import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, Drawer, Input, Select, Table, Tag } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import { useNavigate } from '@umijs/max';
import { useIsAdmin } from '../auth/role-gate';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { assignContainerWarehouse } from './api';
import { useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import {
  containerChargeEditable,
  containerStatusLabels,
  containerStatusTone,
  containerTypeText,
  gramsToTonnes,
  subtractAmounts,
} from './model';
import type { ContainerCharge } from './schema';
import { Money, billingErrorText } from './shared';
import { StatusTag } from '../../components/ui';

export function ContainerChargeDrawer({
  charge,
  onClose,
  onAssigned,
}: {
  charge: ContainerCharge | null;
  onClose: () => void;
  onAssigned?: (charge: ContainerCharge) => void;
}) {
  const copy = t.settlement.container;
  const admin = useIsAdmin();
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const [updated, setUpdated] = useState<ContainerCharge | null>(null);
  const [warehouseCode, setWarehouseCode] = useState<string | undefined>(undefined);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setUpdated(null);
    setWarehouseCode(charge?.chargedWarehouseCode ?? undefined);
    setReason('');
    setError(null);
    intent.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [charge?.id]);

  const assign = useMutation({
    mutationFn: () => {
      if (!charge || !warehouseCode) throw new Error('missing');
      return assignContainerWarehouse(
        charge.id,
        { warehouseCode, reason: reason.trim(), revision: (updated ?? charge).revision },
        intent.value(),
      );
    },
    onSuccess: async (result) => {
      intent.clear();
      setUpdated(result);
      setError(null);
      await invalidate();
      message.success(copy.assigned);
      onAssigned?.(result);
    },
    onError: (caught) => setError(billingErrorText(caught)),
  });

  if (!charge) return null;
  const current = updated ?? charge;
  const editable = containerChargeEditable(current);
  const occupant = current.invoice;
  const originalAmount = charge.amount;
  const changedAmount = updated ? updated.amount : null;
  const reasonText = (charge.reason ?? '').trim();

  function submit() {
    if (!warehouseCode) {
      setError(copy.onlyParticipating);
      return;
    }
    if (!reason.trim()) {
      setError(copy.chooseReasonRequired);
      return;
    }
    setError(null);
    assign.mutate();
  }

  const assignDisabledReason = !editable ? copy.billedReadonly : !admin ? copy.operatorAssign : null;
  const baselineWarehouse = (updated ?? charge).chargedWarehouseCode ?? undefined;
  const baselineReason = updated ? (updated.reason ?? '') : '';
  const dirty = editable && admin && (warehouseCode !== baselineWarehouse || reason.trim() !== baselineReason.trim());

  function handleClose() {
    if (assign.isPending) return;
    if (!dirty) {
      onClose();
      return;
    }
    modal.confirm({
      title: t.fees.drawer.unsavedTitle,
      content: t.fees.drawer.unsavedBody,
      okText: t.fees.drawer.unsavedDiscard,
      cancelText: t.fees.drawer.unsavedKeep,
      onOk: () => {
        setWarehouseCode(baselineWarehouse);
        setReason(baselineReason);
        setError(null);
        onClose();
      },
    });
  }

  return (
    <Drawer
      open={Boolean(charge)}
      width={760}
      title={copy.drawerTitle}
      onClose={handleClose}
      destroyOnHidden
      styles={{ body: { overflowY: 'auto' } }}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={handleClose}>{t.common.close}</Button>
        </div>
      }
    >
      <div className="billing-drawer-body" data-testid="container-charge-drawer">
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <div className="billing-tag-row">
          <StatusTag status={containerStatusLabels[current.status] ?? '状态待确认'} type={containerStatusTone[current.status] ?? 'default'} />
          <Tag>{containerTypeText(current.containerType)}</Tag>
          {current.designationSource ? (
            <Tag>{current.designationSource === 'priority' ? copy.priority : copy.manual}</Tag>
          ) : null}
        </div>
        <dl className="billing-preview-meta">
          <div>
            <dt>{copy.businessDate}</dt>
            <dd>{current.businessDate}</dd>
          </div>
          <div>
            <dt>{copy.originalNo}</dt>
            <dd>{current.containerNos.length ? current.containerNos.join('、') : '—'}</dd>
          </div>
          <div>
            <dt>{copy.normalizedNo}</dt>
            <dd>{current.normalizedContainerNo}</dd>
          </div>
          <div>
            <dt>{copy.containerType}</dt>
            <dd>{containerTypeText(current.containerType)}</dd>
          </div>
        </dl>
        {current.typeIssue === 'missing' ? <Alert type="error" showIcon title={copy.issueMissing} /> : null}
        {current.typeIssue === 'conflict' ? <Alert type="error" showIcon title={copy.issueConflict} /> : null}
        {occupant ? (
          <Alert
            type="info"
            showIcon
            title={`${copy.invoiceRef}：${occupant.invoiceNo} · v${occupant.versionNo}`}
            action={
              <Button
                size="small"
                onClick={() => navigate(`/billing/invoices?invoiceId=${encodeURIComponent(occupant.invoiceId ?? occupant.id)}`)}
              >
                {copy.viewInvoice}
              </Button>
            }
          />
        ) : null}

        <section className="billing-drawer-section">
          <div className="billing-drawer-section-title">{copy.participating}</div>
          <Table
            size="small"
            rowKey="warehouseCode"
            pagination={false}
            dataSource={current.warehouses}
            columns={[
              { title: copy.participatingColumns.warehouse, dataIndex: 'warehouseName', render: (value: string | null, row) => value || row.warehouseCode },
              { title: copy.participatingColumns.weight, dataIndex: 'weightGrams', align: 'right', render: (value: number) => gramsToTonnes(value) },
            ]}
          />
        </section>

        <section className="billing-drawer-section">
          <div className="billing-drawer-section-title">{copy.trips}</div>
          <Table
            size="small"
            rowKey="tripId"
            pagination={false}
            scroll={{ x: 620 }}
            dataSource={current.trips}
            columns={[
              { title: copy.tripColumns.trip, dataIndex: 'tripNo', render: (value: string | null) => value || '—' },
              { title: copy.tripColumns.order, dataIndex: 'orderNo', render: (value: string | null) => value || '—' },
              { title: copy.tripColumns.warehouse, dataIndex: 'warehouseName', render: (value: string | null, row) => value || row.warehouseCode },
              { title: copy.tripColumns.containerNo, dataIndex: 'containerNo', render: (value: string | null) => value || '—' },
              { title: copy.tripColumns.type, dataIndex: 'containerType', render: (value: string | null) => containerTypeText(value) },
              { title: copy.tripColumns.weight, dataIndex: 'weightGrams', align: 'right', render: (value: number) => gramsToTonnes(value) },
            ]}
          />
        </section>

        <section className="billing-drawer-section">
          <div className="billing-drawer-section-title">{copy.attribution}</div>
          <dl className="billing-preview-meta">
            <div>
              <dt>{copy.currentWarehouse}</dt>
              <dd>
                {current.chargedWarehouseCode
                  ? current.warehouses.find((item) => item.warehouseCode === current.chargedWarehouseCode)?.warehouseName ||
                    current.warehouses.find((item) => item.warehouseCode === current.chargedWarehouseCode)?.warehouseCode ||
                    copy.pendingDesignation
                  : copy.pendingDesignation}
              </dd>
            </div>
            <div>
              <dt>{copy.originalAmount}</dt>
              <dd>
                <Money value={originalAmount} />
              </dd>
            </div>
            <div>
              <dt>{copy.newAmount}</dt>
              <dd>
                <Money value={changedAmount} />
              </dd>
            </div>
            <div>
              <dt>{copy.difference}</dt>
              <dd>
                <Money value={updated && originalAmount && changedAmount ? subtractAmounts(changedAmount, originalAmount) : null} />
              </dd>
            </div>
            {reasonText ? (
              <div>
                <dt>{copy.chooseReason}</dt>
                <dd>{reasonText}</dd>
              </div>
            ) : null}
          </dl>
          {editable ? (
            <div className="billing-stack-tight">
              <div className="billing-form-grid">
                <label className="billing-field">
                  <span className="billing-field-label">{copy.chooseWarehouse}</span>
                  <Select<string>
                    value={warehouseCode}
                    onChange={(value) => {
                      setWarehouseCode(value);
                      setError(null);
                    }}
                    disabled={!admin}
                    placeholder={copy.onlyParticipating}
                    options={current.warehouses.map((item) => ({
                      value: item.warehouseCode,
                      label: item.warehouseName || item.warehouseCode,
                    }))}
                  />
                </label>
                <label className="billing-field">
                  <span className="billing-field-label">{copy.chooseReason}</span>
                  <Input
                    value={reason}
                    onChange={(event) => {
                      setReason(event.target.value);
                      setError(null);
                    }}
                    disabled={!admin}
                    maxLength={200}
                  />
                </label>
              </div>
              <HintTooltip title={assignDisabledReason ?? ''}>
                <span className="billing-disabled-wrap">
                  <Button
                    type="primary"
                    disabled={Boolean(assignDisabledReason)}
                    loading={assign.isPending}
                    onClick={submit}
                  >
                    {copy.assign}
                  </Button>
                </span>
              </HintTooltip>
            </div>
          ) : (
            <Alert type="info" showIcon title={copy.billedReadonly} />
          )}
        </section>
      </div>
    </Drawer>
  );
}
