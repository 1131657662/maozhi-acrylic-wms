import { useEffect, useState } from 'react';
import { Alert, App, Button, Drawer, Skeleton, Table, Tabs, Tag } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import { DownloadOutlined } from '@ant-design/icons';
import { useIsAdmin } from '../auth/role-gate';
import { RequestError } from '../../components/RequestError';
import { EmptyState, StatusTag } from '../../components/ui';
import { downloadBillingExcel } from './api';
import { useInvoice, useInvoicePreview } from './keys';
import { billingCopy as t } from './copy';
import {
  algorithmLabel,
  formatDecimal,
  formatQuantity,
  invoiceStatusText,
  invoiceStatusTone,
  invoiceVersionText,
  monthRangeText,
  precisionLabel,
  roundingScopeLabel,
} from './model';
import type { BillingLine, BillingSummaryRow, InvoiceDetail } from './schema';
import { GuardedButton, Money, billingErrorText, useWarehouseDirectory } from './shared';
import { PublicPreview } from './public-preview';
import { BillingPrintTrigger } from './billing-print-panel';
import { InvoiceCorrectDrawer } from './invoice-correct-modal';

function summaryColumns() {
  const copy = t.settlement.summaryColumns;
  return [
    { title: copy.warehouse, dataIndex: 'warehouseName', width: 120, render: (value: string | null, row: BillingSummaryRow) => value || row.warehouseCode },
    { title: copy.month, dataIndex: 'month', width: 84 },
    { title: copy.feeItem, dataIndex: 'label', width: 150 },
    { title: copy.quantity, dataIndex: 'quantity', width: 96, align: 'right' as const, render: (value: string) => formatQuantity(value) },
    { title: copy.unit, dataIndex: 'unit', width: 60 },
    { title: copy.unitPrice, dataIndex: 'unitPrice', width: 96, align: 'right' as const, render: (value: string | null) => formatDecimal(value) },
    { title: copy.amount, dataIndex: 'displayAmount', width: 116, align: 'right' as const, render: (value: string) => <Money value={value} /> },
  ];
}

function lineColumns() {
  const copy = t.settlement.linesColumns;
  return [
    { title: copy.warehouse, dataIndex: 'warehouseName', width: 110, render: (value: string | null, row: BillingLine) => value || row.warehouseCode },
    { title: copy.month, dataIndex: 'month', width: 82 },
    { title: copy.model, dataIndex: 'productModel', width: 86, render: (value: string | null) => value || '—' },
    { title: copy.feeItem, dataIndex: 'label', width: 120 },
    { title: copy.description, dataIndex: 'description', width: 160, render: (value: string | null) => value || '—' },
    { title: copy.quantity, dataIndex: 'quantity', width: 88, align: 'right' as const },
    { title: copy.unit, dataIndex: 'unit', width: 56 },
    { title: copy.unitPrice, dataIndex: 'unitPrice', width: 88, align: 'right' as const, render: (value: string | null) => formatDecimal(value) },
    { title: copy.amount, dataIndex: 'displayAmount', width: 110, align: 'right' as const, render: (value: string) => <Money value={value} /> },
  ];
}

