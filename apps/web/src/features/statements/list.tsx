import { useState } from 'react';
import { App, Button, DatePicker, Form, Select, Space, Table } from 'antd';
import type { TableProps } from 'antd';
import { FileTextOutlined } from '@ant-design/icons';
import { Link, useNavigate, useSearchParams } from '@umijs/max';
import dayjs, { type Dayjs } from 'dayjs';
import {
  listTime,
  periodOf,
  shanghaiToday,
  statementStatusLabels,
  type StatementPrintResult,
  type StatementSummary,
} from '@wms/contracts';
import { PageContainer } from '@ant-design/pro-components';
import { EmptyState, StatusTag } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { useIsAdmin } from '../auth/role-gate';
import { fontSize, spacing } from '../../theme/design-tokens';
import { statementCopy as t, STATEMENT_UI } from './copy';
import { StatementError, statementErrorMessage } from './error';
import { StatementGenerateModal } from './generate-modal';
import { usePrintStatement, useStatements } from './keys';
import { StatementOwnerFilter } from './owner-filter';
import { StatementPrintModal } from './print';
import './statements.css';

const STATUS_OPTIONS = [
  { value: 'original', label: statementStatusLabels.original },
  { value: 'correction', label: statementStatusLabels.correction },
];

interface FilterValues {
  period: Dayjs;
  ownerCode?: string;
  status?: string;
}

export function StatementList() {
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const [form] = Form.useForm<FilterValues>();
  const currentPeriod = periodOf(shanghaiToday());
  const period = search.get('period') ?? currentPeriod;
  const ownerCode = search.get('ownerCode') ?? '';
  const status = search.get('status') ?? '';
  const page = Number(search.get('page') ?? '1');
  const pageSize = Number(search.get('pageSize') ?? String(STATEMENT_UI.listPageSize));
  const params: Record<string, string> = {
    period,
    page: String(page),
    pageSize: String(pageSize),
    ...(ownerCode ? { ownerCode } : {}),
    ...(status ? { status } : {}),
  };
  const query = useStatements(params);
  const print = usePrintStatement();
  const [printed, setPrinted] = useState<StatementPrintResult | null>(null);
  const [generating, setGenerating] = useState(false);

  function applyFilters(values: FilterValues) {
    setSearch({
      period: values.period.format('YYYY-MM'),
      page: '1',
      pageSize: String(pageSize),
      ...(values.ownerCode ? { ownerCode: values.ownerCode } : {}),
      ...(values.status ? { status: values.status } : {}),
    });
  }

  function resetFilters() {
    form.setFieldsValue({ period: dayjs(`${currentPeriod}-01`), ownerCode: undefined, status: undefined });
    setSearch({ period: currentPeriod, page: '1', pageSize: String(pageSize) });
  }

  async function reprint(row: StatementSummary) {
    try {
      setPrinted(await print.mutateAsync(row.statementId));
    } catch (error) {
      void message.error(statementErrorMessage(error));
    }
  }

  return (
    <PageContainer
      title={
        <span
          data-testid="statement-page-title"
          style={{ alignItems: 'center', display: 'inline-flex', gap: spacing[4] }}
        >
          <FileTextOutlined style={{ fontSize: fontSize.cardTitle }} />
          {t.title}
        </span>
      }
      className="business-list"
      content={t.description}
      extra={
        admin ? (
          <Button type="primary" onClick={() => setGenerating(true)}>
            {t.generate}
          </Button>
        ) : null
      }
    >
      <div className="statement-section">
        <Form<FilterValues>
          form={form}
          layout="inline"
          className="statement-filters"
          initialValues={{ period: dayjs(`${period}-01`), ownerCode, status }}
          onFinish={applyFilters}
        >
          <Form.Item name="period" label={t.filters.period}>
            <DatePicker picker="month" format="YYYY-MM" allowClear={false} />
          </Form.Item>
          <Form.Item name="ownerCode" label={t.filters.owner}>
            <StatementOwnerFilter placeholder={t.filters.allOwners} />
          </Form.Item>
          <Form.Item name="status" label={t.filters.status}>
            <Select allowClear placeholder={t.filters.allStatuses} options={STATUS_OPTIONS} style={{ minWidth: 140 }} />
          </Form.Item>
          <Space>
            <Button htmlType="submit">{t.filters.query}</Button>
            <Button onClick={resetFilters}>{t.filters.reset}</Button>
          </Space>
        </Form>
        {query.error ? (
          <RequestError
            error={query.error}
            retry={query.refetch}
            title={t.listFailed}
            description={statementErrorMessage(query.error)}
          />
        ) : (
          <div className="statement-table-scroll">
            <Table<StatementSummary>
              rowKey="statementId"
              dataSource={query.data?.items ?? []}
              loading={query.isFetching}
              size="middle"
              tableLayout="fixed"
              scroll={{ x: 1680 }}
              pagination={{
                current: page,
                pageSize,
                total: query.data?.total,
                showSizeChanger: false,
                showTotal: (total) => t.total(total),
                onChange: (nextPage) =>
                  setSearch({ ...Object.fromEntries(search.entries()), page: String(nextPage), pageSize: String(pageSize) }),
              }}
              locale={{
                emptyText: (
                  <EmptyState
                    description={ownerCode || status ? t.emptyFiltered : admin ? t.empty : t.emptyReadOnly}
                  />
                ),
              }}
              columns={columns({ reprint })}
            />
          </div>
        )}
      </div>
      {generating ? (
        <StatementGenerateModal
          open
          initialPeriod={period}
          onClose={() => setGenerating(false)}
          onView={(id) => navigate(`/statements/${id}`)}
        />
      ) : null}
      {printed ? <StatementPrintModal result={printed} onClose={() => setPrinted(null)} /> : null}
      {print.error ? <StatementError error={print.error} title={t.print.failed} /> : null}
    </PageContainer>
  );
}

