import { useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, DatePicker, Form, Modal, Select, Space, Table, Tag, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  statementResultLabels,
  type StatementGenerateOutcome,
} from '@wms/contracts';
import { fontSize, spacing } from '../../theme/design-tokens';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { statementCopy as t, STATEMENT_UI } from './copy';
import { StatementError } from './error';
import {
  generateBaseline,
  generateFormDirty,
  type StatementGenerateBaseline,
} from './form-dirty';
import { useGenerateStatement, useStatementCoverage } from './keys';
import { canViewStatementOutcome, shouldOpenSingleStatementOutcome, summarizeStatementOutcomes } from './outcomes';

interface FormValues {
  period: Dayjs;
  batch?: boolean;
  ownerCode?: string;
}

interface Props {
  open: boolean;
  initialPeriod: string;
  onClose: () => void;
  onView: (statementId: string) => void;
}

/** 列表唯一主操作：生成原版月单（单货主或本月有数据货主批量）。 */
export function StatementGenerateModal({ open, initialPeriod, onClose, onView }: Props) {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<FormValues>();
  const generate = useGenerateStatement();
  const { owners, query } = useOwnerDirectory();
  const [outcomes, setOutcomes] = useState<StatementGenerateOutcome[] | null>(null);
  const closing = useRef(false);
  const baseline = useRef<StatementGenerateBaseline>({ period: initialPeriod, batch: false, ownerCode: '' });
  const batch = Form.useWatch('batch', form);
  const periodValue = Form.useWatch('period', form);
  const previewPeriod = (periodValue ?? dayjs(`${initialPeriod}-01`)).format('YYYY-MM');
  const coverage = useStatementCoverage(previewPeriod);
  const activeOwners = owners.filter((owner) => owner.active);
  const busy = generate.isPending;
  function requestClose() {
    if (busy || closing.current) return;
    if (!generateFormDirty(form.getFieldsValue(true), baseline.current)) {
      onClose();
      return;
    }
    closing.current = true;
    modal.confirm({
      title: t.unsaved.title,
      content: t.unsaved.hint,
      okText: t.unsaved.discard,
      cancelText: t.unsaved.keep,
      focusable: { autoFocusButton: 'cancel' },
      onOk: () => {
        onClose();
      },
      onCancel: () => {
        closing.current = false;
      },
      afterClose: () => {
        closing.current = false;
      },
    });
  }

  async function submit() {
    const values = await form.validateFields();
    setOutcomes(null);
    const input = {
      period: values.period.format('YYYY-MM'),
      mode: 'original' as const,
      ...(values.batch ? { allOwnersWithData: true as const } : { ownerCode: values.ownerCode }),
    };
    try {
      const result = await generate.mutateAsync(input);
      setOutcomes(result.items);
      baseline.current = generateBaseline(values);
      const first = result.items[0];
      if (first && shouldOpenSingleStatementOutcome(result.items)) {
        if (first.result === 'created') void message.success(t.generateForm.success(first.statementNo ?? '', first.version ?? 1));
        else void message.info(t.generateForm.unchanged(first.statementNo ?? ''));
        onView(first.statementId!);
        onClose();
      }
    } catch {
      /* 原因在弹窗内展示；保留输入以便修正后重试。 */
    }
  }

  return (
    <Modal
      open={open}
      title={t.generateForm.title}
      onCancel={requestClose}
      onOk={() => void form.submit()}
      okText={t.generateForm.submit}
      cancelText={t.generateForm.cancel}
      confirmLoading={busy}
      cancelButtonProps={{ disabled: busy }}
      closable={!busy}
      mask={{ closable: false }}
    >
      <Form<FormValues>
        form={form}
        layout="vertical"
        disabled={busy}
        initialValues={{ period: dayjs(`${initialPeriod}-01`), batch: false }}
        onFinish={() => void submit()}
      >
        <Form.Item
          name="period"
          label={t.generateForm.period}
          rules={[{ required: true, message: t.generateForm.period }]}
        >
          <DatePicker picker="month" format="YYYY-MM" style={{ width: '100%' }} />
        </Form.Item>
        <Form.Item
          name="ownerCode"
          label={t.generateForm.owner}
          rules={[{ required: !batch, message: t.generateForm.ownerPlaceholder }]}
        >
          <Select
            aria-label={t.generateForm.owner}
            showSearch
            allowClear
            optionFilterProp="label"
            disabled={batch || busy}
            loading={query.isFetching}
            placeholder={t.generateForm.ownerPlaceholder}
            options={activeOwners.map((owner) => ({ value: owner.code, label: owner.name }))}
          />
        </Form.Item>
        <Form.Item name="batch" valuePropName="checked" style={{ marginBottom: spacing[8] }}>
          <Checkbox disabled={busy}>{t.generateForm.batch}</Checkbox>
        </Form.Item>
        <GeneratePreview coverage={coverage} />
        <Typography.Paragraph type="secondary" style={{ marginBottom: spacing[8] }}>
          {t.generateForm.hint}
        </Typography.Paragraph>
        <Typography.Paragraph type="secondary" style={{ marginBottom: spacing[8] }}>
          {t.generateForm.batchHint}
        </Typography.Paragraph>
        <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
          {t.generateForm.noData}
        </Typography.Paragraph>
        {generate.error ? (
          <StatementError
            error={generate.error}
            description={t.errors.generateFailed}
            testId="statement-generate-error"
          />
        ) : null}
      </Form>
      {outcomes ? <GenerateOutcomes outcomes={outcomes} onView={onView} /> : null}
    </Modal>
  );
}

