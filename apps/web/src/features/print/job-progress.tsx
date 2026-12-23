import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Descriptions, Drawer, Flex, Input, Modal, Popconfirm, Progress, Select, Skeleton, Space, Table, Tag, Typography } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import { useQueryClient } from '@tanstack/react-query';
import {
  listTime,
  printItemStatusLabels,
  printJobStatusLabels,
  printReprintReasonLabels,
  printReprintReasonSchema,
  type PrintJob,
  type PrintJobItem,
  type PrintJobStatus,
  type PrintReprintInput,
  type PrintReprintReason,
} from '@wms/contracts';
import { Link } from '@umijs/max';
import { RequestError } from '../../components/RequestError';
import { printCopy } from './copy';
import { printSubmitErrorText } from './errors';
import { submitPrintReprint } from './api';
import { usePrintJobControls } from './job-controls';
import { printKeys, usePrintJob } from './keys';
import { isJobActive, isJobCancellable, isJobReprintable, isJobRetryable, isFileDownloadable } from './options';
import './print.css';

const statusColor: Record<string, string> = {
  waiting: 'default',
  running: 'processing',
  cancel_requested: 'processing',
  partial: 'warning',
  succeeded: 'success',
  failed: 'error',
  cancelled: 'default',
};

export function PrintJobStatusTag({ status, label }: { status: PrintJobStatus; label?: string }) {
  return <Tag color={statusColor[status]}>{label ?? printJobStatusLabels[status]}</Tag>;
}

export function PrintFileStateTag({ state }: { state: string }) {
  if (state === 'ready') return <Tag color="success">{printCopy.records.fileReady}</Tag>;
  if (state === 'expired') return <Tag>{printCopy.records.fileExpired}</Tag>;
  if (state === 'missing') return <Tag color="error">{printCopy.records.fileMissing}</Tag>;
  return <Tag>{printCopy.records.filePending}</Tag>;
}

const itemStatusColor: Record<string, string> = {
  waiting: 'default',
  running: 'processing',
  succeeded: 'success',
  failed: 'error',
  cancelled: 'default',
};

export function PrintJobItemsTable({ items }: { items: readonly PrintJobItem[] }) {
  const copy = printCopy.job;
  return (
    <Table<PrintJobItem>
      size="small"
      rowKey="id"
      pagination={false}
      dataSource={items}
      scroll={{ x: 560 }}
      locale={{ emptyText: copy.noItems }}
      data-testid="print-job-items"
      columns={[
        { title: copy.itemNo, width: 56, render: (_, item) => item.itemNo },
        { title: copy.itemTarget, width: 180, render: (_, item) => item.targetLabel },
        {
          title: copy.itemStatus,
          width: 96,
          render: (_, item) => (
            <Tag color={itemStatusColor[item.status]}>{printItemStatusLabels[item.status]}</Tag>
          ),
        },
        {
          title: copy.itemError,
          width: 180,
          render: (_, item) => item.errorMessage || '—',
        },
        { title: copy.itemAttempts, width: 80, render: (_, item) => item.attemptCount },
        {
          title: copy.fileReady,
          width: 96,
          render: (_, item) => <PrintFileStateTag state={item.file.state} />,
        },
      ]}
    />
  );
}

function statusTitle(job: PrintJob): string {
  if (job.status === 'succeeded') return printCopy.job.titleDone;
  if (job.status === 'partial') return printCopy.job.titlePartial;
  if (job.status === 'failed') return printCopy.job.titleFailed;
  if (job.status === 'cancelled') return printCopy.job.titleCancelled;
  return printCopy.job.title;
}

function statusHint(job: PrintJob): string {
  if (job.status === 'partial') return printCopy.job.partialHint;
  if (job.status === 'failed') return printCopy.job.failedHint;
  if (job.status === 'cancelled') return printCopy.job.cancelledHint;
  if (job.status === 'succeeded') {
    if (job.file.state === 'expired') return printCopy.job.expiredHint;
    if (job.file.state === 'missing') return printCopy.job.missingHint;
    return printCopy.job.succeededHint;
  }
  if (job.status === 'cancel_requested') return printCopy.job.cancelRequested;
  return printCopy.job.waitingHint;
}

