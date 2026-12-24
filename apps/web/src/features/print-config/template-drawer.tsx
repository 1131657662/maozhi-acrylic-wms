import { useEffect, useState } from 'react';
import { z } from 'zod';
import { App, AutoComplete, Button, Drawer, Input, Popconfirm, Select, Skeleton, Space, Switch, Tag, Typography } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  printReportIdSchema,
  printTemplateOutputFormatSchema,
  type PrintButtonKey,
  type PrintTemplate,
  type PrintTemplateValidation,
} from '@wms/contracts';

type PrintTemplateOutputFormat = z.infer<typeof printTemplateOutputFormatSchema>;
import { RequestError } from '../../components/RequestError';
import { printCopy } from '../print/copy';
import { printErrorText } from '../print/errors';
import {
  createPrintTemplate,
  publishPrintTemplate,
  updatePrintTemplate,
  validatePrintTemplate,
} from '../print/api';
import { printKeys, usePrintButtons } from '../print/keys';
import type { MasterItem } from '@wms/contracts';

const copy = printCopy.templates;
const COMMON = '__common__';

export type TemplateDrawerMode = 'new' | 'edit' | 'view';

interface Props {
  open: boolean;
  mode: TemplateDrawerMode;
  template: PrintTemplate | null;
  owners: readonly MasterItem[];
  onClose: () => void;
  onSaved: () => void;
}

function formatOptions(button: { targetType: string } | undefined): { value: PrintTemplateOutputFormat; label: string }[] {
  if (button?.targetType === 'report')
    return [
      { value: 'xlsx', label: copy.formatXlsx },
      { value: 'both', label: copy.formatBoth },
    ];
  return [
    { value: 'pdf', label: copy.formatPdf },
    { value: 'both', label: copy.formatBoth },
  ];
}

function formatLabel(format: string): string {
  if (format === 'both') return copy.formatBoth;
  if (format === 'xlsx') return copy.formatXlsx;
  return copy.formatPdf;
}

