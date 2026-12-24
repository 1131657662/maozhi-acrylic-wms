import { useMemo, useState } from 'react';
import {
  Alert, Button, Empty, Input, Popconfirm, Segmented, Select, Space, Table, Typography, type TableProps } from 'antd';
import { Link } from '@umijs/max';
import { HintTooltip } from '../../components/HintTooltip';
import {
  listTime,
  printJobStatusLabels,
  type PrintDocumentAggregate,
  type PrintJobStatus,
  type PrintJobSummary,
  type PrintJobType,
} from '@wms/contracts';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { useIsAdmin } from '../auth/role-gate';
import { printCopy } from '../print/copy';
import { PRINT_JOB_TYPE_OPTIONS, PRINT_RECORD_PAGE_SIZE } from '../print/constants';
import { usePrintJobs } from '../print/keys';
import { usePrintJobControls } from '../print/job-controls';
import {
  PrintFileStateTag,
  PrintJobDetailDrawer,
  PrintJobProgressModal,
  PrintJobStatusTag,
  ReprintReasonModal,
} from '../print/job-progress';
import { isFileDownloadable, isJobCancellable, isJobReprintable, isJobRetryable } from '../print/options';
import { usePrintLauncher } from '../print/use-launch';

const copy = printCopy.records;
const statusValues: PrintJobStatus[] = [
  'waiting',
  'running',
  'succeeded',
  'partial',
  'failed',
  'cancelled',
  'cancel_requested',
];

function resultCell(job: { status: PrintJobStatus; statusLabel: string; file: { state: string } }) {
  return (
    <div className="wms-print-cell-stack">
      <PrintJobStatusTag status={job.status} label={job.statusLabel} />
      {job.file.state !== 'none' && <PrintFileStateTag state={job.file.state} />}
    </div>
  );
}

function formatLabel(format: string): string {
  return format.toUpperCase();
}

function reprintText(no: number | null, reason: string | null): string {
  if (no == null) return '—';
  return `第 ${no} 次${reason ? ` · ${reason}` : ''}`;
}

