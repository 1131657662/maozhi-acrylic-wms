import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Input, Popover, Select, Tag, Tooltip, Typography } from 'antd';
import { CloseOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import {
  printReprintReasonLabels,
  printReprintReasonSchema,
  type PrintReprintReason,
} from '@wms/contracts';
import { useIsAdmin } from '../auth/role-gate';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useBillingPrintTemplates } from './keys';
import { buildBillingPrintJob, submitBillingPrint } from './api';
import { billingErrorText } from './shared';
import { billingCopy as t } from './copy';
import { PRINT_PANEL_WIDTH } from '../print/constants';
import { usePrintJob, usePrintJobs } from '../print/keys';
import { usePrintLauncher } from '../print/use-launch';
import { PrintJobProgressModal } from '../print/job-progress';
import { printSubmitErrorText } from '../print/errors';
import { submitPrintReprint } from '../print/api';
import '../print/print.css';

export interface BillingPrintTarget {
  id: string;
  invoiceNo: string;
  versionNo: number;
  ownerCode: string;
  ownerName: string;
  confirmed: boolean;
}

export function BillingPrintTrigger({
  target,
  label,
  type = 'link',
  size = 'small',
  testId,
  disabledReason: externalReason,
}: {
  target: BillingPrintTarget;
  label?: string;
  type?: 'default' | 'primary' | 'link' | 'text';
  size?: 'small' | 'middle';
  testId?: string;
  disabledReason?: string | null;
}) {
  const copy = t.invoices.print;
  const admin = useIsAdmin();
  const submitKey = useSubmissionKey();
  const launcher = usePrintLauncher();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState<PrintReprintReason | undefined>(undefined);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const skipFocusOpen = useRef(false);
  const openSource = useRef<'hover' | 'focus' | 'click'>('click');

  const templates = useBillingPrintTemplates(target.ownerCode, true);
  const history = usePrintJobs(
    {
      page: 1,
      pageSize: 20,
      view: 'tasks',
      jobType: 'billing_statement',
      keyword: target.invoiceNo,
    },
    open,
  );
  const historyCandidate = open
    ? history.data?.items.find(
        (item) =>
          item.jobType === 'billing_statement' && ['succeeded', 'partial'].includes(item.status),
      )
    : undefined;
  const historyDetail = usePrintJob(historyCandidate?.id ?? null, false);
  const historyJob =
    historyCandidate &&
    historyDetail.data?.items.some((item) => {
      const label = item.targetLabel ?? '';
      // 费用单号相同但版本不同属于不同费用单版本，补打只能复用同一版本的打印任务。
      return label.includes(target.invoiceNo) && label.includes(`V${target.versionNo}`);
    })
      ? historyCandidate
      : undefined;

  const items = (templates.data?.items ?? [])
    .filter((template) => template.outputFormat !== 'xlsx')
    .sort((left, right) => {
      if (left.ownerScope !== right.ownerScope) return left.ownerScope === 'owner' ? -1 : 1;
      return left.name.localeCompare(right.name, 'zh-CN');
    });
  const noTemplate = templates.isSuccess && items.length === 0;
  const disabledReason =
    externalReason ??
    (!target.confirmed ? copy.notPrintable : noTemplate ? copy.noTemplate : undefined);
  const disabled = Boolean(disabledReason);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: PointerEvent) => {
      const node = event.target as Node | null;
      if (!node) return;
      if (panelRef.current?.contains(node) || triggerRef.current?.contains(node)) return;
      if (node instanceof Element && node.closest('.ant-select-dropdown')) return;
      setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        skipFocusOpen.current = true;
        triggerRef.current?.focus();
        window.setTimeout(() => {
          skipFocusOpen.current = false;
        }, 0);
      }
    };
    document.addEventListener('pointerdown', handlePointer, true);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointer, true);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  function openPanel() {
    setError(null);
    setReason(undefined);
    setNote('');
    submitKey.clear();
    setOpen(true);
  }

  function closePanel(returnFocus = false) {
    setOpen(false);
    if (returnFocus) {
      skipFocusOpen.current = true;
      triggerRef.current?.focus();
      window.setTimeout(() => {
        skipFocusOpen.current = false;
      }, 0);
    }
  }

  async function executeTemplate(templateId: string) {
    setSubmitting(templateId);
    setError(null);
    try {
      const input = buildBillingPrintJob(target.id, templateId);
      const accepted = await submitBillingPrint(input, submitKey.value());
      submitKey.clear();
      setOpen(false);
      launcher.handleResult({ kind: 'accepted', accepted });
      void history.refetch();
    } catch (caught) {
      setError(printSubmitErrorText(caught, 'print'));
    } finally {
      setSubmitting(null);
    }
  }

  async function executeReprint() {
    if (!historyJob) return;
    if (!reason) {
      setError(copy.reprintReasonRequired);
      return;
    }
    if (reason === 'other' && !note.trim()) {
      setError(copy.reprintNoteRequired);
      return;
    }
    setSubmitting('reprint');
    setError(null);
    try {
      const result = await submitPrintReprint(
        historyJob.id,
        { reason, ...(note.trim() ? { note: note.trim() } : {}) },
        submitKey.value(),
      );
      submitKey.clear();
      setOpen(false);
      launcher.handleResult(result);
      void history.refetch();
    } catch (caught) {
      setError(printSubmitErrorText(caught, 'print'));
    } finally {
      setSubmitting(null);
    }
  }

  const trigger = (
    <Tooltip title={disabledReason ?? ''} trigger={['hover', 'focus']}>
      <span className="billing-disabled-wrap">
        <Button
          ref={triggerRef}
          type={type}
          size={size}
          aria-label={label ?? copy.action}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-disabled={disabled}
          className={disabled ? 'wms-print-trigger-disabled' : undefined}
          data-testid={testId}
          onClick={(event) => {
            event.stopPropagation();
            if (disabled) return;
            if (open && openSource.current === 'click') {
              closePanel();
              return;
            }
            openSource.current = 'click';
            if (!open) openPanel();
          }}
          onMouseEnter={() => {
            if (disabled || open) return;
            openSource.current = 'hover';
            openPanel();
          }}
          onFocus={() => {
            if (disabled || open || skipFocusOpen.current) return;
            openSource.current = 'focus';
            openPanel();
          }}
        >
          {label ?? copy.action}
        </Button>
      </span>
    </Tooltip>
  );

  return (
    <>
      <Popover
        open={open && !disabled}
        trigger={[]}
        placement="bottomRight"
        arrow={false}
        destroyOnHidden
        classNames={{ root: 'wms-print-popover' }}
        styles={{ container: { padding: 0 } }}
        content={
          <div ref={panelRef}>
            <div className="wms-print-panel" style={{ width: PRINT_PANEL_WIDTH }} data-testid="billing-print-panel">
              <div className="wms-print-panel-head">
                <div className="wms-print-panel-heading">
                  <div className="wms-print-panel-title">{copy.title}</div>
                  <div className="wms-print-panel-meta">
                    <Tag className="wms-print-owner-tag" bordered={false}>
                      {target.ownerName || '—'}
                    </Tag>
                    <span className="wms-print-panel-meta-text">
                      {target.invoiceNo} · v{target.versionNo}
                    </span>
                  </div>
                </div>
                <Tooltip title={copy.close}>
                  <Button
                    type="text"
                    size="small"
                    icon={<CloseOutlined aria-hidden />}
                    aria-label={copy.close}
                    onClick={() => setOpen(false)}
                  />
                </Tooltip>
              </div>
              {error ? <Alert type="error" showIcon title={error} className="wms-print-panel-error" /> : null}
              {historyJob ? (
                <div className="wms-print-reprint" data-testid="billing-print-reprint">
                  <Typography.Text strong>{copy.reprintTitle}</Typography.Text>
                  <Typography.Text type="secondary">{copy.reprintHint}</Typography.Text>
                  <Typography.Text type="secondary">{copy.reprintSource(historyJob.jobNo)}</Typography.Text>
                  <Select<PrintReprintReason>
                    style={{ width: '100%' }}
                    aria-label={copy.reprintReason}
                    placeholder={copy.reprintReasonPlaceholder}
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
                  {reason === 'other' ? (
                    <Input
                      aria-label={copy.reprintNote}
                      placeholder={copy.reprintNotePlaceholder}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      maxLength={500}
                    />
                  ) : null}
                  <Button
                    type="link"
                    size="small"
                    loading={submitting === 'reprint'}
                    onClick={() => void executeReprint()}
                    data-testid="billing-print-reprint-submit"
                  >
                    {copy.reprintAction}
                  </Button>
                </div>
              ) : templates.isLoading ? (
                <div className="wms-print-panel-state" role="status">
                  {copy.loadingTemplates}
                </div>
              ) : templates.isError ? (
                <div className="wms-print-panel-state">
                  <Alert
                    type="error"
                    showIcon
                    title={copy.templatesFailed}
                    description={billingErrorText(templates.error, copy.templatesFailed)}
                    action={
                      <Button size="small" onClick={() => void templates.refetch()}>
                        {copy.retry}
                      </Button>
                    }
                  />
                </div>
              ) : items.length === 0 ? (
                <div className="wms-print-panel-state" data-testid="billing-print-empty">
                  <Alert
                    type="info"
                    showIcon
                    title={copy.noTemplate}
                    description={
                      admin ? (
                        <Link to="/print-config?tab=templates" onClick={() => setOpen(false)}>
                          {copy.openConfig}
                        </Link>
                      ) : undefined
                    }
                  />
                </div>
              ) : (
                <>
                  <div className="wms-print-template-list" data-testid="billing-print-template-list">
                    {items.map((template) => (
                      <button
                        key={template.id}
                        type="button"
                        className="wms-print-template-row"
                        onClick={() => void executeTemplate(template.id)}
                        disabled={Boolean(submitting)}
                        data-testid={`billing-print-template-${template.id}`}
                      >
                        <span className="wms-print-template-main">
                          <span className="wms-print-template-name">{template.name}</span>
                          <span className="wms-print-template-sub">
                            {template.paper} · PDF · 第 {template.publishedVersion} 版
                          </span>
                        </span>
                        <Tag className="wms-print-template-tag">
                          {template.ownerScope === 'owner' ? '货主专用' : '通用'}
                        </Tag>
                      </button>
                    ))}
                  </div>
                  <div className="wms-print-panel-hint">{copy.hint}</div>
                </>
              )}
            </div>
          </div>
        }
      >
        {trigger}
      </Popover>
      <PrintJobProgressModal
        jobId={launcher.progressJobId}
        open={launcher.progressJobId !== null}
        onClose={launcher.closeProgress}
      />
    </>
  );
}
