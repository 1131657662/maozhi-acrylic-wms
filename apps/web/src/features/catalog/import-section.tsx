import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Typography,
  Upload,
} from 'antd';
import { CloudUploadOutlined, PlusOutlined } from '@ant-design/icons';
import type {
  CatalogImportRule,
  CatalogImportRuleCreate,
  CatalogP24UploadResult,
  CatalogUploadResult,
} from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, SectionTitle, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { catalogImportCopy as copy, catalogRecoveryCopy as recoveryCopy } from './manage-copy';
import { catalogP24Keys, activateImportRule, createImportRule, uploadCatalogP24, type P24UploadInput } from './p24-api';
import { useCatalogP24Command } from './p24-command';
import { UploadTasks, uploadFormatLabel, uploadScopeLabel } from './upload-tasks';
import { UploadErrors } from './upload-errors';
import { useRebuild } from './use-rebuild';
import { useLockedConfirm } from '../../components/form-protection/use-locked-confirm';

const RULE_FORMAT_OPTIONS = [
  { value: 'xlsx_v1', label: copy.formatXlsx },
  { value: 'csv_v1', label: copy.formatCsv },
  { value: 'delimited_txt_v1', label: copy.formatTxt },
] as const;

interface RuleFormValues {
  format: 'xlsx_v1' | 'csv_v1' | 'delimited_txt_v1';
  sheetName?: string;
  hasHeader?: boolean;
  headerRow?: number | null;
  encoding?: 'utf-8' | 'gb18030';
  delimiter?: ',' | ';' | '\t' | '|';
  weightUnit: 'kg' | 'g' | 't';
  whitespace: 'preserve' | 'trim' | 'collapse';
  barcode: number;
  weight: number;
  description?: number | null;
  productName?: number | null;
  productCode?: number | null;
  model?: number | null;
  batch?: number | null;
  grade?: number | null;
  sourceKeyFields: string[];
  note?: string;
}

const RULE_COLUMN_FIELDS = [
  ['barcode', copy.ruleColumnBarcode, true],
  ['weight', copy.ruleColumnWeight, true],
  ['description', copy.ruleColumnDescription, false],
  ['productName', copy.ruleColumnProductName, false],
  ['productCode', copy.ruleColumnProductCode, false],
  ['model', copy.ruleColumnModel, false],
  ['batch', copy.ruleColumnBatch, false],
  ['grade', copy.ruleColumnGrade, false],
] as const;

const SOURCE_FIELD_LABELS = copy.ruleColumnLabels;

function ruleValuesToInput(ownerCode: string, values: RuleFormValues): CatalogImportRuleCreate {
  const optional = (value: number | null | undefined) => (value ?? null);
  const isXlsx = values.format === 'xlsx_v1';
  return {
    ownerCode,
    format: values.format,
    fileOptions: {
      sheetName: isXlsx ? values.sheetName?.trim() || null : null,
      hasHeader: Boolean(values.hasHeader),
      headerRow: values.hasHeader ? (values.headerRow ?? null) : null,
      encoding: isXlsx ? null : (values.encoding ?? null),
      delimiter: isXlsx ? null : (values.delimiter ?? null),
    },
    columns: {
      barcode: values.barcode,
      weight: values.weight,
      description: optional(values.description),
      productName: optional(values.productName),
      productCode: optional(values.productCode),
      model: optional(values.model),
      batch: optional(values.batch),
      grade: optional(values.grade),
      attributes: [],
    },
    weightUnit: values.weightUnit,
    normalization: { descriptionWhitespace: values.whitespace },
    sourceKey: { keyVersion: 1, fields: values.sourceKeyFields },
    note: values.note?.trim() || null,
  };
}

