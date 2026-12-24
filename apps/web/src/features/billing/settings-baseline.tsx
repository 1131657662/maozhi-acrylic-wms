import { useEffect, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  Alert, App, Button, Checkbox, DatePicker, Drawer, Form, Input, InputNumber, Modal, Select, Table, Tag } from 'antd';
import { MinusCircleOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { HintTooltip } from '../../components/HintTooltip';
import { useSubmissionKey } from '../../components/form-protection/use-submission-key';
import { useBillingDirtyClose } from './use-billing-dirty-close';
import {
  confirmOpeningBaseline,
  createOpeningBaseline,
  getBaselineReference,
  replaceOpeningBaseline,
  updateOpeningBaseline,
  type BaselineLineInput,
} from './api';
import { useInvalidateBilling, useOpeningBaselines } from './keys';
import { billingCopy as t } from './copy';
import {
  OPENING_DATE,
  OPENING_MONTH,
  baselineConfirmProblem,
  baselineReasonRequired,
  baselineStatusText,
  parseBaselinePaste,
  zeroPaddedTonnes,
} from './model';
import type { OpeningBaseline } from './schema';
import { GuardedButton, billingErrorText, useProductDirectory } from './shared';
import { warehouseDisplayName, type SettingsSectionProps, type WarehouseOption } from './settings-shared';
import { StatusTag } from '../../components/ui';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';

const baselineTone: Record<string, 'default' | 'processing' | 'success' | 'warning' | 'error'> = {
  draft: 'warning',
  confirmed: 'success',
  superseded: 'default',
};

function productName(code: string, products: readonly { code: string; name: string }[]): string {
  return products.find((product) => product.code === code)?.name ?? '商品';
}

function lineCountText(baseline: OpeningBaseline | undefined): string {
  if (!baseline) return '—';
  if (baseline.status === 'confirmed' && baseline.lines.length === 0) return '已确认零期初';
  return `${baseline.lines.length} 行`;
}

function ConfirmModal({
  baseline,
  onClose,
  onDone,
}: {
  baseline: OpeningBaseline | null;
  onClose: () => void;
  onDone: (baseline: OpeningBaseline) => void;
}) {
  const copy = t.settings.baselineSection;
  const modal = copy.confirmModal;
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const { message } = App.useApp();
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!baseline) return;
    setReason('');
    setChecked(false);
    setError(null);
    intent.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseline?.id]);

  const required = baselineReasonRequired(baseline?.reference);
  const problem = baselineConfirmProblem(baseline?.reference, reason);
  const totalWeight = (baseline?.lines ?? []).reduce((sum, line) => sum + Number(line.weightTonnes || 0), 0).toFixed(4);

  const mutation = useMutation({
    mutationFn: () => {
      if (!baseline) throw new Error('missing baseline');
      return confirmOpeningBaseline(
        baseline.id,
        { revision: baseline.revision, ...(reason.trim() ? { differenceReason: reason.trim() } : {}) },
        intent.value(),
      );
    },
    onSuccess: async (saved) => {
      intent.clear();
      await invalidate();
      message.success(modal.success);
      onDone(saved);
    },
    onError: (caught) => setError(billingErrorText(caught)),
  });

  function submit() {
    setError(null);
    if (problem) {
      setError(problem);
      return;
    }
    if (!checked) {
      setError(modal.checkboxRequired);
      return;
    }
    mutation.mutate();
  }

  return (
    <Modal
      open={Boolean(baseline)}
      title={modal.title}
      onCancel={() => (!mutation.isPending ? onClose() : undefined)}
      destroyOnHidden
      width={640}
      maskClosable={false}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={onClose} disabled={mutation.isPending}>
            {modal.cancel}
          </Button>
          <Button type="primary" loading={mutation.isPending} onClick={submit} data-testid="baseline-confirm-submit">
            {mutation.isPending ? modal.submitting : modal.submit}
          </Button>
        </div>
      }
    >
      {baseline ? (
        <div className="billing-drawer-body" data-testid="baseline-confirm-modal">
          <Alert type="warning" showIcon title={modal.warning} />
          {error ? <Alert type="error" showIcon title={error} /> : null}
          <dl className="billing-preview-meta">
            <div>
              <dt>{modal.effectiveFrom}</dt>
              <dd>{baseline.effectiveFrom}</dd>
            </div>
            <div>
              <dt>{modal.warehouse}</dt>
              <dd>{baseline.warehouseName || '仓库'}</dd>
            </div>
            <div>
              <dt>{modal.lineCount}</dt>
              <dd>{baseline.lines.length}</dd>
            </div>
            <div>
              <dt>{modal.totalWeight}</dt>
              <dd>{totalWeight}</dd>
            </div>
          </dl>
          {baseline.lines.length === 0 ? <Alert type="info" showIcon title={modal.zeroCase} /> : null}
          {baseline.reference && !baseline.reference.available ? (
            <Alert type="warning" showIcon title={copy.referenceUnavailable} />
          ) : baseline.reference && baseline.reference.hasDifference ? (
            <Alert type="warning" showIcon title={copy.referenceDiff} />
          ) : baseline.reference ? (
            <Alert type="success" showIcon title={copy.referenceSame} />
          ) : null}
          <label className="billing-field">
            <span className="billing-field-label">
              {modal.differenceReason}
              {required ? <span className="billing-required"> *</span> : null}
            </span>
            <Input.TextArea
              rows={3}
              maxLength={500}
              value={reason}
              placeholder={modal.differencePlaceholder}
              status={required && !reason.trim() ? 'warning' : undefined}
              onChange={(event) => {
                setReason(event.target.value);
                setError(null);
              }}
            />
            {required ? <span className="billing-hint">{modal.differenceRequired}</span> : null}
          </label>
          <Checkbox checked={checked} onChange={(event) => setChecked(event.target.checked)}>
            {modal.checkbox}
          </Checkbox>
        </div>
      ) : null}
    </Modal>
  );
}

