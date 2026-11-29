import { Segmented } from 'antd';
import { useSearchParams } from '@umijs/max';
import { ProductTable } from './product-table';
import { BatchTable } from './batches/batch-table';
import { batchCopy } from './batches/copy';
import { spacing } from '../../theme/design-tokens';

const PRODUCT_VIEW = 'products';
const BATCH_VIEW = 'batches';

/**
 * 商品页签内的「商品 / 批次」子视图（P2-2）：
 * 用 Segmented（不新增 tab 语义，避免与顶层页签重名）；query 记录 view=batches&productId=…，
 * 刷新/直达保持；不新增路由与顶层页签。
 */
export function ProductsView() {
  const [search, setSearch] = useSearchParams();
  const view = search.get('view') === BATCH_VIEW ? BATCH_VIEW : PRODUCT_VIEW;
  const productId = search.get('productId') ?? undefined;
  function update(next: { view: string; productId?: string }) {
    const params = new URLSearchParams(search);
    if (next.view === BATCH_VIEW) params.set('view', BATCH_VIEW);
    else params.delete('view');
    if (next.productId) params.set('productId', next.productId);
    else params.delete('productId');
    setSearch(params);
  }
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: spacing[16], minWidth: 0 }}>
      <Segmented
        aria-label={`${batchCopy.productView} / ${batchCopy.batchView}`}
        value={view}
        onChange={(key) => update({ view: String(key) })}
        options={[
          { value: PRODUCT_VIEW, label: batchCopy.productView },
          { value: BATCH_VIEW, label: batchCopy.batchView },
        ]}
      />
      {view === PRODUCT_VIEW ? (
        <ProductTable onShowBatches={(id) => update({ view: BATCH_VIEW, productId: id })} />
      ) : (
        <BatchTable productId={productId} onClearProduct={() => update({ view: BATCH_VIEW })} />
      )}
    </div>
  );
}
