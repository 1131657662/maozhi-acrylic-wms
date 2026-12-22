import { useCallback } from 'react';
import { Alert, Button, Card, Empty, Flex, Result, Skeleton, Space, Table, Tag, Typography, theme } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { DOCUMENT_NUMBER_CAPACITY, type NumberingRule } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { numberingKeys } from '../document-numbering/queries';
import { numberingRulesCopy as t } from './copy';
import {
  formatBusinessDate,
  numberingDateKey,
  numberingForbiddenView,
  numberingPreviewState,
  sharedNumberingRules,
  sortNumberingRules,
} from './numbering-state';
import { useConfigurationPageActions } from './page-actions';

/**
 * 业务配置 · 单据编号规则（P11/P23-17 B）：只读 + 今日下一号（只预览、不占号）+ 刷新预览。
 * 不提供编辑入口；旧 PUT /document-numbering/:kind 不在页面暴露；三类规则一致时共用说明合并展示，
 * 不一致时退回逐行展示；日期 = 响应业务日期 dateKey；刷新失败保留上次成功规则与 dateKey。
 */
export function NumberingRulesPanel({ active = true }: { active?: boolean }) {
  const { token } = theme.useToken();
  const query = useQuery(numberingKeys.rules);
  // R1/F25·F26：无权限只认稳定业务码（FORBIDDEN / ROLE_NOT_ALLOWED 等），呈现统一业务无权限说明。
  const forbiddenView = numberingForbiddenView(query.error);
  const forbidden = Boolean(forbiddenView);
  const refetch = query.refetch;
  const refresh = useCallback(() => void refetch(), [refetch]);
  const rules = sortNumberingRules(query.data ?? []);
  const dateKey = numberingDateKey(rules);
  const dateText = formatBusinessDate(dateKey);
  const shared = sharedNumberingRules(rules);
  useConfigurationPageActions(
    active && !forbidden,
    () => (
      <Button
        aria-label={t.refresh}
        aria-busy={query.isFetching || undefined}
        icon={<ReloadOutlined aria-hidden />}
        loading={query.isFetching}
        onClick={refresh}
      >
        {t.refresh}
      </Button>
    ),
    [active, forbidden, query.isFetching],
  );
  if (forbiddenView) return <Result status="403" title={forbiddenView.title} subTitle={forbiddenView.reason} />;
  if (query.isLoading) return <Skeleton active />;

  const errorAlert = query.error && (
    <RequestError
      error={query.error}
      description={
        rules.length > 0 ? (dateText ? t.refreshFailedWithDate(dateText) : t.refreshFailed) : t.refreshFailed
      }
      action={<Button onClick={refresh}>{t.retry}</Button>}
    />
  );

  if (!query.data) {
    return <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>{errorAlert}</div>;
  }

  if (rules.length === 0) {
    return (
      <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
        {errorAlert}
        {!query.error && (
          <Card>
            <Empty description={t.empty} />
          </Card>
        )}
      </div>
    );
  }

  const statusColumn = {
    title: '状态',
    key: 'status',
    width: shared ? 150 : 180,
    render: (_: unknown, row: NumberingRule) =>
      numberingPreviewState(row) === 'unreserved' ? (
        <Tag color="success">{t.unreserved}</Tag>
      ) : (
        <Space orientation="vertical" size={2} style={{ whiteSpace: 'normal' }}>
          <Tag color="warning">{t.unavailable}</Tag>
          {row.previewError && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {row.previewError}
            </Typography.Text>
          )}
        </Space>
      ),
  };
  const kindColumn = {
    title: t.kind,
    dataIndex: 'kind',
    width: 110,
    render: (kind: NumberingRule['kind']) => t.kinds[kind],
  };
  const previewColumn = {
    title: t.preview,
    key: 'preview',
    width: 210,
    render: (_: unknown, row: NumberingRule) =>
      row.preview ? (
        <Typography.Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>
          {row.preview}
        </Typography.Text>
      ) : (
        <Typography.Text type="secondary">—</Typography.Text>
      ),
  };
  const columns = shared
    ? [kindColumn, previewColumn, { title: t.prefix, dataIndex: 'prefix', width: 90 }, statusColumn]
    : [
        kindColumn,
        { title: t.prefix, dataIndex: 'prefix', width: 90 },
        {
          title: t.dateRule,
          dataIndex: 'dateKey',
          width: 220,
          render: (_: unknown, row: NumberingRule) => (
            <div style={{ display: 'grid', gap: 2 }}>
              <span>{formatBusinessDate(row.dateKey)}</span>
              <span style={{ color: token.colorTextSecondary, fontSize: 12 }}>{t.dateHint}</span>
            </div>
          ),
        },
        {
          title: t.width,
          key: 'width',
          width: 90,
          render: (_: unknown, row: NumberingRule) => `${row.width} 位`,
        },
        {
          title: t.capacity,
          key: 'capacity',
          width: 120,
          render: () => `${DOCUMENT_NUMBER_CAPACITY} 单/日`,
        },
        previewColumn,
        statusColumn,
      ];

  return (
    <div style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}>
      {errorAlert}
      <Card data-testid="numbering-preview">
        <Flex vertical gap={spacing[16]}>
          <Flex align="center" gap={spacing[8]} wrap>
            <Typography.Title level={5} style={{ margin: 0 }}>
              {dateText || '业务日期待核实'}
            </Typography.Title>
            <Tag>{t.readOnly}</Tag>
          </Flex>
          <Alert type="info" showIcon title={t.previewHint} description={t.description} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[16], alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 520px', minWidth: 0 }}>
              <Table<NumberingRule>
                rowKey="kind"
                size="middle"
                pagination={false}
                dataSource={rules}
                columns={columns}
                scroll={{ x: shared ? 560 : 1020 }}
              />
            </div>
            {shared && (
              <aside
                aria-label={t.sharedTitle}
                style={{
                  flex: '0 1 280px',
                  minWidth: 240,
                  padding: spacing[16],
                  borderRadius: token.borderRadiusLG,
                  backgroundColor: token.colorFillAlter,
                }}
              >
                <Typography.Text strong>{t.sharedTitle}</Typography.Text>
                <dl
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'auto minmax(0, 1fr)',
                    gap: `${spacing[8]}px ${spacing[16]}px`,
                    margin: `${spacing[16]}px 0 0`,
                  }}
                >
                  {[
                    [t.ruleDate, t.ruleDateValue],
                    [t.ruleDateFormat, t.ruleDateFormatValue],
                    [t.ruleWidth, t.ruleWidthValue(shared.width)],
                    [t.ruleCapacity, t.ruleCapacityValue(DOCUMENT_NUMBER_CAPACITY)],
                  ].map(([label, value]) => (
                    <div key={label} style={{ display: 'contents' }}>
                      <dt style={{ color: token.colorTextSecondary }}>{label}</dt>
                      <dd style={{ margin: 0, textAlign: 'right' }}>{value}</dd>
                    </div>
                  ))}
                </dl>
              </aside>
            )}
          </div>
          <Typography.Text type="secondary">{t.note}</Typography.Text>
        </Flex>
      </Card>
    </div>
  );
}
