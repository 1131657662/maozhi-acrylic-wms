import { useState } from 'react';
import { Drawer, Tabs } from 'antd';
import type { WebStockQueryRow } from '@wms/contracts';
import type { ListParams } from '../web-lists/keys';
import { StockGapPanel } from './query-gap';
import { StockRowBucketsPanel } from './stock-row-buckets';
import type { RowBucketSplit } from './stock-row-scope';
import { stockPageCopy } from './stock-copy';

const copy = stockPageCopy.rowDetail;

export type StockRowDetailTab = 'gap' | 'buckets';

/**
 * P25 §3.4 行级「库存明细」右侧抽屉（仅 view=rows 的行提供）：
 * - 「分仓核对」页签：当前列表筛选上下文 + 目标货主/商品（原 StockGapDrawer 面板，范围说明在页签内显式展示）；
 * - 「件重明细」页签：严格当前行 rowScope；页签首次打开前不挂载/不请求桶；之后切换保留分页/排序/缓存；
 * - 正常打开/切页签/关闭/Esc 不改主表筛选、URL、页码、排序、勾选、展开、滚动；只有主动点击
 *   「选择此款全部匹配仓库」才经 onApply 改变主表查询（由调用方关闭抽屉并回触发焦点）。
 */
export function StockRowDetailDrawer({
  row,
  initialTab,
  split,
  params,
  onClose,
  onApply,
}: {
  row: WebStockQueryRow;
  initialTab: StockRowDetailTab;
  split: RowBucketSplit;
  params: ListParams;
  onClose: () => void;
  onApply: (patch: ListParams) => void;
}) {
  const [activeKey, setActiveKey] = useState<StockRowDetailTab>(initialTab);
  // P25 §3.4.9：未打开过的页签不挂载（尤其件重明细：打开前不请求桶）；访问过后保持挂载，切页签不重复请求本页。
  const [visited, setVisited] = useState<Record<StockRowDetailTab, boolean>>({
    gap: initialTab === 'gap',
    buckets: initialTab === 'buckets',
  });
  function changeTab(next: string) {
    const key = next === 'buckets' ? 'buckets' : 'gap';
    setActiveKey(key);
    setVisited((current) => (current[key] ? current : { ...current, [key]: true }));
  }
  return (
    <Drawer
      open
      onClose={onClose}
      width="min(1040px, 94vw)"
      destroyOnHidden
      title={copy.drawerTitle(`${row.productName}${row.productModel ? ` · ${row.productModel}` : ''}`)}
    >
      <div data-testid="stock-row-detail-drawer">
        <Tabs
          activeKey={activeKey}
          onChange={changeTab}
          items={[
            {
              key: 'gap',
              label: copy.tabGap,
              children: visited.gap ? <StockGapPanel target={row} params={params} onApply={onApply} /> : null,
            },
            {
              key: 'buckets',
              label: copy.tabBuckets,
              children: visited.buckets ? <StockRowBucketsPanel row={row} split={split} /> : null,
            },
          ]}
        />
      </div>
    </Drawer>
  );
}