function ReplaceModal({
  baseline,
  onClose,
  onDone,
}: {
  baseline: OpeningBaseline | null;
  onClose: () => void;
  onDone: (baseline: OpeningBaseline) => void;
}) {
  const copy = t.settings.baselineSection.replaceModal;
  const { message } = App.useApp();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!baseline) return;
    setReason('');
    setError(null);
    intent.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseline?.id]);

  const mutation = useMutation({
    mutationFn: () => {
      if (!baseline) throw new Error('missing baseline');
      return replaceOpeningBaseline(baseline.id, { reason: reason.trim() }, intent.value());
    },
    onSuccess: async (draft) => {
      intent.clear();
      await invalidate();
      message.success(copy.nextStep);
      onDone(draft);
    },
    onError: (caught) => setError(billingErrorText(caught)),
  });

  function submit() {
    setError(null);
    if (!reason.trim()) {
      setError(copy.reasonRequired);
      return;
    }
    mutation.mutate();
  }

  return (
    <Modal
      open={Boolean(baseline)}
      title={copy.title}
      onCancel={() => (!mutation.isPending ? onClose() : undefined)}
      destroyOnHidden
      width={560}
      maskClosable={false}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={onClose} disabled={mutation.isPending}>
            {copy.cancel}
          </Button>
          <Button type="primary" loading={mutation.isPending} onClick={submit} data-testid="baseline-replace-submit">
            {mutation.isPending ? copy.submitting : copy.submit}
          </Button>
        </div>
      }
    >
      <div className="billing-drawer-body">
        <Alert type="info" showIcon title={copy.hint} />
        {error ? <Alert type="error" showIcon title={error} /> : null}
        <label className="billing-field">
          <span className="billing-field-label">
            {copy.reason} <span className="billing-required">*</span>
          </span>
          <Input.TextArea
            rows={3}
            maxLength={500}
            value={reason}
            placeholder={copy.reasonPlaceholder}
            onChange={(event) => {
              setReason(event.target.value);
              setError(null);
            }}
          />
        </label>
      </div>
    </Modal>
  );
}

