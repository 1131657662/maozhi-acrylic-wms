import { useState } from 'react';
import { App, Button, Checkbox, DatePicker, Form, Modal, Select, Space, Table, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  statementResultLabels,
  type StatementGenerateOutcome,
} from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { statementCopy as t } from './copy';
import { StatementError } from './error';
import { useGenerateStatement } from './keys';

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
  const { message } = App.useApp();
  const [form] = Form.useForm<FormValues>();
  const generate = useGenerateStatement();
  const { owners, query } = useOwnerDirectory();
  const [outcomes, setOutcomes] = useState<StatementGenerateOutcome[] | null>(null);
  const batch = Form.useWatch('batch', form);
  const activeOwners = owners.filter((owner) => owner.active);
  const busy = generate.isPending;

  async function submit() {
    const values = await form.validateFields();
    const input = {
      period: values.period.format('YYYY-MM'),
      mode: 'original' as const,
      ...(values.batch ? { allOwnersWithData: true as const } : { ownerCode: values.ownerCode }),
    };
    try {
      const result = await generate.mutateAsync(input);
      setOutcomes(result.items);
      const first = result.items[0];
      if (result.items.length === 1 && first?.statementId) {
        if (first.result === 'created') void message.success(t.generateForm.success(first.statementNo ?? '', first.version ?? 1));
        else void message.info(t.generateForm.unchanged(first.statementNo ?? ''));
        onView(first.statementId);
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
      onCancel={() => {
        if (!busy) onClose();
      }}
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
      {outcomes && outcomes.length > 1 ? <GenerateOutcomes outcomes={outcomes} onView={onView} /> : null}
    </Modal>
  );
}

function GenerateOutcomes({
  outcomes,
  onView,
}: {
  outcomes: StatementGenerateOutcome[];
  onView: (statementId: string) => void;
}) {
  return (
    <Space orientation="vertical" size={spacing[8]} style={{ width: '100%', marginTop: spacing[16] }}>
      <Typography.Text strong>{t.generateForm.resultTitle}</Typography.Text>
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
              row.statementId ? (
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
