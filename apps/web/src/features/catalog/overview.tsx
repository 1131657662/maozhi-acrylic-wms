import { Alert, Button, Skeleton, Space, Typography } from 'antd';
import { listTime, type CatalogOwnerOverview } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, StatusTag } from '../../components/ui';
import { fontSize, spacing } from '../../theme/design-tokens';
import { MasterSelect } from '../master-data/select';
import { deriveCatalogGateState, type CatalogGateState } from './catalog-query-state';
import { catalogQueryCopy as queryCopy } from './query-copy';
import { catalogPublishKindLabel, catalogVersionLabel } from './query-display';
import { catalogPageCopy as copy } from './page-copy';

const ownerInactiveReason = '货主已停用，只能查看历史目录';
const catalogDisabledReason = '该货主已关闭条码目录';

/**
 * P23 B：货主选择 + 当前目录摘要合区。发布检查（gate）与查码有效性分开；
 * 未取到/刷新失败显示“尚未核实”，不再沿用旧“已放行”；发布时间只用 publishedAt。
 */
export function CatalogOverview({
  ownerCode,
  overview,
  loading,
  error,
  onOwnerChange,
  canCreateOwner,
  onRetry,
  compact = false,
}: {
  ownerCode: string;
  overview?: CatalogOwnerOverview;
  loading: boolean;
  error: unknown;
  onOwnerChange: (value: string | undefined) => void;
  canCreateOwner: boolean;
  onRetry: () => void | Promise<void>;
  /** 管理全页时收紧概览：隐藏大块空态，让 1280 首屏尽量露出来源组表首行。 */
  compact?: boolean;
}) {
  const verified = Boolean(overview && !error);
  const current = verified ? overview?.current : null;
  const gateState = deriveCatalogGateState({
    hasOverview: verified,
    isLoading: loading,
    isError: Boolean(error),
    allowed: overview?.gate.allowed,
  });
  const gate = gatePresentation(gateState);
  const currentLabel = current ? catalogVersionLabel(current) : null;
  const publishedText = current
    ? current.publishedAt
      ? `${queryCopy.publishedTimeLabel}：${listTime(current.publishedAt)}`
      : queryCopy.publishedUnknown
    : `${queryCopy.publishedTimeLabel}：${queryCopy.notPublished}`;
  const gateReasons =
    verified && overview && !overview.gate.allowed
      ? overview.gate.reasons.filter((reason) => !ownerStatusReasons(overview).includes(reason))
      : [];
  return (
    <Card testId="catalog-owner-picker">
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <div
          style={{
            alignItems: 'center',
            display: 'flex',
            flexWrap: 'wrap',
            gap: spacing[16],
            justifyContent: 'space-between',
            width: '100%',
          }}
        >
          <div
            style={{
              alignItems: 'center',
              display: 'flex',
              flexWrap: 'wrap',
              gap: spacing[8],
              minWidth: 0,
            }}
          >
            <label htmlFor="catalog-owner">{copy.ownerLabel}</label>
            <div style={{ maxWidth: '100%', width: 280 }}>
              <MasterSelect
                id="catalog-owner"
                catalog="owners"
                value={ownerCode || undefined}
                onChange={onOwnerChange}
                placeholder={copy.ownerPlaceholder}
                canCreate={canCreateOwner}
                dropdownCreateLabel={canCreateOwner ? copy.createOwner : undefined}
              />
            </div>
            {ownerCode && (
              <StatusTag status={gate.label} type={gate.tone} />
            )}
            {ownerCode && verified && (
              <Typography.Text type="secondary">{publishedText}</Typography.Text>
            )}
          </div>
        </div>
        <Typography.Text type="secondary">
          <Typography.Text strong style={{ fontSize: fontSize.body }}>
            {copy.inventoryHintTitle}
          </Typography.Text>
          {`　${copy.inventoryHint} ${copy.ownerHint}`}
        </Typography.Text>
        {!ownerCode && <EmptyState description={copy.selectOwnerEmpty} />}
        {ownerCode && (
          <section data-testid="catalog-section-overview">
            <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
              {loading && !overview && !error && <Skeleton active title={false} paragraph={{ rows: 1 }} />}
              {Boolean(error) && (
                <>
                  <Space wrap size={spacing[8]}>
                    <StatusTag status={queryCopy.gateUnverified} type="warning" />
                    <Typography.Text type="secondary">{queryCopy.verifyUnavailableHint}</Typography.Text>
                  </Space>
                  <RequestError
                    type="error"
                    error={error}
                    action={<Button onClick={() => void onRetry()}>{copy.retryOverview}</Button>}
                  />
                </>
              )}
              {verified && overview && (
                <>
                  <Space wrap size={spacing[8]} align="center">
                    <StatusTag
                      status={
                        current
                          ? `当前版本 ${currentLabel}`
                          : queryCopy.notPublished
                      }
                      type={current ? 'processing' : 'default'}
                    />
                    {current && (
                      <>
                        <Typography.Text>{`有效条码 ${current.entryCount} 条`}</Typography.Text>
                        <Typography.Text>{`规格 ${current.specCount} 种`}</Typography.Text>
                        {current.publishKind && (
                          <StatusTag
                            status={catalogPublishKindLabel(current.publishKind)}
                            type={current.publishKind === 'scan_ready' ? 'success' : 'processing'}
                          />
                        )}
                        {current.mappedCount !== null && current.unmappedCount !== null && (
                          <Typography.Text>
                            {`已映射 ${current.mappedCount} 条 · 未映射 ${current.unmappedCount} 条`}
                          </Typography.Text>
                        )}
                      </>
                    )}
                  </Space>
                  {current && (current.unmappedCount ?? 0) > 0 && (
                    <Alert
                      type="warning"
                      showIcon
                      title={queryCopy.lookupReferenceOnly}
                    />
                  )}
                  {!current && !compact && (
                    <EmptyState description="该货主尚未发布条码目录。可上传候选；上传不会改变当前目录，发布后才切换本货主当前版。" />
                  )}
                  {current?.entryCount === 0 && !compact && (
                    <EmptyState description="当前目录无有效条码；已有扫码记录仍可结束扫码并确认出库" />
                  )}
                  {!overview.ownerActive && (
                    <Alert
                      type="warning"
                      showIcon
                      title="货主已停用"
                      description="只能查看历史目录，不能上传或发布新目录。"
                    />
                  )}
                  {!overview.ownerCatalogEnabled && (
                    <Alert
                      type="warning"
                      showIcon
                      title="该货主已关闭条码目录"
                      description="可在该货主作业设置中重新启用；已发布的历史版本仍可只读回放。"
                    />
                  )}
                  {!overview.gate.allowed && (
                    <Alert
                      type="warning"
                      showIcon
                      title={queryCopy.gateBlockedTitle}
                      description={
                        gateReasons.length > 0 ? (
                          <ul style={{ margin: 0, paddingInlineStart: spacing[16] }}>
                            {gateReasons.map((reason) => (
                              <li key={reason}>{reason}</li>
                            ))}
                          </ul>
                        ) : (
                          ownerStatusReasons(overview)[0] ?? queryCopy.gateBlockedFallback
                        )
                      }
                    />
                  )}
                </>
              )}
            </Space>
          </section>
        )}
      </Space>
    </Card>
  );
}

function ownerStatusReasons(overview: CatalogOwnerOverview): string[] {
  return [
    ...(overview.ownerActive ? [] : [ownerInactiveReason]),
    ...(overview.ownerCatalogEnabled ? [] : [catalogDisabledReason]),
  ];
}

function gatePresentation(state: CatalogGateState): {
  label: string;
  tone: 'default' | 'processing' | 'success' | 'warning';
} {
  if (state === 'allowed') return { label: queryCopy.gateAllowed, tone: 'success' };
  if (state === 'blocked') return { label: queryCopy.gateBlocked, tone: 'warning' };
  if (state === 'loading') return { label: queryCopy.gateLoading, tone: 'processing' };
  return { label: queryCopy.gateUnverified, tone: 'warning' };
}
