import { useEffect, useRef, useState, type Key } from 'react';
import { CloseOutlined } from '@ant-design/icons';
import { Alert, Button, Popover, Radio, Tag, Tooltip, Typography } from 'antd';
import { Link } from '@umijs/max';
import type { PrintButtonKey, PrintTemplate } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { useIsAdmin } from '../auth/role-gate';
import { submitPrintJob } from './api';
import { printCopy } from './copy';
import { printSubmitErrorText } from './errors';
import { PRINT_PANEL_WIDTH } from './constants';
import { usePrintTemplates } from './keys';
import { PrintJobProgressModal } from './job-progress';
import { usePrintLauncher } from './use-launch';
import './print.css';

export interface ReportExportContext {
  buttonKey: PrintButtonKey;
  reportLabel: string;
  query: Record<string, string>;
  viewToken: string;
  selected: { id: string; token: string }[];
  total: number;
  pageCount: number;
  ownerCodes: string[];
  disabledReason?: string;
}

type ReportScope = 'all' | 'page' | 'selected';

/** 报表页把当前查询与勾选转换为导出模板上下文（与导出明细数据相同的范围语义）。 */
export function reportTemplateExportContext(input: {
  buttonKey: PrintButtonKey;
  reportLabel: string;
  params: Record<string, string>;
  data?: { viewToken?: string; total: number; items: readonly unknown[] };
  selection: { keys: readonly Key[]; tokens: Record<string, string> };
  disabledReason?: string;
}): ReportExportContext {
  return {
    buttonKey: input.buttonKey,
    reportLabel: input.reportLabel,
    query: input.params,
    viewToken: input.data?.viewToken ?? '',
    selected: input.selection.keys.map((id) => ({
      id: String(id),
      token: input.selection.tokens[String(id)] ?? '',
    })),
    total: input.data?.total ?? 0,
    pageCount: input.data?.items.length ?? 0,
    ownerCodes: (input.params.owner ?? '')
      .split(',')
      .map((code) => code.trim())
      .filter(Boolean),
    disabledReason: input.disabledReason,
  };
}

function applicableTemplates(templates: readonly PrintTemplate[], ownerCodes: string[]): PrintTemplate[] {
  return templates
    .filter((template) => {
      if (template.ownerScope === 'common') return true;
      if (ownerCodes.length !== 1) return false;
      return template.ownerCode === ownerCodes[0];
    })
    .sort((left, right) => {
      if (left.ownerScope !== right.ownerScope) return left.ownerScope === 'owner' ? -1 : 1;
      return left.name.localeCompare(right.name, 'zh-CN');
    });
}