function DetailBody({
  detail,
  onSwitchVersion,
}: {
  detail: InvoiceDetail;
  onSwitchVersion: (id: string) => void;
}) {
  const copy = t.invoices.detail;
  const { byCode: warehouseByCode } = useWarehouseDirectory();
  const extras = detail.publicPreview.extras;
  const auditColumns = copy.auditColumns;
  return (
    <div className="billing-stack" data-testid="invoice-detail-body">
      <div className="billing-tag-row">
        <StatusTag status={invoiceStatusText(detail)} type={invoiceStatusTone[detail.status] ?? 'default'} />
        <Tag>{invoiceVersionText(detail)}</Tag>
        {detail.isOriginal ? <Tag>原版</Tag> : <Tag color="warning">更正版</Tag>}
        {detail.isCurrent ? <Tag color="success">当前有效</Tag> : <Tag>历史版本</Tag>}
        {detail.sourceChanged ? <Tag color="warning">来源已变化</Tag> : null}
      </div>
      {detail.sourceChanged ? <Alert type="warning" showIcon title={copy.sourceChanged} /> : null}

      <div className="billing-stat-grid">
        <div className="billing-stat">
          <span className="billing-stat-label">{copy.originalReceivable}</span>
          <span className="billing-stat-value">
            <Money value={detail.previousFinalReceivable} strong />
          </span>
        </div>
        <div className="billing-stat">
          <span className="billing-stat-label">{copy.delta}</span>
          <span className="billing-stat-value">
            <Money value={detail.deltaAmount} strong />
          </span>
        </div>
        <div className="billing-stat">
          <span className="billing-stat-label">{copy.finalReceivable}</span>
          <span className="billing-stat-value">
            <Money value={detail.finalReceivable} strong />
          </span>
        </div>
        <div className="billing-stat">
          <span className="billing-stat-label">{copy.rounding}</span>
          <span className="billing-stat-value">
            <Money value={detail.roundingAdjustment} strong />
          </span>
        </div>
      </div>

      <section className="billing-drawer-section">
        <div className="billing-drawer-section-title">{copy.versionChain}</div>
        <div className="billing-tag-row" data-testid="invoice-version-chain">
          {detail.versionChain.length === 0 ? (
            <Tag>{invoiceVersionText(detail)}</Tag>
          ) : (
            detail.versionChain.map((version) => (
              <Button
                key={version.id}
                size="small"
                type={version.id === detail.id ? 'primary' : 'default'}
                onClick={() => version.id !== detail.id && onSwitchVersion(version.id)}
              >
                {`v${version.versionNo} · ${version.statusLabel ?? (version.status === 'confirmed' ? '当前有效' : '已被更正')}`}
              </Button>
            ))
          )}
        </div>
      </section>

      <section className="billing-drawer-section">
        <div className="billing-drawer-section-title">{copy.scope}</div>
        <dl className="billing-preview-meta">
          <div>
            <dt>{copy.owner}</dt>
            <dd>{detail.ownerName || detail.publicPreview.ownerName}</dd>
          </div>
          <div>
            <dt>{copy.warehouses}</dt>
            <dd>{detail.warehouseNames.length ? detail.warehouseNames.join('、') : '—'}</dd>
          </div>
          <div>
            <dt>{copy.months}</dt>
            <dd>{monthRangeText(detail.fromMonth, detail.toMonth)}</dd>
          </div>
          <div>
            <dt>{copy.algorithm}</dt>
            <dd>{algorithmLabel(detail.algorithm)}</dd>
          </div>
          <div>
            <dt>{copy.precision}</dt>
            <dd>{precisionLabel(detail.precision)}</dd>
          </div>
          <div>
            <dt>{copy.roundingScope}</dt>
            <dd>{roundingScopeLabel(detail.roundingScope)}</dd>
          </div>
          <div>
            <dt>{copy.confirmedBy}</dt>
            <dd>{detail.confirmedBy || '—'}</dd>
          </div>
          <div>
            <dt>{copy.confirmedAt}</dt>
            <dd>{detail.confirmedAt || '—'}</dd>
          </div>
          <div>
            <dt>{copy.templateVersion}</dt>
            <dd>{copy.templateVersionValue(detail.templateExcel?.version)}</dd>
          </div>
          {detail.reason ? (
            <div>
              <dt>{copy.reason}</dt>
              <dd>{detail.reason}</dd>
            </div>
          ) : null}
        </dl>
      </section>

      <Tabs
        data-testid="invoice-detail-tabs"
        items={[
          {
            key: 'summary',
            label: copy.tabs.summary,
            children:
              detail.summary.length === 0 ? (
                <EmptyState description={copy.noSummary} />
              ) : (
                <Table<BillingSummaryRow>
                  size="small"
                  rowKey={(row, index) => `${row.warehouseCode}-${row.month}-${row.feeItem}-${index ?? 0}`}
                  columns={summaryColumns()}
                  dataSource={detail.summary}
                  pagination={false}
                  scroll={{ x: 760 }}
                />
              ),
          },
          {
            key: 'lines',
            label: copy.tabs.lines,
            children:
              detail.lines.length === 0 ? (
                <EmptyState description={copy.noLines} />
              ) : (
                <Table<BillingLine>
                  size="small"
                  rowKey="lineNo"
                  columns={lineColumns()}
                  dataSource={detail.lines}
                  pagination={false}
                  scroll={{ x: 900 }}
                />
              ),
          },
          {
            key: 'extras',
            label: copy.tabs.extras,
            children: (
              <div className="billing-stack-tight">
                <h4 className="billing-section-title">{t.invoices.preview.extras}</h4>
                {extras.length === 0 ? (
                  <span className="billing-muted">{copy.noExtras}</span>
                ) : (
                  <Table
                    size="small"
                    rowKey={(row, index) => `${row.occurredOn}-${row.name}-${index ?? 0}`}
                    pagination={false}
                    scroll={{ x: 560 }}
                    dataSource={extras}
                    columns={[
                      { title: t.settlement.extrasColumns.occurredOn, dataIndex: 'occurredOn', width: 112 },
                      { title: t.settlement.extrasColumns.allocationMonth, dataIndex: 'allocationMonth', width: 96, render: (value: string | null) => value || '—' },
                      { title: t.settlement.extrasColumns.name, dataIndex: 'name', width: 140 },
                      { title: t.settlement.extrasColumns.description, dataIndex: 'description', render: (value: string | null) => value || '—' },
                      { title: t.settlement.extrasColumns.amount, dataIndex: 'amount', width: 112, align: 'right' as const, render: (value: string) => <Money value={value} /> },
                    ]}
                  />
                )}
                <h4 className="billing-section-title">{copy.events}</h4>
                {detail.sources.events.length === 0 ? (
                  <span className="billing-muted">{copy.noExtras}</span>
                ) : (
                  <Table
                    size="small"
                    rowKey="eventId"
                    pagination={false}
                    dataSource={detail.sources.events}
                    columns={[
                      { title: '事项编号', dataIndex: 'eventNo', width: 140, render: (value: string | null) => value || '—' },
                      { title: t.settlement.extrasColumns.occurredOn, dataIndex: 'occurredOn', width: 110, render: (value: string | null) => value || '—' },
                      { title: t.settlement.extrasColumns.name, dataIndex: 'name', width: 140, render: (value: string | null) => value || '—' },
                      { title: t.settlement.extrasColumns.amount, dataIndex: 'amount', width: 112, align: 'right' as const, render: (value: string | null) => <Money value={value} /> },
                    ]}
                  />
                )}
              </div>
            ),
          },
          {
            key: 'containers',
            label: copy.tabs.containers,
            children:
              detail.sources.containerCharges.length === 0 ? (
                <EmptyState description={copy.noContainers} />
              ) : (
                <Table
                  size="small"
                  rowKey="containerChargeId"
                  pagination={false}
                  dataSource={detail.sources.containerCharges}
                  columns={[
                    { title: copy.containerColumns.containerNo, dataIndex: 'normalizedContainerNo', width: 160, render: (value: string | null) => value || '—' },
                    {
                      title: copy.containerColumns.warehouse,
                      dataIndex: 'warehouseCode',
                      render: (value: string | null) => (value ? warehouseByCode.get(value)?.name ?? '仓库' : '—'),
                    },
                    { title: copy.containerColumns.amount, dataIndex: 'amount', width: 120, align: 'right' as const, render: (value: string | null) => <Money value={value} /> },
                  ]}
                />
              ),
          },
          {
            key: 'audit',
            label: copy.tabs.audit,
            children:
              detail.auditSummary.length === 0 ? (
                <span className="billing-muted">{copy.noAudit}</span>
              ) : (
                <Table
                  size="small"
                  rowKey={(row, index) => `${row.action}-${index ?? 0}`}
                  pagination={false}
                  dataSource={detail.auditSummary}
                  columns={[
                    { title: auditColumns.action, dataIndex: 'actionLabel', width: 150 },
                    { title: auditColumns.actor, dataIndex: 'actor', width: 100 },
                    { title: auditColumns.time, dataIndex: 'createdAt', width: 180 },
                    { title: auditColumns.summary, dataIndex: 'summary', render: (value: string | null) => value || '—' },
                  ]}
                />
              ),
          },
        ]}
      />
    </div>
  );
}

