import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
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
  CatalogOwnerOverview,
} from '@wms/contracts';
import { errorMessage } from '../../api/errors';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, SectionTitle, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { catalogImportCopy as copy, catalogRecoveryCopy as recoveryCopy } from './manage-copy';
import {
  catalogP24Keys,
  activateImportRule,
  createImportRule,
  fetchRuleKeyImpact,
  uploadCatalogP24,
  type P24UploadInput,
} from './p24-api';
import { useCatalogP24Command } from './p24-command';
import { UploadTasks, uploadFormatLabel, uploadScopeLabel } from './upload-tasks';
import { UploadErrors } from './upload-errors';
import { useRebuild } from './use-rebuild';
import { catalogUploadResultPresentation } from './query-display';
import {
  keyImpactSourceFieldsText,
  keyMigrationConflictReasonLabel,
  ruleActivationOutcome,
} from './rule-activation-model';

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
    <Drawer
      open={open}
      title={copy.ruleCreateTitle}
      onClose={onClose}
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{copy.ruleCreateCancel}</Button>
          <Button type="primary" loading={create.isPending} onClick={submit}>
            {copy.ruleCreateOk}
          </Button>
        </Space>
      }
      size={860}
      styles={{ wrapper: { maxWidth: '100vw' } }}
      destroyOnHidden
      afterOpenChange={(nextOpen) => {
        if (!nextOpen) {
          create.reset();
          form.resetFields();
        }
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
    </Drawer>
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
  const [confirmKeyMigration, setConfirmKeyMigration] = useState(false);
  const [activationOutcome, setActivationOutcome] = useState<{
    title: string;
    lines: string[];
    warning: boolean;
  } | null>(null);
  const activate = useCatalogP24Command(
    (
      input: {
        ruleId: string;
        expectedRevision: number;
        confirmEquivalent: boolean;
        confirmKeyMigration: boolean;
      },
      key: string,
    ) =>
      activateImportRule(input.ruleId, {
        expectedRevision: input.expectedRevision,
        confirmEquivalent: input.confirmEquivalent,
        confirmKeyMigration: input.confirmKeyMigration,
      }, key),
  );
  const impact = useQuery({
    queryKey: ['catalog-rule-key-impact', activating?.ruleId ?? 'none', ownerCode],
    queryFn: () => fetchRuleKeyImpact(activating!.ruleId, ownerCode),
    enabled: Boolean(activating && admin),
    retry: false,
  });
  const preview = impact.data;
  const requiresMigration = Boolean(preview?.requiresKeyMigrationConfirmation);
  const showEquivalent = Boolean(
    preview && !preview.requiresKeyMigrationConfirmation && preview.previousRuleId !== null,
  );
  const sourceFieldLabels = {
    ...copy.keyImpactSourceFieldLabels,
    ...Object.fromEntries((activating?.columns.attributes ?? []).map((item) => [item.fieldKey, item.label])),
  };
  const active = rules.items.find((rule) => rule.ruleId === rules.activeRuleId) ?? null;
  async function confirmActivate() {
    if (!activating || !preview) return;
    try {
      const result = await activate.mutateAsync({
        ruleId: activating.ruleId,
        expectedRevision: rules.headRevision,
        confirmEquivalent: showEquivalent ? equivalent : false,
        confirmKeyMigration: requiresMigration && confirmKeyMigration,
      });
      void message.success(copy.ruleActivated);
      setActivationOutcome(ruleActivationOutcome(result, copy.ruleVersionLabel(activating.ruleVersion)));
      setActivating(null);
      setEquivalent(false);
      setConfirmKeyMigration(false);
      onActivated();
    } catch {
      /* 错误展示在弹窗内；保留预演、勾选与表单，可沿用原请求重试。 */
    }
  }
  function closeActivate() {
    if (activate.isPending) return;
    setActivating(null);
    setEquivalent(false);
    setConfirmKeyMigration(false);
    activate.reset();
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
      {activationOutcome && (
        <Alert
          data-testid="catalog-rule-activation-result"
          type={activationOutcome.warning ? 'warning' : 'success'}
          showIcon
          closable
          onClose={() => setActivationOutcome(null)}
          title={activationOutcome.title}
          description={
            <ul style={{ margin: 0, paddingInlineStart: spacing[16] }}>
              {activationOutcome.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          }
        />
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
                          data-testid={`catalog-rule-activate-${rule.ruleVersion}`}
                          onClick={() => {
                            activate.reset();
                            setEquivalent(false);
                            setConfirmKeyMigration(false);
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
        onCancel={closeActivate}
        onOk={() => void confirmActivate()}
        okText={copy.ruleActivateOk}
        cancelText={copy.ruleActivateCancel}
        okButtonProps={{ loading: activate.isPending, disabled: !preview || impact.isFetching }}
        cancelButtonProps={{ disabled: activate.isPending }}
        closable={!activate.isPending}
        keyboard={!activate.isPending}
        maskClosable={!activate.isPending}
        width={760}
        destroyOnHidden
      >
        <div data-testid="catalog-rule-activate-dialog">
          <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
            <Alert type="warning" showIcon title={copy.ruleActivateHint} />
            <Typography.Text strong>{copy.keyImpactTitle}</Typography.Text>
            <Typography.Text type="secondary">{copy.keyImpactHint}</Typography.Text>
            {impact.isLoading && !preview && (
              <Typography.Text type="secondary">{copy.keyImpactLoading}</Typography.Text>
            )}
            {impact.error && (
              <RequestError
                type="error"
                error={impact.error}
                description={copy.keyImpactFailed}
                action={<Button onClick={() => void impact.refetch()}>{copy.keyImpactRetry}</Button>}
              />
            )}
            {preview && (
              <div data-testid="catalog-rule-key-impact">
                <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
                  <Space wrap size={spacing[8]}>
                    <StatusTag
                      status={copy.keyImpactCurrentVersion(
                        preview.currentOwnerVersionNo
                          ? `v${preview.currentOwnerVersionNo}`
                          : copy.keyImpactNoHeadVersion,
                      )}
                      type={preview.currentOwnerVersionNo ? 'processing' : 'default'}
                    />
                    <StatusTag
                      status={preview.sourceKeyDefinitionChanged ? copy.keyImpactChangedTag : copy.keyImpactUnchangedTag}
                      type={preview.sourceKeyDefinitionChanged ? 'warning' : 'default'}
                    />
                  </Space>
                  {preview.currentVersionId === null ? (
                    <Alert type="info" showIcon title={copy.keyImpactNoHead} />
                  ) : (
                    <>
                      <Space wrap size={spacing[8]} data-testid="catalog-key-impact-counts">
                        <StatusTag
                          status={copy.keyImpactOldNew(preview.totalOldGroups, preview.totalNewGroups, preview.totalBarcodes)}
                          type="default"
                        />
                        <StatusTag
                          status={copy.keyImpactSplits(
                            preview.splits.oldGroups,
                            preview.splits.newGroups,
                            preview.splits.barcodes,
                          )}
                          type="default"
                        />
                        <StatusTag
                          status={copy.keyImpactMerges(
                            preview.merges.newGroups,
                            preview.merges.oldGroups,
                            preview.merges.barcodes,
                          )}
                          type="default"
                        />
                        <StatusTag
                          status={copy.keyImpactSafe(preview.safeGroups, preview.safeBarcodes)}
                          type="success"
                        />
                        <StatusTag
                          status={copy.keyImpactConflict(preview.conflictGroups, preview.conflictBarcodes)}
                          type={preview.conflictGroups > 0 ? 'warning' : 'default'}
                        />
                        <StatusTag
                          status={copy.keyImpactUnmapped(preview.unmappedGroups, preview.unmappedBarcodes)}
                          type="default"
                        />
                        {preview.unmappableGroups > 0 && (
                          <StatusTag
                            status={copy.keyImpactUnmappable(preview.unmappableGroups, preview.unmappableBarcodes)}
                            type="warning"
                          />
                        )}
                      </Space>
                      {preview.unmappableGroups > 0 && (
                        <Typography.Text type="secondary">
                          {copy.keyImpactUnmappable(preview.unmappableGroups, preview.unmappableBarcodes)}
                        </Typography.Text>
                      )}
                      {preview.conflicts.length > 0 && (
                        <Space orientation="vertical" size={spacing[4]} style={{ width: '100%' }}>
                          <Typography.Text strong>{copy.keyImpactConflictTitle}</Typography.Text>
                          <Table
                            data-testid="catalog-key-impact-conflicts"
                            size="small"
                            rowKey={(_, index) => String(index)}
                            pagination={false}
                            dataSource={preview.conflicts}
                            scroll={{ x: 700 }}
                            columns={[
                              {
                                title: copy.keyImpactConflictFields,
                                render: (_, row) =>
                                  keyImpactSourceFieldsText(row.sourceFields, sourceFieldLabels),
                              },
                              {
                                title: copy.keyImpactConflictOldGroups,
                                dataIndex: 'oldKeyCount',
                                width: 90,
                              },
                              {
                                title: copy.keyImpactConflictBarcodes,
                                dataIndex: 'barcodes',
                                width: 90,
                              },
                              {
                                title: copy.keyImpactConflictReason,
                                width: 260,
                                render: (_, row) => keyMigrationConflictReasonLabel(row.reason),
                              },
                            ]}
                          />
                          {preview.conflictsTruncated && (
                            <Typography.Text type="secondary">{copy.keyImpactConflictTruncated}</Typography.Text>
                          )}
                        </Space>
                      )}
                    </>
                  )}
                </Space>
              </div>
            )}
            {preview && requiresMigration && (
              <>
                <Alert
                  data-testid="catalog-key-migration-notice"
                  type="warning"
                  showIcon
                  title={copy.keyImpactChangedTitle}
                  description={copy.keyImpactChangedHint}
                />
                <Checkbox
                  data-testid="catalog-confirm-key-migration"
                  checked={confirmKeyMigration}
                  disabled={activate.isPending}
                  onChange={(event) => setConfirmKeyMigration(event.target.checked)}
                >
                  {copy.keyImpactConfirm}
                </Checkbox>
              </>
            )}
            {preview && !requiresMigration && (
              <Alert type="info" showIcon title={copy.keyImpactNoChange} />
            )}
            {preview && showEquivalent && (
              <Checkbox
                data-testid="catalog-confirm-equivalent"
                checked={equivalent}
                disabled={activate.isPending}
                onChange={(event) => setEquivalent(event.target.checked)}
              >
                {copy.ruleActivateEquivalent}
              </Checkbox>
            )}
            {!preview && impact.isFetching && (
              <Typography.Text type="secondary">{copy.keyImpactActivateBlocked}</Typography.Text>
            )}
            {activate.error && <RequestError type="error" error={activate.error} description={copy.ruleActivateFailed} />}
          </Space>
        </div>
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
  const { message } = App.useApp();
  const rebuild = useRebuild(versionId);
  const trigger = useRef<HTMLElement | null>(null);
  const restoreFocus = () => {
    requestAnimationFrame(() => {
      const node = trigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };
  return (
    <Popconfirm
      title="确认重建相同内容的版本？"
      description="内容与已有版本一致。重建会保留一条新的版本历史，仍需另行发布；旧版本、当前目录与既有扫码记录不变。"
      okText="确认重建版本"
      cancelText="不重建"
      onConfirm={async () => {
        try {
          onRebuilt(await rebuild.mutateAsync());
        } catch (caught) {
          void message.error(errorMessage(caught));
        }
      }}
      onOpenChange={(next) => {
        if (!next) restoreFocus();
      }}
    >
      <Button
        size="small"
        loading={rebuild.isPending}
        onClick={(event) => {
          trigger.current = event.currentTarget;
        }}
      >
        {rebuild.isPending ? '正在重建' : '仍需重建'}
      </Button>
    </Popconfirm>
  );
}

/**
 * 导入与文件规则章节：选择货主 → 选择/确认规则（管理员）→ 上传（全量/增量只选一次）→ 解析任务与错误。
 * 兼容路径（旧作业设置 whitespace_txt_v1）在没有生效规则时可用并明示；不显示内部 ID/UUID/货主编码。
 */
export function CatalogImportSection({
  ownerCode,
  ownerName,
  overview,
  candidateVersionId,
  writeAllowed,
  writeBlockedReason,
  onCandidate,
}: {
  ownerCode: string;
  ownerName?: string;
  overview?: CatalogOwnerOverview;
  candidateVersionId?: number | null;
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
  const ruleTrigger = useRef<HTMLElement | null>(null);
  const openRuleCreate = () => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      ruleTrigger.current = document.activeElement;
    }
    setCreatingRule(true);
  };
  const closeRuleCreate = () => {
    setCreatingRule(false);
    // 规则 Drawer 随条件挂载立即卸载，rc-drawer 的 afterClose 回焦不会触发；在此显式回焦「新建规则」。
    const node = ruleTrigger.current;
    requestAnimationFrame(() => {
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };
  const activeRule = rules.data?.items.find((rule) => rule.ruleId === rules.data?.activeRuleId) ?? null;
  const upload = useCatalogP24Command((input: P24UploadInput, key: string) => uploadCatalogP24(input, key));
  const resultVersionId = result?.version?.versionId ?? null;
  const resultDetail = useQuery({
    ...catalogP24Keys.candidate(resultVersionId ?? 0),
    enabled: Boolean(resultVersionId),
  });
  const liveVersion = resultDetail.data?.version ?? result?.version ?? null;
  const liveStage = resultDetail.data?.workflowStage ?? result?.version?.workflowStage ?? null;
  const resultView = catalogUploadResultPresentation(
    liveVersion ? { status: liveVersion.status, workflowStage: liveStage } : null,
  );
  // F-10：发布/放弃/重建/切换候选后清理或同步上传结果，不再显示“待发布”旧标签。
  useEffect(() => {
    if (!result?.version) return;
    const id = result.version.versionId;
    if (candidateVersionId && candidateVersionId !== id) {
      setResult(null);
      return;
    }
    // 重复上传提示（含“仍需重建”入口）保留，直到重建/切换候选。
    if (result.duplicate) return;
    if (
      liveVersion?.status === 'published' ||
      liveVersion?.status === 'abandoned' ||
      overview?.current?.versionId === id
    ) {
      setResult(null);
    }
  }, [result, liveVersion?.status, overview?.current?.versionId, candidateVersionId]);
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
        onCreate={openRuleCreate}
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
                          status={`${result.ownerVersionNo ? `v${result.ownerVersionNo}` : '候选'} · ${resultView.label}`}
                          type={resultView.tone}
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
        <RuleCreateModal ownerCode={ownerCode} open={creatingRule} onClose={closeRuleCreate} />
      )}
    </section>
  );
}
