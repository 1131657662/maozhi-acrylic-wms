import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CloseOutlined, DownOutlined, RightOutlined } from '@ant-design/icons';
import { Alert, Button, Checkbox, Input, InputNumber, Popover, Select, Tag, Tooltip, Typography } from 'antd';
import { Link } from '@umijs/max';
import {
  printReprintReasonLabels,
  printReprintReasonSchema,
  type PrintButtonKey,
  type PrintReprintReason,
  type PrintTemplate,
} from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { useIsAdmin } from '../auth/role-gate';
import { submitPrintJob, submitPrintReprint } from './api';
import { printCopy } from './copy';
import { printSubmitErrorText } from './errors';
import { PRINT_PANEL_WIDTH } from './constants';
import { usePrintButtons, usePrintJob, usePrintJobs, usePrintSettings, usePrintTemplates } from './keys';
import {
  buildDocumentOptions,
  defaultOptionState,
  optionSupport,
  unsupportedCapabilityLabels,
  unsupportedCheckedOptions,
  type PanelOptionState,
} from './options';
import { PrintJobProgressModal } from './job-progress';
import { usePrintLauncher } from './use-launch';
import './print.css';

export interface PrintDocumentTarget {
  id: string;
  targetLabel: string;
  ownerCode: string;
  ownerName: string;
  printable: boolean;
  reason?: string;
}

export interface StatementTarget {
  id: string;
  version: number;
  statementNo: string;
  ownerCode: string;
  ownerName: string;
  targetLabel: string;
}

interface ReprintSource {
  jobId: string;
  jobNo: string;
  templateName: string | null;
  totalItems: number;
}

interface PrintButtonInfo {
  key: string;
  label: string;
  actionLabel: string;
  targetType: string;
  maxDocuments: number;
}

interface PanelDataProps {
  button: PrintButtonInfo | undefined;
  buttonKey: PrintButtonKey;
  actionLabel: string;
  selectedText: string;
  ownerName: string;
  templates: readonly PrintTemplate[] | undefined;
  templatesLoading: boolean;
  templatesError: unknown;
  templatesRefetch: () => unknown;
  admin: boolean;
  statement: StatementTarget | null;
  documents: PrintDocumentTarget[];
  tripId: string | null;
  reprint: ReprintSource | null;
  defaultCopies: number;
  onClose: (returnFocus?: boolean) => void;
  onExecuted: () => void;
  launcher: ReturnType<typeof usePrintLauncher>;
}

function OwnerTag({ ownerName }: { ownerName: string }) {
  return (
    <Tag className="wms-print-owner-tag" bordered={false}>
      {ownerName || '—'}
    </Tag>
  );
}

function TemplateRow({
  name,
  subtitle,
  tag,
  onClick,
  disabled,
  testId,
}: {
  name: string;
  subtitle: ReactNode;
  tag: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
}) {
  return (
    <button
      type="button"
      className="wms-print-template-row"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
    >
      <span className="wms-print-template-main">
        <span className="wms-print-template-name">{name}</span>
        <span className="wms-print-template-sub">{subtitle}</span>
      </span>
      {tag}
    </button>
  );
}

