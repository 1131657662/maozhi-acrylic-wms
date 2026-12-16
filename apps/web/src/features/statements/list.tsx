import { useRef, useState, type ReactNode } from 'react';
import { App, Button, DatePicker, Form, Select, Space, Table, Typography } from 'antd';
import { FileTextOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from '@umijs/max';
import dayjs, { type Dayjs } from 'dayjs';
import {
  periodOf,
  shanghaiToday,
  shiftPeriod,
  statementStatusLabels,
  type StatementPrintResult,
  type StatementSummary,
} from '@wms/contracts';
import { PageContainer } from '@ant-design/pro-components';
import { EmptyState } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { useIsAdmin } from '../auth/role-gate';
import { fontSize, spacing } from '../../theme/design-tokens';
import { statementCopy as t, STATEMENT_UI } from './copy';
import { coverageStateOf, StatementCoverageStrip } from './coverage';
import { StatementError, statementErrorMessage } from './error';
import { StatementGenerateModal } from './generate-modal';
import { usePrintStatement, useStatementCoverage, useStatements } from './keys';
import { statementColumns } from './list-columns';
import { StatementOwnerFilter } from './owner-filter';
import { StatementPrintModal } from './print';
import { useFocusReturn } from '../stock/use-focus-return';
import './statements.css';
import '../../styles/p20-visual.css';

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
  const coverage = useStatementCoverage(period);
  const print = usePrintStatement();
  const [printed, setPrinted] = useState<StatementPrintResult | null>(null);
  const [generating, setGenerating] = useState(false);
  const generateTrigger = useRef<HTMLElement | null>(null);
  const printFocus = useFocusReturn<HTMLElement>();
  const openGenerate = (trigger: HTMLElement) => {
    generateTrigger.current = trigger;
    setGenerating(true);
  };
  const focusGenerateTrigger = () => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const node = generateTrigger.current;
        if (node?.isConnected) node.focus({ preventScroll: true });
      }),
    );
  };
  const closeGenerate = () => {
    setGenerating(false);
    // 弹窗按条件挂载：关闭即卸载，不能依赖 afterClose；提交后在下一帧归还触发按钮焦点。
    focusGenerateTrigger();
  };

  const filtered = Boolean(ownerCode || status);
  const coverageData = coverage.data;
  const listEmpty = query.isSuccess && !query.isFetching && (query.data?.total ?? 0) === 0;
  const emptyPending =
    admin && !filtered && listEmpty && coverageData !== undefined && coverageStateOf(coverageData) === 'pending';
  const showHeaderGenerate = admin && !emptyPending;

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

  function clearFilters() {
    form.setFieldsValue({ ownerCode: undefined, status: undefined });
    setSearch({ period, page: '1', pageSize: String(pageSize) });
  }

  function goPeriod(next: string) {
    form.setFieldsValue({ period: dayjs(`${next}-01`) });
    setSearch({ period: next, page: '1', pageSize: String(pageSize) });
  }

  async function reprint(row: StatementSummary) {
    printFocus.rememberActive();
    try {
      setPrinted(await print.mutateAsync(row.statementId));
    } catch (error) {
      void message.error(statementErrorMessage(error));
    }
  }

  function emptyNode(): ReactNode {
    if (filtered) {
      return (
        <EmptyState
          description={
            <EmptyMessage
              testId="statement-empty-filtered"
              title={t.emptyState.allFiltered}
              hint={t.emptyState.allFilteredHint}
            />
          }
          action={
            <Button size="small" onClick={clearFilters} data-testid="statement-clear-filters">
              {t.emptyState.clearFilters}
            </Button>
          }
        />
      );
    }
    if (coverage.isError) {
      return (
        <EmptyState
          description={<span data-testid="statement-empty-coverage-error">{t.emptyState.coverageUnavailable}</span>}
        />
      );
    }
    if (!coverageData) {
      return <EmptyState description={<span data-testid="statement-empty-loading">{t.emptyState.loading}</span>} />;
    }
    const state = coverageStateOf(coverageData);
    if (state === 'no-data') {
      return (
        <EmptyState
          description={<EmptyMessage testId="statement-empty-nodata" title={t.emptyState.noData} hint={t.emptyState.noDataHint} />}
          action={
            <Button
              size="small"
              onClick={() => goPeriod(shiftPeriod(period, -1))}
              data-testid="statement-view-prev-period"
            >
              {t.emptyState.viewPrev}
            </Button>
          }
        />
      );
    }
    if (state === 'pending') {
      return (
        <EmptyState
          description={
            <EmptyMessage
              testId="statement-empty-pending"
              title={t.emptyState.pending(coverageData.pending.count)}
              hint={admin ? t.emptyState.pendingHint : t.emptyState.pendingReadOnly}
            />
          }
          action={
            admin ? (
              <Button
                size="small"
                onClick={(event) => openGenerate(event.currentTarget)}
                data-testid="statement-empty-generate"
              >
                {t.emptyState.generate}
              </Button>
            ) : null
          }
        />
      );
    }
    return <EmptyState description={admin ? t.empty : t.emptyReadOnly} />;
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
        showHeaderGenerate ? (
          <Button
            type="primary"
            onClick={(event) => openGenerate(event.currentTarget)}
            data-testid="statement-generate-entry"
          >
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
        <StatementCoverageStrip coverage={coverage} />
        {query.error ? (
          <RequestError
            error={query.error}
            retry={query.refetch}
            title={t.listFailed}
            description={statementErrorMessage(query.error)}
          />
        ) : (
          <div className="statement-table-scroll" data-testid="statement-list">
            <Table<StatementSummary>
              rowKey="statementId"
              className="statement-list-table"
              dataSource={query.data?.items ?? []}
              loading={query.isFetching}
              size="middle"
              tableLayout="fixed"
              pagination={{
                current: page,
                pageSize,
                total: query.data?.total,
                showSizeChanger: false,
                showTotal: (total) => t.total(total),
                onChange: (nextPage) =>
                  setSearch({ ...Object.fromEntries(search.entries()), page: String(nextPage), pageSize: String(pageSize) }),
              }}
              locale={{ emptyText: emptyNode() }}
              columns={statementColumns({ reprint })}
            />
          </div>
        )}
      </div>
      {generating ? (
        <StatementGenerateModal
          open
          initialPeriod={period}
          onClose={closeGenerate}
          onView={(id) => navigate(`/statements/${id}`)}
        />
      ) : null}
      {printed ? (
        <StatementPrintModal
          result={printed}
          onClose={() => {
            setPrinted(null);
            printFocus.returnFocus();
          }}
        />
      ) : null}
      {print.error ? <StatementError error={print.error} title={t.print.failed} /> : null}
    </PageContainer>
  );
}

function EmptyMessage({ testId, title, hint }: { testId: string; title: string; hint: string }) {
  return (
    <span data-testid={testId} style={{ display: 'grid', gap: spacing[4] }}>
      <span>{title}</span>
      <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
        {hint}
      </Typography.Text>
    </span>
  );
}