function RuleCreateModal({
  ownerCode,
  open,
  onClose,
}: {
  ownerCode: string;
  open: boolean;
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<RuleFormValues>();
  const [, forceRender] = useState(0);
  const create = useCatalogP24Command(
    (input: CatalogImportRuleCreate, key: string) => createImportRule(input, key),
  );
  const format = Form.useWatch('format', form);
  const hasHeader = Form.useWatch('hasHeader', form);
  const values = form.getFieldsValue(true) as Partial<RuleFormValues>;
  const sourceOptions = RULE_COLUMN_FIELDS.filter(([key]) => key !== 'barcode' && key !== 'weight')
    .map(([key]) => ({
      value: key,
      label: SOURCE_FIELD_LABELS[key] ?? key,
      disabled: values?.[key] === null || values?.[key] === undefined,
    }))
    .filter((option) => !option.disabled);
  function submit() {
    void form
      .validateFields()
      .then(async (result) => {
        try {
          await create.mutateAsync(ruleValuesToInput(ownerCode, result));
          void message.success(copy.ruleCreated);
          form.resetFields();
          onClose();
        } catch {
          /* 错误在弹窗内展示 */
        }
      })
      .catch(() => undefined);
  }
  return (
    <Modal
      open={open}
      title={copy.ruleCreateTitle}
      onCancel={onClose}
      onOk={submit}
      okText={copy.ruleCreateOk}
      cancelText={copy.ruleCreateCancel}
      okButtonProps={{ loading: create.isPending }}
      width={860}
      destroyOnHidden
      afterClose={() => {
        create.reset();
        form.resetFields();
      }}
    >
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <Alert type="info" showIcon title={copy.ruleCreateHint} />
        <Form<RuleFormValues>
          form={form}
          layout="vertical"
          onValuesChange={() => forceRender((count) => count + 1)}
          initialValues={{
            format: 'xlsx_v1',
            hasHeader: false,
            headerRow: 1,
            weightUnit: 'kg',
            whitespace: 'preserve',
            barcode: 3,
            weight: 4,
            description: 1,
            productName: 2,
            sourceKeyFields: [],
          }}
        >
          <Space wrap size={spacing[16]}>
            <Form.Item name="format" label={copy.formatLabel} rules={[{ required: true }]}>
              <Select options={[...RULE_FORMAT_OPTIONS]} style={{ width: 180 }} />
            </Form.Item>
            <Form.Item name="weightUnit" label={copy.ruleWeightUnit} rules={[{ required: true, message: copy.ruleWeightUnitRequired }]}>
              <Select
                style={{ width: 150 }}
                options={[
                  { value: 'kg', label: copy.ruleWeightUnitKg },
                  { value: 'g', label: copy.ruleWeightUnitG },
                  { value: 't', label: copy.ruleWeightUnitT },
                ]}
              />
            </Form.Item>
            <Form.Item name="whitespace" label={copy.ruleNormalization}>
              <Select
                style={{ width: 170 }}
                options={[
                  { value: 'preserve', label: copy.ruleWhitespacePreserve },
                  { value: 'trim', label: copy.ruleWhitespaceTrim },
                  { value: 'collapse', label: copy.ruleWhitespaceCollapse },
                ]}
              />
            </Form.Item>
          </Space>
          <Space wrap size={spacing[16]} align="start">
            {format === 'xlsx_v1' ? (
              <Form.Item name="sheetName" label={copy.ruleSheetName}>
                <Input placeholder={copy.ruleSheetNamePlaceholder} style={{ width: 220 }} />
              </Form.Item>
            ) : (
              <>
                <Form.Item name="encoding" label={copy.ruleEncoding} rules={[{ required: true, message: copy.ruleEncodingRequired }]}>
                  <Select
                    style={{ width: 150 }}
                    options={[
                      { value: 'utf-8', label: 'UTF-8' },
                      { value: 'gb18030', label: 'GB18030' },
                    ]}
                  />
                </Form.Item>
                <Form.Item name="delimiter" label={copy.ruleDelimiter} rules={[{ required: true, message: copy.ruleDelimiterRequired }]}>
                  <Select
                    style={{ width: 170 }}
                    options={[
                      { value: ',', label: copy.ruleDelimiterComma },
                      { value: ';', label: copy.ruleDelimiterSemicolon },
                      { value: '\t', label: copy.ruleDelimiterTab },
                      { value: '|', label: copy.ruleDelimiterPipe },
                    ]}
                  />
                </Form.Item>
              </>
            )}
            <Form.Item name="hasHeader" label={copy.ruleHasHeader} valuePropName="checked">
              <Switch />
            </Form.Item>
            {hasHeader && (
              <Form.Item name="headerRow" label={copy.ruleHeaderRow} rules={[{ required: true }]}>
                <InputNumber min={1} max={100000} style={{ width: 110 }} />
              </Form.Item>
            )}
          </Space>
          <Typography.Text strong>{copy.ruleColumnsTitle}</Typography.Text>
          <Space wrap size={spacing[16]} style={{ marginTop: spacing[8] }}>
            {RULE_COLUMN_FIELDS.map(([key, label, required]) => (
              <Form.Item
                key={key}
                name={key}
                label={label}
                rules={required ? [{ required: true, message: `${label}必填` }] : undefined}
                style={{ marginBottom: spacing[8] }}
              >
                <InputNumber min={1} max={200} style={{ width: 120 }} placeholder={required ? undefined : copy.ruleColumnOptional} />
              </Form.Item>
            ))}
          </Space>
          <Form.Item
            name="sourceKeyFields"
            label={copy.ruleSourceKey}
            extra={copy.ruleSourceKeyHint}
            rules={[{ required: true, message: copy.ruleSourceKeyRequired }]}
          >
            <Select
              mode="multiple"
              options={sourceOptions}
              placeholder={copy.ruleSourceKeyHint}
              style={{ width: '100%', maxWidth: 640 }}
            />
          </Form.Item>
          <Form.Item name="note" label={copy.ruleNote}>
            <Input.TextArea rows={2} maxLength={500} showCount placeholder={copy.ruleNotePlaceholder} />
          </Form.Item>
        </Form>
        {create.error && <RequestError type="error" error={create.error} />}
      </Space>
    </Modal>
  );
}

function RuleList({
  ownerCode,
  rules,
  onCreate,
  onActivated,
}: {
  ownerCode: string;
  rules: { activeRuleId: string | null; headRevision: number; items: CatalogImportRule[] };
  onCreate: () => void;
  onActivated: () => void;
}) {
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const [activating, setActivating] = useState<CatalogImportRule | null>(null);
  const [equivalent, setEquivalent] = useState(false);
  const activate = useCatalogP24Command(
    (input: { ruleId: string; expectedRevision: number; confirmEquivalent: boolean }, key: string) =>
      activateImportRule(input.ruleId, {
        expectedRevision: input.expectedRevision,
        confirmEquivalent: input.confirmEquivalent,
      }, key),
  );
  const active = rules.items.find((rule) => rule.ruleId === rules.activeRuleId) ?? null;
  async function confirmActivate() {
    if (!activating) return;
    try {
      const result = await activate.mutateAsync({
        ruleId: activating.ruleId,
        expectedRevision: rules.headRevision,
        confirmEquivalent: equivalent,
      });
      void message.success(copy.ruleActivated);
      setActivating(null);
      setEquivalent(false);
      if (result.mappingImpact.equivalentToPrevious && !result.mappingImpact.confirmedEquivalent)
        void message.info('规则已启用（来源区分项未变）。');
      onActivated();
    } catch {
      /* 错误展示在弹窗内 */
    }
  }
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
      <Space wrap size={spacing[8]}>
        <Typography.Text strong>{copy.ruleActive}</Typography.Text>
        {active ? (
          <StatusTag
            status={`${copy.ruleVersionLabel(active.ruleVersion)} · ${uploadFormatLabel(active.format)} · ${active.weightUnit ?? copy.fieldUnitUnknown}`}
            type="success"
          />
        ) : (
          <StatusTag status="尚未确认版本化规则" type="warning" />
        )}
        {admin && (
          <Button icon={<PlusOutlined />} onClick={onCreate}>
            {copy.ruleCreate}
          </Button>
        )}
      </Space>
      {active && (
        <Typography.Text type="secondary">
          {`${copy.ruleColumnsSummary(active.columns)} · ${copy.ruleSourceKey}：${active.sourceKey.fields
            .map((field) => SOURCE_FIELD_LABELS[field] ?? field)
            .join('、')}`}
        </Typography.Text>
      )}
      {!active && (
        <Alert type="info" showIcon title={copy.ruleNone} description={copy.legacyPathHint} />
      )}
      {rules.items.length === 0 ? (
        <EmptyState description={copy.ruleListEmpty} />
      ) : (
        <Table<CatalogImportRule>
          rowKey="ruleId"
          size="small"
          pagination={false}
          dataSource={rules.items}
          scroll={{ x: 920 }}
          columns={[
            { title: '规则版本', dataIndex: 'ruleVersion', render: (value: number) => copy.ruleVersionLabel(value) },
            {
              title: '格式',
              dataIndex: 'format',
              render: (format: string) => uploadFormatLabel(format),
            },
            {
              title: copy.ruleWeightUnit,
              dataIndex: 'weightUnit',
              render: (unit: string | null) => unit ?? copy.fieldUnitUnknown,
            },
            {
              title: copy.ruleSourceKey,
              render: (_, rule) => rule.sourceKey.fields.map((field) => SOURCE_FIELD_LABELS[field] ?? field).join('、'),
            },
            {
              title: '状态',
              dataIndex: 'status',
              render: (status: string) =>
                status === 'active' ? (
                  <StatusTag status="生效" type="success" />
                ) : (
                  <StatusTag status={status === 'draft' ? copy.ruleDraft : copy.ruleSuperseded} type={status === 'draft' ? 'processing' : 'default'} />
                ),
            },
            ...(admin
              ? [
                  {
                    title: '操作',
                    key: 'action',
                    render: (_: unknown, rule: CatalogImportRule) =>
                      rule.status === 'draft' && rule.ownerCode === ownerCode ? (
                        <Button
                          size="small"
                          onClick={() => {
                            activate.reset();
                            setEquivalent(false);
                            setActivating(rule);
                          }}
                        >
                          {copy.ruleActivate}
                        </Button>
                      ) : null,
                  },
                ]
              : []),
          ]}
        />
      )}
      <Modal
        open={Boolean(activating)}
        title={activating ? copy.ruleActivateTitle(copy.ruleVersionLabel(activating.ruleVersion)) : ''}
        onCancel={() => setActivating(null)}
        onOk={() => void confirmActivate()}
        okText={copy.ruleActivateOk}
        cancelText={copy.ruleActivateCancel}
        okButtonProps={{ loading: activate.isPending }}
        width={600}
        destroyOnHidden
      >
        <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
          <Alert type="warning" showIcon title={copy.ruleActivateHint} />
          <Checkbox checked={equivalent} onChange={(event) => setEquivalent(event.target.checked)}>
            {copy.ruleActivateEquivalent}
          </Checkbox>
          {activate.error && <RequestError type="error" error={activate.error} description={copy.ruleActivateFailed} />}
        </Space>
      </Modal>
    </Space>
  );
}