export function TemplateDrawer({ open, mode, template, owners, onClose, onSaved }: Props) {
  const { message } = App.useApp();
  const client = useQueryClient();
  const buttons = usePrintButtons(open);
  const [name, setName] = useState('');
  const [buttonKey, setButtonKey] = useState('');
  const [ownerCode, setOwnerCode] = useState(COMMON);
  const [reportId, setReportId] = useState('');
  const [paper, setPaper] = useState('A4 纵向');
  const [outputFormat, setOutputFormat] = useState<PrintTemplateOutputFormat>('pdf');
  const [enabled, setEnabled] = useState(false);
  const [validation, setValidation] = useState<PrintTemplateValidation | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const readOnly = mode === 'view';
  const published = Boolean(template?.published);
  const bindingLocked = mode === 'edit' && published;

  useEffect(() => {
    if (!open) return;
    setName(template?.name ?? '');
    setButtonKey(template?.buttonKey ?? '');
    setOwnerCode(template?.ownerCode ?? COMMON);
    setReportId(template?.reportId ?? '');
    setPaper(template?.paper ?? 'A4 纵向');
    setOutputFormat(template?.outputFormat ?? 'pdf');
    setEnabled(template?.enabled ?? false);
    setValidation(null);
    setError(null);
    setChecking(false);
    setSaving(false);
  }, [open, template]);

  const button = buttons.data?.items.find((item) => item.key === buttonKey);
  const optionsFormat = formatOptions(button);

  function onButtonChange(value: string) {
    setButtonKey(value);
    setValidation(null);
    setError(null);
    const next = buttons.data?.items.find((item) => item.key === value);
    const allowed = formatOptions(next).map((option) => option.value);
    if (!allowed.includes(outputFormat)) setOutputFormat(allowed[0] ?? 'pdf');
  }

  function bindingInput() {
    const parsed = printReportIdSchema.safeParse(reportId);
    if (!buttonKey) return { error: '请选择用途与入口' };
    if (!parsed.success) return { error: '报表编号必须是打印报表工作台中的目标报表数值编号，不能填写来源编码或旧编号' };
    if (!paper.trim()) return { error: '请填写纸张' };
    return {
      input: {
        buttonKey: buttonKey as PrintButtonKey,
        ownerCode: ownerCode === COMMON ? null : ownerCode,
        reportId: parsed.data,
        outputFormat,
        paper: paper.trim(),
      },
    };
  }

  async function runCheck() {
    const binding = bindingInput();
    if ('error' in binding) {
      setError(binding.error ?? '填写内容不完整');
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const result = await validatePrintTemplate(binding.input);
      setValidation(result);
    } catch (caught) {
      setValidation(null);
      setError(printErrorText(caught));
    } finally {
      setChecking(false);
    }
  }

  async function save() {
    if (readOnly) return;
    if (!name.trim()) {
      setError('请填写打印按钮名称');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (template) {
        if (published) {
          await updatePrintTemplate(template.id, { name: name.trim(), enabled });
          message.success(copy.saved);
          await client.invalidateQueries({ queryKey: printKeys._def });
          onSaved();
          onClose();
          return;
        }
        const binding = bindingInput();
        if ('error' in binding) {
          setError(binding.error ?? '填写内容不完整');
          return;
        }
        await updatePrintTemplate(template.id, { name: name.trim(), ...binding.input });
        if (enabled) {
          const result = await publishPrintTemplate(template.id);
          message.success(copy.publishDone(result.version));
        } else {
          message.success(copy.saved);
        }
      } else {
        const binding = bindingInput();
        if ('error' in binding) {
          setError(binding.error ?? '填写内容不完整');
          return;
        }
        const created = await createPrintTemplate({ name: name.trim(), ...binding.input });
        if (enabled) {
          try {
            const result = await publishPrintTemplate(created.id);
            message.success(copy.publishDone(result.version));
          } catch (caught) {
            // 模板已保存为停用；检查/指纹失败不启用，不重复创建，关闭后可在列表重新发布。
            message.warning(copy.savedDisabledBecauseCheck);
            message.error(`${copy.publishFailed}：${printErrorText(caught)}`);
          }
        } else {
          message.success(copy.saved);
        }
      }
      await client.invalidateQueries({ queryKey: printKeys._def });
      onSaved();
      onClose();
    } catch (caught) {
      await client.invalidateQueries({ queryKey: printKeys._def });
      onSaved();
      setError(printErrorText(caught));
    } finally {
      setSaving(false);
    }
  }

  const title = mode === 'new' ? copy.drawerNew : mode === 'view' ? copy.drawerView : copy.drawerEdit;
  const ownerOptions = [
    { value: COMMON, label: copy.ownerCommon },
    ...owners.map((owner) => ({
      value: owner.code,
      label: owner.active ? owner.name : `${owner.name}（已停用）`,
    })),
  ];

  return (
    <Drawer
      title={title}
      open={open}
      onClose={onClose}
      size={480}
      destroyOnHidden
      data-testid="print-template-drawer"
      footer={
        readOnly ? (
          <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
            <Button onClick={onClose}>{copy.close}</Button>
          </Space>
        ) : (
          <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
            <Button onClick={onClose}>{copy.cancel}</Button>
            <Button loading={checking} onClick={() => void runCheck()}>
              {checking ? copy.checking : copy.check}
            </Button>
            {enabled && !published ? (
              <Popconfirm
                title={copy.publishConfirm}
                okText={copy.publish}
                cancelText={copy.cancel}
                onConfirm={() => void save()}
              >
                <Button type="primary" loading={saving}>
                  {copy.saveAndEnable}
                </Button>
              </Popconfirm>
            ) : (
              <Button type="primary" loading={saving} onClick={() => void save()}>
                {enabled ? copy.saveAndEnable : copy.save}
              </Button>
            )}
          </Space>
        )
      }
    >
      {!buttons.data && buttons.error ? (
        <RequestError
          error={buttons.error}
          title={copy.loadFailed}
          retry={() => void buttons.refetch()}
        />
      ) : !buttons.data ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          {error && <Typography.Text type="danger">{error}</Typography.Text>}
          {bindingLocked && (
            <Typography.Paragraph type="warning" className="wms-print-note">
              {copy.publishedReadonly}
            </Typography.Paragraph>
          )}
          <section className="wms-print-form-group">
            <Typography.Title level={5}>{copy.groupBinding}</Typography.Title>
            <div className="wms-print-field">
              <label htmlFor="print-template-name">{copy.name}</label>
              <Input
                id="print-template-name"
                value={name}
                disabled={readOnly}
                placeholder={copy.namePlaceholder}
                aria-label={copy.name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="wms-print-field">
              <label htmlFor="print-template-button">{copy.buttonKey}</label>
              <Select
                id="print-template-button"
                aria-label={copy.buttonKey}
                style={{ width: '100%' }}
                value={buttonKey || undefined}
                disabled={readOnly || bindingLocked}
                placeholder={copy.buttonKeyPlaceholder}
                onChange={onButtonChange}
                options={buttons.data.items.map((item) => ({
                  value: item.key,
                  label: `${item.label} · ${item.actionLabel}`,
                }))}
              />
            </div>
            <div className="wms-print-field">
              <label htmlFor="print-template-owner">{copy.owner}</label>
              <Select
                id="print-template-owner"
                aria-label={copy.owner}
                style={{ width: '100%' }}
                value={ownerCode}
                disabled={readOnly || bindingLocked}
                placeholder={copy.ownerPlaceholder}
                onChange={setOwnerCode}
                options={ownerOptions}
              />
              <Typography.Text type="secondary">{copy.commonOwnerCapability}</Typography.Text>
            </div>
          </section>
          <section className="wms-print-form-group">
            <Typography.Title level={5}>{copy.groupLayout}</Typography.Title>
            <div className="wms-print-field">
              <label htmlFor="print-template-report">{copy.reportId}</label>
              <Input
                id="print-template-report"
                value={reportId}
                disabled={readOnly || bindingLocked}
                placeholder={copy.reportIdPlaceholder}
                aria-label={copy.reportId}
                inputMode="numeric"
                onChange={(event) => {
                  setReportId(event.target.value);
                  setValidation(null);
                }}
              />
              <Typography.Text type="secondary">{copy.reportIdHint}</Typography.Text>
            </div>
            <div className="wms-print-field">
              <label htmlFor="print-template-paper">{copy.paper}</label>
              <AutoComplete
                id="print-template-paper"
                aria-label={copy.paper}
                style={{ width: '100%' }}
                value={paper}
                disabled={readOnly || bindingLocked}
                placeholder={copy.paperPlaceholder}
                options={copy.paperOptions.map((value) => ({ value }))}
                onChange={setPaper}
              />
            </div>
            <div className="wms-print-field">
              <label htmlFor="print-template-format">{copy.outputFormat}</label>
              <Select
                id="print-template-format"
                aria-label={copy.outputFormat}
                style={{ width: '100%' }}
                value={outputFormat}
                disabled={readOnly || bindingLocked}
                onChange={(value: PrintTemplateOutputFormat) => setOutputFormat(value)}
                options={optionsFormat}
              />
              <Typography.Text type="secondary">
                {button?.targetType === 'report' ? copy.formatReportHint : copy.formatDocumentHint}
              </Typography.Text>
            </div>
          </section>
          <section className="wms-print-form-group">
            <Typography.Title level={5}>{copy.groupCheck}</Typography.Title>
            {published ? (
              <div className="wms-print-field">
                <label htmlFor="print-template-enabled">{copy.enableLabel}</label>
                <Switch
                  id="print-template-enabled"
                  aria-label={copy.enableLabel}
                  checked={enabled}
                  disabled={readOnly}
                  onChange={setEnabled}
                />
                <Typography.Text type="secondary">{copy.enablePublishedHint}</Typography.Text>
              </div>
            ) : (
              <div className="wms-print-field">
                <label htmlFor="print-template-enabled">{copy.enableLabel}</label>
                <Switch
                  id="print-template-enabled"
                  aria-label={copy.enableLabel}
                  checked={enabled}
                  disabled={readOnly}
                  onChange={setEnabled}
                />
                <Typography.Text type="secondary">{copy.enableUnpublishedHint}</Typography.Text>
              </div>
            )}
            <Typography.Paragraph type="secondary" className="wms-print-note">
              {copy.checkNote}
            </Typography.Paragraph>
            {validation ? (
              <div className="wms-print-check-list" data-testid="print-template-checks">
                <Space wrap size={8}>
                  <Tag color={validation.passed ? 'success' : 'error'}>
                    {validation.passed ? copy.checkPassed : copy.checkFailed}
                  </Tag>
                  <Typography.Text type="secondary">{copy.fingerprint(validation.fingerprint)}</Typography.Text>
                </Space>
                {validation.checks.map((check) => (
                  <div key={check.key} className="wms-print-check-row">
                    <Space size={8} wrap>
                      <Typography.Text strong>{check.label}</Typography.Text>
                      <Tag color={check.passed ? 'success' : 'error'}>
                        {check.passed ? printCopy.connection.ok : printCopy.connection.failed}
                      </Tag>
                    </Space>
                    <Typography.Text type={check.passed ? 'secondary' : undefined}>{check.message}</Typography.Text>
                  </div>
                ))}
              </div>
            ) : (
              <Typography.Text type="secondary">{copy.checkNoResult}</Typography.Text>
            )}
            {template && (
              <Typography.Text type="secondary">
                {`${formatLabel(template.outputFormat)} · ${template.paper}`}
              </Typography.Text>
            )}
          </section>
        </Space>
      )}
    </Drawer>
  );
}