function JobFileSummary({ job }: { job: PrintJob }) {
  if (job.file.state === 'expired') return <Alert type="info" showIcon title={printCopy.job.expiredHint} />;
  if (job.file.state === 'missing') return <Alert type="warning" showIcon title={printCopy.job.missingHint} />;
  if (job.file.state !== 'ready') return null;
  return (
    <Typography.Text type="secondary">
      {job.file.name ?? ''}
      {job.file.bytes ? ` · ${(job.file.bytes / 1024).toFixed(1)} KB` : ''}
      {job.file.expiresAt ? ` · ${printCopy.job.expiresAt(listTime(job.file.expiresAt))}` : ''}
    </Typography.Text>
  );
}

/** 异步生成进度窗：按对象展示等待/生成中/成功/失败，支持取消、失败重试与下载。 */
export function PrintJobProgressModal({
  jobId,
  open,
  onClose,
}: {
  jobId: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const query = usePrintJob(open ? jobId : null);
  const controls = usePrintJobControls();
  const client = useQueryClient();
  const job = query.data;
  const finished = useRef<string | null>(null);
  useEffect(() => {
    if (!job) return;
    if (isJobActive(job.status)) return;
    const marker = `${job.id}:${job.status}`;
    if (finished.current === marker) return;
    finished.current = marker;
    void client.invalidateQueries({ queryKey: printKeys._def });
  }, [client, job]);
  const done = job ? job.succeededItems + job.failedItems + job.cancelledItems : 0;
  const percent = job && job.totalItems > 0 ? Math.floor((done * 100) / job.totalItems) : 0;
  const footer = job
    ? [
        isJobCancellable(job.status) ? (
          <Popconfirm
            key="cancel"
            title={printCopy.job.cancelConfirm}
            okText={printCopy.job.cancel}
            cancelText={printCopy.job.close}
            onConfirm={() => void controls.cancel(job.id)}
          >
            <Button loading={controls.busy === `cancel:${job.id}`}>{printCopy.job.cancel}</Button>
          </Popconfirm>
        ) : null,
        isJobRetryable(job.status, job.failedItems) ? (
          <Button key="retry" loading={controls.busy === `retry:${job.id}`} onClick={() => void controls.retry(job.id)}>
            {printCopy.job.retryFailed}
          </Button>
        ) : null,
        isFileDownloadable(job.status, job.file.state) ? (
          <Button
            key="download"
            type="primary"
            loading={controls.busy === `download:${job.id}`}
            onClick={() => void controls.download(job.id)}
          >
            {printCopy.job.download}
          </Button>
        ) : null,
        <Button key="close" onClick={onClose}>
          {isJobActive(job.status) ? printCopy.job.background : printCopy.job.close}
        </Button>,
      ].filter(Boolean)
    : [
        <Button key="close" onClick={onClose}>
          {printCopy.job.background}
        </Button>,
      ];
  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={footer}
      width={600}
      destroyOnHidden
      title={job ? `${statusTitle(job)} · ${printCopy.job.jobNo(job.jobNo)}` : printCopy.job.title}
    >
      <div data-testid="print-job-progress">
      {!job && query.error ? (
        <RequestError error={query.error} title={printCopy.job.loadFailed} retry={() => void query.refetch()} />
      ) : !job ? (
        <Skeleton active paragraph={{ rows: 4 }} />
      ) : (
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          {query.error && <Alert type="warning" showIcon title={printCopy.job.pollFailed} />}
          {job.errorMessage && ['failed', 'partial'].includes(job.status) && (
            <Alert type={job.status === 'failed' ? 'error' : 'warning'} showIcon title={job.errorMessage} />
          )}
          <Flex align="center" gap={8} wrap>
            <PrintJobStatusTag status={job.status} label={job.statusLabel} />
            <Typography.Text type="secondary">{printCopy.job.progress(done, job.totalItems)}</Typography.Text>
            <Typography.Text type="secondary">{printCopy.job.operator}：{job.operatorName}</Typography.Text>
          </Flex>
          <Progress percent={percent} status={job.status === 'failed' ? 'exception' : undefined} showInfo={false} />
          <Typography.Text>{statusHint(job)}</Typography.Text>
          <JobFileSummary job={job} />
          <PrintJobItemsTable items={job.items} />
          <Typography.Text type="secondary">
            {printCopy.job.template}：{job.templateName ?? '—'}
            {job.templateVersion ? ` v${job.templateVersion}` : ''} · {printCopy.job.createdAt}：
            {listTime(job.createdAt)}
          </Typography.Text>
        </Space>
      )}
      </div>
    </Modal>
  );
}