/** 重复上传已存在内容时，管理员显式重建：复用既有重建接口，确认后保留旧版本并生成新候选。 */
function DuplicateRebuild({
  versionId,
  onRebuilt,
}: {
  versionId: number;
  onRebuilt: (result: CatalogUploadResult) => void;
}) {
  const modal = useLockedConfirm();
  const rebuild = useRebuild(versionId);
  return (
    <Button
      size="small"
      loading={rebuild.isPending}
      disabled={modal.busy}
      onClick={() =>
        modal.confirm({
          title: '确认重建相同内容的版本？',
          content:
            '内容与已有版本一致。重建会保留一条新的版本历史，仍需另行发布；旧版本、当前目录与既有扫码记录不变。',
          okText: '确认重建版本',
          cancelText: '不重建',
          onOk: async () => {
            onRebuilt(await rebuild.mutateAsync());
          },
        })
      }
    >
      {rebuild.isPending ? '正在重建' : '仍需重建'}
    </Button>
  );
}

/**
 * 导入与文件规则章节：选择货主 → 选择/确认规则（管理员）→ 上传（全量/增量只选一次）→ 解析任务与错误。
 * 兼容路径（旧作业设置 whitespace_txt_v1）在没有生效规则时可用并明示；不显示内部 ID/UUID/货主编码。
 */