interface EditorLineValues {
  productCode?: string;
  packages?: number | string | null;
  weightTonnes?: string | null;
}

interface EditorValues {
  effectiveFrom: Dayjs;
  sourceDescription: string;
  reason?: string;
  lines?: EditorLineValues[];
}

function EditorDrawer({
  open,
  mode,
  baseline,
  ownerCode,
  warehouseCode,
  warehouses,
  onClose,
  onDone,
}: {
  open: boolean;
  mode: 'create' | 'edit' | 'replace';
  baseline: OpeningBaseline | null;
  ownerCode: string;
  warehouseCode: string;
  warehouses: readonly WarehouseOption[];
  onClose: () => void;
  onDone: (baseline: OpeningBaseline) => void;
}) {
  const copy = t.settings.baselineSection.editor;
  const prefix = t.settings.baselineSection;
  const { message } = App.useApp();
  const [form] = Form.useForm<EditorValues>();
  const intent = useSubmissionKey();
  const invalidate = useInvalidateBilling();
  const { products } = useProductDirectory();
  const { byCode: ownerByCode } = useOwnerDirectory();
  const [error, setError] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [pasteErrors, setPasteErrors] = useState<string[]>([]);
  const [referenceNote, setReferenceNote] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const handleClose = useBillingDirtyClose(form, onClose, pasteText.trim().length > 0 || pasteErrors.length > 0);
  const title = mode === 'create' ? copy.newTitle : mode === 'edit' ? copy.editTitle : copy.replaceTitle;
  const productOptions = products.filter((product) => product.active || (baseline?.lines ?? []).some((line) => line.productCode === product.code));

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPasteText('');
    setPasteErrors([]);
    setReferenceNote(null);
    intent.clear();
    form.resetFields();
    form.setFieldsValue({
      effectiveFrom: dayjs(`${baseline?.effectiveFrom ?? `${OPENING_MONTH}-01`}T00:00:00`),
      sourceDescription: baseline?.sourceDescription ?? '',
      reason: '',
      lines: (baseline?.lines ?? []).map((line) => ({
        productCode: line.productCode,
        packages: line.packages,
        weightTonnes: line.weightTonnes,
      })),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, baseline?.id, mode, form]);

  const mutation = useMutation({
    mutationFn: async (values: EditorValues) => {
      const effectiveFrom = values.effectiveFrom.format('YYYY-MM-DD');
      const sourceDescription = values.sourceDescription.trim();
      const lines: BaselineLineInput[] = (values.lines ?? []).map((line) => ({
        productCode: line.productCode!,
        packages: Number(line.packages),
        weightTonnes: zeroPaddedTonnes(String(line.weightTonnes ?? ''))!,
      }));
      if (mode === 'create') {
        return createOpeningBaseline(
          { ownerCode, warehouseCode, effectiveFrom, sourceDescription, lines },
          intent.value(),
        );
      }
      if (mode === 'edit' && baseline) {
        return updateOpeningBaseline(
          baseline.id,
          { revision: baseline.revision, effectiveFrom, sourceDescription, lines },
          intent.value(),
        );
      }
      if (!baseline) throw new Error('missing baseline');
      return replaceOpeningBaseline(
        baseline.id,
        { reason: values.reason!.trim(), effectiveFrom, sourceDescription, lines },
        intent.value(),
      );
    },
    onSuccess: async (saved) => {
      intent.clear();
      await invalidate();
      message.success(mode === 'replace' ? copy.savedReplace : mode === 'edit' ? copy.updated : copy.created);
      onDone(saved);
    },
    onError: (caught) => setError(billingErrorText(caught)),
  });

  async function readReference() {
    const from = form.getFieldValue('effectiveFrom') as Dayjs | undefined;
    if (!from) {
      setError(copy.effectiveRequired);
      return;
    }
    setReading(true);
    setReferenceNote(null);
    setError(null);
    try {
      const result = await getBaselineReference(ownerCode, warehouseCode, from.format('YYYY-MM-DD'));
      if (!result.available) {
        setReferenceNote(copy.referenceUnavailable);
        return;
      }
      form.setFieldsValue({
        lines: result.items.map((item) => ({
          productCode: item.productCode,
          packages: item.packages,
          weightTonnes: item.weightTonnes,
        })),
      });
      setReferenceNote(copy.referenceApplied);
    } catch (caught) {
      setError(billingErrorText(caught));
    } finally {
      setReading(false);
    }
  }

  function parsePaste() {
    setPasteErrors([]);
    const result = parseBaselinePaste(
      pasteText,
      productOptions.map((product) => ({ code: product.code, name: product.name })),
    );
    if (result.errors.length) {
      setPasteErrors(result.errors);
      return;
    }
    form.setFieldsValue({
      lines: result.lines.map((line) => ({
        productCode: line.productCode,
        packages: line.packages,
        weightTonnes: line.weightTonnes,
      })),
    });
    setReferenceNote(copy.pasteApplied(result.lines.length));
  }

  async function submit() {
    setError(null);
    let values: EditorValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const codes = (values.lines ?? []).map((line) => line.productCode).filter(Boolean);
    if (new Set(codes).size !== codes.length) {
      setError(copy.productDuplicate);
      return;
    }
    mutation.mutate(values);
  }

  return (
    <Drawer
      open={open}
      width={880}
      title={title}
      onClose={handleClose}
      destroyOnHidden
      styles={{ body: { overflowY: 'auto' } }}
      footer={
        <div className="billing-drawer-footer">
          <Button onClick={handleClose} disabled={mutation.isPending}>
            {copy.cancel}
          </Button>
          <Button type="primary" loading={mutation.isPending} onClick={() => void submit()} data-testid="baseline-editor-save">
            {mutation.isPending ? copy.saving : copy.save}
          </Button>
        </div>
      }
    >
      <div className="billing-drawer-body" data-testid="baseline-editor">
        {error ? <Alert type="error" showIcon title={error} /> : null}
        {referenceNote ? <Alert type="info" showIcon title={referenceNote} /> : null}
        <Alert type="info" showIcon title={prefix.openingHint} description={copy.oldErpHint} />
        <Form form={form} layout="vertical" requiredMark>
          <div className="billing-form-grid billing-form-grid--three">
            <div className="billing-field">
              <span className="billing-field-label">{copy.owner}</span>
              <Input value={ownerByCode.get(ownerCode)?.name ?? '—'} disabled />
            </div>
            <div className="billing-field">
              <span className="billing-field-label">{copy.warehouse}</span>
              <Input value={warehouseDisplayName(warehouseCode, warehouses)} disabled />
            </div>
            <Form.Item
              name="effectiveFrom"
              label={copy.effectiveFrom}
              rules={[
                { required: true, message: copy.effectiveRequired },
                {
                  validator: async (_, value: Dayjs | undefined) => {
                    if (!value) return;
                    if (value.format('YYYY-MM-DD') !== value.startOf('month').format('YYYY-MM-DD')) {
                      throw new Error(copy.effectiveFirstDay);
                    }
                    if (value.format('YYYY-MM-DD') < OPENING_DATE) throw new Error(prefix.beforeOpening);
                  },
                },
              ]}
            >
              <DatePicker picker="month" style={{ width: '100%' }} />
            </Form.Item>
          </div>
          {mode === 'replace' ? (
            <Form.Item
              name="reason"
              label={prefix.replaceModal.reason}
              rules={[{ required: true, whitespace: true, message: prefix.replaceModal.reasonRequired }]}
            >
              <Input.TextArea rows={2} maxLength={500} placeholder={prefix.replaceModal.reasonPlaceholder} />
            </Form.Item>
          ) : null}
          <Form.Item
            name="sourceDescription"
            label={copy.sourceDescription}
            rules={[{ required: true, whitespace: true, message: copy.sourceRequired }]}
          >
            <Input.TextArea rows={2} maxLength={500} placeholder={copy.sourcePlaceholder} />
          </Form.Item>

          <section className="billing-drawer-section">
            <div className="billing-drawer-section-title">{copy.lines}</div>
            <span className="billing-hint">{copy.noImportHint}</span>
            <Form.List name="lines">
              {(fields, { add, remove }) => (
                <div className="billing-line-list">
                  {fields.length === 0 ? <span className="billing-muted">{copy.linesEmpty}</span> : null}
                  {fields.map((field) => (
                    <div key={field.key} className="billing-line-row">
                      <Form.Item
                        name={[field.name, 'productCode']}
                        label={copy.product}
                        style={{ marginBottom: 0 }}
                        rules={[{ required: true, message: copy.productRequired }]}
                      >
                        <Select
                          showSearch
                          optionFilterProp="label"
                          options={productOptions.map((product) => ({
                            value: product.code,
                            label: `${product.name}${product.model ? ` · ${product.model}` : ''}`,
                          }))}
                        />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'packages']}
                        label={copy.packages}
                        style={{ marginBottom: 0 }}
                        rules={[
                          { required: true, message: copy.packagesInvalid },
                          {
                            validator: async (_, value) => {
                              if (value === null || value === undefined || value === '') return;
                              const numberValue = Number(value);
                              if (!Number.isInteger(numberValue) || numberValue < 0) throw new Error(copy.packagesInvalid);
                            },
                          },
                        ]}
                      >
                        <InputNumber min={0} precision={0} style={{ width: '100%' }} />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'weightTonnes']}
                        label={copy.weight}
                        style={{ marginBottom: 0 }}
                        rules={[
                          { required: true, message: copy.weightInvalid },
                          {
                            validator: async (_, value) => {
                              if (value === null || value === undefined || value === '') return;
                              if (!zeroPaddedTonnes(String(value))) throw new Error(copy.weightInvalid);
                            },
                          },
                        ]}
                      >
                        <InputNumber stringMode min="0" precision={4} style={{ width: '100%' }} />
                      </Form.Item>
                      <Button
                        type="text"
                        danger
                        icon={<MinusCircleOutlined aria-hidden />}
                        aria-label={copy.remove}
                        onClick={() => remove(field.name)}
                      />
                    </div>
                  ))}
                  <Button
                    icon={<PlusOutlined aria-hidden />}
                    onClick={() => add({ productCode: undefined, packages: null, weightTonnes: null })}
                  >
                    {copy.addLine}
                  </Button>
                </div>
              )}
            </Form.List>
          </section>
        </Form>

        <section className="billing-drawer-section">
          <div className="billing-drawer-section-title">{copy.paste}</div>
          <span className="billing-hint">{copy.pasteHint}</span>
          <Input.TextArea
            rows={3}
            value={pasteText}
            placeholder={copy.pastePlaceholder}
            onChange={(event) => setPasteText(event.target.value)}
          />
          {pasteErrors.length ? (
            <Alert
              type="error"
              showIcon
              title={copy.pasteFailed}
              description={
                <ul style={{ margin: 0, paddingInlineStart: 'var(--wms-space-16)' }}>
                  {pasteErrors.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              }
            />
          ) : null}
          <div className="billing-inline-actions">
            <Button onClick={parsePaste}>{copy.parsePaste}</Button>
            <Button loading={reading} onClick={() => void readReference()}>
              {copy.readReference}
            </Button>
          </div>
          <span className="billing-hint">{copy.referenceReadonlyHint}</span>
        </section>
      </div>
    </Drawer>
  );
}