function PanelContent(props: PanelDataProps) {
  const {
    button,
    templates,
    templatesLoading,
    templatesError,
    templatesRefetch,
    admin,
    statement,
    reprint,
    defaultCopies,
    onClose,
    launcher,
  } = props;
  const keyRef = useRef<{ signature: string; value: string } | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [options, setOptions] = useState<PanelOptionState>(() => defaultOptionState(defaultCopies));
  const [reason, setReason] = useState<PrintReprintReason | undefined>(undefined);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submittingTemplateId, setSubmittingTemplateId] = useState<string | null>(null);

  const support = optionSupport(button, templates ?? []);
  const effectiveOptions: PanelOptionState = {
    showOwnerName: options.showOwnerName && support.showOwnerName,
    showConsigneeName: options.showConsigneeName && support.showConsigneeName,
    copies: options.copies,
  };
  const needsReason = Boolean(statement) || Boolean(reprint);

  function keyFor(signature: string): string {
    if (keyRef.current?.signature !== signature)
      keyRef.current = { signature, value: crypto.randomUUID() };
    return keyRef.current.value;
  }

  function validateReason(): string | null {
    if (!needsReason) return null;
    if (!reason) return statement ? printCopy.panel.statement.reasonRequired : printCopy.panel.reprintReasonRequired;
    if (reason === 'other' && !note.trim())
      return statement ? printCopy.panel.statement.noteRequired : printCopy.panel.reprintNoteRequired;
    return null;
  }

  function reasonPayload(): { reason: string; note: string | null } {
    const label = reason ? printReprintReasonLabels[reason] : '';
    const trimmed = note.trim();
    return {
      reason: reason === 'other' && trimmed ? `${label}：${trimmed}` : label,
      note: trimmed || null,
    };
  }

  async function executeStatement(template: PrintTemplate) {
    if (!statement) return;
    const reasonError = validateReason();
    if (reasonError) {
      setError(reasonError);
      return;
    }
    const { reason: reasonText, note: noteText } = reasonPayload();
    const input = {
      jobType: 'statement_reprint' as const,
      buttonKey: 'statements.detail.reprint' as const,
      templateId: template.id,
      statementId: statement.id,
      statementVersion: statement.version,
      format: 'pdf' as const,
      reason: reasonText,
      note: noteText,
    };
    setSubmittingTemplateId(template.id);
    setError(null);
    try {
      const result = await submitPrintJob(input, keyFor(JSON.stringify(input)));
      keyRef.current = null;
      onClose();
      launcher.handleResult(result);
      props.onExecuted();
    } catch (caught) {
      setError(printSubmitErrorText(caught, 'print'));
    } finally {
      setSubmittingTemplateId(null);
    }
  }

  async function executeReprint() {
    if (!reprint) return;
    const reasonError = validateReason();
    if (reasonError) {
      setError(reasonError);
      return;
    }
    const trimmed = note.trim();
    const input = { reason: reason!, ...(trimmed ? { note: trimmed } : {}) };
    setSubmittingTemplateId('reprint');
    setError(null);
    try {
      const result = await submitPrintReprint(
        reprint.jobId,
        input,
        keyFor(JSON.stringify({ jobId: reprint.jobId, ...input })),
      );
      keyRef.current = null;
      onClose();
      launcher.handleResult(result);
      props.onExecuted();
    } catch (caught) {
      setError(printSubmitErrorText(caught, 'print'));
    } finally {
      setSubmittingTemplateId(null);
    }
  }

  async function executeDocument(template: PrintTemplate) {
    if (!button) {
      setError(printCopy.panel.templatesFailed);
      return;
    }
    const unsupported = unsupportedCheckedOptions(button, template, effectiveOptions);
    if (unsupported.length) {
      setError(printCopy.panel.optionUnsupportedForTemplate);
      return;
    }
    const input = {
      jobType: 'document_print' as const,
      buttonKey: props.buttonKey,
      templateId: template.id,
      documentIds: props.documents.map((document) => document.id),
      ...(button.targetType === 'outbound_trip' ? { tripId: props.tripId } : {}),
      format: 'pdf' as const,
      options: buildDocumentOptions(button, template, effectiveOptions),
    };
    setSubmittingTemplateId(template.id);
    setError(null);
    try {
      const result = await submitPrintJob(input, keyFor(JSON.stringify(input)));
      keyRef.current = null;
      onClose();
      launcher.handleResult(result);
      props.onExecuted();
    } catch (caught) {
      setError(printSubmitErrorText(caught, 'print'));
    } finally {
      setSubmittingTemplateId(null);
    }
  }

  const sortedTemplates = [...(templates ?? [])].sort((left, right) => {
    if (left.ownerScope !== right.ownerScope) return left.ownerScope === 'owner' ? -1 : 1;
    return left.name.localeCompare(right.name, 'zh-CN');
  });

  const reprintRow = reprint ? (
    <div className="wms-print-template-list" data-testid="print-template-list">
      <TemplateRow
        name={reprint.templateName ?? '原模板'}
        subtitle="按原发布版本重新生成"
        tag={<Tag className="wms-print-template-tag">{printCopy.panel.reprintTitle}</Tag>}
        onClick={() => void executeReprint()}
        disabled={Boolean(submittingTemplateId)}
        testId="print-reprint-template"
      />
    </div>
  ) : null;

  return (
    <div className="wms-print-panel" style={{ width: PRINT_PANEL_WIDTH }} data-testid="print-panel">
      <div className="wms-print-panel-head">
        <div className="wms-print-panel-heading">
          <div className="wms-print-panel-title">
            {statement
              ? `${printCopy.panel.statement.action} · ${printCopy.panel.statement.selected}`
              : `${props.actionLabel} · ${props.selectedText}`}
          </div>
          <div className="wms-print-panel-meta">
            <OwnerTag ownerName={props.ownerName} />
            <span className="wms-print-panel-meta-text">
              {statement || reprint ? '使用原打印数据' : '选择模板后立即生成'}
            </span>
          </div>
        </div>
        <Tooltip title={printCopy.panel.close} trigger={['hover', 'focus']}>
          <Button
            type="text"
            size="small"
            icon={<CloseOutlined aria-hidden />}
            aria-label={printCopy.panel.close}
            onClick={() => onClose(true)}
          />
        </Tooltip>
      </div>

      {error && <Alert type="error" showIcon title={error} className="wms-print-panel-error" />}
      {reprint && (
        <div className="wms-print-reprint" data-testid="print-reprint">
          <Typography.Text strong>{printCopy.panel.reprintReason}</Typography.Text>
          <Select<PrintReprintReason>
            style={{ width: '100%' }}
            aria-label={printCopy.panel.reprintReason}
            placeholder={printCopy.panel.reprintReasonPlaceholder}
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
          {reason === 'other' && (
            <Input
              aria-label={printCopy.panel.reprintNote}
              placeholder={printCopy.panel.reprintNotePlaceholder}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
            />
          )}
          <Typography.Text type="secondary">
            {printCopy.panel.reprintSource(reprint.jobNo, reprint.totalItems)}
          </Typography.Text>
          {reprint.totalItems > 1 && (
            <Typography.Text type="secondary">{printCopy.panel.reprintBatchHint}</Typography.Text>
          )}
          <Typography.Text type="secondary">{printCopy.panel.reprintHint}</Typography.Text>
        </div>
      )}
      {statement && (
        <div className="wms-print-reprint" data-testid="print-statement-reason">
          <Typography.Text strong>{printCopy.panel.statement.reason}</Typography.Text>
          <Select<PrintReprintReason>
            style={{ width: '100%' }}
            aria-label={printCopy.panel.statement.reason}
            placeholder={printCopy.panel.statement.reasonPlaceholder}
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
          {reason === 'other' && (
            <Input
              aria-label={printCopy.panel.statement.note}
              placeholder={printCopy.panel.statement.notePlaceholder}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={500}
            />
          )}
          <Typography.Text type="secondary">{printCopy.panel.statement.hint}</Typography.Text>
          <Typography.Text type="secondary">{printCopy.panel.statement.asyncHint}</Typography.Text>
        </div>
      )}

      {reprint ? (
        reprintRow
      ) : templatesLoading ? (
        <div className="wms-print-panel-state" role="status">
          {printCopy.panel.loadingTemplates}
        </div>
      ) : templatesError ? (
        <div className="wms-print-panel-state">
          <RequestError
            type="error"
            error={templatesError}
            title={printCopy.panel.templatesFailed}
            action={
              <Button size="small" onClick={() => void templatesRefetch()}>
                {printCopy.panel.retry}
              </Button>
            }
          />
        </div>
      ) : sortedTemplates.length === 0 ? (
        <div className="wms-print-panel-state" data-testid="print-panel-empty">
          <Alert
            type="info"
            showIcon
            title={printCopy.panel.noTemplate}
            description={
              admin ? (
                <Link to="/print-config?tab=templates" onClick={() => onClose()}>
                  {printCopy.panel.openConfig}
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <div className="wms-print-template-list" data-testid="print-template-list">
            {sortedTemplates.map((template) => {
              const unsupported = button ? unsupportedCapabilityLabels(button, template) : [];
              return (
                <TemplateRow
                  key={template.id}
                  name={template.name}
                  subtitle={
                    <>
                      {printCopy.panel.templateSubtitle(
                        template.paper,
                        template.outputFormat === 'both' ? 'PDF / XLSX' : template.outputFormat.toUpperCase(),
                        template.publishedVersion,
                      )}
                      {unsupported.length > 0 && (
                        <span className="wms-print-template-unsupported">
                          {' · '}
                          {printCopy.panel.templateUnsupported(unsupported)}
                        </span>
                      )}
                    </>
                  }
                  tag={
                    <Tag className="wms-print-template-tag">
                      {template.ownerScope === 'owner' ? printCopy.panel.ownerOnlyHint : printCopy.panel.commonHint}
                    </Tag>
                  }
                  onClick={() => void (statement ? executeStatement(template) : executeDocument(template))}
                  disabled={Boolean(submittingTemplateId)}
                  testId={`print-template-${template.id}`}
                />
              );
            })}
          </div>
          {!statement && (
            <div className="wms-print-options" data-testid="print-options">
              <button
                type="button"
                className="wms-print-options-toggle"
                aria-expanded={optionsOpen}
                onClick={() => setOptionsOpen((value) => !value)}
              >
                {optionsOpen ? <DownOutlined aria-hidden /> : <RightOutlined aria-hidden />}
                {optionsOpen ? printCopy.panel.hideOptions : printCopy.panel.showOptions}
              </button>
              {optionsOpen && (
                <div className="wms-print-options-body">
                  <div className="wms-print-option-row">
                    <Checkbox
                      checked={options.showOwnerName && support.showOwnerName}
                      disabled={!support.showOwnerName}
                      onChange={(event) => {
                        setOptions((current) => ({ ...current, showOwnerName: event.target.checked }));
                        setError(null);
                      }}
                    >
                      {printCopy.panel.showOwnerName}
                    </Checkbox>
                    {!support.showOwnerName && (
                      <Typography.Text type="secondary" className="wms-print-option-unsupported">
                        {printCopy.panel.optionUnsupported}
                      </Typography.Text>
                    )}
                  </div>
                  {button?.targetType !== 'inbound' && (
                    <div className="wms-print-option-row">
                      <Checkbox
                        checked={options.showConsigneeName && support.showConsigneeName}
                        disabled={!support.showConsigneeName}
                        onChange={(event) => {
                          setOptions((current) => ({ ...current, showConsigneeName: event.target.checked }));
                          setError(null);
                        }}
                      >
                        {printCopy.panel.showConsigneeName}
                      </Checkbox>
                      {!support.showConsigneeName && (
                        <Typography.Text type="secondary" className="wms-print-option-unsupported">
                          {printCopy.panel.optionUnsupported}
                        </Typography.Text>
                      )}
                    </div>
                  )}
                  <div className="wms-print-option-row">
                    <label htmlFor="wms-print-copies">{printCopy.panel.copies}</label>
                    <InputNumber
                      id="wms-print-copies"
                      aria-label={printCopy.panel.copies}
                      min={1}
                      max={50}
                      value={options.copies}
                      onChange={(value) =>
                        setOptions((current) => ({ ...current, copies: Number(value) || 1 }))
                      }
                    />
                  </div>
                  <Typography.Text type="secondary" className="wms-print-option-note">
                    {button?.targetType === 'inbound'
                      ? printCopy.panel.optionInboundNote
                      : printCopy.panel.optionOutboundNote}
                  </Typography.Text>
                </div>
              )}
            </div>
          )}
          <div className="wms-print-panel-hint">
            {reprint ? printCopy.panel.reprintRuleHint : '模板列表只显示已启用且适用于当前单据的项目。'}
          </div>
        </>
      )}
    </div>
  );
}

export interface PrintPanelTriggerProps {
  buttonKey: PrintButtonKey;
  documents: PrintDocumentTarget[];
  tripId?: string | null;
  label: string;
  ariaLabel?: string;
  type?: 'default' | 'primary' | 'link' | 'text';
  size?: 'small' | 'middle';
  icon?: ReactNode;
  className?: string;
  testId?: string;
  statement?: StatementTarget | null;
  disabledReason?: string;
  placement?: 'bottomLeft' | 'bottomRight' | 'topLeft' | 'topRight';
}

/**
 * B9 业务打印入口（360px 紧凑面板）：
 * 桌面 hover / focus / click 均可打开；指针移入面板不关闭；Esc / 外部点击 / 再次点击关闭；
 * 点模板即执行；补打原因未选不关闭、不提交。
 */
export function PrintPanelTrigger({
  buttonKey,
  documents,
  tripId = null,
  label,
  ariaLabel,
  type = 'default',
  size = 'middle',
  icon,
  className,
  testId,
  statement = null,
  disabledReason: externalDisabledReason,
  placement = 'bottomRight',
}: PrintPanelTriggerProps) {
  const admin = useIsAdmin();
  const buttons = usePrintButtons();
  const button = buttons.data?.items.find((item) => item.key === buttonKey);
  const [open, setOpen] = useState(false);
  const [openSeq, setOpenSeq] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const openSource = useRef<'hover' | 'focus' | 'click'>('click');
  const skipFocusOpen = useRef(false);
  const launcher = usePrintLauncher();
  const settings = usePrintSettings(admin);
  const defaultCopies = admin ? (settings.data?.defaultCopies ?? 1) : 1;

  const ownerCodes = new Set(documents.map((document) => document.ownerCode));
  const singleOwner = documents.length > 0 && ownerCodes.size === 1 ? documents[0]!.ownerCode : null;
  const ownerName = singleOwner ? (documents[0]?.ownerName ?? '') : '';
  const mixedOwner = ownerCodes.size > 1;
  const templates = usePrintTemplates(
    { buttonKey, ownerCode: singleOwner ?? undefined, scope: 'business' },
    Boolean(singleOwner),
  );

  const total = statement ? 1 : documents.length;
  const selectedText = statement ? printCopy.panel.statement.selected : printCopy.panel.selected(total);
  const printableProblem = statement
    ? undefined
    : (documents.find((document) => !document.printable)?.reason ?? undefined);
  const maxDocuments = statement ? 1 : (button?.maxDocuments ?? 50);
  const noTemplate = Boolean(singleOwner) && templates.isSuccess && templates.data.items.length === 0;

  const disabledReason =
    externalDisabledReason ??
    (!statement && documents.length === 0
      ? printCopy.panel.noSelection
      : mixedOwner
        ? printCopy.panel.mixedOwner
        : !statement && total > maxDocuments
          ? printCopy.panel.tooMany
          : !statement && printableProblem
            ? printableProblem
            : noTemplate
              ? printCopy.panel.noTemplate
              : undefined);

  // 单据补打识别：仅单选且已成功生成过文件时进入补打态；多选按普通打印处理。
  const historyQuery = usePrintJobs(
    { page: 1, pageSize: 50, view: 'documents', keyword: documents[0]?.targetLabel ?? '' },
    open && !statement && documents.length === 1 && !disabledReason,
  );
  const expectedType =
    button?.targetType === 'outbound_task'
      ? 'outbound_task'
      : button?.targetType === 'outbound_trip'
        ? 'outbound_trip'
        : button?.targetType === 'inbound'
          ? 'inbound'
          : 'outbound';
  const historyEntry =
    open && !statement && documents.length === 1
      ? historyQuery.data?.documentItems.find(
          (item) =>
            item.targetLabel === documents[0]?.targetLabel &&
            item.targetType === expectedType &&
            item.jobType === 'document_print' &&
            ['succeeded', 'partial'].includes(item.status),
        )
      : undefined;
  const reprintJob = usePrintJob(historyEntry?.latestJobId ?? null, false);
  const reprint: ReprintSource | null = historyEntry
    ? {
        jobId: historyEntry.latestJobId,
        jobNo: historyEntry.latestJobNo,
        templateName: historyEntry.templateName,
        totalItems: reprintJob.data?.totalItems ?? 1,
      }
    : null;

  function openPanel() {
    setOpenSeq((value) => value + 1);
    setOpen(true);
  }

  function close(returnFocus = false) {
    setOpen(false);
    if (returnFocus) {
      skipFocusOpen.current = true;
      triggerRef.current?.focus();
      window.setTimeout(() => {
        skipFocusOpen.current = false;
      }, 0);
    }
  }

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      // Select/下拉浮层挂到 body，不在面板 DOM 内；点选项属于面板内交互，不能按外部点击关闭。
      if (target instanceof Element && target.closest('.ant-select-dropdown')) return;
      close();
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close(true);
      }
    };
    document.addEventListener('pointerdown', handlePointer, true);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointer, true);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const disabled = Boolean(disabledReason);
  const tooltip = disabled ? (
    <span>
      {disabledReason}
      {noTemplate && admin && (
        <>
          {' '}
          <Link to="/print-config?tab=templates">{printCopy.panel.openConfig}</Link>
        </>
      )}
    </span>
  ) : (
    ''
  );

  const trigger = (
    <Tooltip title={tooltip} trigger={['hover', 'focus']}>
      <span className={className}>
        <Button
          ref={triggerRef}
          type={type}
          size={size}
          icon={icon}
          aria-label={ariaLabel ?? label}
          aria-disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={disabled ? 'wms-print-trigger-disabled' : undefined}
          data-testid={testId}
          onClick={(event) => {
            event.stopPropagation();
            if (disabled) return;
            if (open && openSource.current === 'click') {
              close();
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
          {label}
        </Button>
      </span>
    </Tooltip>
  );

  return (
    <>
      <Popover
        open={open && !disabled}
        trigger={[]}
        placement={placement}
        arrow={false}
        destroyOnHidden
        classNames={{ root: 'wms-print-popover' }}
        styles={{ container: { padding: 0 } }}
        content={
          <div ref={panelRef}>
            <PanelContent
              key={openSeq}
              button={button}
              buttonKey={buttonKey}
              actionLabel={statement ? printCopy.panel.statement.action : (button?.actionLabel ?? label)}
              selectedText={selectedText}
              ownerName={ownerName}
              templates={templates.data?.items}
              templatesLoading={Boolean(singleOwner) && templates.isLoading}
              templatesError={templates.error}
              templatesRefetch={() => void templates.refetch()}
              admin={admin}
              statement={statement}
              documents={documents}
              tripId={tripId}
              reprint={reprint}
              defaultCopies={defaultCopies}
              onClose={close}
              onExecuted={() => void historyQuery.refetch()}
              launcher={launcher}
            />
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

export function StatementReprintTrigger({
  target,
  type = 'primary',
  size = 'middle',
  testId,
  label,
  ariaLabel,
}: {
  target: StatementTarget;
  type?: 'default' | 'primary' | 'link' | 'text';
  size?: 'small' | 'middle';
  testId?: string;
  label?: string;
  ariaLabel?: string;
}) {
  const documents: PrintDocumentTarget[] = [
    {
      id: target.id,
      targetLabel: target.targetLabel,
      ownerCode: target.ownerCode,
      ownerName: target.ownerName,
      printable: true,
    },
  ];
  return (
    <PrintPanelTrigger
      buttonKey="statements.detail.reprint"
      documents={documents}
      statement={target}
      label={label ?? printCopy.panel.statement.action}
      ariaLabel={ariaLabel ?? label ?? printCopy.panel.statement.action}
      type={type}
      size={size}
      testId={testId}
      placement="bottomRight"
    />
  );
}
