import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Drawer, Pagination, Skeleton, Space } from 'antd';
import { HistoryOutlined } from '@ant-design/icons';
import { ProDescriptions } from '@ant-design/pro-components';
import { listTime, type CatalogUploadResult, type CatalogVersion } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, SectionTitle, StatusTag, Toolbar } from '../../components/ui';
import { DiffPreview } from './diff-preview';
import { catalogReadCopy as copy, CATALOG_COMPARE_DRAWER_SIZE } from './export-copy';
import { catalogStatusPresentation, catalogVersionLabel, catalogWorkflowStageLabel } from './query-display';
import { candidateCopy } from './candidate-copy';
import { catalogKeys, catalogVersionSourcePath } from './keys';
import { catalogHistoryCopy as historyCopy } from './manage-copy';
import { useIsAdmin } from '../auth/role-gate';
import { CandidateRebuild } from './candidate-rebuild';

/**
 * P24 版本历史章节（全页内，不再用抽屉）：任意两版对比、原文件下载、旧候选继续核对入口。
 * 历史版本长期保留；对比用抽屉做详情，关闭后回到触发按钮。
 */
export function VersionHistorySection({
  ownerCode,
  currentVersion,
  onSelect,
  onCorrect,
  onCandidate,
}: {
  ownerCode: string;
  currentVersion?: CatalogVersion | null;
  onSelect: (version: CatalogVersion) => void;
  onCorrect?: () => void;
  onCandidate?: (result: CatalogUploadResult) => void;
}) {
  const admin = useIsAdmin();
  const currentVersionId = currentVersion?.versionId;
  const [page, setPage] = useState(1);
  const [base, setBase] = useState<CatalogVersion | null>(null);
  const [comparison, setComparison] = useState<{ version: CatalogVersion; against: number } | null>(null);
  const compareTrigger = useRef<HTMLElement | null>(null);
  const { data: history, error, isLoading, refetch } = useQuery({
    ...catalogKeys.history(ownerCode, page),
    enabled: Boolean(ownerCode),
  });
  return (
    <section data-testid="catalog-section-history">
      <Card
        title={<SectionTitle title={historyCopy.title} />}
        extra={
          <Toolbar>
            <Button
              icon={<HistoryOutlined />}
              aria-label={historyCopy.refreshAria}
              loading={isLoading && Boolean(history)}
              onClick={() => void refetch()}
            >
              {historyCopy.refresh}
            </Button>
          </Toolbar>
        }
      >
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Alert type="info" title={historyCopy.keepTitle} description={historyCopy.keepHint} />
          {!ownerCode && <EmptyState description={historyCopy.ownerRequired} />}
          {ownerCode && isLoading && !history && <Skeleton active />}
          {history?.items.some((version) => version.versionId === currentVersionId) && (
            <StatusTag status={`当前活动版本 · ${catalogVersionLabel(currentVersion!)}`} type="processing" />
          )}
          <Alert
            type="info"
            title={base ? copy.comparisonBase(catalogVersionLabel(base)) : copy.compareHint}
          />
          {error && (
            <RequestError
              type="error"
              error={error}
              action={<Button onClick={() => void refetch()}>{historyCopy.retry}</Button>}
            />
          )}
          {history?.items.map((version) => (
            <div key={version.versionId} data-testid={`catalog-history-item-${version.versionId}`}>
              <VersionRecord version={version} current={version.versionId === currentVersionId} />
              <Space wrap>
                <Button
                  aria-label={copy.chooseBaseLabel(catalogVersionLabel(version))}
                  onClick={() => setBase(version)}
                >
                  {copy.chooseBase}
                </Button>
                {base && (
                  <Button
                    onClick={(event) => {
                      compareTrigger.current = event.currentTarget;
                      setComparison({ version, against: base.versionId });
                    }}
                  >
                    {copy.compareWith(catalogVersionLabel(version))}
                  </Button>
                )}
                {version.status !== 'published' && (
                  <Button onClick={() => onSelect(version)}>
                    {version.status === 'abandoned'
                      ? candidateCopy.reviewAbandoned(catalogVersionLabel(version))
                      : `继续核对 ${catalogVersionLabel(version)}`}
                  </Button>
                )}
                {admin && onCorrect && version.versionId === currentVersionId && version.status === 'published' && (
                  <Button onClick={onCorrect}>{historyCopy.correctEntry}</Button>
                )}
                {admin && onCandidate && !version.isLegacy && version.versionId === currentVersionId && (
                  <CandidateRebuild versionId={version.versionId} onCandidate={onCandidate} />
                )}
              </Space>
            </div>
          ))}
          {history?.items.length === 0 && <EmptyState description={historyCopy.empty} />}
          {history && history.total > 20 && (
            <Pagination
              current={page}
              pageSize={20}
              total={history.total}
              onChange={setPage}
              showSizeChanger={false}
            />
          )}
        </Space>
      </Card>
      <Drawer
        title={copy.compareTitle}
        open={!!comparison}
        onClose={() => setComparison(null)}
        size={CATALOG_COMPARE_DRAWER_SIZE}
        destroyOnHidden
        afterOpenChange={(next) => {
          if (!next && compareTrigger.current?.isConnected) compareTrigger.current.focus({ preventScroll: true });
        }}
      >
        {comparison && (
          <DiffPreview
            key={`${comparison.against}-${comparison.version.versionId}`}
            version={comparison.version}
            against={comparison.against}
            againstLabel={base ? catalogVersionLabel(base) : null}
          />
        )}
      </Drawer>
    </section>
  );
}

function VersionRecord({ version, current }: { version: CatalogVersion; current: boolean }) {
  const status = catalogStatusPresentation(version.status);
  return (
    <Card
      padding="compact"
      title={<SectionTitle title={catalogVersionLabel(version)} />}
      extra={
        <Space wrap>
          {current && <StatusTag status="当前活动版本" type="processing" />}
          {version.workflowStage && version.status !== 'abandoned' && (
            <StatusTag
              status={catalogWorkflowStageLabel(version.workflowStage)}
              type={version.workflowStage === 'stale' ? 'warning' : 'processing'}
            />
          )}
          <StatusTag status={status.label} type={status.tone} />
        </Space>
      }
    >
      <ProDescriptions
        column={2}
        size="small"
        dataSource={version}
        columns={[
          { title: '文件', dataIndex: 'sourceName', span: 2 },
          { title: '条码 / 规格', render: () => `${version.entryCount} 条 / ${version.specCount} 种` },
          {
            title: historyCopy.createdAt,
            render: () => (version.createdAt ? listTime(version.createdAt) : '—'),
          },
          {
            title: historyCopy.publishedAt,
            render: () => (version.publishedAt ? listTime(version.publishedAt) : historyCopy.notPublished),
          },
          {
            title: '内容 SHA-256',
            span: 2,
            render: () => <span style={{ overflowWrap: 'anywhere' }}>{version.contentSha256}</span>,
          },
          {
            title: '原文件',
            render: () => (
              <a href={catalogVersionSourcePath(version.versionId, version.isLegacy)}>下载原文件</a>
            ),
          },
        ]}
      />
    </Card>
  );
}
