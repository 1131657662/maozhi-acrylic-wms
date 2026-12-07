import { businessCopy } from '../../business-copy';
import { Alert, Space } from 'antd';
import { ProDescriptions } from '@ant-design/pro-components';
import type { CatalogOwnerOverview } from '@wms/contracts';
import { Card, EmptyState, SectionTitle, StatusTag, Toolbar } from '../../components/ui';

/** `/catalog` 当前货主目录概览（P5-3）：版本号按货主内 vN 展示，不显示 owner code。 */
export function CatalogOverview({
  overview,
  ownerName,
}: {
  overview: CatalogOwnerOverview;
  ownerName: string;
}) {
  const { current, gate, ownerVersionNo } = overview;
  return (
    <section data-testid="catalog-section-overview">
      <Card
        title={
          <SectionTitle
            title={businessCopy.catalogSectionOverview}
            extra={
              <Toolbar>
                <StatusTag status={gate.allowed ? '已放行' : '被阻断'} type={gate.allowed ? 'success' : 'warning'} />
              </Toolbar>
            }
          />
        }
      >
        <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
          <Alert
            type="info"
            showIcon
            title="条码目录只供查资料/预填，不是库存"
            description="目录只用于扫码查重量与预填；不产生库存、不扣库存，也不改变任何单据事实。已是旧单扫描事实的，仍按原目录版本回放。"
          />
          <ProDescriptions
            title={`${ownerName} · 当前目录`}
            column={3}
            dataSource={current ?? {}}
            columns={[
              {
                title: '当前版本',
                render: () =>
                  ownerVersionNo ? (
                    <StatusTag status={`v${ownerVersionNo}`} type="processing" />
                  ) : (
                    <span>尚未发布</span>
                  ),
              },
              { title: '有效条码', render: () => (current ? `${current.entryCount} 条` : '—') },
              { title: '规格', render: () => (current ? `${current.specCount} 种` : '—') },
            ]}
          />
          {!current && (
            <EmptyState description="该货主尚未发布条码目录。可上传候选；上传不会改变当前目录，发布后才切换本货主当前版。" />
          )}
          {current?.entryCount === 0 && (
            <EmptyState description="当前目录无有效条码；已有扫码记录仍可结束扫码并确认出库" />
          )}
          {!overview.ownerActive && (
            <Alert type="warning" showIcon title="货主已停用" description="只能查看历史目录，不能上传或发布新目录。" />
          )}
          {!overview.ownerCatalogEnabled && (
            <Alert
              type="warning"
              showIcon
              title="该货主已关闭条码目录"
              description="可在该货主作业设置中重新启用；已发布的历史版本仍可只读回放。"
            />
          )}
          {!gate.allowed && (
            <Alert
              type="warning"
              showIcon
              title="暂不能发布新版本"
              description={
                <ul>
                  {gate.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              }
            />
          )}
        </Space>
      </Card>
    </section>
  );
}
