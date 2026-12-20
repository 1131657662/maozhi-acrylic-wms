import { useState } from 'react';
import { Alert, Button, Table, Tabs, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { RequestError } from '../../components/RequestError';
import { EmptyState, StatusTag } from '../../components/ui';
import { useContainerCharges } from './keys';
import { billingCopy as t } from './copy';
import {
  algorithmLabel,
  baselineCoverageLabels,
  containerStatusLabels,
  containerStatusTone,
  containerTypeText,
  formatAmount,
  formatDecimal,
  formatQuantity,
  monthEnd,
  monthStart,
  precisionLabel,
  roundingScopeLabel,
  subtractAmounts,
} from './model';
import type { BillingLine, BillingSummaryRow, ContainerCharge, SettlementPreview, VariantResult } from './schema';
import { Money, billingErrorText } from './shared';
import { ContainerChargeDrawer } from './container-drawer';

type TabKey = 'summary' | 'detail' | 'compare' | 'extras';

function summaryColumns(): ColumnsType<BillingSummaryRow> {
  const copy = t.settlement.summaryColumns;
  return [
    { title: copy.warehouse, dataIndex: 'warehouseName', width: 120, render: (value: string | null, row) => value || row.warehouseCode },
    { title: copy.month, dataIndex: 'month', width: 84 },
    { title: copy.feeItem, dataIndex: 'label', width: 150 },
    { title: copy.quantity, dataIndex: 'quantity', width: 100, align: 'right', render: (value: string) => formatQuantity(value) },
    { title: copy.unit, dataIndex: 'unit', width: 64 },
    { title: copy.unitPrice, dataIndex: 'unitPrice', width: 96, align: 'right', render: (value: string | null) => formatDecimal(value) },
    { title: copy.amount, dataIndex: 'displayAmount', width: 120, align: 'right', render: (value: string) => <Money value={value} /> },
  ];
}

function lineColumns(showWarehouse = true): ColumnsType<BillingLine> {
  const copy = t.settlement.linesColumns;
  return [
    ...(showWarehouse
      ? [{ title: copy.warehouse, dataIndex: 'warehouseName', width: 110, render: (value: string | null, row: BillingLine) => value || row.warehouseCode }]
      : []),
    { title: copy.month, dataIndex: 'month', width: 82 },
    { title: copy.model, dataIndex: 'productModel', width: 86, render: (value: string | null) => value || '—' },
    { title: copy.feeItem, dataIndex: 'label', width: 120 },
    { title: copy.description, dataIndex: 'description', width: 160, render: (value: string | null) => value || '—' },
    { title: copy.quantity, dataIndex: 'quantity', width: 88, align: 'right' },
    { title: copy.unit, dataIndex: 'unit', width: 56 },
    { title: copy.unitPrice, dataIndex: 'unitPrice', width: 88, align: 'right', render: (value: string | null) => formatDecimal(value) },
    { title: copy.amount, dataIndex: 'displayAmount', width: 110, align: 'right', render: (value: string) => <Money value={value} /> },
  ];
}

function SummaryTab({ preview }: { preview: SettlementPreview }) {
  const rows = preview.selected.summary;
  if (rows.length === 0) return <EmptyState description={t.settlement.noSummary} />;
  return (
    <Table<BillingSummaryRow>
      size="small"
      rowKey={(row, index) => `${row.warehouseCode}-${row.month}-${row.feeItem}-${index ?? 0}`}
      columns={summaryColumns()}
      dataSource={rows}
      pagination={false}
      scroll={{ x: 760 }}
      expandable={{
        rowExpandable: (row) =>
          preview.selected.lines.some(
            (line) => line.warehouseCode === row.warehouseCode && line.month === row.month && line.feeItem === row.feeItem,
          ),
        expandedRowRender: (row) => {
          const lines = preview.selected.lines.filter(
            (line) => line.warehouseCode === row.warehouseCode && line.month === row.month && line.feeItem === row.feeItem,
          );
          return (
            <div className="billing-stack-tight" data-testid="settlement-summary-detail">
              <span className="billing-hint">{t.settlement.expandHint}</span>
              <Table<BillingLine>
                size="small"
                rowKey="lineNo"
                columns={lineColumns(false)}
                dataSource={lines}
                pagination={false}
                scroll={{ x: 700 }}
                locale={{ emptyText: t.settlement.noLines }}
              />
            </div>
          );
        },
      }}
      data-testid="settlement-summary-table"
    />
  );
}

function DetailTab({ preview }: { preview: SettlementPreview }) {
  const copy = t.settlement;
  const [charge, setCharge] = useState<ContainerCharge | null>(null);
  const charges = useContainerCharges(
    {
      ownerCode: preview.ownerCode,
      fromDate: monthStart(preview.fromMonth),
      toDate: monthEnd(preview.toMonth),
      page: 1,
      pageSize: 50,
    },
    true,
  );
  const cc = copy.container;
  return (
    <div className="billing-stack">
      <section>
        <h4 className="billing-section-title">{copy.baselineTitle}</h4>
        <Table
          size="small"
          rowKey={(row) => `${row.warehouseCode}-${row.month}`}
          pagination={false}
          scroll={{ x: 640 }}
          dataSource={preview.baselineStatus}
          locale={{ emptyText: '暂无基线覆盖信息' }}
          columns={[
            { title: copy.baselineColumns.warehouse, dataIndex: 'warehouseName', render: (value: string | null, row) => value || row.warehouseCode },
            { title: copy.baselineColumns.month, dataIndex: 'month', width: 88 },
            {
              title: copy.baselineColumns.status,
              dataIndex: 'status',
              width: 132,
              render: (value: string) => (
                <Tag color={value === 'covered' ? 'success' : value === 'not_covering' || value === 'before_opening' ? 'error' : 'warning'}>
                  {baselineCoverageLabels[value] ?? '待确认'}
                </Tag>
              ),
            },
            { title: copy.baselineColumns.effectiveFrom, dataIndex: 'effectiveFrom', width: 112, render: (value: string | null) => value || '—' },
            { title: copy.baselineColumns.message, dataIndex: 'message', render: (value: string | null) => value || '—' },
          ]}
        />
      </section>
      <section>
        <h4 className="billing-section-title">{copy.tabs.detail}</h4>
        {preview.selected.lines.length === 0 ? (
          <EmptyState description={copy.noLines} />
        ) : (
          <Table<BillingLine>
            size="small"
            rowKey="lineNo"
            columns={lineColumns(true)}
            dataSource={preview.selected.lines}
            pagination={false}
            scroll={{ x: 900 }}
            data-testid="settlement-lines-table"
          />
        )}
      </section>
      <section>
        <h4 className="billing-section-title">{cc.title}</h4>
        {charges.isError ? (
          <RequestError
            error={charges.error}
            title={billingErrorText(charges.error, t.common.loadFailed)}
            action={<Button size="small" onClick={() => void charges.refetch()}>{t.common.retry}</Button>}
          />
        ) : (
          <Table<ContainerCharge>
            size="small"
            rowKey="id"
            loading={charges.isLoading}
            pagination={false}
            scroll={{ x: 900 }}
            dataSource={charges.data?.items ?? []}
            locale={{ emptyText: cc.empty }}
            columns={[
              { title: cc.columns.businessDate, dataIndex: 'businessDate', width: 104 },
              { title: cc.columns.containerNo, key: 'containerNo', width: 140, render: (_, row) => row.containerNos.join('、') || '—' },
              { title: cc.columns.type, dataIndex: 'containerType', width: 80, render: (value: string | null) => containerTypeText(value) },
              {
                title: cc.columns.warehouses,
                key: 'warehouses',
                width: 150,
                render: (_, row) => row.warehouses.map((item) => item.warehouseName || item.warehouseCode).join('、') || '—',
              },
              {
                title: cc.columns.chargeWarehouse,
                key: 'chargeWarehouse',
                width: 140,
                render: (_, row) =>
                  row.chargedWarehouseCode
                    ? row.warehouses.find((item) => item.warehouseCode === row.chargedWarehouseCode)?.warehouseName ||
                      row.chargedWarehouseCode
                    : cc.pendingDesignation,
              },
              {
                title: cc.columns.amount,
                dataIndex: 'amount',
                width: 106,
                align: 'right',
                render: (value: string | null) => <Money value={value} />,
              },
              {
                title: cc.columns.status,
                key: 'status',
                width: 130,
                render: (_, row) => (
                  <StatusTag status={containerStatusLabels[row.status] ?? '状态待确认'} type={containerStatusTone[row.status] ?? 'default'} />
                ),
              },
              {
                title: cc.columns.action,
                key: 'action',
                width: 108,
                render: (_, row) => (
                  <Button type="link" size="small" onClick={() => setCharge(row)}>
                    {cc.open}
                  </Button>
                ),
              },
            ]}
            data-testid="settlement-container-table"
          />
        )}
      </section>
      <ContainerChargeDrawer charge={charge} onClose={() => setCharge(null)} onAssigned={() => void charges.refetch()} />
    </div>
  );
}

function VariantCard({ variant, title }: { variant: VariantResult; title: string }) {
  const copy = t.settlement.compare;
  return (
    <div className="billing-compare-card" data-testid={`settlement-variant-${variant.algorithm}`}>
      <div className="billing-compare-head">
        <span>{title}</span>
        <StatusTag
          status={variant.canConfirm ? copy.confirmable : copy.blocked}
          type={variant.canConfirm ? 'success' : 'error'}
        />
      </div>
      <div className="billing-compare-stats">
        <div className="billing-compare-stat">
          <span className="billing-stat-label">{copy.subtotal}</span>
          <Money value={variant.totals.displaySubtotal} />
        </div>
        <div className="billing-compare-stat">
          <span className="billing-stat-label">{copy.rounding}</span>
          <Money value={variant.totals.roundingAdjustment} />
        </div>
        <div className="billing-compare-stat">
          <span className="billing-stat-label">{copy.receivable}</span>
          <Money value={variant.totals.finalReceivable} strong />
        </div>
      </div>
      <div className="billing-tag-row">
        <Tag>{algorithmLabel(variant.algorithm)}</Tag>
        <Tag>{precisionLabel(variant.precision)}</Tag>
        <Tag>{roundingScopeLabel(variant.roundingScope)}</Tag>
      </div>
      <p className="billing-hint">
        {copy.invoices}：{variant.invoices.map((invoice) => `${invoice.warehouseNames.join('、')} ${formatAmount(invoice.finalReceivable)}`).join('；') || '—'}
      </p>
      <Table<BillingSummaryRow>
        size="small"
        rowKey={(row, index) => `${row.warehouseCode}-${row.month}-${row.feeItem}-${index ?? 0}`}
        columns={summaryColumns()}
        dataSource={variant.summary}
        pagination={false}
        scroll={{ x: 520 }}
        locale={{ emptyText: t.settlement.noSummary }}
      />
    </div>
  );
}

function CompareTab({ preview }: { preview: SettlementPreview }) {
  const copy = t.settlement.compare;
  const tonnage = preview.variants.tonnage;
  const model = preview.variants.model;
  const diff = subtractAmounts(model.totals.finalReceivable, tonnage.totals.finalReceivable);
  return (
    <div className="billing-stack">
      <Alert type="info" showIcon title={copy.title} description={copy.hint} />
      <div className="billing-two-col">
        <VariantCard variant={tonnage} title={copy.tonnage} />
        <VariantCard variant={model} title={copy.model} />
      </div>
      <div className="billing-inline-field">
        <span>{copy.difference}：</span>
        <Money value={diff} strong />
        <span className="billing-hint">{copy.differenceHint}</span>
      </div>
    </div>
  );
}

function ExtrasTab({ preview }: { preview: SettlementPreview }) {
  const copy = t.settlement;
  const extras = preview.selected.invoices.flatMap((invoice) => invoice.publicPreview.extras);
  if (extras.length === 0) return <EmptyState description={copy.noExtras} />;
  return (
    <Table
      size="small"
      rowKey={(row, index) => `${row.occurredOn}-${row.name}-${index ?? 0}`}
      pagination={false}
      scroll={{ x: 620 }}
      dataSource={extras}
      columns={[
        { title: copy.extrasColumns.occurredOn, dataIndex: 'occurredOn', width: 112 },
        { title: copy.extrasColumns.allocationMonth, dataIndex: 'allocationMonth', width: 96, render: (value: string | null) => value || '—' },
        { title: copy.extrasColumns.name, dataIndex: 'name', width: 140 },
        { title: copy.extrasColumns.description, dataIndex: 'description', render: (value: string | null) => value || '—' },
        { title: copy.extrasColumns.amount, dataIndex: 'amount', width: 112, align: 'right', render: (value: string) => <Money value={value} /> },
      ]}
      data-testid="settlement-extras-table"
    />
  );
}

export function SettlementTabs({
  preview,
  activeKey,
  onChange,
}: {
  preview: SettlementPreview;
  activeKey: TabKey;
  onChange: (key: TabKey) => void;
}) {
  return (
    <Tabs
      activeKey={activeKey}
      onChange={(key) => onChange(key as TabKey)}
      data-testid="settlement-tabs"
      items={[
        { key: 'summary', label: t.settlement.tabs.summary, children: <SummaryTab preview={preview} /> },
        { key: 'detail', label: t.settlement.tabs.detail, children: <DetailTab preview={preview} /> },
        { key: 'compare', label: t.settlement.tabs.compare, children: <CompareTab preview={preview} /> },
        { key: 'extras', label: t.settlement.tabs.extras, children: <ExtrasTab preview={preview} /> },
      ]}
    />
  );
}
