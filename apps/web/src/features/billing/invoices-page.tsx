import { useEffect, useState } from 'react';
import { App, Button, DatePicker, Drawer, Dropdown, Form, Select, Skeleton, Table } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import type { ColumnsType } from 'antd/es/table';
import type { MenuProps } from 'antd';
import { FileTextOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from '@umijs/max';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import { PageShell } from '../../components/ui/PageShell';
import { EmptyState, StatusTag } from '../../components/ui';
import { OverflowText } from '../../components/OverflowText';
import { RequestError } from '../../components/RequestError';
import { useIsAdmin } from '../auth/role-gate';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { downloadBillingExcel, getInvoice } from './api';
import { useInvoicePreview, useInvoices, useInvalidateBilling } from './keys';
import { billingCopy as t } from './copy';
import {
  algorithmLabel,
  invoiceStatusLabels,
  invoiceStatusText,
  invoiceStatusTone,
  invoiceVersionText,
  monthRangeText,
  precisionLabel,
  roundingScopeLabel,
} from './model';
import type { InvoiceDetail, InvoiceListItem } from './schema';
import {
  Money,
  OwnerPicker,
  SectionCard,
  WarehousePicker,
  billingErrorText,
  useWarehouseDirectory,
} from './shared';
import { BillingPrintTrigger } from './billing-print-panel';
import { InvoiceDetailDrawer } from './invoice-detail-drawer';
import { InvoiceCorrectDrawer } from './invoice-correct-modal';
import { PublicPreview } from './public-preview';

interface FilterFields {
  ownerCode?: string;
  monthRange?: [Dayjs | null, Dayjs | null] | null;
  warehouseCode?: string;
  status?: string;
  version?: string;
}

export function InvoicesPage() {
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const [form] = Form.useForm<FilterFields>();
  const { byCode: ownerByCode } = useOwnerDirectory();
  const { warehouses } = useWarehouseDirectory();
  const invalidate = useInvalidateBilling();

  const page = Math.max(1, Number(search.get('page') ?? '1') || 1);
  const pageSize = Math.max(1, Number(search.get('pageSize') ?? '20') || 20);
  const ownerCode = search.get('ownerCode') ?? '';
  const fromMonth = search.get('fromMonth') ?? '';
  const toMonth = search.get('toMonth') ?? '';
  const warehouseCode = search.get('warehouseCode') ?? '';
  const status = search.get('status') ?? '';
  const version = search.get('version') ?? '';
  const invoiceIdParam = search.get('invoiceId') ?? '';
  const query = {
    ...(ownerCode ? { ownerCode } : {}),
    ...(fromMonth ? { fromMonth } : {}),
    ...(toMonth ? { toMonth } : {}),
    ...(warehouseCode ? { warehouseCode } : {}),
    ...(status ? { status } : {}),
    ...(version ? { version } : {}),
    page,
    pageSize,
  };
  const invoices = useInvoices(query);

  const [detailId, setDetailId] = useState<string | null>(invoiceIdParam || null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [correctDetail, setCorrectDetail] = useState<InvoiceDetail | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [correctLoadingId, setCorrectLoadingId] = useState<string | null>(null);
  const preview = useInvoicePreview(previewId, Boolean(previewId));

  const searchKey = search.toString();
  useEffect(() => {
    form.setFieldsValue({
      ownerCode: ownerCode || undefined,
      monthRange: fromMonth || toMonth ? [fromMonth ? dayjs(`${fromMonth}-01`) : null, toMonth ? dayjs(`${toMonth}-01`) : null] : null,
      warehouseCode: warehouseCode || undefined,
      status: status || undefined,
      version: version || undefined,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey, form]);
  useEffect(() => {
    setDetailId(invoiceIdParam || null);
  }, [invoiceIdParam]);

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
      fromMonth: values.monthRange?.[0]?.format('YYYY-MM'),
      toMonth: values.monthRange?.[1]?.format('YYYY-MM'),
      warehouseCode: values.warehouseCode || undefined,
      status: values.status || undefined,
      version: values.version || undefined,
      invoiceId: undefined,
    });
  }

  function resetFilters() {
    form.setFieldsValue({
      ownerCode: undefined,
      monthRange: null,
      warehouseCode: undefined,
      status: undefined,
      version: undefined,
    });
    setSearch({ pageSize: String(pageSize) });
  }

  function closeDetail() {
    setDetailId(null);
    if (invoiceIdParam) updateSearch({ invoiceId: undefined }, false);
  }

  async function exportRow(row: InvoiceListItem) {
    if (!row.hasExcelTemplate) return;
    setExportingId(row.id);
    try {
      const fileName = await downloadBillingExcel(row.id, row.invoiceNo, row.versionNo);
      void message.success(t.invoices.actions.exportExcelSuccess(fileName));
      await invalidate();
    } catch (caught) {
      void message.error(billingErrorText(caught, t.invoices.actions.exportExcelDisabled));
    } finally {
      setExportingId(null);
    }
  }

  async function openCorrect(row: InvoiceListItem) {
    if (!admin || !row.isCurrent) return;
    setCorrectLoadingId(row.id);
    try {
      const detail = await getInvoice(row.id);
      setCorrectDetail(detail);
    } catch (caught) {
      void message.error(billingErrorText(caught, t.common.loadFailed));
    } finally {
      setCorrectLoadingId(null);
    }
  }

  function moreItems(row: InvoiceListItem): MenuProps['items'] {
    const excelReason = row.hasExcelTemplate ? null : t.invoices.actions.exportExcelDisabled;
    const correctReason = !admin
      ? t.invoices.actions.correctDisabledOperator
      : !row.isCurrent
        ? t.invoices.actions.correctDisabledHistory
        : null;
    return [
      {
        key: 'excel',
        disabled: !row.hasExcelTemplate || exportingId === row.id,
        label: (
          <HintTooltip title={excelReason ?? t.invoices.actions.exportExcelHint}>
            <span>
              {t.invoices.actions.exportExcel}
              {excelReason ? `（${excelReason}）` : ''}
            </span>
          </HintTooltip>
        ),
      },
      {
        key: 'correct',
        danger: true,
        disabled: Boolean(correctReason) || correctLoadingId === row.id,
        label: (
          <HintTooltip title={correctReason ?? ''}>
            <span>
              {t.invoices.actions.correct}
              {correctReason ? `（${correctReason}）` : ''}
            </span>
          </HintTooltip>
        ),
      },
    ];
  }

  const filtered = Boolean(ownerCode || fromMonth || toMonth || warehouseCode || status || version);
  const columns: ColumnsType<InvoiceListItem> = [
    {
      title: t.invoices.columns.invoiceNo,
      dataIndex: 'invoiceNo',
      width: 132,
      fixed: 'left',
      render: (value: string) => <span className="billing-nowrap">{value}</span>,
    },
    {
      title: t.invoices.columns.owner,
      key: 'owner',
      width: 92,
      render: (_, row) => row.ownerName || ownerByCode.get(row.ownerCode)?.name || '—',
    },
    {
      title: t.invoices.columns.months,
      key: 'months',
      width: 112,
      render: (_, row) => monthRangeText(row.fromMonth, row.toMonth),
    },
    {
      title: t.invoices.columns.warehouses,
      key: 'warehouses',
      width: 104,
      render: (_, row) =>
        row.warehouseNames.length ? (
          <OverflowText text={row.warehouseNames.join('、')} />
        ) : (
          '—'
        ),
    },
    { title: t.invoices.columns.algorithm, key: 'algorithm', width: 74, render: (_, row) => algorithmLabel(row.algorithm) },
    { title: t.invoices.columns.version, key: 'version', width: 92, render: (_, row) => invoiceVersionText(row) },
    {
      title: t.invoices.columns.precisionScope,
      key: 'precisionScope',
      width: 104,
      render: (_, row) => `${precisionLabel(row.precision)} / ${roundingScopeLabel(row.roundingScope)}`,
    },
    {
      title: t.invoices.columns.finalReceivable,
      dataIndex: 'finalReceivable',
      width: 100,
      align: 'right',
      render: (value: string) => <Money value={value} strong />,
    },
    {
      title: t.invoices.columns.status,
      key: 'status',
      width: 88,
      render: (_, row) => (
        <StatusTag status={invoiceStatusText(row)} type={invoiceStatusTone[row.status] ?? 'default'} />
      ),
    },
    {
      title: t.invoices.columns.confirmed,
      key: 'confirmed',
      width: 128,
      render: (_, row) => (
        <div className="billing-agent-note">
          <span>{row.confirmedBy || '—'}</span>
          <span className="billing-muted">{row.confirmedAt || '—'}</span>
        </div>
      ),
    },
    {
      title: t.invoices.columns.action,
      key: 'action',
      width: 232,
      fixed: 'right',
      render: (_, row) => {
        const printTarget = {
          id: row.id,
          invoiceNo: row.invoiceNo,
          versionNo: row.versionNo,
          ownerCode: row.ownerCode,
          ownerName: row.ownerName || ownerByCode.get(row.ownerCode)?.name || '—',
          confirmed: row.status === 'confirmed' || row.status === 'superseded',
        };
        return (
          <div className="billing-row-actions">
            <Button type="link" size="small" onClick={() => setDetailId(row.id)}>
              {t.invoices.actions.detail}
            </Button>
            <Button type="link" size="small" onClick={() => setPreviewId(row.id)}>
              {t.invoices.actions.preview}
            </Button>
            <BillingPrintTrigger
              target={printTarget}
              label={t.invoices.actions.print}
              type="link"
              size="small"
              testId={`invoice-print-${row.id}`}
            />
            <Dropdown
              trigger={['click']}
              menu={{
                items: moreItems(row),
                onClick: ({ key }) => {
                  if (key === 'excel') void exportRow(row);
                  if (key === 'correct') void openCorrect(row);
                },
              }}
            >
              <Button type="link" size="small" loading={correctLoadingId === row.id || exportingId === row.id}>
                {t.invoices.actions.more}
              </Button>
            </Dropdown>
          </div>
        );
      },
    },
  ];

  const errorText = invoices.isError ? billingErrorText(invoices.error, t.common.loadFailed) : null;
  const emptyText = filtered ? t.invoices.emptyFiltered : t.invoices.empty;

  return (
    <PageShell title={t.invoices.title} icon={<FileTextOutlined aria-hidden />} description={t.invoices.description}>
      <div className="billing-page" data-testid="billing-invoices-page">
        <SectionCard className="billing-filter-card">
          <Form form={form} layout="vertical" onFinish={applyFilters} className="billing-filter-bar" data-testid="invoice-filters">
            <Form.Item name="ownerCode" label={t.invoices.filters.owner} style={{ marginBottom: 0, minWidth: 200 }}>
              <OwnerPicker placeholder={`${t.common.all}${t.common.owner}`} />
            </Form.Item>
            <Form.Item name="monthRange" label="期间" style={{ marginBottom: 0 }}>
              <DatePicker.RangePicker picker="month" allowEmpty={[true, true]} placeholder={[t.invoices.filters.fromMonth, t.invoices.filters.toMonth]} />
            </Form.Item>
            <Form.Item name="warehouseCode" label={t.invoices.filters.warehouse} style={{ marginBottom: 0, minWidth: 180 }}>
              <WarehousePicker warehouses={warehouses} placeholder={t.common.allWarehouses} />
            </Form.Item>
            <Form.Item name="status" label={t.invoices.filters.status} style={{ marginBottom: 0, minWidth: 150 }}>
              <Select
                allowClear
                placeholder={t.invoices.filters.allStatus}
                options={[
                  { value: 'confirmed', label: invoiceStatusLabels.confirmed },
                  { value: 'superseded', label: invoiceStatusLabels.superseded },
                ]}
              />
            </Form.Item>
            <Form.Item name="version" label={t.invoices.filters.version} style={{ marginBottom: 0, minWidth: 150 }}>
              <Select
                allowClear
                placeholder={t.invoices.filters.allVersion}
                options={[
                  { value: 'original', label: '原版' },
                  { value: 'corrected', label: '更正版' },
                  { value: 'current', label: '当前有效' },
                  { value: 'history', label: '历史版本' },
                ]}
              />
            </Form.Item>
            <div className="billing-filter-actions">
              <Button htmlType="submit">{t.common.query}</Button>
              <Button onClick={resetFilters}>{t.common.reset}</Button>
            </div>
          </Form>
        </SectionCard>

        <SectionCard>
          {errorText ? (
            <RequestError
              error={invoices.error}
              title={errorText}
              action={
                <Button size="small" onClick={() => void invoices.refetch()}>
                  {t.common.retry}
                </Button>
              }
            />
          ) : invoices.isLoading && !invoices.data ? (
            <Table<InvoiceListItem> loading columns={columns} dataSource={[]} rowKey="id" scroll={{ x: 1258 }} pagination={false} />
          ) : invoices.data && invoices.data.items.length === 0 ? (
            <div className="billing-empty-wrap">
              <EmptyState
                description={
                  <span>
                    {emptyText}
                    {!filtered ? ` ${t.invoices.emptyHint}` : ''}
                  </span>
                }
                action={
                  filtered ? (
                    <Button size="small" onClick={resetFilters}>
                      {t.invoices.clearFilters}
                    </Button>
                  ) : (
                    <Button size="small" onClick={() => navigate('/billing/settlement')}>
                      {t.settlement.title}
                    </Button>
                  )
                }
              />
            </div>
          ) : (
            <Table<InvoiceListItem>
              rowKey="id"
              size="small"
              loading={invoices.isFetching}
              columns={columns}
              dataSource={invoices.data?.items ?? []}
              scroll={{ x: 1258 }}
              pagination={{
                current: invoices.data?.page ?? page,
                pageSize: invoices.data?.pageSize ?? pageSize,
                total: invoices.data?.total ?? 0,
                showSizeChanger: true,
                pageSizeOptions: [10, 20, 50],
                showTotal: (total) => `共 ${total} 条`,
                onChange: (nextPage, nextSize) =>
                  updateSearch({ page: String(nextPage), pageSize: String(nextSize) }, false),
              }}
              data-testid="invoice-table"
            />
          )}
        </SectionCard>
      </div>

      <Drawer
        open={Boolean(previewId)}
        width={760}
        title={t.invoices.preview.title}
        onClose={() => setPreviewId(null)}
        destroyOnHidden
        styles={{ body: { overflowY: 'auto' } }}
        footer={
          <div className="billing-drawer-footer">
            <Button onClick={() => setPreviewId(null)}>{t.common.close}</Button>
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

      <InvoiceDetailDrawer invoiceId={detailId} onClose={closeDetail} />
      <InvoiceCorrectDrawer
        detail={correctDetail}
        onClose={() => setCorrectDetail(null)}
        onDone={(created) => {
          setCorrectDetail(null);
          setDetailId(created.id);
          updateSearch({ invoiceId: created.id }, false);
        }}
      />
    </PageShell>
  );
}
