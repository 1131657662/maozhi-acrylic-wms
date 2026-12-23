import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Drawer, Select, Tag } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { AccountBookOutlined, CalculatorOutlined, PlusOutlined } from '@ant-design/icons';
import { useNavigate } from '@umijs/max';
import { PageShell } from '../../components/ui/PageShell';
import { EmptyState, StatusTag } from '../../components/ui';
import { useIsAdmin } from '../auth/role-gate';
import { useBillingSettings } from './keys';
import { previewSettlement } from './api';
import { billingCopy as t } from './copy';
import {
  algorithmLabel,
  anomalyLocation,
  anomalySeverityLabels,
  anomalyTarget,
  lastCompletedMonth,
  precisionLabel,
  roundingScopeLabel,
  sumAmounts,
} from './model';
import type {
  BillingAlgorithm,
  BillingPrecision,
  BillingRoundingScope,
  DraftInvoice,
  SettlementConfirmResult,
  SettlementPreview,
} from './schema';
import { GuardedButton, Money, OwnerPicker, SectionCard, billingErrorText } from './shared';
import { SettlementTabs } from './settlement-result';
import { SettlementConfirmModal } from './settlement-confirm';
import { PublicPreview } from './public-preview';
import { FeeFormDrawer, type FeeFormSeed } from './fee-form-drawer';

type TabKey = 'summary' | 'detail' | 'compare' | 'extras';

function signatureOf(
  ownerCode: string | undefined,
  fromMonth: string,
  toMonth: string,
  algorithm: string,
  precision: number,
  roundingScope: string,
): string {
  return [ownerCode ?? '', fromMonth, toMonth, algorithm, precision, roundingScope].join('|');
}

function TrialPreviewDrawer({
  invoices,
  open,
  onClose,
}: {
  invoices: DraftInvoice[];
  open: boolean;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [open]);
  const invoice = invoices[Math.min(index, Math.max(invoices.length - 1, 0))];
  const copy = t.settlement.preview;
  return (
    <Drawer
      open={open}
      width={760}
      title={copy.title}
      onClose={onClose}
      destroyOnHidden
      styles={{ body: { overflowY: 'auto' } }}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={onClose}>{copy.close}</Button>
        </div>
      }
    >
      <div className="billing-drawer-body" data-testid="settlement-public-preview">
        <Alert type="info" showIcon title={copy.hint} />
        {invoices.length > 1 ? (
          <label className="billing-field">
            <span className="billing-field-label">选择要预览的费用单范围</span>
            <Select<number>
              value={index}
              onChange={setIndex}
              options={invoices.map((item, itemIndex) => ({
                value: itemIndex,
                label: item.warehouseNames.join('、') || `第 ${itemIndex + 1} 张`,
              }))}
            />
          </label>
        ) : null}
        {invoice ? <PublicPreview snapshot={invoice.publicPreview} title={copy.title} /> : <EmptyState description={t.settlement.noSummary} />}
      </div>
    </Drawer>
  );
}

