import { useEffect, useState } from 'react';
import { useQueries } from '@tanstack/react-query';
import { Alert, App, Button, DatePicker, Form, Input, Table, Tabs, Tag } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import type { ColumnsType } from 'antd/es/table';
import { PlusOutlined, AccountBookOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from '@umijs/max';
import dayjs, { type Dayjs } from 'dayjs';
import { PageShell } from '../../components/ui/PageShell';
import { EmptyState, StatusTag } from '../../components/ui';
import { OverflowText } from '../../components/OverflowText';
import { RequestError } from '../../components/RequestError';
import { useIsAdmin } from '../auth/role-gate';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { billingKeys, useFeeEvents, useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import {
  feeEventEditable,
  feeEventStatusLabels,
  feeEventStatusTone,
  formatAmount,
  sourceTypeLabel,
} from './model';
import type { FeeEvent, FeeEventStatus } from './schema';
import { OwnerPicker, SectionCard, WarehousePicker, billingErrorText, useWarehouseDirectory } from './shared';
import { FeeFormDrawer, type FeeFormSeed } from './fee-form-drawer';
import { FeeDetailDrawer, FeePriceModal, FeeTransferModal } from './fee-dialogs';

const STATUS_TABS: { key: 'all' | FeeEventStatus; label: string }[] = [
  { key: 'all', label: t.fees.tabs.all },
  { key: 'pending_price', label: t.fees.tabs.pending_price },
  { key: 'pending_billing', label: t.fees.tabs.pending_billing },
  { key: 'transferred', label: t.fees.tabs.transferred },
  { key: 'billed', label: t.fees.tabs.billed },
];

interface FilterFields {
  ownerCode?: string;
  occurredRange?: [Dayjs | null, Dayjs | null] | null;
  q?: string;
  warehouseCode?: string;
  allocationMonth?: Dayjs | null;
}

function moneyOrPending(event: FeeEvent) {
  if (event.pricingState === 'pending_price' || event.receivable === null) {
    return (
      <HintTooltip title={t.fees.pendingPriceHint}>
        <Tag color="warning">{t.fees.pendingPrice}</Tag>
      </HintTooltip>
    );
  }
  return <span className="billing-text-right">{formatAmount(event.receivable)}</span>;
}

export function FeesPage() {
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const [form] = Form.useForm<FilterFields>();
  const { byCode: ownerByCode } = useOwnerDirectory();
  const { warehouses, byCode: warehouseByCode } = useWarehouseDirectory();
  const invalidate = useInvalidateBilling();

  const statusParam = search.get('status') ?? 'all';
  const status = STATUS_TABS.some((tab) => tab.key === statusParam) ? statusParam : 'all';
  const page = Math.max(1, Number(search.get('page') ?? '1') || 1);
  const pageSize = Math.max(1, Number(search.get('pageSize') ?? '20') || 20);
  const ownerCode = search.get('ownerCode') ?? '';
  const from = search.get('from') ?? '';
  const to = search.get('to') ?? '';
  const q = search.get('q') ?? '';
  const warehouseCode = search.get('warehouseCode') ?? '';
  const allocationMonth = search.get('allocationMonth') ?? '';
  const [advancedOpen, setAdvancedOpen] = useState(Boolean(warehouseCode || allocationMonth));

  const baseQuery = {
    ...(ownerCode ? { ownerCode } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(q ? { q } : {}),
    ...(warehouseCode ? { warehouseCode } : {}),
    ...(allocationMonth ? { allocationMonth } : {}),
  };
  const listQuery = { ...baseQuery, ...(status !== 'all' ? { status } : {}), page, pageSize };
  const events = useFeeEvents(listQuery);
  const countQueries = useQueries({
    queries: STATUS_TABS.map((tab) => ({
      ...billingKeys.feeEvents({
        ...baseQuery,
        ...(tab.key !== 'all' ? { status: tab.key } : {}),
        page: 1,
        pageSize: 1,
      }),
      staleTime: 10_000,
    })),
  });
  const countByKey = new Map(STATUS_TABS.map((tab, index) => [tab.key, countQueries[index]?.data?.total] as const));

  const [formState, setFormState] = useState<{ open: boolean; event: FeeEvent | null; seed?: FeeFormSeed }>({
    open: false,
    event: null,
  });
  const [detail, setDetail] = useState<FeeEvent | null>(null);
  const [priceTarget, setPriceTarget] = useState<FeeEvent | null>(null);
  const [transferTarget, setTransferTarget] = useState<FeeEvent | null>(null);

  const searchKey = search.toString();
  useEffect(() => {
    form.setFieldsValue({
      ownerCode: ownerCode || undefined,
      occurredRange: from || to ? [from ? dayjs(from) : null, to ? dayjs(to) : null] : null,
      q: q || '',
      warehouseCode: warehouseCode || undefined,
      allocationMonth: allocationMonth ? dayjs(`${allocationMonth}-01`) : null,
    });
    // URL 是筛选条件的唯一来源；仅在其变化时回填表单。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey, form]);

  function updateSearch(patch: Record<string, string | undefined>, resetPage = true) {
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries({ ...Object.fromEntries(search.entries()), ...patch })) {
      if (value) next[key] = value;
    }
    if (resetPage && !('page' in patch)) next.page = '1';
    if (!('pageSize' in patch)) next.pageSize = String(pageSize);
    setSearch(next);
  }

  function applyFilters(values: FilterFields) {
    updateSearch({
      ownerCode: values.ownerCode || undefined,
      from: values.occurredRange?.[0]?.format('YYYY-MM-DD'),
      to: values.occurredRange?.[1]?.format('YYYY-MM-DD'),
      q: values.q?.trim() || undefined,
      warehouseCode: values.warehouseCode || undefined,
      allocationMonth: values.allocationMonth?.format('YYYY-MM'),
    });
  }

  function resetFilters() {
    form.setFieldsValue({ ownerCode: undefined, occurredRange: null, q: '', warehouseCode: undefined, allocationMonth: null });
    const next: Record<string, string> = { pageSize: String(pageSize) };
    if (status !== 'all') next.status = status;
    setSearch(next);
  }

  const filtered = Boolean(ownerCode || from || to || q || warehouseCode || allocationMonth);
  const ownerName = (code: string) => ownerByCode.get(code)?.name ?? '—';
  const warehouseName = (code: string) => warehouseByCode.get(code)?.name ?? '—';

  const columns: ColumnsType<FeeEvent> = [
    { title: t.fees.columns.occurredOn, dataIndex: 'occurredOn', width: 104, fixed: 'left' },
    {
      title: t.fees.columns.ownerWarehouse,
      key: 'ownerWarehouse',
      width: 168,
      render: (_, row) => (
        <div className="billing-agent-note">
          <span className="billing-agent-note-main">{ownerName(row.ownerCode)}</span>
          <span className="billing-muted">{warehouseName(row.warehouseCode)}</span>
        </div>
      ),
    },
    { title: t.fees.columns.name, dataIndex: 'name', width: 130, render: (value: string) => <OverflowText text={value} /> },
    { title: t.fees.columns.reason, dataIndex: 'reason', width: 160, render: (value: string) => <OverflowText text={value} /> },
    {
      title: t.fees.columns.method,
      key: 'method',
      width: 150,
      render: (_, row) =>
        row.method === 'quantity_times_unit_price'
          ? t.fees.qtyPrice(row.quantity ?? '—', row.unit, row.unitPrice)
          : row.pricingState === 'pending_price'
            ? '—'
            : t.fees.fixedOnly,
    },
    {
      title: t.fees.columns.receivable,
      key: 'receivable',
      width: 112,
      align: 'right',
      render: (_, row) => moneyOrPending(row),
    },
    {
      title: t.fees.columns.pricing,
      key: 'pricing',
      width: 96,
      render: (_, row) => (
        <StatusTag status={feeEventStatusLabels[row.status]} type={feeEventStatusTone[row.status]} />
      ),
    },
    { title: t.fees.columns.allocationMonth, dataIndex: 'allocationMonth', width: 100 },
    {
      title: t.fees.columns.source,
      key: 'source',
      width: 148,
      render: (_, row) => (
        <div className="billing-agent-note">
          <span>{sourceTypeLabel(row.sourceType)}</span>
          {row.billedInvoice ? (
            <Button
              type="link"
              size="small"
              style={{ paddingInline: 0, height: 'auto' }}
              onClick={() =>
                navigate(`/billing/invoices?invoiceId=${encodeURIComponent(row.billedInvoice!.invoiceId ?? row.billedInvoice!.id)}`)
              }
            >
              {row.billedInvoice.invoiceNo} · v{row.billedInvoice.versionNo}
            </Button>
          ) : null}
        </div>
      ),
    },
    {
      title: t.fees.columns.externalNote,
      dataIndex: 'externalNote',
      width: 160,
      render: (value: string | null) => (value ? <OverflowText text={value} /> : '—'),
    },
    {
      title: t.fees.columns.action,
      key: 'action',
      width: 214,
      fixed: 'right',
      render: (_, row) => {
        const editable = feeEventEditable(row);
        const pending = row.status === 'pending_price';
        const transferable = row.status !== 'billed' && !row.billedInvoice;
        return (
          <div className="billing-row-actions">
            <Button type="link" size="small" onClick={() => setDetail(row)}>
              {t.fees.view}
            </Button>
            {editable ? (
              <Button type="link" size="small" onClick={() => setFormState({ open: true, event: row })}>
                {t.fees.edit}
              </Button>
            ) : null}
            {pending ? (
              admin ? (
                <Button type="link" size="small" onClick={() => setPriceTarget(row)}>
                  {t.fees.priceAction}
                </Button>
              ) : (
                <HintTooltip title={t.fees.operatorPriceReason}>
                  <span className="billing-disabled-wrap">
                    <Button type="link" size="small" disabled aria-disabled="true">
                      {t.fees.priceAction}
                    </Button>
                  </span>
                </HintTooltip>
              )
            ) : null}
            {transferable ? (
              admin ? (
                <Button type="link" size="small" onClick={() => setTransferTarget(row)}>
                  {t.fees.transferAction}
                </Button>
              ) : (
                <HintTooltip title={t.fees.operatorTransferReason}>
                  <span className="billing-disabled-wrap">
                    <Button type="link" size="small" disabled aria-disabled="true">
                      {t.fees.transferAction}
                    </Button>
                  </span>
                </HintTooltip>
              )
            ) : null}
          </div>
        );
      },
    },
  ];

  const errorText = events.isError ? billingErrorText(events.error, t.common.loadFailed) : null;
  const emptyText = filtered ? t.fees.empty.filtered : t.fees.empty[status as 'all' | FeeEventStatus];

  return (
    <PageShell
      title={t.fees.title}
      icon={<AccountBookOutlined aria-hidden />}
      description={t.fees.description}
      actions={
        <Button
          type="primary"
          icon={<PlusOutlined aria-hidden />}
          onClick={() => setFormState({ open: true, event: null })}
          data-testid="fee-create"
        >
          {t.fees.createAction}
        </Button>
      }
    >
      <div className="billing-page" data-testid="billing-fees-page">
        {!admin ? (
          <Alert type="info" showIcon title={t.common.operatorEditHint} style={{ marginBottom: 16 }} />
        ) : null}
        <SectionCard>
          <Tabs
            activeKey={status}
            onChange={(key) => updateSearch({ status: key === 'all' ? undefined : key })}
            items={STATUS_TABS.map((tab) => {
              const count = countByKey.get(tab.key);
              return {
                key: tab.key,
                label: `${tab.label} (${count ?? '…'})`,
              };
            })}
            tabBarStyle={{ marginBottom: 16 }}
            data-testid="fee-status-tabs"
          />
          <Form form={form} layout="vertical" onFinish={applyFilters} className="billing-filter-bar" data-testid="fee-filters">
            <Form.Item name="ownerCode" label={t.fees.filters.owner} style={{ marginBottom: 0, minWidth: 200 }}>
              <OwnerPicker placeholder={t.common.all + t.common.owner} />
            </Form.Item>
            <Form.Item name="occurredRange" label={t.fees.filters.dateRange} style={{ marginBottom: 0 }}>
              <DatePicker.RangePicker allowEmpty={[true, true]} />
            </Form.Item>
            <Form.Item name="q" label={t.fees.filters.q} style={{ marginBottom: 0, minWidth: 200 }}>
              <Input allowClear placeholder={t.fees.filters.qPlaceholder} />
            </Form.Item>
            {advancedOpen ? (
              <>
                <Form.Item name="warehouseCode" label={t.fees.filters.warehouse} style={{ marginBottom: 0, minWidth: 180 }}>
                  <WarehousePicker warehouses={warehouses} placeholder={t.common.allWarehouses} />
                </Form.Item>
                <Form.Item name="allocationMonth" label={t.fees.filters.allocationMonth} style={{ marginBottom: 0 }}>
                  <DatePicker picker="month" />
                </Form.Item>
              </>
            ) : null}
            <div className="billing-filter-actions">
              <Button htmlType="submit">{t.common.query}</Button>
              <Button onClick={resetFilters}>{t.common.reset}</Button>
              <Button type="link" onClick={() => setAdvancedOpen((value) => !value)} aria-expanded={advancedOpen}>
                {t.fees.filters.more}
              </Button>
            </div>
          </Form>
        </SectionCard>

        <SectionCard>
          {errorText ? (
            <div className="billing-stack-tight">
              <RequestError
                error={events.error}
                title={errorText}
                action={
                  <Button size="small" onClick={() => void events.refetch()}>
                    {t.common.retry}
                  </Button>
                }
              />
            </div>
          ) : events.isLoading && !events.data ? (
            <Table<FeeEvent> loading columns={columns} dataSource={[]} rowKey="id" scroll={{ x: 1460 }} pagination={false} />
          ) : events.data && events.data.items.length === 0 ? (
            <div className="billing-empty-wrap">
              <EmptyState
                description={emptyText}
                action={
                  filtered ? (
                    <Button size="small" onClick={resetFilters}>
                      {t.common.reset}
                    </Button>
                  ) : (
                    <Button size="small" type="primary" onClick={() => setFormState({ open: true, event: null })}>
                      {t.fees.createAction}
                    </Button>
                  )
                }
              />
            </div>
          ) : (
            <Table<FeeEvent>
              rowKey="id"
              size="small"
              loading={events.isFetching}
              columns={columns}
              dataSource={events.data?.items ?? []}
              scroll={{ x: 1460 }}
              pagination={{
                current: events.data?.page ?? page,
                pageSize: events.data?.pageSize ?? pageSize,
                total: events.data?.total ?? 0,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50],
                showTotal: (total) => `共 ${total} 条`,
                onChange: (nextPage, nextSize) =>
                  updateSearch({ page: String(nextPage), pageSize: String(nextSize) }, false),
              }}
              data-testid="fee-table"
            />
          )}
        </SectionCard>
      </div>

      <FeeFormDrawer
        open={formState.open}
        event={formState.event}
        seed={formState.seed}
        onClose={() => setFormState({ open: false, event: null })}
        onSaved={async () => {
          setFormState({ open: false, event: null });
          await invalidate();
          void message.success(t.common.saved);
        }}
      />
      <FeeDetailDrawer
        event={detail}
        onClose={() => setDetail(null)}
        onEdit={(row) => {
          setDetail(null);
          setFormState({ open: true, event: row });
        }}
      />
      <FeePriceModal event={priceTarget} onClose={() => setPriceTarget(null)} onDone={() => setPriceTarget(null)} />
      <FeeTransferModal
        event={transferTarget}
        onClose={() => setTransferTarget(null)}
        onDone={() => setTransferTarget(null)}
      />
    </PageShell>
  );
}