export function CatalogImportSection({
  ownerCode,
  ownerName,
  writeAllowed,
  writeBlockedReason,
  onCandidate,
}: {
  ownerCode: string;
  ownerName?: string;
  writeAllowed: boolean;
  writeBlockedReason: string | null;
  onCandidate: (result: CatalogUploadResult) => void;
}) {
  const admin = useIsAdmin();
  const { message } = App.useApp();
  const client = useQueryClient();
  const rules = useQuery({
    ...catalogP24Keys.rules(ownerCode),
    enabled: Boolean(ownerCode),
  });
  const [scope, setScope] = useState<'full' | 'incremental' | null>(null);
  const [encoding, setEncoding] = useState('gb18030');
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<CatalogP24UploadResult | null>(null);
  const [creatingRule, setCreatingRule] = useState(false);
  const activeRule = rules.data?.items.find((rule) => rule.ruleId === rules.data?.activeRuleId) ?? null;
  const upload = useCatalogP24Command((input: P24UploadInput, key: string) => uploadCatalogP24(input, key));
  const accept = activeRule
    ? activeRule.format === 'xlsx_v1'
      ? '.xlsx'
      : activeRule.format === 'csv_v1'
        ? '.csv'
        : '.txt'
    : '.txt';
  const formatHint = activeRule ? uploadFormatLabel(activeRule.format) : uploadFormatLabel('whitespace_txt_v1');
  const effectiveScope = activeRule ? scope : 'full';
  async function submitUpload() {
    if (!file || !effectiveScope) return;
    setResult(null);
    try {
      const response = await upload.mutateAsync({
        ownerCode,
        file,
        fileName: file.name,
        size: file.size,
        lastModified: file.lastModified,
        importScope: effectiveScope,
        ruleId: activeRule?.ruleId ?? null,
        encoding: activeRule ? undefined : encoding,
      });
      setResult(response);
      setFile(null);
      if (response.version) onCandidate(response);
      if (response.task && response.task.status === 'failed') {
        void message.error(copy.uploadParseFailed(response.task.error?.errors.length ?? 0));
      } else if (response.duplicate) {
        void message.info(copy.uploadDuplicate(response.ownerVersionNo ? `v${response.ownerVersionNo}` : '已有版本'));
      } else if (response.version) {
        void message.success(copy.uploadSuccess);
      }
      void client.invalidateQueries({ queryKey: catalogP24Keys._def });
    } catch {
      /* 错误由下方 RequestError 展示；同输入重试沿用原幂等键。 */
    }
  }
  return (
    <section data-testid="catalog-section-import">
      <Space orientation="vertical" size={spacing[16]} style={{ width: '100%' }}>
        <Card title={<SectionTitle title={copy.title} />}>
          <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
            <Typography.Text type="secondary">{copy.hint}</Typography.Text>
            {!ownerCode && <EmptyState description={ownerName ? copy.ownerRequired : '请先选择货主'} />}
            {ownerCode && (
              <>
                {rules.isLoading && !rules.data && <Typography.Text type="secondary">正在读取规则…</Typography.Text>}
                {rules.error && (
                  <RequestError
                    type="error"
                    error={rules.error}
                    action={<Button onClick={() => void rules.refetch()}>{copy.retryTasks}</Button>}
                  />
                )}
                {rules.data && (
                  <RuleList
                    ownerCode={ownerCode}
                    rules={rules.data}
                    onCreate={() => setCreatingRule(true)}
                    onActivated={() => void rules.refetch()}
                  />
                )}
                {!admin && <Alert type="info" showIcon title={copy.ruleConfirmAdminOnly} />}
                <div data-testid="catalog-section-upload">
                  <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
                    <Typography.Text strong>{copy.uploadTitle}</Typography.Text>
                    {!activeRule && <Alert type="info" showIcon title={copy.legacyPath} description={copy.legacyPathHint} />}
                    {writeBlockedReason && (
                      <Alert type="warning" showIcon title={writeBlockedReason} />
                    )}
                    <div>
                      <Typography.Text strong>{copy.uploadScopeLabel}</Typography.Text>
                      {activeRule ? (
                        <>
                          <div>
                            <Radio.Group
                              aria-label={copy.uploadScopeLabel}
                              value={scope}
                              onChange={(event) => setScope(event.target.value)}
                              options={[
                                { value: 'full', label: copy.scopeFull },
                                { value: 'incremental', label: copy.scopeIncremental },
                              ]}
                            />
                          </div>
                          {scope === 'full' && (
                            <Typography.Text type="secondary">{copy.scopeFullHint}</Typography.Text>
                          )}
                          {scope === 'incremental' && (
                            <Typography.Text type="secondary">{copy.scopeIncrementalHint}</Typography.Text>
                          )}
                          {!scope && <Typography.Text type="secondary">{copy.scopeRequired}</Typography.Text>}
                        </>
                      ) : (
                        <div>
                          <Typography.Text type="secondary">
                            {`兼容路径按完整目录替换（与旧流程一致）。${copy.scopeFullHint}`}
                          </Typography.Text>
                        </div>
                      )}
                    </div>
                    <Space wrap size={spacing[8]} align="end">
                      <div>
                        <label htmlFor="catalog-upload-file">{copy.uploadFileLabel}</label>
                        <div>
                          <Upload
                            id="catalog-upload-file"
                            accept={accept}
                            maxCount={1}
                            disabled={!writeAllowed}
                            beforeUpload={(next) => {
                              setFile(next);
                              setResult(null);
                              upload.reset();
                              return false;
                            }}
                            onRemove={() => setFile(null)}
                            fileList={file ? [{ uid: 'upload-file', name: file.name, status: 'done' }] : []}
                          >
                            <Button icon={<CloudUploadOutlined />} disabled={!writeAllowed}>
                              {`${copy.uploadFileLabel}（${formatHint}）`}
                            </Button>
                          </Upload>
                        </div>
                        <Typography.Text type="secondary">{copy.uploadFileHint}</Typography.Text>
                      </div>
                      {!activeRule && (
                        <div>
                          <label htmlFor="catalog-upload-encoding">{copy.ruleEncoding}</label>
                          <div>
                            <Select
                              id="catalog-upload-encoding"
                              value={encoding}
                              onChange={setEncoding}
                              disabled={!writeAllowed}
                              style={{ width: 160 }}
                              options={[
                                { value: 'utf-8', label: 'UTF-8' },
                                { value: 'gb18030', label: 'GB18030' },
                              ]}
                            />
                          </div>
                        </div>
                      )}
                      <Button
                        type="primary"
                        loading={upload.isPending}
                        disabled={!file || !effectiveScope || (activeRule ? !scope : false) || !writeAllowed || upload.isPending}
                        onClick={() => void submitUpload()}
                      >
                        {copy.uploadAction}
                      </Button>
                    </Space>
                    {upload.error && (
                      <>
                        <RequestError
                          type="error"
                          error={upload.error}
                          description={copy.uploadUncertain}
                        />
                        <UploadErrors error={upload.error} />
                      </>
                    )}
                    {result && (
                      <Alert
                        type={
                          result.task?.status === 'failed'
                            ? 'error'
                            : result.duplicate
                              ? 'info'
                              : 'success'
                        }
                        showIcon
                        title={
                          result.task?.status === 'failed'
                            ? copy.uploadParseFailed(result.task.error?.errors.length ?? 0)
                            : result.duplicate
                              ? copy.uploadDuplicate(result.ownerVersionNo ? `v${result.ownerVersionNo}` : '已有版本')
                              : copy.uploadSuccess
                        }
                        description={
                          result.task
                            ? `任务状态：${recoveryCopy.taskStatus[result.task.status] ?? '待核实'} · ${uploadScopeLabel(result.task.importScope)} · ${result.task.fileName}${result.task.error?.message ? ` · ${result.task.error.message}` : ''}`
                            : undefined
                        }
                        action={
                          admin && result.duplicate && result.matchedVersionId ? (
                            <DuplicateRebuild versionId={result.matchedVersionId} onRebuilt={onCandidate} />
                          ) : undefined
                        }
                      />
                    )}
                    {result?.version && (
                      <Space wrap size={spacing[8]}>
                        <StatusTag
                          status={`${result.ownerVersionNo ? `v${result.ownerVersionNo}` : '候选'} · 待发布`}
                          type="processing"
                        />
                        {result.mappedCount !== undefined && (
                          <StatusTag status={`已映射 ${result.mappedCount} 条`} type="processing" />
                        )}
                        {result.unmappedCount !== undefined && (
                          <StatusTag status={`未映射 ${result.unmappedCount} 条`} type="warning" />
                        )}
                      </Space>
                    )}
                  </Space>
                </div>
                <Typography.Text type="secondary">{copy.rowLimitHint}</Typography.Text>
              </>
            )}
          </Space>
        </Card>
        {ownerCode && (
          <Card title={<SectionTitle title={copy.uploadTaskTitle} />}>
            <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
              <Typography.Text type="secondary">{copy.uploadTaskHint}</Typography.Text>
              <UploadTasks ownerCode={ownerCode} />
            </Space>
          </Card>
        )}
      </Space>
      {creatingRule && (
        <RuleCreateModal ownerCode={ownerCode} open={creatingRule} onClose={() => setCreatingRule(false)} />
      )}
    </section>
  );
}