function GeneratePreview({ coverage }: { coverage: ReturnType<typeof useStatementCoverage> }) {
  if (coverage.isError) {
    return (
      <Alert
        data-testid="statement-generate-preview-error"
        type="warning"
        showIcon
        title={t.generateForm.previewFailed}
        style={{ marginBottom: spacing[8] }}
      />
    );
  }
  if (!coverage.data) {
    return (
      <Typography.Paragraph type="secondary" data-testid="statement-generate-preview-loading" style={{ marginBottom: spacing[8] }}>
        {t.generateForm.previewLoading}
      </Typography.Paragraph>
    );
  }
  const data = coverage.data;
  if (data.ownersWithData.count === 0) {
    return (
      <Alert
        data-testid="statement-generate-preview-nodata"
        type="info"
        showIcon
        title={t.generateForm.previewNoData}
        style={{ marginBottom: spacing[8] }}
      />
    );
  }
  const shown = data.ownersWithData.owners.slice(0, STATEMENT_UI.generatePreviewOwners);
  const noDataOwners = Math.max(data.totalOwners - data.ownersWithData.count, 0);
  return (
    <section className="statement-generate-preview" data-testid="statement-generate-preview">
      <Typography.Text strong style={{ display: 'block', marginBottom: spacing[4] }}>
        {t.generateForm.previewTitle}
      </Typography.Text>
      <Space wrap size={spacing[4]} style={{ marginBottom: spacing[4] }}>
        <Tag color="processing">{t.generateForm.previewHasData(data.ownersWithData.count)}</Tag>
        <Tag>{t.generateForm.previewNoDataOwners(noDataOwners)}</Tag>
        <Tag color={data.pending.count > 0 ? 'warning' : 'default'}>
          {t.generateForm.previewPending(data.pending.count)}
        </Tag>
        <Tag>{t.generateForm.previewGenerated(data.generated.count)}</Tag>
        <Tag color={data.zeroLine.count > 0 ? 'warning' : 'default'}>
          {t.generateForm.previewZeroLine(data.zeroLine.count)}
        </Tag>
      </Space>
      <div className="statement-generate-preview-owners" data-testid="statement-generate-preview-owners">
        <Typography.Text type="secondary" style={{ marginInlineEnd: spacing[4] }}>
          {t.generateForm.previewOwnersLabel}：
        </Typography.Text>
        {shown.map((owner) => (
          <Tag key={owner.code}>{owner.name}</Tag>
        ))}
        {data.ownersWithData.owners.length > shown.length ? (
          <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
            {t.generateForm.previewNoMoreOwners(data.ownersWithData.owners.length - shown.length)}
          </Typography.Text>
        ) : null}
      </div>
      <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 0 }}>
        {t.generateForm.previewSkipNote}
      </Typography.Text>
    </section>
  );
}

function GenerateOutcomes({
  outcomes,
  onView,
}: {
  outcomes: StatementGenerateOutcome[];
  onView: (statementId: string) => void;
}) {
  const summary = summarizeStatementOutcomes(outcomes);
  if (outcomes.length === 0) {
    return (
      <Alert
        type="info"
        showIcon
        data-testid="statement-generate-empty"
        title={t.generateForm.resultTitle}
        description={t.generateForm.resultEmpty}
        style={{ marginTop: spacing[16] }}
      />
    );
  }
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%', marginTop: spacing[16] }}>
      <Typography.Text strong>{t.generateForm.resultTitle}</Typography.Text>
      <Typography.Text strong data-testid="statement-generate-result-summary">
        {t.generateForm.resultSummary(summary)}
      </Typography.Text>
      <Typography.Text type="secondary">{t.generateForm.resultHint}</Typography.Text>
      <Table<StatementGenerateOutcome>
        rowKey="ownerCode"
        size="small"
        pagination={false}
        dataSource={outcomes}
        data-testid="statement-generate-outcomes"
        columns={[
          { title: t.detail.owner, dataIndex: 'ownerName', width: 160 },
          {
            title: t.columns.status,
            dataIndex: 'result',
            width: 90,
            render: (value: StatementGenerateOutcome['result']) => statementResultLabels[value],
          },
          {
            title: t.detail.number,
            dataIndex: 'statementNo',
            width: 170,
            render: (value) => value ?? t.dash,
          },
          { title: t.detail.reason, dataIndex: 'reason', render: (value) => value ?? t.dash },
          {
            title: t.columns.actions,
            key: 'actions',
            width: 100,
            render: (_, row) =>
              canViewStatementOutcome(row) ? (
                <Button type="link" size="small" onClick={() => onView(row.statementId!)}>
                  {t.generateForm.resultView}
                </Button>
              ) : null,
          },
        ]}
      />
    </Space>
  );
}