function ReportExportPanel({
  context,
  templates,
  loading,
  error,
  refetch,
  admin,
  onClose,
  onExecuted,
  launcher,
}: {
  context: ReportExportContext;
  templates: readonly PrintTemplate[] | undefined;
  loading: boolean;
  error: unknown;
  refetch: () => unknown;
  admin: boolean;
  onClose: (returnFocus?: boolean) => void;
  onExecuted: () => void;
  launcher: ReturnType<typeof usePrintLauncher>;
}) {
  const copy = printCopy.reportExport;
  const keyRef = useRef<{ signature: string; value: string } | null>(null);
  const [scope, setScope] = useState<ReportScope>('all');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const items = applicableTemplates(templates ?? [], context.ownerCodes);
  const selectedReady =
    context.selected.length > 0 && context.selected.every((item) => /^[a-f0-9]{64}$/.test(item.token));

  async function execute(template: PrintTemplate) {
    if (submitting) return;
    setErrorText(null);
    if (!context.viewToken) {
      setErrorText(copy.noView);
      return;
    }
    if (scope === 'selected' && !selectedReady) {
      setErrorText(copy.selectedUnavailable);
      return;
    }
    if ((scope === 'all' && context.total === 0) || (scope === 'page' && context.pageCount === 0)) {
      setErrorText(copy.emptyScope);
      return;
    }
    const input = {
      jobType: 'report_template_export' as const,
      buttonKey: context.buttonKey,
      templateId: template.id,
      format: 'xlsx' as const,
      scope,
      query: context.query,
      viewToken: context.viewToken,
      selected: scope === 'selected' ? context.selected : [],
    };
    const signature = JSON.stringify(input);
    if (keyRef.current?.signature !== signature)
      keyRef.current = { signature, value: crypto.randomUUID() };
    setSubmitting(template.id);
    try {
      const result = await submitPrintJob(input, keyRef.current.value);
      keyRef.current = null;
      onClose();
      launcher.handleResult(result, () => printCopy.reportExport.asyncStarted);
      onExecuted();
    } catch (caught) {
      setErrorText(printSubmitErrorText(caught, 'reportExport'));
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="wms-print-panel" style={{ width: PRINT_PANEL_WIDTH }} data-testid="report-export-panel">
      <div className="wms-print-panel-head">
        <div className="wms-print-panel-heading">
          <div className="wms-print-panel-title">
            {copy.title} · {context.reportLabel}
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
      <Typography.Paragraph type="secondary" className="wms-print-panel-desc">
        {copy.description}
      </Typography.Paragraph>
      {errorText && <Alert type="error" showIcon title={errorText} className="wms-print-panel-error" />}
      <div className="wms-print-options-body">
        <Typography.Text strong>{copy.scope}</Typography.Text>
        <Radio.Group
          aria-label={copy.scope}
          value={scope}
          onChange={(event) => {
            setScope(event.target.value as ReportScope);
            setErrorText(null);
          }}
          options={[
            { value: 'all', label: copy.scopeAll(context.total), disabled: context.total === 0 },
            { value: 'page', label: copy.scopePage(context.pageCount), disabled: context.pageCount === 0 },
            {
              value: 'selected',
              label: copy.scopeSelected(context.selected.length),
              disabled: context.selected.length === 0,
            },
          ]}
        />
      </div>
      {loading ? (
        <div className="wms-print-panel-state" role="status">
          {copy.loadingTemplates}
        </div>
      ) : error ? (
        <div className="wms-print-panel-state">
          <RequestError
            type="error"
            error={error}
            title={copy.templatesFailed}
            action={
              <Button size="small" onClick={() => void refetch()}>
                {copy.retry}
              </Button>
            }
          />
        </div>
      ) : items.length === 0 ? (
        <div className="wms-print-panel-state" data-testid="report-export-empty">
          <Alert
            type="info"
            showIcon
            title={copy.noTemplate}
            description={
              admin ? (
                <Link to="/print-config?tab=templates" onClick={() => onClose()}>
                  {copy.openConfig}
                </Link>
              ) : (
                copy.noMatch
              )
            }
          />
        </div>
      ) : (
        <div className="wms-print-template-list" data-testid="report-export-templates">
          {items.map((template) => (
            <button
              key={template.id}
              type="button"
              className="wms-print-template-row"
              onClick={() => void execute(template)}
              disabled={Boolean(submitting)}
              data-testid={`report-export-template-${template.id}`}
            >
              <span className="wms-print-template-main">
                <span className="wms-print-template-name">{template.name}</span>
                <span className="wms-print-template-sub">
                  {printCopy.panel.templateSubtitle(
                    template.paper,
                    template.outputFormat === 'both' ? 'PDF / XLSX' : template.outputFormat.toUpperCase(),
                    template.publishedVersion,
                  )}
                </span>
              </span>
              <Tag className="wms-print-template-tag">
                {template.ownerScope === 'owner' ? printCopy.panel.ownerOnlyHint : printCopy.panel.commonHint}
              </Tag>
            </button>
          ))}
        </div>
      )}
      <div className="wms-print-panel-hint">{copy.distinctHint}</div>
    </div>
  );
}

/** 六个报表页的「导出模板」独立入口：XLSX、一律异步，不进入单据 PDF 打印面板。 */
export function ReportTemplateExportTrigger({ context }: { context: ReportExportContext }) {
  const admin = useIsAdmin();
  const [open, setOpen] = useState(false);
  const [openSeq, setOpenSeq] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const launcher = usePrintLauncher();
  // V-06：业务视图未传货主时只返回通用模板；单货主范围传 ownerCode 以包含该货主专用模板。
  const ownerTemplates = context.ownerCodes.length === 1 ? context.ownerCodes[0] : undefined;
  const templates = usePrintTemplates(
    { buttonKey: context.buttonKey, scope: 'business', ...(ownerTemplates ? { ownerCode: ownerTemplates } : {}) },
    true,
  );
  const total = context.total;
  const disabledReason =
    context.disabledReason ?? (!context.viewToken ? printCopy.reportExport.noView : total === 0 ? printCopy.reportExport.emptyScope : undefined);
  const disabled = Boolean(disabledReason);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('.ant-select-dropdown')) return;
      setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', handlePointer, true);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handlePointer, true);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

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
            <ReportExportPanel
              key={openSeq}
              context={context}
              templates={templates.data?.items}
              loading={templates.isLoading}
              error={templates.error}
              refetch={() => void templates.refetch()}
              admin={admin}
              onClose={(returnFocus) => {
                setOpen(false);
                if (returnFocus) triggerRef.current?.focus();
              }}
              onExecuted={() => undefined}
              launcher={launcher}
            />
          </div>
        }
      >
        <Tooltip title={disabled ? disabledReason : ''} trigger={['hover', 'focus']}>
          <span>
            <Button
              ref={triggerRef}
              aria-label={printCopy.reportExport.button}
              aria-disabled={disabled}
              aria-haspopup="dialog"
              aria-expanded={open}
              className={disabled ? 'wms-print-trigger-disabled' : undefined}
              data-testid="report-template-export"
              onClick={() => {
                if (disabled) return;
                if (open) {
                  setOpen(false);
                  return;
                }
                setOpenSeq((value) => value + 1);
                setOpen(true);
              }}
            >
              {printCopy.reportExport.button}
            </Button>
          </span>
        </Tooltip>
      </Popover>
      <PrintJobProgressModal
        jobId={launcher.progressJobId}
        open={launcher.progressJobId !== null}
        onClose={launcher.closeProgress}
      />
    </>
  );
}