/** 补打原因选择：原因未选不提交；其他原因必须带备注。 */
export function ReprintReasonModal({
  job,
  open,
  onClose,
  onResult,
}: {
  job: { id: string; jobNo: string; totalItems: number } | null;
  open: boolean;
  onClose: () => void;
  onResult: (result: Awaited<ReturnType<typeof submitPrintReprint>>) => void;
}) {
  const { message } = App.useApp();
  const keyRef = useRef<{ signature: string; value: string } | null>(null);
  const [reason, setReason] = useState<PrintReprintReason | undefined>(undefined);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => {
    if (!open) return;
    setReason(undefined);
    setNote('');
    setError(null);
    setSubmitting(false);
    keyRef.current = null;
  }, [open, job?.id]);
  const submit = async () => {
    if (!job) return;
    if (!reason) {
      setError(printCopy.job.reasonRequired);
      return;
    }
    if (reason === 'other' && !note.trim()) {
      setError(printCopy.job.noteRequired);
      return;
    }
    const input: PrintReprintInput = { reason, ...(note.trim() ? { note: note.trim() } : {}) };
    const signature = JSON.stringify({ jobId: job.id, ...input });
    if (keyRef.current?.signature !== signature) keyRef.current = { signature, value: crypto.randomUUID() };
    setSubmitting(true);
    setError(null);
    try {
      const result = await submitPrintReprint(job.id, input, keyRef.current.value);
      keyRef.current = null;
      message.success(printCopy.job.reprintDone);
      onResult(result);
      onClose();
    } catch (caught) {
      setError(printSubmitErrorText(caught, 'print'));
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={printCopy.records.reprintTitle}
      okText={printCopy.records.reprintConfirm}
      cancelText={printCopy.records.close}
      confirmLoading={submitting}
      onOk={() => void submit()}
      destroyOnHidden
    >
      {job && (
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <Typography.Text type="secondary">
            {printCopy.records.reprintBatchHint(job.jobNo, job.totalItems)}
          </Typography.Text>
          <Select<PrintReprintReason>
            style={{ width: '100%' }}
            aria-label={printCopy.records.reasonPlaceholder}
            placeholder={printCopy.records.reasonPlaceholder}
            value={reason}
            onChange={(value) => {
              setReason(value);
              setError(null);
            }}
            options={printReprintReasonSchema.options.map((value) => ({
              value,
              label: printReprintReasonLabels[value],
            }))}
          />
          <Input.TextArea
            aria-label={printCopy.records.reasonNote}
            placeholder={printCopy.records.reasonNotePlaceholder}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={500}
            rows={2}
          />
          {error && <Alert type="error" showIcon title={error} />}
        </Space>
      )}
    </Modal>
  );
}

