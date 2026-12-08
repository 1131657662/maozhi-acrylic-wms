import { Tooltip, Typography } from 'antd';
import { Link } from '@umijs/max';
import type { Analysis } from '@wms/contracts';
import { publicReportText } from '@wms/contracts';
import { chartPalette } from '../../theme/design-tokens';
import { AnalysisSection, type AnalysisBlock } from './analysis-section';
import { dashboardCopy as copy, dashboardLimits } from './dashboard-copy';
import { chartTonnes } from '../reports/chart-options';
import { analysisLink, topsEntry } from './drilldown';

type TopRows = NonNullable<Analysis['tops']['data']>['products'];
type TopKind = 'products' | 'customers' | 'owners';
type TopTarget = 'product' | 'customer';

function TopRow({
  item,
  max,
  target,
  block,
  color,
  kind,
}: {
  item: TopRows[number];
  max: number;
  target?: TopTarget;
  block: AnalysisBlock<unknown>;
  color: string;
  kind: TopKind;
}) {
  const name = publicReportText(item.name ?? item.code),
    width = max > 0 ? Math.max((item.rankedGrams / max) * 100, 2) : 0,
    detail = `${copy[kind]}：${name}\n${copy.topCaption[kind]}\n${copy.tonnes}：${chartTonnes(item.rankedGrams)}`;
  return (
    <li className="an-top-row">
      <Tooltip title={detail} trigger={['hover', 'focus']}>
        <span className="an-top-name" tabIndex={0}>
          {target ? <Link to={analysisLink(target, block, item.code)}>{name}</Link> : name}
        </span>
      </Tooltip>
      <span className="an-top-bar" aria-hidden="true">
        <span style={{ width: `${width}%`, backgroundColor: color }} />
      </span>
      <span className="an-top-value">
        {chartTonnes(item.rankedGrams)} <small>{copy.tonnes}</small>
      </span>
    </li>
  );
}

function TopColumn({
  kind,
  block,
  data,
  target,
  metric,
}: {
  kind: TopKind;
  block: AnalysisBlock<unknown>;
  data: TopRows;
  target?: TopTarget;
  metric: 'inbound' | 'outbound';
}) {
  const visible = data.slice(0, dashboardLimits.topVisible),
    max = visible.reduce((value, item) => Math.max(value, item.rankedGrams), 0),
    color = metric === 'inbound' ? chartPalette[0] : chartPalette[1];
  return (
    <div className="an-top-col" aria-label={copy[kind]}>
      <div className="an-top-head">
        <strong>{copy[kind]}</strong>
        <Link to={topsEntry(kind, { ...block, data })}>{copy.viewAll}</Link>
      </div>
      <Typography.Text type="secondary" className="an-top-caption">
        {copy.topCaption[kind]}
      </Typography.Text>
      {visible.length ? (
        <ol className="an-top-list">
          {visible.map((item) => (
            <TopRow
              key={item.code}
              item={item}
              max={max}
              target={target}
              block={{ ...block, data }}
              color={color}
              kind={kind}
            />
          ))}
        </ol>
      ) : (
        <Typography.Text type="secondary">{copy.topEmpty}</Typography.Text>
      )}
    </div>
  );
}

export function TopSection({ block }: { block: Analysis['tops'] }) {
  return (
    <AnalysisSection title={copy.tops} block={block}>
      {(data) => (
        <div className="an-top-grid">
          <TopColumn kind="products" block={block} data={data.products} target="product" metric="outbound" />
          <TopColumn kind="customers" block={block} data={data.customers} target="customer" metric="outbound" />
          <TopColumn kind="owners" block={block} data={data.owners} metric="inbound" />
        </div>
      )}
    </AnalysisSection>
  );
}
