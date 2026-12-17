import { AuditOutlined } from '@ant-design/icons';
import { fontSize, spacing } from '../../theme/design-tokens';
import { businessCopy } from '../../business-copy';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from '@umijs/max';
import { Alert, Button, Collapse, Space, Tag } from 'antd';
import { PageContainer, ProDescriptions } from '@ant-design/pro-components';
import { listTime, stocktakeCopy, tonnes, type PublicStocktake } from '@wms/contracts';
import { stocktakeKeys } from './keys';
import { StocktakeQueryState } from './query-state';
import { StocktakeLines, type StocktakeLineFilter } from './lines';
import { stocktakeStatus } from './list';
import { VoidStocktakeDrawer } from './void-drawer';
import { StocktakePostPanel } from './post-panel';
import { ObjectAuditTimeline } from '../audit/events';
import { StocktakeReveal } from './reveal';
import { StocktakeExports } from './exports';
import { DiscoveryCreate } from './discovery-create';
import { ListBackLink } from '../../components/BusinessList/navigation';
import { stocktakeBucketCopy as bucketCopy, signed, signedTonnes } from './bucket-copy';
import { StocktakeKpi } from './kpi';
import { stocktakePageCopy as copy } from './copy';
import './stocktake.css';
import '../../styles/p20-visual.css';

function layerLabel(take: PublicStocktake) {
  return take.inventoryLayer === 'bucket' ? stocktakeCopy.layerBucket : stocktakeCopy.layerAggregate;
}

function modeLabel(take: PublicStocktake) {
  return take.mode === 'open'
    ? stocktakeCopy.open
    : take.visibility === 'hidden'
      ? stocktakeCopy.hidden
      : stocktakeCopy.revealed;
}

function summaryColumns(take: PublicStocktake) {
  const bucket = take.inventoryLayer === 'bucket';
  const visible = take.visibility === 'visible' ? take : undefined;
  return [
    { title: '仓库', dataIndex: 'warehouseName' },
    { title: businessCopy.stocktakeDetail3, render: () => listTime(take.snapshotAt) },
    {
      title: '实盘进度',
      render: () => `${take.recordedCount} / ${take.lineCount} ${bucket ? bucketCopy.progressUnit : '行'}`,
    },
    ...(visible
      ? bucket
        ? [
            { title: stocktakeCopy.bookPieces, dataIndex: 'snapshotPackages' },
            { title: '账面折吨', render: () => tonnes(visible.snapshotWeightGrams) },
            { title: '差异桶数', dataIndex: 'changedCount' },
            {
              title: '差异合计',
              render: () => `${signedTonnes(visible.weightDeltaGrams)} 吨 / ${signed(visible.packagesDelta)} 件`,
            },
          ]
        : [
            { title: businessCopy.stocktakeDetail4, dataIndex: 'snapshotPackages' },
            { title: businessCopy.stocktakeDetail5, render: () => tonnes(visible.snapshotWeightGrams) },
            { title: '差异行数', dataIndex: 'changedCount' },
          ]
      : []),
    ...(take.status === 'counting'
      ? []
      : [
          { title: '结束时间', render: () => (take.closedAt ? listTime(take.closedAt) : '—') },
          { title: '结束原因', render: () => take.closeReason ?? '—' },
        ]),
  ];
}