/** 打印记录详情抽屉：按对象列出进度/失败原因，并提供下载、重试、取消、补打。 */
export function PrintJobDetailDrawer({
  jobId,
  open,
  onClose,
  onReprintResult,
}: {
  jobId: string | null;
  open: boolean;
  onClose: () => void;
  onReprintResult: (result: Awaited<ReturnType<typeof submitPrintReprint>>) => void;
}) {
  const query = usePrintJob(open ? jobId : null);
  const controls = usePrintJobControls();
  const [reprintOpen, setReprintOpen] = useState(false);
  const job = query.data;
  return (
    <>
      <Drawer
        title={printCopy.records.drawer.title}
        open={open}
        onClose={onClose}
        size={560}
        destroyOnHidden
        data-testid="print-job-detail"
      >
        {!job && query.error ? (
          <RequestError error={query.error} title={printCopy.records.drawer.loadFailed} retry={() => void query.refetch()} />
        ) : !job ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : (
          <Space orientation="vertical" size={16} style={{ width: '100%' }}>
            {query.error && <Alert type="warning" showIcon title={printCopy.job.pollFailed} />}
            {job.errorMessage && ['failed', 'partial'].includes(job.status) && (
              <Alert type={job.status === 'failed' ? 'error' : 'warning'} showIcon title={job.errorMessage} />
            )}
            <Descriptions
              size="small"
              column={2}
              items={[
                { key: 'no', label: printCopy.records.drawer.jobNo, children: job.jobNo },
                {
                  key: 'status',
                  label: printCopy.records.drawer.status,
                  children: <PrintJobStatusTag status={job.status} label={job.statusLabel} />,
                },
                { key: 'type', label: printCopy.records.drawer.type, children: job.jobTypeLabel },
                { key: 'button', label: printCopy.records.drawer.template, children: job.buttonLabel },
                {
                  key: 'template',
                  label: printCopy.job.template,
                  children: `${job.templateName ?? '—'}${job.templateVersion ? ` v${job.templateVersion}` : ''}`,
                },
                { key: 'format', label: printCopy.records.drawer.format, children: job.format.toUpperCase() },
                { key: 'copies', label: printCopy.records.drawer.copies, children: printCopy.records.copiesValue(job.options.copies) },
                { key: 'owner', label: printCopy.records.drawer.owner, children: job.ownerNames.join('、') || '—' },
                { key: 'operator', label: printCopy.records.drawer.operator, children: job.operatorName },
                { key: 'created', label: printCopy.records.drawer.createdAt, children: listTime(job.createdAt) },
                {
                  key: 'finished',
                  label: printCopy.records.drawer.finishedAt,
                  children: job.finishedAt ? listTime(job.finishedAt) : '—',
                },
                ...(job.reprintReasonLabel
                  ? [
                      {
                        key: 'reason',
                        label: printCopy.records.drawer.reprintReason,
                        children: job.reprintReasonLabel,
                      },
                      ...(job.reprintNote
                        ? [{ key: 'note', label: printCopy.records.drawer.reprintNote, children: job.reprintNote }]
                        : []),
                    ]
                  : []),
              ]}
            />
            {job.errorMessage && job.status === 'failed' && (
              <Alert type="error" showIcon title={`${printCopy.records.drawer.error}：${job.errorMessage}`} />
            )}
            <JobFileSummary job={job} />
            <Typography.Title level={5} style={{ margin: 0 }}>
              {printCopy.records.drawer.items}
            </Typography.Title>
            <PrintJobItemsTable items={job.items} />
            <Flex gap={8} wrap>
              {isFileDownloadable(job.status, job.file.state) && (
                <Button
                  type="primary"
                  loading={controls.busy === `download:${job.id}`}
                  onClick={() => void controls.download(job.id)}
                >
                  {printCopy.job.download}
                </Button>
              )}
              {isJobRetryable(job.status, job.failedItems) && (
                <Button loading={controls.busy === `retry:${job.id}`} onClick={() => void controls.retry(job.id)}>
                  {printCopy.job.retryFailed}
                </Button>
              )}
              {isJobCancellable(job.status) && (
                <Popconfirm
                  title={printCopy.job.cancelConfirm}
                  okText={printCopy.job.cancel}
                  cancelText={printCopy.job.close}
                  onConfirm={() => void controls.cancel(job.id)}
                >
                  <Button loading={controls.busy === `cancel:${job.id}`}>{printCopy.job.cancel}</Button>
                </Popconfirm>
              )}
              {isJobReprintable(job.status) && (
                <Button onClick={() => setReprintOpen(true)}>{printCopy.records.reprint}</Button>
              )}
              {job.jobType === 'statement_reprint' && (
                <HintTooltip title={printCopy.records.newVersionHint} trigger={['hover', 'focus']}>
                  <Link to="/statements">{printCopy.records.newVersion}</Link>
                </HintTooltip>
              )}
            </Flex>
          </Space>
        )}
      </Drawer>
      <ReprintReasonModal
        job={job ? { id: job.id, jobNo: job.jobNo, totalItems: job.totalItems } : null}
        open={reprintOpen}
        onClose={() => setReprintOpen(false)}
        onResult={onReprintResult}
      />
    </>
  );
}