export function InvoiceDetailDrawer({
  invoiceId,
  onClose,
}: {
  invoiceId: string | null;
  onClose: () => void;
}) {
  const copy = t.invoices.detail;
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const [detailId, setDetailId] = useState<string | null>(invoiceId);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [correctOpen, setCorrectOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const detail = useInvoice(invoiceId ? detailId ?? invoiceId : null);
  const preview = useInvoicePreview(previewOpen ? detail.data?.id ?? null : null, previewOpen);

  useEffect(() => {
    setDetailId(invoiceId);
    setPreviewOpen(false);
    setCorrectOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoiceId]);

  const data = detail.data;
  const printTarget = data
    ? {
        id: data.id,
        invoiceNo: data.invoiceNo,
        versionNo: data.versionNo,
        ownerCode: data.ownerCode,
        ownerName: data.ownerName ?? data.publicPreview.ownerName,
        confirmed: data.status === 'confirmed' || data.status === 'superseded',
      }
    : null;

  async function exportExcel() {
    if (!data) return;
    setExporting(true);
    try {
      const fileName = await downloadBillingExcel(data.id, data.invoiceNo, data.versionNo);
      void message.success(t.invoices.actions.exportExcelSuccess(fileName));
    } catch (caught) {
      void message.error(billingErrorText(caught, t.invoices.actions.exportExcelDisabled));
    } finally {
      setExporting(false);
    }
  }

  const correctReason = !admin
    ? t.invoices.actions.correctDisabledOperator
    : data && !data.isCurrent
      ? t.invoices.actions.correctDisabledHistory
      : null;

  return (
    <>
      <Drawer
        open={Boolean(invoiceId)}
        width={920}
        title={
          data ? (
            <span className="billing-tag-row">
              <span>{`${copy.title} · ${data.invoiceNo}`}</span>
              <Tag>{`v${data.versionNo}`}</Tag>
              <StatusTag status={invoiceStatusText(data)} type={invoiceStatusTone[data.status] ?? 'default'} />
            </span>
          ) : (
            copy.title
          )
        }
        onClose={onClose}
        destroyOnHidden
        styles={{ body: { overflowY: 'auto' } }}
        footer={
          <div className="billing-drawer-footer">
            <Button onClick={() => setPreviewOpen(true)} disabled={!data} data-testid="invoice-detail-preview">
              {copy.preview}
            </Button>
            <HintTooltip title={data && !data.hasExcelTemplate ? t.invoices.actions.exportExcelDisabled : ''}>
              <span className="billing-disabled-wrap">
                <Button
                  icon={<DownloadOutlined aria-hidden />}
                  loading={exporting}
                  disabled={!data?.hasExcelTemplate}
                  onClick={() => void exportExcel()}
                  data-testid="invoice-detail-excel"
                >
                  {copy.exportExcel}
                </Button>
              </span>
            </HintTooltip>
            {printTarget ? (
              <BillingPrintTrigger target={printTarget} label={copy.print} type="default" size="middle" testId="invoice-detail-print" />
            ) : null}
            <GuardedButton
              danger
              reason={correctReason}
              onClick={() => setCorrectOpen(true)}
              data-testid="invoice-detail-correct"
            >
              {copy.correct}
            </GuardedButton>
          </div>
        }
      >
        {detail.isLoading && !data ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : detail.isError ? (
          <RequestError
            error={detail.error}
            title={copy.loadFailed}
            action={
              <Button size="small" onClick={() => void detail.refetch()}>
                {t.common.retry}
              </Button>
            }
          />
        ) : data ? (
          <DetailBody
            detail={data}
            onSwitchVersion={(id) => {
              setDetailId(id);
            }}
          />
        ) : null}
      </Drawer>

      <Drawer
        open={previewOpen && Boolean(data)}
        width={760}
        title={t.invoices.preview.title}
        onClose={() => setPreviewOpen(false)}
        destroyOnHidden
        styles={{ body: { overflowY: 'auto' } }}
        footer={
          <div className="billing-drawer-footer">
            <Button onClick={() => setPreviewOpen(false)}>{t.common.close}</Button>
          </div>
        }
      >
        {preview.isLoading ? (
          <Skeleton active paragraph={{ rows: 8 }} />
        ) : preview.isError ? (
          <RequestError error={preview.error} title={t.invoices.preview.title} />
        ) : preview.data ? (
          <PublicPreview snapshot={preview.data} title={t.invoices.preview.title} testId="invoice-public-preview" />
        ) : null}
      </Drawer>

      <InvoiceCorrectDrawer
        detail={correctOpen ? data ?? null : null}
        onClose={() => setCorrectOpen(false)}
        onDone={(created) => {
          setCorrectOpen(false);
          setDetailId(created.id);
        }}
      />
    </>
  );
}