function columns({ reprint }: { reprint: (row: StatementSummary) => void }): TableProps<StatementSummary>['columns'] {
  return [
    {
      title: t.columns.number,
      dataIndex: 'statementNo',
      width: 170,
      fixed: 'left',
      render: (_, row) => (
        <Link to={`/statements/${row.statementId}`} data-testid="statement-number">
          {row.statementNo}
        </Link>
      ),
    },
    { title: t.columns.owner, dataIndex: 'ownerName', width: 160 },
    { title: t.columns.period, dataIndex: 'period', width: 100 },
    {
      title: t.columns.version,
      dataIndex: 'version',
      width: 90,
      render: (_, row) => <span data-testid="statement-version">{t.versionText(row.version)}</span>,
    },
    {
      title: t.columns.status,
      dataIndex: 'status',
      width: 100,
      render: (_, row) => (
        <StatusTag
          status={statementStatusLabels[row.status]}
          type={row.status === 'original' ? 'processing' : 'warning'}
        />
      ),
    },
    {
      title: t.columns.generatedAt,
      dataIndex: 'generatedAt',
      width: 170,
      render: (value) => listTime(value),
    },
    { title: t.columns.generatedBy, dataIndex: 'generatedByName', width: 120 },
    {
      title: t.columns.inbound,
      width: 160,
      align: 'right',
      render: (_, row) => t.quantity(row.totals.inbound.packages, row.totals.inbound.weightGrams),
    },
    {
      title: t.columns.outbound,
      width: 160,
      align: 'right',
      render: (_, row) => (
        <span data-testid="statement-outbound-total">
          {t.quantity(row.totals.outbound.packages, row.totals.outbound.weightGrams)}
        </span>
      ),
    },
    {
      title: t.columns.versionCount,
      dataIndex: 'versionCount',
      width: 90,
      align: 'right',
      render: (value) => t.versionCount(value),
    },
    {
      title: t.columns.actions,
      key: 'actions',
      width: 130,
      fixed: 'right',
      render: (_, row) => (
        <Space size={spacing[4]}>
          <Link to={`/statements/${row.statementId}`}>{t.view}</Link>
          <Button type="link" size="small" onClick={() => reprint(row)}>
            {t.reprint}
          </Button>
        </Space>
      ),
    },
  ];
}
