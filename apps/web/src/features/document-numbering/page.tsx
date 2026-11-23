import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Empty, Flex, Result, Segmented, Skeleton, Tag, Typography } from 'antd';
import { NumberOutlined, ReloadOutlined } from '@ant-design/icons';
import type { DocumentKind } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { RequestError } from '../../components/RequestError';
import { Card, PageShell } from '../../components/ui';
import { fontSize, spacing } from '../../theme/design-tokens';
import { numberingCopy as t } from './copy';
import { numberingKeys } from './queries';
import { RuleForm } from './rule-form';

export function NumberingPage() {
  return (
    <PageShell title={t.title} icon={<NumberOutlined />} description={t.description}>
      <NumberingPreview />
    </PageShell>
  );
}

function NumberingPreview() {
  const [kind, setKind] = useState<DocumentKind>('inbound');
  const query = useQuery(numberingKeys.rules);
  const rule = query.data?.find((item) => item.kind === kind);
  const refresh = () => void query.refetch();
  const error = query.error && (
    <RequestError error={query.error} action={<Button onClick={refresh}>{t.retry}</Button>} />
  );
  if (query.error instanceof ApiError && query.error.status === 403) return <Result status="403" title={t.forbidden} />;
  if (query.isLoading) return <Skeleton active />;
  if (!query.data) return error;
  return (
    <Flex vertical gap={spacing[24]}>
      <Card testId="numbering-preview">
        <Flex vertical gap={spacing[16]}>
          <Segmented<DocumentKind>
            aria-label={t.category}
            style={{ alignSelf: 'flex-start' }}
            value={kind}
            onChange={setKind}
            options={[
              { label: t.inboundChoice, value: 'inbound' },
              { label: t.outboundChoice, value: 'outbound' },
            ]}
          />
          <Flex align="center" gap={spacing[8]} wrap>
            {rule && (
              <>
                <Typography.Text type="secondary">{t.preview}</Typography.Text>
                <Typography.Text strong style={{ fontSize: fontSize.pageTitle, fontVariantNumeric: 'tabular-nums' }}>
                  {rule.preview ?? t.unavailable}
                </Typography.Text>
                {rule.preview && <Tag>{t.unreserved}</Tag>}
              </>
            )}
            <Button icon={<ReloadOutlined />} loading={query.isFetching} onClick={refresh}>
              {t.refresh}
            </Button>
          </Flex>
          {error}
          {rule?.previewError && <Alert type="warning" title={rule.previewError} />}
          {!rule && <Empty description={t.empty} />}
        </Flex>
      </Card>
      {rule && <RuleForm rule={rule} />}
    </Flex>
  );
}
