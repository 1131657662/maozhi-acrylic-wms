import type { CSSProperties, ReactNode } from 'react';
import { Table, Tag, theme, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type StockOverview, type StockOverviewWarehouse } from '@wms/contracts';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { Card, EmptyState, SectionTitle } from '../../components/ui';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import { overviewCopy } from './overview-copy';
import { overviewPercent } from './overview-format';
import { AgingBar, AgingTooltip } from './overview-aging';
import { warehouseDetailHref } from './detail-params';

type Warehouse = StockOverviewWarehouse;

export function OverviewWarehouses({ data }: { data: StockOverview }) {
  const totalGrams = data.totals.onHand.weightGrams;
  return (
    <section data-testid="overview-warehouses" style={styles.section}>
      <SectionTitle title={overviewCopy.warehouseSection} extra={overviewCopy.warehouses(data.warehouses.length)} />
      {data.warehouses.length === 0 ? (
        <EmptyState description={overviewCopy.empty} />
      ) : data.warehouses.length > 6 ? (
        <div data-testid="overview-warehouse-compact" style={styles.compact}>
          <CompactWarehouseTable warehouses={data.warehouses} totalGrams={totalGrams} />
        </div>
      ) : (
        <div data-testid="overview-warehouse-grid" style={styles.grid}>
          {data.warehouses.map((warehouse) => (
            <WarehouseCard key={warehouse.warehouseCode} warehouse={warehouse} totalGrams={totalGrams} />
          ))}
        </div>
      )}
    </section>
  );
}

function WarehouseCard({ warehouse, totalGrams }: { warehouse: Warehouse; totalGrams: number }) {
  const { token } = theme.useToken();
  return (
    <Card padding="compact" testId="overview-warehouse-card">
      <div data-warehouse-code={warehouse.warehouseCode} style={styles.card}>
        <div style={styles.titleRow}>
          <strong style={{ ...styles.title, color: token.colorText }}>{warehouse.warehouseName}</strong>
          {!warehouse.active && <Tag>{overviewCopy.activeHint}</Tag>}
        </div>
        <div style={styles.quantities}>
          <span data-testid="overview-warehouse-onhand">
            <strong>{tonnes(warehouse.weightGrams)}</strong> {overviewCopy.tonnesUnit} ·{' '}
            <strong>{warehouse.packages}</strong> {overviewCopy.packagesUnit}
          </span>
          <span style={{ color: token.colorTextSecondary }}>
            {overviewCopy.share(overviewPercent(warehouse.weightGrams, totalGrams))}
          </span>
        </div>
        <div style={styles.meta}>
          <span>{overviewCopy.warehouseMeta(warehouse.productCount, warehouse.ownerCount)}</span>
          <span>
            {overviewCopy.kpi.pending} {warehouse.pending.packages} {overviewCopy.packagesUnit} ·{' '}
            {overviewCopy.kpi.available} {warehouse.available.packages} {overviewCopy.packagesUnit}
          </span>
        </div>
        {warehouse.packages === 0 && warehouse.weightGrams === 0 ? (
          <span style={{ color: token.colorTextSecondary }}>{overviewCopy.emptyWarehouse}</span>
        ) : (
          <AgingBar aging={warehouse.aging} />
        )}
        <TopProducts warehouse={warehouse} />
        <ListDetailLink to={warehouseDetailHref(warehouse.warehouseCode)}>
          {overviewCopy.warehouseLink} →
        </ListDetailLink>
      </div>
    </Card>
  );
}

