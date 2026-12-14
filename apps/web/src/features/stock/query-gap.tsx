import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Drawer, Table, Tag, theme } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type WebStockQueryRow } from '@wms/contracts';
import type { ListParams } from '../web-lists/keys';
import { stockListQuery } from './keys';
import { fontSize, spacing } from '../../theme/design-tokens';
import { StockAgingCell } from './aging-cell';
import { stockPageCopy } from './stock-copy';

const copy = stockPageCopy;

/**
 * 分仓核对（§4.2 / §2-09）：
 * - 只读取当前筛选下「该货主 + 该商品」的分仓行，净额与缺口都取服务端 summary / 行字段；
 * - 缺口按仓库×货主×商品格判断，净可发为正也照常提示；按钮只把条件放回查询页，不跨仓抵销、不调账。
 */
export function StockGapDrawer({
  open,
  target,
  params,
  onClose,
  onApply,
}: {
  open: boolean;
  target: WebStockQueryRow | null;
  params: ListParams;
  onClose: () => void;
  onApply: (patch: ListParams) => void;
}) {
  const { token } = theme.useToken();
  const gapParams = useMemo<ListParams>(() => {
    const next: ListParams = {};
    for (const [key, value] of Object.entries(params)) {
      if (
        ['page', 'pageSize', 'sortBy', 'direction', 'view', 'split', 'productList', 'listMode', 'product', 'productCode', 'productCodes', 'productMode'].includes(
          key,
        )
      )
        continue;
      if (!value) continue;
      next[key] = value;
    }
    if (target) {
      next.productCode = target.productCode;
      next.owner = target.ownerCode;
    }
    next.view = 'rows';
    next.page = '1';
    next.pageSize = '200';
    return next;
  }, [params, target]);
  const query = useQuery({
    ...stockListQuery(gapParams),
    enabled: open && Boolean(target?.productCode),
    staleTime: 0,
    retry: false,
  });
  const rows = query.data?.items ?? [];
  const gapCount = rows.filter((row) => row.hasGap).length;
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={560}
      destroyOnHidden
      closable={false}
      title={target ? copy.gap.drawerTitle(`${target.productName}${target.productModel ? ` · ${target.productModel}` : ''}`) : copy.gap.check}
      extra={
        <button
          type="button"
          onClick={onClose}
          style={{ background: 'none', border: 0, color: token.colorPrimary, cursor: 'pointer', padding: 0 }}
        >
          {copy.gap.close}
        </button>
      }
    >
      <div data-testid="stock-gap-drawer" style={{ display: 'grid', gap: spacing[16] }}>
        {target && (
          <div style={{ display: 'grid', gap: spacing[4] }}>
            <strong>{target.ownerName}</strong>
            <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
              {target.productName}
              {target.productModel ? ` · ${target.productModel}` : ''}
            </span>
          </div>
        )}
        {query.error ? (
          <Alert
            type="error"
            showIcon
            title={copy.queryFailed}
            action={<Button onClick={() => void query.refetch()}>重试</Button>}
          />
        ) : null}
        {gapCount > 0 && (
          <Alert type="warning" showIcon data-testid="stock-gap-alert" title={copy.gap.alert(gapCount)} description={copy.gap.guide} />
        )}
        <Table<WebStockQueryRow>
          rowKey="id"
          loading={query.isFetching}
          dataSource={rows}
          pagination={false}
          size="small"
          tableLayout="fixed"
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: copy.gap.empty }}
          onRow={(row) => ({ style: row.hasGap ? { background: token.colorErrorBg } : undefined })}
          columns={gapColumns(token.colorError)}
        />
        <div style={{ display: 'grid', gap: spacing[4] }}>
          {query.data?.summary && (
            <span data-testid="stock-gap-net" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {copy.gap.net(query.data.summary.available.packages, tonnes(query.data.summary.available.weightGrams))}
            </span>
          )}
          {query.data && query.data.total > rows.length && (
            <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>
              {copy.gap.truncated(rows.length, query.data.total)}
            </span>
          )}
          <span style={{ color: token.colorTextSecondary, fontSize: fontSize.auxiliary }}>{copy.split.hint}</span>
        </div>
        <Button
          type="primary"
          disabled={!target}
          onClick={() =>
            target &&
            onApply({
              owner: target.ownerCode,
              productCode: target.productCode,
              warehouseCodes: '',
              warehouse: '',
              page: '1',
              view: '',
              split: '',
              planGap: '',
            })
          }
        >
          {copy.gap.apply}
        </Button>
      </div>
    </Drawer>
  );
}

function gapColumns(gapColor: string): TableProps<WebStockQueryRow>['columns'] {
  return [
    { title: '仓库', dataIndex: 'warehouseName', width: 180, render: (_, row) => row.warehouseName || copy.missing },
    {
      title: '在库',
      key: 'onHand',
      width: 150,
      align: 'right',
      render: (_, row) => `${tonnes(row.weightGrams)} 吨 · ${row.packages} 包`,
    },
    {
      title: '待发',
      key: 'pending',
      width: 140,
      align: 'right',
      render: (_, row) => `${tonnes(row.pending.weightGrams)} 吨 · ${row.pending.packages} 包`,
    },
    {
      title: '可发',
      key: 'available',
      width: 150,
      align: 'right',
      render: (_, row) => (
        <span style={row.hasGap ? { color: gapColor } : undefined}>
          {tonnes(row.available.weightGrams)} 吨 · {row.available.packages} 包
        </span>
      ),
    },
    {
      title: '库龄',
      key: 'aging',
      width: 190,
      render: (_, row) => <StockAgingCell {...row} />,
    },
    {
      title: '提示',
      key: 'gap',
      width: 120,
      render: (_, row) =>
        row.hasGap ? (
          <Tag color="error" data-testid="stock-gap-row-tag">
            {copy.gap.rowHint}
          </Tag>
        ) : (
          copy.missing
        ),
    },
  ];
}
