import { useState } from 'react';
import { Button, Tooltip } from 'antd';
import { Link } from '@umijs/max';
import { ANALYSIS, publicReportText, type Analysis } from '@wms/contracts';
import { chartPalette } from '../../theme/design-tokens';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { AnalysisSection } from './analysis-section';
import { dashboardCopy as copy, dashboardLimits } from './dashboard-copy';
import { analysisCopy as labels } from './analysis-copy';
import { tonnesValue as chartTonnes } from './dashboard-format';
import { chartCopy } from '../reports/chart-copy';
import { analysisLink, topsEntry } from './drilldown';
import { rankingShare } from './dashboard-evidence';

type TopRows = NonNullable<Analysis['tops']['data']>['products'];
type TopKind = 'products' | 'customers' | 'owners';
type Directory = ReturnType<typeof useOwnerDirectory>['byCode'];

function rowName(item: TopRows[number], kind: TopKind, directory: Directory) {
  const history = item.name?.trim();
  if (kind === 'owners') {
    const name = history || directory.get(item.code)?.name?.trim();
    if (!name || /S\d{4}/i.test(name)) return { name: labels.historicalNameMissing, source: null };
    return { name: publicReportText(name), source: history ? null : labels.currentOwnerName };
  }
  const prefix = kind === 'products' ? labels.product : labels.customer;
  return {
    name: publicReportText(history || `${prefix} ${item.code}`),
    source: history ? null : labels.historicalNameMissing,
  };
}

function TopColumn({ kind, data, directory }: { kind: TopKind; data: Analysis; directory: Directory }) {
  const [expanded, setExpanded] = useState(false);
  const block = data.tops,
    rows = (block.data?.[kind] ?? []).slice(0, ANALYSIS.topLimit);
  const count = Math.min(rows.length, dashboardLimits.topVisible),
    visible = rows.slice(0, expanded ? rows.length : count);
  const own = kind === 'owners',
    color = own ? chartPalette[0] : chartPalette[1],
    share = rankingShare(data, kind);
  const direction = own ? chartCopy.inbound : chartCopy.outbound,
    first = rows[0]?.rankedGrams ?? 0;
  const hasCurrent = own && visible.some((item) => rowName(item, kind, directory).source === labels.currentOwnerName);
  return (
    <div className="an-top-col" aria-label={labels[kind]}>
      <div className="an-panel-row">
        <strong>{labels[kind]}</strong>
        <Link to={topsEntry(kind, block)}>{own ? labels.inboundReport : labels.outboundReport}</Link>
      </div>
      <div className="an-panel-meta">
        {count
          ? share
            ? labels.share(count, direction, share)
            : labels.topCount(count)
          : block.verification === 'verified'
            ? labels.columnEmpty[kind]
            : labels.topMissing}
      </div>
      <ol className="an-top-list">
        {visible.map((item, index) => {
          const { name, source } = rowName(item, kind, directory);
          const detail = (
            <>
              {labels[kind]} · {name}
              {source && <> · {source}</>}
              <br />
              {chartCopy.inbound} {chartTonnes(item.inboundGrams)} {copy.tonnes}
              <br />
              {chartCopy.outbound} {chartTonnes(item.outboundGrams)} {copy.tonnes}
            </>
          );
          const width = first > 0 ? Math.max(0, Math.min(100, (item.rankedGrams / first) * 100)) : 0;
          return (
            <li className="an-top-row" key={item.code + index}>
              <Tooltip title={detail} trigger={['hover', 'focus']}>
                {own ? (
                  <span className="an-top-name" tabIndex={0}>
                    {name}
                  </span>
                ) : (
                  <Link
                    className="an-top-name"
                    to={analysisLink(kind === 'products' ? 'product' : 'customer', block, item.code)}
                  >
                    {name}
                  </Link>
                )}
              </Tooltip>
              <span className="an-top-bar" aria-hidden="true">
                <span style={{ width: `${width}%`, backgroundColor: color }} />
              </span>
              <strong className="an-top-value">{chartTonnes(item.rankedGrams)}</strong>
            </li>
          );
        })}
      </ol>
      {hasCurrent && <div className="an-panel-meta">{labels.currentOwnerName}</div>}
      {rows.length > count && (
        <Button type="link" size="small" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? labels.topCollapse : labels.topExpand(rows.length)}
        </Button>
      )}
    </div>
  );
}

export function TopSection({ block, data }: { block: Analysis['tops']; data: Analysis }) {
  const { byCode } = useOwnerDirectory();
  const basis = block.basis === 'posted' ? copy.basisPosted : copy.basisRestated;
  return (
    <AnalysisSection title={labels.tops} block={block} inline meta={[basis, labels.topMeta].join(copy.basisJoin)}>
      {(rows) =>
        !rows.customers.length && !rows.products.length && !rows.owners.length ? (
          <p className="an-top-empty">{block.verification === 'verified' ? labels.topEmpty : labels.topMissing}</p>
        ) : (
          <div className="an-top-grid">
            {(['products', 'customers', 'owners'] as const).map((kind) => (
              <TopColumn
                key={kind + block.period.fromDay + block.period.toDay + block.basis}
                kind={kind}
                data={data}
                directory={byCode}
              />
            ))}
          </div>
        )
      }
    </AnalysisSection>
  );
}