export function StocktakeDetail() {
  const [voiding, setVoiding] = useState(false);
  const voidTrigger = useRef<HTMLButtonElement>(null);
  const closeVoid = () => {
    setVoiding(false);
    // 作废确认抽屉按条件卸载；关闭/取消/Esc 后在下一帧把焦点归还“作废盘点”触发按钮。
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const node = voidTrigger.current;
        if (node?.isConnected) node.focus({ preventScroll: true });
      }),
    );
  };
  const [filter, setFilter] = useState<StocktakeLineFilter>('all');
  const { id = '' } = useParams(),
    query = useQuery(stocktakeKeys.detail(id)),
    take = query.data;
  const counting = take?.status === 'counting';
  const hidden = take?.visibility === 'hidden';
  const bucket = take?.inventoryLayer === 'bucket';
  const visibleTake = take?.visibility === 'visible' ? take : undefined;
  const filterValue: StocktakeLineFilter = hidden && filter === 'changed' ? 'all' : filter;
  return (
    <PageContainer
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}>
          <AuditOutlined style={{ fontSize: fontSize.cardTitle }} />
          {take?.number ?? '盘点详情'}
        </span>
      }
      className="business-list"
      tags={
        take
          ? [
              <Tag key="status" color={take.status === 'counting' ? 'warning' : 'default'}>
                {stocktakeStatus[take.status]}
              </Tag>,
              <Tag key="layer">{layerLabel(take)}</Tag>,
              <Tag key="scope">{bucket ? bucketCopy.scope : businessCopy.stocktakeDetail1}</Tag>,
              <Tag key="mode">{modeLabel(take)}</Tag>,
            ]
          : undefined
      }
      extra={
        <ListBackLink fallback="/stocktakes">
          <Button>返回盘点列表</Button>
        </ListBackLink>
      }
    >
      <StocktakeQueryState query={query}>
        {take && (
          <div className="stocktake-detail-page">
            <StocktakeKpi take={take} />
            {counting && (
              <Alert
                showIcon
                type="warning"
                title={`${take.warehouseName} 暂停确认中`}
                description="暂停入库确认、出库确认、调整与撤销；PDA 扫码和上传照常。库存更新完成后自动恢复；盘点进行中只能作废后提前恢复。离开本页或退出登录不会解除暂停。"
              />
            )}
            {take.status === 'completed' && (
              <Alert type="success" showIcon title="盘点已回写完成，库存已更新" description="终态只读；需要再次盘点请新建单据。" />
            )}
            {take.status === 'voided' && (
              <Alert
                type="warning"
                showIcon
                title="盘点已作废，整仓暂停已释放"
                description={`作废原因：${take.closeReason ?? '—'}${visibleTake?.voidedBy ? ` · 作废人 ${visibleTake.voidedBy}` : ''}；库存未变，原始读数保留。`}
              />
            )}
            <div className="p20-compact-meta" data-testid="stocktake-status-meta">
              <span>{bucket ? stocktakeCopy.bucketOnlyHint : stocktakeCopy.aggregateOnlyHint}</span>
              {hidden && <span>{stocktakeCopy.hiddenDescription}</span>}
              {bucket && take.visibility === 'visible' && (
                <span data-testid="stocktake-bucket-summary">
                  {`${stocktakeCopy.bucketSummaryGain}/${stocktakeCopy.bucketSummaryLoss}：${take.changedCount} 桶 / ${signedTonnes(take.weightDeltaGrams)} 吨 / ${signed(take.packagesDelta)} 件`}
                </span>
              )}
            </div>
            <Space wrap size={spacing[8]}>
              <StocktakeExports take={take} />
              {counting && take.inventoryLayer === 'aggregate' && <DiscoveryCreate id={id} />}
              {counting && hidden && <StocktakeReveal take={take} />}
              {counting && (
                <Button ref={voidTrigger} danger onClick={() => setVoiding(true)}>
                  作废盘点
                </Button>
              )}
            </Space>
            <StocktakeLines
              id={id}
              take={take}
              discoveries={take.discoveries.items}
              editable={Boolean(counting)}
              filter={filterValue}
              onFilterChange={setFilter}
            />
            <div data-testid="stocktake-detail-info">
              <Collapse
                defaultActiveKey={counting ? undefined : ['info']}
                items={[
                  {
                    key: 'info',
                    label: '盘点信息与记录',
                    children: (
                      <ProDescriptions
                        column={3}
                        title={
                          hidden
                            ? stocktakeCopy.hiddenSummary
                            : bucket
                              ? bucketCopy.detailTitle
                              : businessCopy.stocktakeDetail2
                        }
                        dataSource={take}
                        columns={summaryColumns(take)}
                      />
                    ),
                  },
                ]}
              />
            </div>
            <ObjectAuditTimeline kind="stocktake" id={id} />
            {counting && !hidden && (
              <div className="stocktake-action-bar" data-testid="stocktake-action-bar">
                <span>
                  {take.recordedCount === take.lineCount
                    ? `已录 ${take.recordedCount} / ${take.lineCount} ${bucket ? '桶' : '行'} · 已全部录入，可核对差异并回写`
                    : `已录 ${take.recordedCount} / ${take.lineCount} ${bucket ? '桶' : '行'} · 还有 ${Math.max(take.lineCount - take.recordedCount, 0)} ${bucket ? '桶' : '行'}未盘`}
                </span>
                <div className="stocktake-action-bar-actions">
                  <Button onClick={() => setFilter('unrecorded')}>{copy.actionBar.continue}</Button>
                  <StocktakePostPanel id={id} onViewUnrecorded={() => setFilter('unrecorded')} />
                </div>
              </div>
            )}
            {voiding && <VoidStocktakeDrawer take={take} onClose={closeVoid} />}
          </div>
        )}
      </StocktakeQueryState>
    </PageContainer>
  );
}
