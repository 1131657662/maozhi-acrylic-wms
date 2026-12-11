import { Button, Card, Result, Skeleton, Table, Tag, Typography, theme } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { DOCUMENT_NUMBER_CAPACITY, type NumberingRule } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { SectionTitle } from '../../components/ui';
import { numberingKeys } from '../document-numbering/queries';
import { spacing } from '../../theme/design-tokens';
import { numberingRulesCopy as t } from './copy';

const KIND_ORDER = ['inbound', 'outbound', 'correction'] as const;

/**
 * 业务配置 · 单据编号规则（P11）：三类规则只读 + 今日下一号 + 刷新。
 * 不提供编辑入口；旧 PUT /document-numbering/:kind 不在页面暴露。
 */
export function NumberingRulesPanel() {
  const { token } = theme.useToken();
  const query = useQuery(numberingKeys.rules);
  const refresh = () => void query.refetch();
  if (query.error instanceof ApiError && query.error.status === 403) {
    return <Result status="403" title={t.forbidden} />;
  }
  if (query.isLoading) return <Skeleton active />;
  const rules = [...(query.data ?? [])].sort(
    (left, right) => KIND_ORDER.indexOf(left.kind) - KIND_ORDER.indexOf(right.kind),
  );
  const error = query.error && (
    <RequestError error={query.error} description={t.loadFailed} action={<Button onClick={refresh}>{t.retry}</Button>} />
  );
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <Card data-testid="numbering-preview">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacing[16] }}>
          <SectionTitle title={t.kind} />
          <Button aria-label={t.refresh} icon={<ReloadOutlined />} loading={query.isFetching} onClick={refresh}>
            {t.refresh}
          </Button>
        </div>
        <Typography.Paragraph type="secondary" style={{ marginBlock: spacing[8] }}>
          {t.description}
        </Typography.Paragraph>
        {error}
        <Table<NumberingRule>
          rowKey="kind"
          size="middle"
          pagination={false}
          dataSource={query.data ? rules : []}
          locale={{ emptyText: t.empty }}
          columns={[
            { title: t.kind, dataIndex: 'kind', render: (kind: NumberingRule['kind']) => t.kinds[kind] },
            { title: t.prefix, dataIndex: 'prefix' },
            {
              title: t.dateRule,
              dataIndex: 'dateKey',
              render: () => <span style={{ color: token.colorTextSecondary }}>{t.dateHint}</span>,
            },
            { title: t.width, width: 110, render: () => '3 位' },
            { title: t.capacity, width: 130, render: () => `${DOCUMENT_NUMBER_CAPACITY} 单/日` },
            {
              title: t.preview,
              width: 210,
              render: (_, row) =>
                row.preview ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[8] }}>
                    <Typography.Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {row.preview}
                    </Typography.Text>
                    <Tag>{t.unreserved}</Tag>
                  </span>
                ) : (
                  <span>
                    {t.unavailable}
                    {row.previewError ? `：${row.previewError}` : ''}
                  </span>
                ),
            },
          ]}
        />
        <Typography.Paragraph type="secondary" style={{ marginBlock: 0, marginTop: spacing[16] }}>
          {t.note}
        </Typography.Paragraph>
      </Card>
    </div>
  );
}