function TopProducts({ warehouse }: { warehouse: Warehouse }) {
  const { token } = theme.useToken();
  if (!warehouse.topProducts.length)
    return <span style={{ color: token.colorTextSecondary }}>{overviewCopy.missing}</span>;
  return (
    <ul style={styles.topList}>
      {warehouse.topProducts.map((product) => (
        <li key={product.productCode} data-testid="overview-top-product" style={styles.topItem}>
          <span style={styles.topName}>
            {product.productName}
            {product.productModel ? ` · ${product.productModel}` : ''}
          </span>
          <span style={{ color: token.colorTextSecondary }}>
            {tonnes(product.weightGrams)} {overviewCopy.tonnesUnit} ·{' '}
            {overviewPercent(product.weightGrams, warehouse.weightGrams)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function CompactWarehouseTable({ warehouses, totalGrams }: { warehouses: Warehouse[]; totalGrams: number }) {
  return (
    <DefaultTable
      rows={warehouses}
      columns={[
        { title: '仓库', dataIndex: 'warehouseName', width: 160, render: (_, row) => <WarehouseName row={row} /> },
        {
          title: '总吨/包',
          key: 'onHand',
          width: 180,
          align: 'right',
          render: (_, row) => `${tonnes(row.weightGrams)} 吨 · ${row.packages} 包`,
        },
        {
          title: '占比',
          key: 'share',
          width: 100,
          align: 'right',
          render: (_, row) => overviewPercent(row.weightGrams, totalGrams),
        },
        {
          title: '商品/货主',
          key: 'meta',
          width: 140,
          render: (_, row) => overviewCopy.warehouseMeta(row.productCount, row.ownerCount),
        },
        {
          title: '待发/可发',
          key: 'balance',
          width: 170,
          align: 'right',
          render: (_, row) => `${row.pending.packages} / ${row.available.packages} 包`,
        },
        {
          title: '库龄',
          key: 'aging',
          width: 150,
          render: (_, row) => (
            <AgingTooltipWrap aging={row.aging}>
              <AgingBar aging={row.aging} />
            </AgingTooltipWrap>
          ),
        },
        {
          title: '主要商品',
          key: 'top',
          width: 200,
          render: (_, row) =>
            row.topProducts.map((product) => `${product.productName}${product.productModel ? ` · ${product.productModel}` : ''}`).join('；') || '—',
        },
        {
          title: '操作',
          key: 'action',
          width: 120,
          render: (_, row) => (
            <ListDetailLink to={warehouseDetailHref(row.warehouseCode)}>
              {overviewCopy.warehouseLink}
            </ListDetailLink>
          ),
        },
      ]}
    />
  );
}

function DefaultTable({ rows, columns }: { rows: Warehouse[]; columns: TableProps<Warehouse>['columns'] }) {
  return (
    <Table<Warehouse>
      rowKey="warehouseCode"
      dataSource={rows}
      columns={columns}
      pagination={false}
      size="small"
      tableLayout="fixed"
      scroll={{ x: 'max-content' }}
    />
  );
}

function AgingTooltipWrap({ aging, children }: { aging: Warehouse['aging']; children: ReactNode }) {
  return (
    <Tooltip title={<AgingTooltip aging={aging} />}>
      <span data-testid="overview-warehouse-aging">{children}</span>
    </Tooltip>
  );
}

function WarehouseName({ row }: { row: Warehouse }) {
  return (
    <span style={{ whiteSpace: 'nowrap' }}>
      {row.warehouseName}
      {!row.active && <Tag style={{ marginInlineStart: spacing[4] }}>{overviewCopy.activeHint}</Tag>}
    </span>
  );
}

const styles = {
  section: { display: 'grid', gap: spacing[8], maxWidth: '100%', minWidth: 0 },
  compact: { maxWidth: '100%', minWidth: 0, overflow: 'hidden' },
  grid: {
    display: 'grid',
    gap: spacing[16],
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    minWidth: 0,
  },
  card: { display: 'grid', gap: spacing[8], minWidth: 0 },
  titleRow: { alignItems: 'center', display: 'flex', gap: spacing[8], flexWrap: 'wrap' },
  title: { fontSize: fontSize.body, fontWeight: fontWeight.semibold, lineHeight: `${lineHeight.body}px` },
  quantities: { display: 'flex', flexWrap: 'wrap', gap: spacing[8], fontVariantNumeric: 'tabular-nums' },
  meta: { display: 'grid', gap: spacing[4], fontSize: fontSize.auxiliary, color: 'inherit' },
  topList: { display: 'grid', gap: spacing[4], listStyle: 'none', margin: 0, padding: 0 },
  topItem: { display: 'flex', justifyContent: 'space-between', gap: spacing[8], fontSize: fontSize.auxiliary },
  topName: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
} satisfies Record<string, CSSProperties>;