export function RecordsTab() {
  const admin = useIsAdmin();
  const controls = usePrintJobControls();
  const launcher = usePrintLauncher();
  const { owners } = useOwnerDirectory();
  const [view, setView] = useState<'tasks' | 'documents'>('tasks');
  const [jobType, setJobType] = useState('');
  const [status, setStatus] = useState('');
  const [format, setFormat] = useState('');
  const [ownerCode, setOwnerCode] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PRINT_RECORD_PAGE_SIZE);
  const [detailJobId, setDetailJobId] = useState<string | null>(null);
  const [reprintJob, setReprintJob] = useState<{ id: string; jobNo: string; totalItems: number } | null>(null);
  const query = usePrintJobs({
    page,
    pageSize,
    view,
    ...(jobType ? { jobType: jobType as PrintJobType } : {}),
    ...(status ? { status: status as PrintJobStatus } : {}),
    ...(format ? { format: format as 'pdf' | 'xlsx' } : {}),
    ...(ownerCode ? { ownerCode } : {}),
    keyword: keyword.trim(),
  });
  const data = query.data;

  function resetPage() {
    setPage(1);
  }

  function actionLinks(jobId: string, statusValue: PrintJobStatus, fileState: string, failedItems: number, totalItems: number, jobNo: string, isStatement: boolean) {
    return (
      <Space size={0} wrap>
        <Button type="link" size="small" onClick={() => setDetailJobId(jobId)}>
          {copy.detail}
        </Button>
        {isFileDownloadable(statusValue, fileState) && (
          <Button
            type="link"
            size="small"
            loading={controls.busy === `download:${jobId}`}
            onClick={() => void controls.download(jobId)}
          >
            {copy.download}
          </Button>
        )}
        {isJobRetryable(statusValue, failedItems) && (
          <Button
            type="link"
            size="small"
            loading={controls.busy === `retry:${jobId}`}
            onClick={() => void controls.retry(jobId)}
          >
            {copy.retry}
          </Button>
        )}
        {isJobCancellable(statusValue) && (
          <Popconfirm
            title={copy.cancelConfirm}
            okText={copy.cancel}
            cancelText={copy.close}
            onConfirm={() => void controls.cancel(jobId)}
          >
            <Button type="link" size="small" loading={controls.busy === `cancel:${jobId}`}>
              {copy.cancel}
            </Button>
          </Popconfirm>
        )}
        {isJobReprintable(statusValue) && (
          <Button type="link" size="small" onClick={() => setReprintJob({ id: jobId, jobNo, totalItems })}>
            {copy.reprint}
          </Button>
        )}
        {isStatement && admin && (
          <HintTooltip title={copy.newVersionHint} trigger={['hover', 'focus']}>
            <Link to="/statements">{copy.newVersion}</Link>
          </HintTooltip>
        )}
      </Space>
    );
  }

  const taskColumns: TableProps<PrintJobSummary>['columns'] = [
    {
      title: copy.columns.time,
      key: 'time',
      width: 130,
      render: (_, job) => listTime(job.createdAt),
    },
    {
      title: copy.columns.job,
      key: 'job',
      width: 140,
      render: (_, job) => (
        <div className="wms-print-cell-stack">
          <Typography.Text copyable={false}>{job.jobNo}</Typography.Text>
          {job.jobType === 'document_print' && (
            <Typography.Text type="secondary">{`${job.totalItems} 张`}</Typography.Text>
          )}
        </div>
      ),
    },
    { title: copy.columns.type, key: 'type', width: 80, render: (_, job) => job.jobTypeLabel },
    {
      title: copy.columns.owner,
      key: 'owner',
      width: 100,
      render: (_, job) => job.ownerNames.join('、') || '—',
    },
    {
      title: copy.columns.template,
      key: 'template',
      width: 120,
      render: (_, job) => (
        <div className="wms-print-cell-stack">
          <span>{job.templateName ?? '—'}</span>
          <Typography.Text type="secondary">{copy.versionValue(job.templateVersion)}</Typography.Text>
        </div>
      ),
    },
    {
      title: copy.columns.formatCopies,
      key: 'format',
      width: 85,
      render: (_, job) => `${formatLabel(job.format)} · ${copy.copiesValue(job.options.copies)}`,
    },
    {
      title: copy.columns.status,
      key: 'status',
      width: 85,
      render: (_, job) => resultCell(job),
    },
    {
      title: copy.columns.reprintReason,
      key: 'reprint',
      width: 90,
      render: (_, job) => reprintText(job.reprintNo, job.reprintReasonLabel),
    },
    {
      title: copy.columns.actions,
      key: 'actions',
      width: 190,
      render: (_, job) =>
        actionLinks(
          job.id,
          job.status,
          job.file.state,
          job.failedItems,
          job.totalItems,
          job.jobNo,
          job.jobType === 'statement_reprint',
        ),
    },
  ];

  const documentColumns: TableProps<PrintDocumentAggregate>['columns'] = [
    {
      title: copy.columns.time,
      key: 'time',
      width: 130,
      render: (_, item) => listTime(item.createdAt),
    },
    {
      title: copy.columns.target,
      key: 'target',
      width: 160,
      render: (_, item) => (
        <div className="wms-print-cell-stack">
          <Typography.Text>{item.targetLabel}</Typography.Text>
          <Typography.Text type="secondary">{item.latestJobNo}</Typography.Text>
        </div>
      ),
    },
    { title: copy.columns.type, key: 'type', width: 110, render: (_, item) => `${item.jobTypeLabel} · ${item.buttonLabel}` },
    {
      title: copy.columns.owner,
      key: 'owner',
      width: 100,
      render: (_, item) => item.ownerNames.join('、') || '—',
    },
    {
      title: copy.columns.template,
      key: 'template',
      width: 120,
      render: (_, item) => (
        <div className="wms-print-cell-stack">
          <span>{item.templateName ?? '—'}</span>
          <Typography.Text type="secondary">{formatLabel(item.format)}</Typography.Text>
        </div>
      ),
    },
    {
      title: copy.columns.status,
      key: 'status',
      width: 85,
      render: (_, item) => resultCell(item),
    },
    {
      title: copy.columns.reprintReason,
      key: 'reprint',
      width: 90,
      render: (_, item) => reprintText(item.reprintNo, item.reprintReasonLabel),
    },
    {
      title: copy.columns.actions,
      key: 'actions',
      width: 190,
      render: (_, item) =>
        actionLinks(
          item.latestJobId,
          item.status,
          item.file.state,
          ['failed', 'partial'].includes(item.status) ? 1 : 0,
          1,
          item.latestJobNo,
          item.jobType === 'statement_reprint',
        ),
    },
  ];

  const statusOptions = useMemo(
    () => [
      { value: '', label: copy.filterStatusAll },
      ...statusValues.map((value) => ({ value, label: printJobStatusLabels[value] })),
    ],
    [],
  );
  const typeOptions = useMemo(
    () => [
      { value: '', label: copy.filterTypeAll },
      ...PRINT_JOB_TYPE_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
    ],
    [],
  );

  return (
    <div data-testid="print-records-tab">
      {!admin && <Alert type="info" showIcon title={copy.operatorNote} className="wms-print-note" />}
      <div className="wms-print-table-card">
        <div className="wms-print-table-toolbar">
          <Space wrap size={8}>
            <Segmented<'tasks' | 'documents'>
              aria-label="打印记录视图"
              value={view}
              onChange={(value) => {
                setView(value);
                resetPage();
              }}
              options={[
                { value: 'tasks', label: copy.viewTasks },
                { value: 'documents', label: copy.viewDocuments },
              ]}
            />
            <Select
              aria-label={copy.filterType}
              style={{ width: 140 }}
              value={jobType}
              onChange={(value) => {
                setJobType(value);
                resetPage();
              }}
              options={typeOptions}
            />
            <Select
              aria-label={copy.filterStatus}
              style={{ width: 130 }}
              value={status}
              onChange={(value) => {
                setStatus(value);
                resetPage();
              }}
              options={statusOptions}
            />
            <Select
              aria-label={copy.filterFormat}
              style={{ width: 110 }}
              value={format}
              onChange={(value) => {
                setFormat(value);
                resetPage();
              }}
              options={[
                { value: '', label: copy.filterFormatAll },
                { value: 'pdf', label: 'PDF' },
                { value: 'xlsx', label: 'XLSX' },
              ]}
            />
            <Select
              aria-label={copy.filterOwner}
              style={{ width: 170 }}
              value={ownerCode}
              onChange={(value) => {
                setOwnerCode(value);
                resetPage();
              }}
              options={[
                { value: '', label: copy.filterOwnerAll },
                ...owners.map((owner) => ({
                  value: owner.code,
                  label: owner.active ? owner.name : `${owner.name}（已停用）`,
                })),
              ]}
              showSearch
              optionFilterProp="label"
            />
            <Input
              aria-label={copy.filterKeyword}
              placeholder={copy.filterKeywordPlaceholder}
              style={{ width: 190 }}
              value={keyword}
              allowClear
              onChange={(event) => {
                setKeyword(event.target.value);
                resetPage();
              }}
            />
          </Space>
          <Typography.Text type="secondary">
            {view === 'tasks' ? copy.jobsHint : copy.documentsHint}
          </Typography.Text>
        </div>
        <Typography.Paragraph type="secondary" className="wms-print-note">
          {copy.expireNote}
        </Typography.Paragraph>
        {query.error && !data ? (
          <div className="wms-print-table-error">
            <RequestErrorInline onRetry={() => void query.refetch()} />
          </div>
        ) : view === 'tasks' ? (
          <Table<PrintJobSummary>
            rowKey="id"
            size="middle"
            loading={query.isLoading && !data}
            dataSource={data?.items ?? []}
            columns={taskColumns}
            scroll={{ x: 1020 }}
            data-testid="print-records-tasks"
            locale={{
              emptyText: (
                <Empty description={copy.empty} image={Empty.PRESENTED_IMAGE_SIMPLE}>
                  <Typography.Text type="secondary">{copy.emptyHint}</Typography.Text>
                </Empty>
              ),
            }}
            pagination={{
              current: page,
              pageSize,
              total: data?.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '50'],
              showTotal: (total) => copy.total(total),
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                setPageSize(nextSize);
              },
            }}
          />
        ) : (
          <Table<PrintDocumentAggregate>
            rowKey={(item) => `${item.targetType}:${item.targetLabel}`}
            size="middle"
            loading={query.isLoading && !data}
            dataSource={data?.documentItems ?? []}
            columns={documentColumns}
            scroll={{ x: 985 }}
            data-testid="print-records-documents"
            locale={{
              emptyText: (
                <Empty description={copy.empty} image={Empty.PRESENTED_IMAGE_SIMPLE}>
                  <Typography.Text type="secondary">{copy.emptyHint}</Typography.Text>
                </Empty>
              ),
            }}
            pagination={{
              current: page,
              pageSize,
              total: data?.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '50'],
              showTotal: (total) => copy.total(total),
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                setPageSize(nextSize);
              },
            }}
          />
        )}
      </div>
      <PrintJobDetailDrawer
        jobId={detailJobId}
        open={detailJobId !== null}
        onClose={() => setDetailJobId(null)}
        onReprintResult={(result) => launcher.handleResult(result)}
      />
      <ReprintReasonModal
        job={reprintJob}
        open={Boolean(reprintJob)}
        onClose={() => setReprintJob(null)}
        onResult={(result) => {
          launcher.handleResult(result);
        }}
      />
      <PrintJobProgressModal
        jobId={launcher.progressJobId}
        open={launcher.progressJobId !== null}
        onClose={launcher.closeProgress}
      />
    </div>
  );
}

function RequestErrorInline({ onRetry }: { onRetry: () => void }) {
  return (
    <Alert
      type="error"
      showIcon
      title={copy.loadFailed}
      action={
        <Button size="small" onClick={onRetry}>
          {printCopy.config.retry}
        </Button>
      }
    />
  );
}
