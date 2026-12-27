import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'antd';
import { HintIconButton } from '../../components/HintIconButton';
import { DownOutlined, RightOutlined } from '@ant-design/icons';
import { stockPairKey, type WebStockRow } from '@wms/contracts';
import type { TableProps } from 'antd';
import { movementKeys } from './movement-keys';
import { movementCopy as copy } from './movement-copy';
import { StockLayerBreakdown } from './layer-breakdown';
import { PeekContent } from './peek-content';
import { COLUMN_WIDTH } from '../../components/BusinessList/column-settings';
import { spacing } from '../../theme/design-tokens';
import type { RoughLocationTarget } from './rough-location/types';
import { stockPageCopy } from './stock-copy';

export function useStockPeek(props: {
  rows: WebStockRow[];
  scope: string;
  disabled: boolean;
  open: (row: WebStockRow) => void;
  /** 「全部层」合并视图：展开行先显示分层明细，再显示最近变动（不额外请求）。 */
  showLayers?: boolean;
  onRoughLocation?: (target: RoughLocationTarget) => void;
  /** P25：展开摘要按钮 → 打开当前行「库存明细」抽屉的件重明细页签；trigger 用于回焦。 */
  onViewBuckets?: (row: WebStockRow, trigger?: HTMLElement | null) => void;
  /** P25：当前行是否可构造严格 rowScope（分行=bucket 时需有当前行单件重量）。 */
  canViewBuckets?: (row: WebStockRow) => boolean;
}) {
  const [expanded, setExpanded] = useState<{ scope: string; id: string | null }>();
  if (expanded && expanded.scope !== props.scope) setExpanded(undefined);
  const active = expanded?.scope === props.scope;
  const peek = useQuery({
    ...movementKeys.peek(
      props.rows.map(({ warehouseCode, productCode }) => ({ warehouseCode, productCode })),
      props.scope,
    ),
    enabled: active && !props.disabled && props.rows.length > 0,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const expandable: TableProps<WebStockRow>['expandable'] = {
    fixed: 'left',
    columnWidth: COLUMN_WIDTH.selection,
    expandedRowKeys: active && expanded?.id ? [expanded.id] : [],
    onExpand: (open, row) => setExpanded({ scope: props.scope, id: open ? row.id : null }),
    expandIcon: ({ expanded: isOpen, onExpand, record }) => (
      <HintIconButton
        type="text"
        size="small"
        aria-label={isOpen ? copy.collapse : copy.expand}
        aria-expanded={isOpen}
        disabled={props.disabled}
        icon={isOpen ? <DownOutlined /> : <RightOutlined />}
        onClick={(event) => {
          event.stopPropagation();
          onExpand(record, event);
        }}
      />
    ),
    expandedRowRender: (row) => (
      <div
        data-testid="stock-peek-expanded"
        style={{ display: 'grid', gap: spacing[8], minWidth: 0, width: '100%' }}
      >
        {props.showLayers && (
          <StockLayerBreakdown
            row={row}
            onRoughLocation={props.onRoughLocation}
            bucketAction={
              row.bucket.pieces > 0 &&
              props.onViewBuckets &&
              (props.canViewBuckets?.(row) ?? true) ? (
                <Button
                  type="link"
                  size="small"
                  data-testid="stock-peek-buckets-open"
                  onClick={(event) => props.onViewBuckets!(row, event.currentTarget)}
                >
                  {stockPageCopy.rowDetail.viewBucketsInRow(row.bucket.pieces)}
                </Button>
              ) : undefined
            }
          />
        )}
        <PeekContent
          rows={peek.data?.find((group) => stockPairKey(group) === stockPairKey(row))?.items}
          error={peek.error}
          retry={peek.refetch}
          open={() => props.open(row)}
        />
      </div>
    ),
  };
  return expandable;
}
