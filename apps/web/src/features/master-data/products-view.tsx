import { Button, Drawer, Empty, Space, Typography } from 'antd';
import { useMasterItem } from './use-master-item';
import { ProductTable } from './product-table';
import { BatchTable } from './batches/batch-table';
import { masterCopy as t, MASTER_DRAWER_SIZE } from './copy';
import { batchCopy } from './batches/copy';
import type { MasterListQuery } from '@wms/contracts';

/**
 * 商品页签（P11）：只有商品列表；批次不再是与商品并列的页面级视图，
 * 商品行「批次」打开该商品的 720px 抽屉（新建/编辑/停用/导入批次沿用现有能力）。
 */
export function ProductsView({
  productId,
  batchOpen,
  keyword,
  quality,
  onOpenBatches,
  onCloseBatches,
  onClearQuality,
}: {
  productId?: string;
  batchOpen: boolean;
  keyword?: string;
  quality?: MasterListQuery['quality'];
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
        onClearQuality={onClearQuality}
      />
      {open && <BatchDrawer productId={productId} onClose={onCloseBatches} />}
    </>
  );
}

function BatchDrawer({ productId, onClose }: { productId?: string; onClose: () => void }) {
  const product = useMasterItem('products', productId);
  const label = product.data
    ? [product.data.name, product.data.model].filter(Boolean).join(' · ')
    : batchCopy.batchView;
  return (
    <Drawer
      title={
        <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 8 }}>
          <span>{t.batchDrawer}</span>
          {productId && <Typography.Text type="secondary">{label}</Typography.Text>}
        </span>
      }
      open
      width={MASTER_DRAWER_SIZE + 80}
      destroyOnHidden
      onClose={onClose}
      rootClassName="master-batch-drawer"
    >
      {productId ? (
        <BatchTable productId={productId} embedded />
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
