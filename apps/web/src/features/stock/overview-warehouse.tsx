import type { CSSProperties } from 'react';
import { Link } from '@umijs/max';
import { Table, Tag, theme, Tooltip } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type StockOverview, type StockOverviewWarehouse } from '@wms/contracts';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { Card, EmptyState, SectionTitle } from '../../components/ui';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import { overviewCopy } from './overview-copy';
import { isNegative, overviewPercent } from './overview-format';
import { AgingBar, AgingTooltip } from './overview-aging';
import { productDetailHref, warehouseDetailHref } from './detail-params';

/** 卡片/紧凑表共用的一组展示数据：货主视角与仓库视角口径一致，只换名称与对端计数。 */
export interface OverviewGroupView {
  code: string;
  name: string;
  /** 明细互链只带业务定位：仓库视角带仓库编码，货主视角带货主编码。 */
  warehouseCode: string;
  ownerCode: string;
  active: boolean;
  packages: number;
  weightGrams: number;
  productCount: number;
  peerCount: number;
  peerLabel: string;
  pending: { packages: number; weightGrams: number };
  available: { packages: number; weightGrams: number };
  aging: StockOverview['aging'];
  topProducts: { productCode: string; productName: string; productModel: string | null; packages: number; weightGrams: number }[];
  gap: { packages: number; weightGrams: number };
  gapCount: number;
  queryHref: string;
  asOfHref: string;
  detailHref?: string;
  cardTestId: string;
  onHandTestId: string;
  codeAttr: 'data-warehouse-code' | 'data-owner-code';
  emptyText: string;
}

export function overviewGroupFromWarehouse(warehouse: StockOverviewWarehouse): OverviewGroupView {
  return {
    code: warehouse.warehouseCode,
    name: warehouse.warehouseName,
    warehouseCode: warehouse.warehouseCode,
    ownerCode: '',
    active: warehouse.active,
    packages: warehouse.packages,
    weightGrams: warehouse.weightGrams,
    productCount: warehouse.productCount,
    peerCount: warehouse.ownerCount,
    peerLabel: '货主数',
    pending: warehouse.pending,
    available: warehouse.available,
    aging: warehouse.aging,
    topProducts: warehouse.topProducts,
    gap: warehouse.gap,
    gapCount: warehouse.gapProductCount,
    queryHref: `/stock/query?warehouseCodes=${encodeURIComponent(warehouse.warehouseCode)}`,
    asOfHref: `/stock/as-of?warehouseCodes=${encodeURIComponent(warehouse.warehouseCode)}`,
    detailHref: warehouseDetailHref(warehouse.warehouseCode),
    cardTestId: 'overview-warehouse-card',
    onHandTestId: 'overview-warehouse-onhand',
    codeAttr: 'data-warehouse-code',
    emptyText: overviewCopy.emptyWarehouse,
  };
}

export function OverviewWarehouses({
  data,
  onCompose,
}: {
  data: StockOverview;
  onCompose: (group: OverviewGroupView) => void;
}) {
  const groups = data.warehouses.map(overviewGroupFromWarehouse);
  return (
    <OverviewGroups
      sectionTestId="overview-warehouses"
      title={overviewCopy.warehouseSection}
      extra={overviewCopy.warehouses(groups.length)}
      groups={groups}
      totalGrams={data.totals.onHand.weightGrams}
      gridTestId="overview-warehouse-grid"
      compactTestId="overview-warehouse-compact"
      onCompose={onCompose}
    />
  );
}

/** 双视角共用的卡片网格 / 紧凑表：≤6 用固定 3 列网格，>6 用相同字段的紧凑表。 */
export function OverviewGroups({
  sectionTestId,
  title,
  extra,
  groups,
  totalGrams,
  gridTestId,
  compactTestId,
  onCompose,
}: {
  sectionTestId: string;
  title: string;
  extra: string;
  groups: OverviewGroupView[];
  totalGrams: number;
  gridTestId: string;
  compactTestId: string;
  onCompose: (group: OverviewGroupView) => void;
}) {
  return (
    <section data-testid={sectionTestId} style={styles.section}>
      <SectionTitle title={title} extra={extra} />
      {groups.length === 0 ? (
        <EmptyState description={overviewCopy.empty} />
      ) : groups.length > 6 ? (
        <div data-testid={compactTestId} style={styles.compact}>
          <OverviewGroupTable groups={groups} totalGrams={totalGrams} onCompose={onCompose} />
        </div>
      ) : (
        <div
          data-testid={gridTestId}
          style={groups.length <= 2 ? styles.gridAdaptive : styles.grid}
        >
          {groups.map((group) => (
            <OverviewGroupCard key={group.code} group={group} totalGrams={totalGrams} onCompose={onCompose} />
          ))}
        </div>
      )}
    </section>
  );
}

