import { businessCopy } from '../../business-copy';
import { RequestError } from '../../components/RequestError';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Drawer, Pagination, Skeleton, Space } from 'antd';
import { HistoryOutlined } from '@ant-design/icons';
import { ProDescriptions } from '@ant-design/pro-components';
import { listTime, type CatalogVersion } from '@wms/contracts';
import { catalogKeys } from './keys';
import { Card, EmptyState, SectionTitle, StatusTag, Toolbar } from '../../components/ui';
import { DiffPreview } from './diff-preview';
import { catalogReadCopy as copy, CATALOG_COMPARE_DRAWER_SIZE } from './export-copy';
import { catalogStatusPresentation, catalogVersionLabel } from './query-display';
import { candidateCopy } from './candidate-copy';
import { catalogVersionSourcePath } from './keys';

export function VersionHistory({
  open,
  onOpen,
  onClose,
  ownerCode,
  currentVersion,
  onSelect,
}: {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  ownerCode: string;
  currentVersion?: CatalogVersion | null;
  onSelect: (version: CatalogVersion) => void;
}) {
  const currentVersionId = currentVersion?.versionId;
  const [page, setPage] = useState(1);
  const [base, setBase] = useState<CatalogVersion | null>(null);
  const [comparison, setComparison] = useState<{ version: CatalogVersion; against: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { data: history, error, isLoading, refetch } = useQuery({
    ...catalogKeys.history(ownerCode, page),
    enabled: open,
  });
  return (
    <section data-testid="catalog-section-history">
      <Card
        title={<SectionTitle title={businessCopy.catalogSectionVersions} />}
        extra={
          <Toolbar>
            <Button ref={triggerRef} aria-label="版本历史" icon={<HistoryOutlined />} onClick={onOpen}>
              版本历史
            </Button>
          </Toolbar>
        }
      >
        {currentVersion ? (
          <StatusTag status={`当前活动版本 · ${catalogVersionLabel(currentVersion)}`} type="processing" />
        ) : (
          <EmptyState description="暂无当前目录版本" />
        )}
      </Card>
      <Drawer
        title="目录版本历史"
        open={open}
        onClose={onClose}
        size="min(720px,100%)"
        afterOpenChange={(next) => {
          if (!next && triggerRef.current?.isConnected) triggerRef.current.focus();
        }}
      >
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="info"
            title="历史版长期保留"
            description="发布纠正版请重新上传完整文件。不能删除旧版本或直接退回 v1；历史扫码记录须继续追溯。"
          />
          {isLoading && <Skeleton active />}
          <Alert
            type="info"
            title={base ? copy.comparisonBase(catalogVersionLabel(base)) : copy.compareHint}
          />
          {error && (
            <RequestError
              type="error"
              error={error}
              action={<Button onClick={() => void refetch()}>重试版本历史</Button>}
            />
          )}
          {history?.items.map((version) => (
            <div key={version.versionId}>
              <VersionRecord version={version} />
              <Space wrap>
                <Button aria-label={copy.chooseBaseLabel(catalogVersionLabel(version))} onClick={() => setBase(version)}>
                  {copy.chooseBase}
                </Button>
                {base && (
                  <Button onClick={() => setComparison({ version, against: base.versionId })}>
                    {copy.compareWith(catalogVersionLabel(version))}
                  </Button>
                )}
              </Space>
              {version.versionId === currentVersionId && <StatusTag status="当前活动版本" type="processing" />}
              {version.status !== 'published' && (
                <Button
                  onClick={() => {
                    onSelect(version);
                    onClose();
                  }}
                >
                  {version.status === 'abandoned'
                    ? candidateCopy.reviewAbandoned(catalogVersionLabel(version))
                    : `继续核对 ${catalogVersionLabel(version)}`}
                </Button>
              )}
            </div>
          ))}
          {history?.items.length === 0 && <EmptyState description="暂无目录版本记录" />}
          <Pagination
            current={page}
            pageSize={20}
            total={history?.total ?? 0}
            onChange={setPage}
            showSizeChanger={false}
          />
        </Space>
      </Drawer>
      <Drawer
        title={copy.compareTitle}
        open={!!comparison}
        onClose={() => setComparison(null)}
        size={CATALOG_COMPARE_DRAWER_SIZE}
        destroyOnHidden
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
function VersionRecord({ version }: { version: CatalogVersion }) {
  return (
    <Card
      padding="compact"
      title={<SectionTitle title={catalogVersionLabel(version)} />}
      extra={
        <StatusTag
          status={catalogStatusPresentation(version.status).label}
          type={catalogStatusPresentation(version.status).tone}
        />
      }
    >
      <ProDescriptions
        column={1}
        size="small"
        dataSource={version}
        columns={[
          { title: '文件', dataIndex: 'sourceName' },
          { title: '条码 / 规格', render: () => `${version.entryCount} 条 / ${version.specCount} 种` },
          {
            title: businessCopy.catalogVersionHistory1,
            render: () => (version.createdAt ? listTime(version.createdAt) : '—'),
          },
          {
            title: '发布时间',
            render: () => (version.publishedAt ? listTime(version.publishedAt) : '尚未发布'),
          },
          {
            title: '内容 SHA-256',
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