export function SettingsBaseline({
  ownerCode,
  settings,
  readOnlyReason,
  warehouses,
}: SettingsSectionProps) {
  const copy = t.settings.baselineSection;
  const [warehouseCode, setWarehouseCode] = useState(
    settings.warehousePriorities[0]?.warehouseCode ?? warehouses.find((item) => item.active)?.code ?? '',
  );
  const baselines = useOpeningBaselines(ownerCode, warehouseCode || undefined);
  const items = baselines.data?.items ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editor, setEditor] = useState<{ open: boolean; mode: 'create' | 'edit' | 'replace'; baseline: OpeningBaseline | null }>({
    open: false,
    mode: 'create',
    baseline: null,
  });
  const [confirmTarget, setConfirmTarget] = useState<OpeningBaseline | null>(null);
  const [replaceTarget, setReplaceTarget] = useState<OpeningBaseline | null>(null);
  const { products } = useProductDirectory();

  const viewing = useMemo(
    () =>
      items.find((item) => item.id === selectedId) ??
      items.find((item) => item.status === 'draft') ??
      items.find((item) => item.status === 'confirmed') ??
      items[0],
    [items, selectedId],
  );
  const hasDraft = items.some((item) => item.status === 'draft');
  const hasConfirmed = items.some((item) => item.status === 'confirmed');
  const canCreate = !hasDraft && !hasConfirmed;

  const warehouseOptions = warehouses
    .filter((item) => item.active || item.code === warehouseCode)
    .map((item) => ({ value: item.code, label: item.name }));

  const statusText = viewing
    ? viewing.status === 'confirmed' && viewing.lines.length === 0
      ? '已确认零期初'
      : baselineStatusText(viewing)
    : '缺失';

  return (
    <div className="billing-stack" data-testid="settings-baseline">
      <div className="billing-inline-actions" style={{ justifyContent: 'space-between' }}>
        <label className="billing-field" style={{ minWidth: 220 }}>
          <span className="billing-field-label">{t.common.warehouse}</span>
          <Select value={warehouseCode || undefined} onChange={(value) => { setWarehouseCode(value); setSelectedId(null); }} options={warehouseOptions} />
        </label>
        <span className="billing-hint">{copy.openingHint}</span>
      </div>

      {baselines.isError ? (
        <Alert
          type="error"
          showIcon
          title={billingErrorText(baselines.error, t.common.loadFailed)}
          action={<Button size="small" onClick={() => void baselines.refetch()}>{t.common.retry}</Button>}
        />
      ) : null}

      <div className="billing-baseline-strip" data-testid="baseline-status-strip">
        <div className="billing-tag-row">
          <StatusTag status={statusText} type={viewing ? baselineTone[viewing.status] ?? 'default' : 'error'} />
          {viewing ? <Tag>{`第 ${viewing.versionNo} 版`}</Tag> : null}
          {viewing?.inUse ? <Tag color="warning">{copy.inUse}</Tag> : viewing?.status === 'confirmed' ? <Tag>{copy.notInUse}</Tag> : null}
        </div>
        {!viewing ? (
          <>
            <span>{copy.missingTitle}</span>
            <span className="billing-hint">{copy.missingHint} {readOnlyReason ? copy.missingOperator : ''}</span>
          </>
        ) : (
          <>
            <span className="billing-hint">
              {viewing.status === 'draft' ? copy.draftHint : viewing.status === 'confirmed' ? copy.confirmedHint : copy.supersededHint}
            </span>
            <div className="billing-baseline-meta">
              <span>{copy.effectiveFrom}：{viewing.effectiveFrom}</span>
              <span>{copy.sourceDescription}：{viewing.sourceDescription || '—'}</span>
              {viewing.confirmedAt ? (
                <span>{copy.confirmedBy}：{viewing.confirmedBy || '—'} · {viewing.confirmedAt}</span>
              ) : null}
              {viewing.differenceReason ? <span>{copy.differenceReason}：{viewing.differenceReason}</span> : null}
            </div>
          </>
        )}
        <div className="billing-inline-actions">
          {viewing?.status === 'draft' ? (
            <>
              <GuardedButton
                reason={readOnlyReason}
                onClick={() => setEditor({ open: true, mode: 'edit', baseline: viewing })}
              >
                {copy.editDraft}
              </GuardedButton>
              <GuardedButton
                reason={readOnlyReason}
                onClick={() => setConfirmTarget(viewing)}
                data-testid="baseline-open-confirm"
              >
                {copy.confirm}
              </GuardedButton>
            </>
          ) : null}
          {viewing?.status === 'confirmed' ? (
            <GuardedButton
              reason={readOnlyReason ?? (viewing.inUse ? copy.replaceDisabledInUse : null)}
              onClick={() => setReplaceTarget(viewing)}
            >
              {copy.replace}
            </GuardedButton>
          ) : null}
          {canCreate ? (
            <GuardedButton
              reason={readOnlyReason}
              onClick={() => setEditor({ open: true, mode: 'create', baseline: null })}
              data-testid="baseline-new-draft"
            >
              {copy.newDraft}
            </GuardedButton>
          ) : null}
          {readOnlyReason ? (
            <HintTooltip title={readOnlyReason}>
              <span className="billing-hint">{readOnlyReason}</span>
            </HintTooltip>
          ) : null}
        </div>
      </div>

      {viewing ? (
        <>
          <section className="billing-drawer-section">
            <div className="billing-drawer-section-title">{copy.linesTitle}</div>
            {viewing.lines.length === 0 ? (
              <Alert
                type={viewing.status === 'confirmed' ? 'success' : 'info'}
                showIcon
                title={
                  viewing.status === 'draft'
                    ? copy.linesEmpty
                    : viewing.status === 'confirmed'
                      ? prefixZero()
                      : copy.linesEmpty
                }
              />
            ) : (
              <Table
                size="small"
                rowKey="productCode"
                pagination={false}
                scroll={{ x: 520 }}
                dataSource={viewing.lines}
                columns={[
                  { title: copy.linesColumns.product, dataIndex: 'productName', render: (value: string | null | undefined, row) => value || productName(row.productCode, products) },
                  { title: copy.linesColumns.model, dataIndex: 'model', width: 110, render: (value: string | null | undefined) => value || '—' },
                  { title: copy.linesColumns.packages, dataIndex: 'packages', width: 106, align: 'right' },
                  { title: copy.linesColumns.weight, dataIndex: 'weightTonnes', width: 120, align: 'right' },
                ]}
                data-testid="baseline-lines-table"
              />
            )}
          </section>
          <section className="billing-drawer-section">
            <div className="billing-drawer-section-title">{copy.referenceTitle}</div>
            {viewing.reference && !viewing.reference.available ? (
              <Alert type="warning" showIcon title={copy.referenceUnavailable} />
            ) : viewing.reference && viewing.reference.hasDifference ? (
              <Alert type="warning" showIcon title={copy.referenceDiff} />
            ) : viewing.reference ? (
              <Alert type="success" showIcon title={copy.referenceSame} />
            ) : null}
            {viewing.reference?.available && viewing.reference.items.length ? (
              <Table
                size="small"
                rowKey="productCode"
                pagination={false}
                scroll={{ x: 760 }}
                dataSource={viewing.reference.items}
                columns={[
                  { title: copy.referenceColumns.product, dataIndex: 'productName', render: (value: string | null | undefined, row) => value || productName(row.productCode, products) },
                  { title: copy.referenceColumns.model, dataIndex: 'model', width: 86, render: (value: string | null | undefined) => value || '—' },
                  { title: copy.referenceColumns.baselinePackages, dataIndex: 'baselinePackages', width: 96, align: 'right' },
                  { title: copy.referenceColumns.referencePackages, dataIndex: 'referencePackages', width: 110, align: 'right', render: (value: number | null | undefined) => value ?? '—' },
                  { title: copy.referenceColumns.packageDiff, dataIndex: 'packageDiff', width: 90, align: 'right', render: (value: number | null | undefined) => value ?? '—' },
                  { title: copy.referenceColumns.baselineWeight, dataIndex: 'baselineWeightTonnes', width: 100, align: 'right' },
                  { title: copy.referenceColumns.referenceWeight, dataIndex: 'referenceWeightTonnes', width: 110, align: 'right', render: (value: string | null | undefined) => value ?? '—' },
                  { title: copy.referenceColumns.weightDiff, dataIndex: 'weightDiffTonnes', width: 100, align: 'right', render: (value: string | null | undefined) => value ?? '—' },
                ]}
              />
            ) : null}
          </section>
        </>
      ) : null}

      <section className="billing-drawer-section">
        <div className="billing-drawer-section-title">{copy.versions}</div>
        <Table<OpeningBaseline>
          size="small"
          rowKey="id"
          pagination={false}
          loading={baselines.isLoading}
          dataSource={items}
          locale={{ emptyText: copy.versionsEmpty }}
          columns={[
            { title: copy.columns.version, key: 'version', width: 80, render: (_, row) => `第 ${row.versionNo} 版` },
            {
              title: copy.columns.status,
              key: 'status',
              width: 140,
              render: (_, row) => (
                <StatusTag
                  status={row.status === 'confirmed' && row.lines.length === 0 ? '已确认零期初' : baselineStatusLabels[row.status]}
                  type={baselineTone[row.status] ?? 'default'}
                />
              ),
            },
            { title: copy.columns.effectiveFrom, dataIndex: 'effectiveFrom', width: 112 },
            {
              title: copy.columns.confirmed,
              key: 'confirmed',
              width: 170,
              render: (_, row) => (row.confirmedAt ? `${row.confirmedBy || '—'} · ${row.confirmedAt}` : '—'),
            },
            { title: copy.columns.lines, key: 'lines', width: 110, render: (_, row) => lineCountText(row) },
            {
              title: copy.columns.action,
              key: 'action',
              width: 88,
              render: (_, row) => (
                <Button type="link" size="small" onClick={() => setSelectedId(row.id)}>
                  {row.id === viewing?.id ? '当前查看' : copy.view}
                </Button>
              ),
            },
          ]}
          data-testid="baseline-versions-table"
        />
      </section>

      <EditorDrawer
        open={editor.open}
        mode={editor.mode}
        baseline={editor.baseline}
        ownerCode={ownerCode}
        warehouseCode={warehouseCode}
        warehouses={warehouses}
        onClose={() => {
          setEditor({ open: false, mode: 'create', baseline: null });
        }}
        onDone={(saved) => {
          setEditor({ open: false, mode: 'create', baseline: null });
          setSelectedId(saved.id);
        }}
      />
      <ConfirmModal
        baseline={confirmTarget}
        onClose={() => setConfirmTarget(null)}
        onDone={(saved) => {
          setConfirmTarget(null);
          setSelectedId(saved.id);
        }}
      />
      <ReplaceModal
        baseline={replaceTarget}
        onClose={() => setReplaceTarget(null)}
        onDone={(draft) => {
          setReplaceTarget(null);
          setSelectedId(draft.id);
          setEditor({ open: true, mode: 'edit', baseline: draft });
        }}
      />
    </div>
  );
}

function prefixZero(): string {
  return '已确认零期初（本期初库存为 0）';
}

const baselineStatusLabels = {
  draft: '草稿未确认',
  confirmed: '已确认',
  superseded: '历史版本',
} as const;