export function SettlementPage() {
  const admin = useIsAdmin();
  const navigate = useNavigate();
  const { message } = App.useApp();
  const defaultMonth = lastCompletedMonth();
  const [ownerCode, setOwnerCode] = useState<string | undefined>(undefined);
  const [monthRange, setMonthRange] = useState<[Dayjs | null, Dayjs | null] | null>([
    dayjs(`${defaultMonth}-01`),
    dayjs(`${defaultMonth}-01`),
  ]);
  const [algorithm, setAlgorithm] = useState<BillingAlgorithm>('tonnage');
  const [precision, setPrecision] = useState<BillingPrecision>(2);
  const [roundingScope, setRoundingScope] = useState<BillingRoundingScope>('split');
  const [result, setResult] = useState<SettlementPreview | null>(null);
  const [resultSignature, setResultSignature] = useState<string | null>(null);
  const [tab, setTab] = useState<TabKey>('summary');
  const [trialError, setTrialError] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feeOpen, setFeeOpen] = useState(false);
  const [feeSeed, setFeeSeed] = useState<FeeFormSeed | undefined>(undefined);
  const appliedFor = useRef<string | null>(null);

  const settings = useBillingSettings(ownerCode);
  useEffect(() => {
    if (!ownerCode) {
      appliedFor.current = null;
      return;
    }
    if (!settings.data || appliedFor.current === ownerCode) return;
    appliedFor.current = ownerCode;
    setAlgorithm(settings.data.settings.defaultAlgorithm);
    setPrecision(settings.data.settings.precision);
    setRoundingScope(settings.data.settings.roundingScope);
  }, [ownerCode, settings.data]);

  const fromMonth = monthRange?.[0]?.format('YYYY-MM') ?? '';
  const toMonth = monthRange?.[1]?.format('YYYY-MM') ?? '';
  const currentSignature = signatureOf(ownerCode, fromMonth, toMonth, algorithm, precision, roundingScope);
  const stale = Boolean(result) && resultSignature !== currentSignature;
  const settingsReason =
    ownerCode && !settings.isLoading && !settings.isSuccess ? '货主计费设置加载失败，当前选项以页面显示为准' : null;

  const trial = useMutation({
    mutationFn: () => {
      if (!ownerCode || !fromMonth || !toMonth) throw new Error('incomplete');
      return previewSettlement({ ownerCode, fromMonth, toMonth, algorithm, precision, roundingScope });
    },
    onSuccess: (data) => {
      setResult(data);
      setResultSignature(currentSignature);
      setTab('summary');
      setTrialError(null);
    },
    onError: (caught) => {
      setTrialError(billingErrorText(caught, '试算失败，请稍后重试'));
    },
  });

  function runTrial() {
    if (!ownerCode || !fromMonth || !toMonth) {
      message.warning(t.settlement.criteriaIncomplete);
      return;
    }
    setTrialError(null);
    trial.mutate();
  }

  const visibleResult = result && !stale ? result : null;
  const selected = visibleResult?.selected;
  const anomalies = visibleResult ? (visibleResult.anomalies.length ? visibleResult.anomalies : visibleResult.selected.anomalies) : [];
  const blocking = anomalies.filter((item) => item.severity === 'blocking');
  const warnings = anomalies.filter((item) => item.severity === 'warning');
  const surchargeTotal = useMemo(
    () =>
      sumAmounts(
        (selected?.summary ?? [])
          .filter((row) => row.feeItem === 'surcharge' || row.feeItem.startsWith('surcharge') || row.label.includes('附加'))
          .map((row) => row.displayAmount),
      ),
    [selected],
  );
  const hasBillableRows = Boolean(selected && (selected.summary.length > 0 || selected.invoices.length > 0));
  const confirmReason = !admin
    ? t.settlement.confirm.operatorReason
    : !visibleResult
      ? t.settlement.staleConfirm
      : !visibleResult.canConfirm
        ? `${t.settlement.confirm.blockedPrefix}${blocking[0]?.message ?? t.settlement.incompleteHint}`
        : null;

  function goTarget(to: string) {
    if (!result) return;
    navigate(`${to}${to.includes('?') ? '&' : '?'}ownerCode=${encodeURIComponent(result.ownerCode)}`);
  }

  function onConfirmed(confirmed: SettlementConfirmResult) {
    setConfirmOpen(false);
    const target = confirmed.invoices[0]?.id;
    navigate(target ? `/billing/invoices?invoiceId=${encodeURIComponent(target)}` : '/billing/invoices');
  }

  return (
    <PageShell
      title={t.settlement.title}
      icon={<CalculatorOutlined aria-hidden />}
      description={t.settlement.description}
      actions={
        <>
          <Button
            icon={<PlusOutlined aria-hidden />}
            onClick={() => {
              setFeeSeed(ownerCode ? { ownerCode } : undefined);
              setFeeOpen(true);
            }}
            data-testid="settlement-new-fee"
          >
            {t.settlement.newFee}
          </Button>
          <Button
            icon={<AccountBookOutlined aria-hidden />}
            onClick={() => navigate(`/billing/settings${ownerCode ? `?ownerCode=${encodeURIComponent(ownerCode)}` : ''}`)}
          >
            {t.settlement.openSettings}
          </Button>
        </>
      }
    >
      <div className="billing-page" data-testid="billing-settlement-page">
        <SectionCard title={t.settlement.criteriaTitle} testId="settlement-criteria">
          <div className="billing-filter-bar">
            <label className="billing-field">
              <span className="billing-field-label">{t.settlement.owner}</span>
              <OwnerPicker
                value={ownerCode}
                onChange={(value) => {
                  setOwnerCode(value);
                  setTrialError(null);
                }}
                allowClear={false}
                style={{ minWidth: 200 }}
              />
            </label>
            <label className="billing-field">
              <span className="billing-field-label">{t.settlement.monthRange}</span>
              <DatePicker.RangePicker
                picker="month"
                value={monthRange}
                onChange={(value) => setMonthRange(value as [Dayjs | null, Dayjs | null] | null)}
                disabledDate={(current) => current.format('YYYY-MM') >= dayjs().format('YYYY-MM')}
                placeholder={[t.settlement.monthRangePlaceholder[0], t.settlement.monthRangePlaceholder[1]]}
                allowClear={false}
              />
            </label>
            <label className="billing-field">
              <span className="billing-field-label">{t.settlement.algorithm}</span>
              <Select<BillingAlgorithm>
                value={algorithm}
                onChange={setAlgorithm}
                loading={settings.isFetching}
                style={{ minWidth: 130 }}
                options={[
                  { value: 'tonnage', label: algorithmLabel('tonnage') },
                  { value: 'model', label: algorithmLabel('model') },
                ]}
              />
            </label>
            <label className="billing-field">
              <span className="billing-field-label">{t.settlement.roundingScope}</span>
              <Select<BillingRoundingScope>
                value={roundingScope}
                onChange={setRoundingScope}
                style={{ minWidth: 110 }}
                options={[
                  { value: 'split', label: roundingScopeLabel('split') },
                  { value: 'merge', label: roundingScopeLabel('merge') },
                ]}
              />
            </label>
            <label className="billing-field">
              <span className="billing-field-label">{t.settlement.precision}</span>
              <Select<BillingPrecision>
                value={precision}
                onChange={setPrecision}
                style={{ minWidth: 120 }}
                options={([0, 1, 2] as const).map((value) => ({ value, label: precisionLabel(value) }))}
              />
            </label>
            <div className="billing-filter-actions">
              <Button onClick={runTrial} loading={trial.isPending} data-testid="settlement-trial">
                {trial.isPending ? t.settlement.trialLoading : t.settlement.trial}
              </Button>
            </div>
          </div>
          <p className="billing-hint" style={{ marginTop: 8, marginBottom: 0 }}>
            {t.settlement.monthRangeHint}
          </p>
          {settingsReason ? (
            <Alert type="warning" showIcon title={settingsReason} style={{ marginTop: 8 }} />
          ) : null}
        </SectionCard>

        {trialError ? (
          <Alert type="error" showIcon title={trialError} style={{ marginTop: 16 }} />
        ) : null}
        {stale && result ? (
          <Alert type="warning" showIcon title={t.settlement.staleResult} style={{ marginTop: 16 }} data-testid="settlement-stale" />
        ) : null}

        {!visibleResult ? (
          <SectionCard className="billing-result-empty">
            <EmptyState
              description={
                <span data-testid="settlement-empty">
                  {t.settlement.emptyTitle}：{t.settlement.emptyHint}
                </span>
              }
            />
          </SectionCard>
        ) : (
          <>
            {!visibleResult.canConfirm || !hasBillableRows ? (
              <Alert
                type={hasBillableRows ? 'error' : 'warning'}
                showIcon
                title={hasBillableRows ? t.settlement.incompleteTitle : '本次范围内没有可计费的数据'}
                description={hasBillableRows ? t.settlement.incompleteHint : t.settlement.emptyHint}
                style={{ marginTop: 16 }}
              />
            ) : null}
            {hasBillableRows ? (
              <>
                <div className="billing-stat-grid" style={{ marginTop: 16 }} data-testid="settlement-stats">
                  <div className="billing-stat">
                    <span className="billing-stat-label">{t.settlement.cards.subtotal}</span>
                    <span className="billing-stat-value">
                      <Money value={visibleResult.totals.displaySubtotal} strong />
                    </span>
                  </div>
                  <div className="billing-stat">
                    <span className="billing-stat-label">{t.settlement.cards.rounding}</span>
                    <span className="billing-stat-value">
                      <Money value={visibleResult.totals.roundingAdjustment} strong />
                    </span>
                  </div>
                  <div className="billing-stat">
                    <span className="billing-stat-label">{t.settlement.cards.surcharge}</span>
                    <span className="billing-stat-value">
                      <Money value={surchargeTotal} strong />
                    </span>
                  </div>
                  <div className="billing-stat">
                    <span className="billing-stat-label">{t.settlement.cards.receivable}</span>
                    <span className="billing-stat-value">
                      <Money value={visibleResult.totals.finalReceivable} strong />
                    </span>
                  </div>
                </div>

                <SectionCard
                  title={
                    <span className="billing-tag-row">
                      <span>{t.settlement.anomalyTitle}</span>
                      {blocking.length ? <StatusTag status={t.settlement.blockingCount(blocking.length)} type="error" /> : null}
                      {warnings.length ? <StatusTag status={t.settlement.warningCount(warnings.length)} type="warning" /> : null}
                    </span>
                  }
                  className="billing-anomaly-card"
                  testId="settlement-anomalies"
                >
                  {anomalies.length === 0 ? (
                    <span className="billing-muted">{t.settlement.anomalyEmpty}</span>
                  ) : (
                    <div className="billing-anomaly-list">
                      {anomalies.map((anomaly, index) => {
                        const target = anomalyTarget(anomaly);
                        return (
                          <div
                            key={`${anomaly.code}-${index}`}
                            className={
                              anomaly.severity === 'blocking'
                                ? 'billing-anomaly-item billing-anomaly-item--blocking'
                                : 'billing-anomaly-item'
                            }
                          >
                            <div className="billing-anomaly-main">
                              <span className={`billing-anomaly-severity billing-anomaly-severity--${anomaly.severity}`}>
                                {anomalySeverityLabels[anomaly.severity] ?? anomaly.severity}
                              </span>
                              <span>{anomaly.message}</span>
                              {anomalyLocation(anomaly) ? (
                                <span className="billing-anomaly-location">（{anomalyLocation(anomaly)}）</span>
                              ) : null}
                              {anomaly.action ? <Tag>{anomaly.action}</Tag> : null}
                            </div>
                            {target ? (
                              <Button type="link" size="small" onClick={() => goTarget(target.to)}>
                                {target.label}
                              </Button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </SectionCard>
              </>
            ) : null}

            {hasBillableRows ? (
              <SectionCard title={t.settlement.resultTitle}>
                <SettlementTabs preview={visibleResult} activeKey={tab} onChange={setTab} />
              </SectionCard>
            ) : (
              <SectionCard>
                <EmptyState
                  description={t.settlement.emptyHint}
                  action={
                    <Button size="small" onClick={() => goTarget('/billing/settings')}>
                      {t.settlement.openSettings}
                    </Button>
                  }
                />
              </SectionCard>
            )}

            <div className="billing-action-bar" data-testid="settlement-action-bar">
              <div className="billing-action-summary">
                <span>{t.settlement.cards.receivable}</span>
                <span className="billing-action-total">
                  <Money value={visibleResult.totals.finalReceivable} strong />
                </span>
                {!visibleResult.canConfirm ? <StatusTag status={t.settlement.incompleteTitle} type="error" /> : null}
              </div>
              <div className="billing-action-buttons">
                <Button
                  onClick={() => setPreviewOpen(true)}
                  disabled={!hasBillableRows || !visibleResult.selected.invoices.length}
                  data-testid="settlement-preview"
                >
                  {t.settlement.preview.action}
                </Button>
                {admin ? (
                  <HintTooltip title={confirmReason ?? ''}>
                    <span className="billing-disabled-wrap">
                      <Button
                        type="primary"
                        disabled={Boolean(confirmReason) || !hasBillableRows}
                        onClick={() => setConfirmOpen(true)}
                        data-testid="settlement-confirm"
                      >
                        {t.settlement.confirm.action}
                      </Button>
                    </span>
                  </HintTooltip>
                ) : (
                  <GuardedButton type="primary" reason={confirmReason} data-testid="settlement-confirm">
                    {t.settlement.confirm.action}
                  </GuardedButton>
                )}
              </div>
              {confirmReason ? <span className="billing-hint billing-full-width">{confirmReason}</span> : null}
            </div>
          </>
        )}
      </div>

      <TrialPreviewDrawer
        invoices={visibleResult?.selected.invoices ?? []}
        open={previewOpen && Boolean(visibleResult)}
        onClose={() => setPreviewOpen(false)}
      />
      <SettlementConfirmModal
        preview={visibleResult}
        open={confirmOpen && Boolean(visibleResult)}
        onClose={() => setConfirmOpen(false)}
        onConfirmed={onConfirmed}
      />
      <FeeFormDrawer
        open={feeOpen}
        seed={feeSeed}
        onClose={() => setFeeOpen(false)}
        onSaved={() => {
          setFeeOpen(false);
          setResult(null);
          setResultSignature(null);
        }}
      />
    </PageShell>
  );
}