function OverviewGroupCard({
  group,
  totalGrams,
  onCompose,
}: {
  group: OverviewGroupView;
  totalGrams: number;
  onCompose: (group: OverviewGroupView) => void;
}) {
  const { token } = theme.useToken();
  return (
    <Card padding="compact" testId={group.cardTestId}>
      <div
        {...(group.codeAttr === 'data-warehouse-code'
          ? { 'data-warehouse-code': group.code }
          : { 'data-owner-code': group.code })}
        style={styles.card}
      >
        <div style={styles.titleRow}>
          <strong style={{ ...styles.title, color: token.colorText }}>{group.name}</strong>
          {!group.active && <Tag>{overviewCopy.activeHint}</Tag>}
          <GapTag group={group} />
        </div>
        <div style={styles.quantities}>
          <span data-testid={group.onHandTestId}>
            <strong>{tonnes(group.weightGrams)}</strong> {overviewCopy.tonnesUnit} ·{' '}
            <strong>{group.packages}</strong> {overviewCopy.packagesUnit}
          </span>
          <span style={{ color: token.colorTextSecondary }}>
            {overviewCopy.share(overviewPercent(group.weightGrams, totalGrams))}
          </span>
        </div>
        <div style={styles.meta}>
          <span>{`${group.productCount} 种商品 · ${group.peerCount} 个${group.peerLabel === '货主数' ? '货主' : '仓库'}`}</span>
          <span style={{ color: isNegative(group.available) ? token.colorError : undefined }}>
            {overviewCopy.kpi.pending} {group.pending.packages} {overviewCopy.packagesUnit} · {overviewCopy.kpi.available}{' '}
            {group.available.packages} {overviewCopy.packagesUnit}
            {isNegative(group.available) ? ` · ${overviewCopy.planGap}` : ''}
          </span>
        </div>
        {group.packages === 0 && group.weightGrams === 0 ? (
          <span style={{ color: token.colorTextSecondary }}>{group.emptyText}</span>
        ) : (
          <Tooltip title={<AgingTooltip aging={group.aging} />} trigger={['hover', 'focus']}>
            <span data-testid="overview-card-aging" tabIndex={0}>
              <AgingBar aging={group.aging} />
            </span>
          </Tooltip>
        )}
        <TopProducts group={group} />
        <div style={styles.links}>
          <Link to={group.queryHref}>{overviewCopy.queryLink}</Link>
          <Link to={group.asOfHref}>{overviewCopy.asOfLink}</Link>
          <button
            type="button"
            data-testid="overview-compose-link"
            onClick={() => onCompose(group)}
            style={{ ...styles.linkButton, color: token.colorPrimary }}
          >
            {overviewCopy.compose}
          </button>
          {group.detailHref && (
            <ListDetailLink to={group.detailHref}>{`${overviewCopy.detailLink} →`}</ListDetailLink>
          )}
        </div>
      </div>
    </Card>
  );
}

function GapTag({ group }: { group: OverviewGroupView }) {
  if (group.gapCount <= 0) return null;
  const href = `${group.queryHref}${group.queryHref.includes('?') ? '&' : '?'}planGap=1`;
  return (
    <Link to={href} data-testid="overview-group-gap-link">
      <Tooltip
        title={`${overviewCopy.gapDetail(group.gap.packages, tonnes(group.gap.weightGrams))}；${overviewCopy.gapGuide}`}
        trigger={['hover', 'focus']}
      >
        <Tag color="error" tabIndex={0} data-testid="overview-group-gap" style={{ cursor: 'pointer' }}>
          {overviewCopy.gapTag(group.gapCount)}
        </Tag>
      </Tooltip>
    </Link>
  );
}

