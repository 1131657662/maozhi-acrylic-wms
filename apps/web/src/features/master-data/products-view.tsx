import { Alert, Button, Drawer, Empty, Skeleton, Space, Tag, Typography, theme } from 'antd';
import { useMasterItem } from './use-master-item';
import { ProductTable } from './product-table';
import { BatchTable } from './batches/batch-table';
import { masterCopy as t, MASTER_DRAWER_SIZE } from './copy';
import { batchCopy } from './batches/copy';
import { spacing } from '../../theme/design-tokens';
import type { MasterListQuery } from '@wms/contracts';

/**
 * 商品页签（P11/P23）：只有商品列表；批次不再是与商品并列的页面级视图，
 * 商品行「批次」打开该商品的 720px 抽屉（B 方案：上下文核对 + 锁定新建 + 新建范围说明）。
 */
export function ProductsView({
  productId,
  batchOpen,
  keyword,
  quality,
  navigationKey,
  onOpenBatches,
  onCloseBatches,
  onClearQuality,
}: {
  productId?: string;
  batchOpen: boolean;
  keyword?: string;
  quality?: MasterListQuery['quality'];
  navigationKey?: string;
  onOpenBatches: (productId: string) => void;
  onCloseBatches: () => void;
  onClearQuality: () => void;
}) {
  const open = batchOpen || Boolean(productId);
  return (
    <>
      <ProductTable
        onShowBatches={onOpenBatches}
        keyword={keyword}
        quality={quality}
        navigationKey={navigationKey}
        onClearQuality={onClearQuality}
      />
      {open && <BatchDrawer productId={productId} onClose={onCloseBatches} />}
    </>
  );
}

function BatchDrawer({ productId, onClose }: { productId?: string; onClose: () => void }) {
  const product = useMasterItem('products', productId);
  const { token } = theme.useToken();
  const contextLabel = product.data
    ? batchCopy.ownerContext(
        product.data.ownerName ?? '',
        product.data.name,
        product.data.model?.trim() ? product.data.model : null,
      )
    : null;
  const title = productId ? (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
      <span>{t.batchDrawer}</span>
      <Typography.Text type="secondary" ellipsis style={{ minWidth: 0 }}>
        {contextLabel ?? (product.isError ? batchCopy.contextFailedTitle : batchCopy.contextLoading)}
      </Typography.Text>
    </span>
  ) : (
    t.batchDrawer
  );
  return (
    <Drawer
      title={title}
      open
      width={MASTER_DRAWER_SIZE + 80}
      destroyOnHidden
      closable={false}
      onClose={onClose}
      rootClassName="master-batch-drawer"
      extra={
        <Button onClick={onClose} aria-label={`${t.batchDrawer} ${t.batchDrawerClose}`}>
          {t.batchDrawerClose}
        </Button>
      }
    >
      {productId ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
          {product.isLoading && (
            <section
              aria-label={batchCopy.contextTitle}
              style={{ padding: spacing[16], background: token.colorFillAlter, borderRadius: token.borderRadiusLG }}
            >
              <Typography.Text strong>{batchCopy.contextTitle}</Typography.Text>
              <div style={{ marginTop: spacing[8] }}>
                <Skeleton active title={false} paragraph={{ rows: 2 }} />
              </div>
            </section>
          )}
          {product.isError && (
            <Alert
              type="error"
              showIcon
              title={batchCopy.contextFailed}
              description={batchCopy.contextScopeHint}
              action={
                <Button size="small" onClick={() => void product.refetch()}>
                  {t.retry}
                </Button>
              }
            />
          )}
          {product.isSuccess && (
            <section
              aria-label={batchCopy.contextTitle}
              style={{ padding: spacing[16], background: token.colorFillAlter, borderRadius: token.borderRadiusLG }}
            >
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {batchCopy.contextTitle}
              </Typography.Text>
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing[8], flexWrap: 'wrap', marginTop: spacing[4] }}>
                <Typography.Title level={5} style={{ margin: 0 }}>
                  {[product.data.ownerName, product.data.name].filter(Boolean).join(' / ')}
                </Typography.Title>
                {!product.data.active && <Tag>{t.inactive}</Tag>}
              </div>
              <Typography.Paragraph type="secondary" style={{ marginBlock: spacing[4] }}>
                {product.data.model?.trim() ? product.data.model : batchCopy.specMissing}
              </Typography.Paragraph>
              <Typography.Paragraph type="secondary" style={{ marginBottom: 0 }}>
                {batchCopy.contextScopeHint}
              </Typography.Paragraph>
            </section>
          )}
          <BatchTable productId={productId} embedded />
        </div>
      ) : (
        <Empty description={t.batchDrawerEmpty}>
          <Space>
            <Button onClick={onClose}>{t.batchDrawerClose}</Button>
          </Space>
        </Empty>
      )}
    </Drawer>
  );
}
