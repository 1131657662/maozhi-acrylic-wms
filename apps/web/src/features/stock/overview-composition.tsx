import type { CSSProperties } from 'react';
import { Drawer, theme } from 'antd';
import { stockPageCopy } from './stock-copy';
import { tonnes, type StockOverview, type StockOverviewCompositionItem } from '@wms/contracts';
import { Card, EmptyState, SectionTitle } from '../../components/ui';
import { fontSize, fontWeight, lineHeight, spacing } from '../../theme/design-tokens';
import { overviewCopy } from './overview-copy';
import { overviewPermille } from './overview-format';

/** 构成区块：服务端按商品在库重量给前五与千分比，前端只画条与文字，不重算。 */
export function OverviewComposition({ items }: { items: StockOverviewCompositionItem[] }) {
  const { token } = theme.useToken();
  return (
    <section data-testid="overview-composition" style={styles.section}>
      <SectionTitle title={overviewCopy.compositionSection} />
      <Card padding="compact">
        {items.length === 0 ? (
          <EmptyState description={overviewCopy.compositionEmpty} />
        ) : (
          <div style={styles.list}>
            {items.map((item) => (
              <div key={item.productCode} data-testid="overview-composition-row" style={styles.row}>
                <div style={styles.rowTitle}>
                  <span style={{ ...styles.name, color: token.colorText }}>
                    {item.productName}
                    {item.productModel ? ` · ${item.productModel}` : ''}
                  </span>
                  <span style={{ ...styles.value, color: token.colorText }}>
                    {tonnes(item.weightGrams)} {overviewCopy.tonnesUnit}
                  </span>
                </div>
                <div style={styles.rowBar}>
                  <span
                    aria-hidden
                    style={{
                      background: token.colorFillSecondary,
                      borderRadius: token.borderRadiusSM,
                      display: 'block',
                      height: token.sizeXS,
                      overflow: 'hidden',
                    }}
                  >
                    <span
                      style={{
                        background: token.colorPrimary,
                        display: 'block',
                        height: '100%',
                        width: `${item.sharePermille / 10}%`,
                      }}
                    />
                  </span>
                  <span style={{ ...styles.share, color: token.colorTextSecondary }}>
                    {overviewPermille(item.sharePermille)} · {item.packages} {overviewCopy.packagesUnit}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}

/** 单组构成抽屉：沿用卡片内的前两位商品与账面库龄，不额外请求、不重算。 */
export function OverviewComposeDrawer({
  target,
  close,
}: {
  target: {
    name: string;
    topProducts: { productCode: string; productName: string; productModel: string | null; packages: number; weightGrams: number }[];
    aging: StockOverview['aging'];
  } | null;
  close: () => void;
}) {
  const { token } = theme.useToken();
  return (
    <Drawer
      open={Boolean(target)}
      onClose={close}
      width={420}
      title={target ? overviewCopy.composeTitle(target.name) : overviewCopy.compose}
      closeIcon={null}
      extra={
        <button type="button" onClick={close} style={{ ...styles.close, color: token.colorPrimary }}>
          {overviewCopy.composeClose}
        </button>
      }
    >
      <div data-testid="overview-compose-drawer">
      {target && (
        <div style={{ display: 'grid', gap: spacing[16] }}>
          <section data-testid="overview-compose-top" style={styles.drawerSection}>
            <SectionTitle title={overviewCopy.topProducts} />
            <Card padding="compact">
              {target.topProducts.length === 0 ? (
                <span style={{ color: token.colorTextSecondary }}>{overviewCopy.missing}</span>
              ) : (
                <div style={styles.list}>
                  {target.topProducts.map((product) => (
                    <div key={product.productCode} style={styles.row}>
                      <div style={styles.rowTitle}>
                        <span style={{ ...styles.name, color: token.colorText }}>
                          {product.productName}
                          {product.productModel ? ` · ${product.productModel}` : ''}
                        </span>
                        <span style={{ ...styles.value, color: token.colorText }}>
                          {tonnes(product.weightGrams)} {overviewCopy.tonnesUnit}
                        </span>
                      </div>
                      <span style={{ ...styles.share, color: token.colorTextSecondary }}>
                        {product.packages} {overviewCopy.packagesUnit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </section>
          <section data-testid="overview-compose-aging" style={styles.drawerSection}>
            <SectionTitle title={stockPageCopy.aging} />
            <Card padding="compact">
              <div style={styles.agingList}>
                {target.aging.buckets.map((grams, index) => (
                  <div key={stockPageCopy.agingBands[index]} style={styles.agingRow}>
                    <span style={{ color: token.colorText }}>{stockPageCopy.agingBands[index]}</span>
                    <span style={{ color: token.colorText, fontVariantNumeric: 'tabular-nums' }}>
                      {tonnes(grams)} {overviewCopy.tonnesUnit}
                    </span>
                  </div>
                ))}
                <div style={{ ...styles.agingRow, color: token.colorWarningText }}>
                  <span>{stockPageCopy.unaging}</span>
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>{tonnes(target.aging.unagingGrams)} {overviewCopy.tonnesUnit}</span>
                </div>
              </div>
              <p style={{ ...styles.hint, color: token.colorTextSecondary }}>{overviewCopy.composeHint}</p>
            </Card>
          </section>
        </div>
      )}
      </div>
    </Drawer>
  );
}

const styles = {
  section: { display: 'grid', gap: spacing[8], minWidth: 0 },
  list: { display: 'grid', gap: spacing[16] },
  row: { display: 'grid', gap: spacing[4], minWidth: 0 },
  rowTitle: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing[8], minWidth: 0 },
  rowBar: { alignItems: 'center', display: 'grid', gap: spacing[8], gridTemplateColumns: 'minmax(0, 1fr) auto' },
  name: {
    fontSize: fontSize.body,
    fontWeight: fontWeight.semibold,
    lineHeight: `${lineHeight.body}px`,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  value: { fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' },
  share: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px`, whiteSpace: 'nowrap' },
  drawerSection: { display: 'grid', gap: spacing[8] },
  agingList: { display: 'grid', gap: spacing[8] },
  agingRow: { display: 'flex', justifyContent: 'space-between', gap: spacing[8], fontSize: fontSize.body },
  hint: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px`, margin: `${spacing[8]} 0 0` },
  close: { background: 'none', border: 0, cursor: 'pointer', padding: 0, fontSize: fontSize.body },
} satisfies Record<string, CSSProperties>;