function TopProducts({ group }: { group: OverviewGroupView }) {
  const { token } = theme.useToken();
  if (!group.topProducts.length) return <span style={{ color: token.colorTextSecondary }}>{overviewCopy.missing}</span>;
  return (
    <ul style={styles.topList}>
      {group.topProducts.map((product) => (
        <li key={product.productCode} data-testid="overview-top-product" style={styles.topItem}>
          <span style={styles.topName}>
            <ListDetailLink
              to={productDetailHref(
                product.productCode,
                group.warehouseCode || undefined,
                group.ownerCode || undefined,
              )}
            >
              {`${product.productName}${product.productModel ? ` · ${product.productModel}` : ''}`}
            </ListDetailLink>
          </span>
          <span style={{ color: token.colorTextSecondary, flex: '0 0 auto' }}>
            {tonnes(product.weightGrams)} {overviewCopy.tonnesUnit} · {overviewPercent(product.weightGrams, group.weightGrams)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function OverviewGroupTable({
  groups,
  totalGrams,
  onCompose,
}: {
  groups: OverviewGroupView[];
  totalGrams: number;
  onCompose: (group: OverviewGroupView) => void;
}) {
  return (
    <Table<OverviewGroupView>
      rowKey="code"
      dataSource={groups}
      columns={groupColumns(totalGrams, onCompose)}
      pagination={false}
      size="small"
      tableLayout="fixed"
      scroll={{ x: 'max-content' }}
    />
  );
}

function groupColumns(totalGrams: number, onCompose: (group: OverviewGroupView) => void): TableProps<OverviewGroupView>['columns'] {
  return [
    {
      title: overviewCopy.columns.groupName,
      dataIndex: 'name',
      width: 180,
      render: (_, row) => (
        <span style={{ whiteSpace: 'nowrap' }}>
          {row.name}
          {!row.active && <Tag style={{ marginInlineStart: spacing[4] }}>{overviewCopy.activeHint}</Tag>}
          <GapTag group={row} />
        </span>
      ),
    },
    {
      title: '对端',
      key: 'peer',
      width: 90,
      render: (_, row) => `${row.peerCount} 个${row.peerLabel === '货主数' ? '货主' : '仓库'}`,
    },
    {
      title: overviewCopy.columns.share,
      key: 'share',
      width: 100,
      align: 'right',
      render: (_, row) => overviewPercent(row.weightGrams, totalGrams),
    },
    {
      title: overviewCopy.columns.onHand,
      key: 'onHand',
      width: 180,
      align: 'right',
      render: (_, row) => `${tonnes(row.weightGrams)} 吨 · ${row.packages} 包`,
    },
    {
      title: overviewCopy.columns.pending,
      key: 'pending',
      width: 110,
      align: 'right',
      render: (_, row) => `${row.pending.packages} 包`,
    },
    {
      title: overviewCopy.columns.available,
      key: 'available',
      width: 110,
      align: 'right',
      render: (_, row) => `${row.available.packages} 包`,
    },
    {
      title: overviewCopy.columns.aging,
      key: 'aging',
      width: 150,
      render: (_, row) => (
        <Tooltip title={<AgingTooltip aging={row.aging} />} trigger={['hover', 'focus']}>
          <span data-testid="overview-group-aging" tabIndex={0}>
            <AgingBar aging={row.aging} />
          </span>
        </Tooltip>
      ),
    },
    {
      title: overviewCopy.columns.top,
      key: 'top',
      width: 220,
      ellipsis: true,
      render: (_, row) =>
        row.topProducts.map((product) => `${product.productName}${product.productModel ? ` · ${product.productModel}` : ''}`).join('；') ||
        overviewCopy.missing,
    },
    {
      title: overviewCopy.columns.action,
      key: 'action',
      width: 210,
      render: (_, row) => (
        <GroupLinks group={row} onCompose={onCompose} />
      ),
    },
  ];
}

function GroupLinks({ group, onCompose }: { group: OverviewGroupView; onCompose: (group: OverviewGroupView) => void }) {
  const { token } = theme.useToken();
  return (
    <span style={styles.links}>
      <Link to={group.queryHref}>{overviewCopy.queryLink}</Link>
      <Link to={group.asOfHref}>{overviewCopy.asOfLink}</Link>
      <button
        type="button"
        onClick={() => onCompose(group)}
        style={{ ...styles.linkButton, color: token.colorPrimary }}
      >
        {overviewCopy.compose}
      </button>
      {group.detailHref && <ListDetailLink to={group.detailHref}>{overviewCopy.detailLink}</ListDetailLink>}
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
  /** P19：单货主/两货主时自适应铺满，避免卡片区留下大片空白。 */
  gridAdaptive: {
    display: 'grid',
    gap: spacing[16],
    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
    minWidth: 0,
  },
  card: { display: 'grid', gap: spacing[8], minWidth: 0 },
  titleRow: { alignItems: 'center', display: 'flex', gap: spacing[8], flexWrap: 'wrap', minWidth: 0 },
  title: {
    fontSize: fontSize.body,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.body}px`,
    minWidth: 0,
    overflowWrap: 'anywhere',
  },
  quantities: { display: 'flex', flexWrap: 'wrap', gap: spacing[8], fontVariantNumeric: 'tabular-nums' },
  meta: { display: 'grid', gap: spacing[4], fontSize: fontSize.auxiliary, color: 'inherit', minWidth: 0 },
  topList: { display: 'grid', gap: spacing[4], listStyle: 'none', margin: 0, padding: 0, minWidth: 0 },
  topItem: { display: 'flex', justifyContent: 'space-between', gap: spacing[8], fontSize: fontSize.auxiliary, minWidth: 0 },
  topName: {
    flex: '1 1 auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  links: { display: 'flex', flexWrap: 'wrap', gap: spacing[8], fontSize: fontSize.auxiliary, whiteSpace: 'nowrap' },
  linkButton: { background: 'none', border: 0, cursor: 'pointer', padding: 0, fontSize: fontSize.auxiliary },
} satisfies Record<string, CSSProperties>;
