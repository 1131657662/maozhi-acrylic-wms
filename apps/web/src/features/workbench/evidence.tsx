import { Alert, Button, Collapse, Descriptions, Popover } from 'antd';
import { Link } from '@umijs/max';
import { workbenchCopy as copy, type Workbench, type WorkbenchBlock } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { Metric, timeText } from './metric';
import { paths, text, viewLimits } from './display';
import { BlockRetry } from './retry';
import { quietWarnings } from './activity-data';

type Vehicles = NonNullable<Workbench['vehicleOrders']['data']>;
type Catalog = NonNullable<Workbench['catalogHealth']['data']>;
type Handoff = NonNullable<Workbench['handoffEvidence']['data']>;

const BAND_ID = 'quiet-band';

function VehicleList({ data }: { data: Vehicles }) {
  return (
    <>
      <ul className="wb-vehicle-list">
        {data.items.map((item) => (
          <li key={`${item.vehicle}-${item.href}`}>
            <span className="wb-vehicle-no">{item.vehicle}</span>
            <Link to={item.href}>{item.number}</Link>
            <span className="wb-vehicle-label">{item.label}</span>
          </li>
        ))}
      </ul>
      <p className="wb-vehicle-note">{text.vehicleLimitNote}</p>
    </>
  );
}

function BlockMessage({ title, block }: { title: string; block: WorkbenchBlock<unknown> }) {
  return (
    <div className="wb-evidence-block">
      <h3>{title}</h3>
      <div className="wb-block-message">
        <span>{block.reason ?? text.partialUnavailable}</span>
        {block.verification === 'failed' && <BlockRetry target={BAND_ID} />}
      </div>
    </div>
  );
}

function VehicleBlock({ block }: { block: Workbench['vehicleOrders'] }) {
  if (!block.data) return <BlockMessage title={copy.vehicles} block={block} />;
  const data = block.data;
  return (
    <div className="wb-evidence-block">
      <h3>{copy.vehicles}</h3>
      {data.items.length ? (
        <>
          <div className="wb-vehicles">
            <div className="wb-vehicle-chips">
              {data.items.slice(0, viewLimits.vehicleChips).map((item) => (
                <span className="wb-vehicle-chip" key={`${item.vehicle}-${item.href}`}>
                  {item.vehicle} · <Link to={item.href}>{item.number}</Link> · {item.label}
                </span>
              ))}
            </div>
            {data.items.length > viewLimits.vehicleChips && (
              <Popover
                trigger="click"
                placement="bottomRight"
                title={copy.vehicles}
                content={<VehicleList data={data} />}
              >
                <Button type="link" size="small" className="wb-vehicle-all" data-testid="workbench-vehicles-all">
                  {data.total.value === null ? text.all : text.allCount(data.total.value)}
                </Button>
              </Popover>
            )}
          </div>
          <span className="wb-block-note">
            共 <Metric metric={data.total} />
          </span>
        </>
      ) : (
        <div className="wb-evidence-empty">
          <span>{copy.noVehicles}</span>
          <Link to={paths.outbound}>{text.viewOutboundList}</Link>
        </div>
      )}
    </div>
  );
}

function CatalogBlock({ block }: { block: Workbench['catalogHealth'] }) {
  if (!block.data) return <BlockMessage title={copy.catalog} block={block} />;
  const catalog: Catalog = block.data;
  return (
    <div className="wb-evidence-block">
      <h3>{copy.catalog}</h3>
      {catalog.expired && <Alert type="warning" title={copy.catalogExpired} showIcon />}
      <Descriptions
        size="small"
        column={1}
        items={[
          { label: copy.version, children: catalog.version },
          { label: copy.entries, children: <Metric metric={catalog.entries} /> },
          { label: copy.published, children: timeText(catalog.publishedAt) },
          { label: copy.added, children: <Metric metric={catalog.added} /> },
          { label: copy.removed, children: <Metric metric={catalog.removed} /> },
          { label: copy.weight, children: <Metric metric={catalog.weight} /> },
        ]}
      />
    </div>
  );
}

function HandoffBlock({ block }: { block: Workbench['handoffEvidence'] }) {
  if (!block.data) return <BlockMessage title={copy.handoff} block={block} />;
  const handoff: Handoff = block.data;
  return (
    <div className="wb-evidence-block">
      <h3>{copy.handoff}</h3>
      <Descriptions
        size="small"
        column={1}
        items={[
          { label: copy.unresolved, children: <Metric metric={handoff.unresolved} /> },
          { label: copy.handoffOrders, children: <Metric metric={handoff.orders} /> },
          { label: copy.conflicts, children: <Metric metric={handoff.conflicts} /> },
          { label: copy.registeredAt, children: timeText(handoff.registeredAt) },
          { label: copy.conflictAt, children: timeText(handoff.conflictAt) },
        ]}
      />
      <span className="wb-block-note">{text.handoffNote}</span>
    </div>
  );
}

/**
 * 车号 / 目录 / 交接收进一个默认收起的折叠带：摘要行只列异常与缺省，
 * 展开后三块并排；区块失败各自给原因与重试。
 */
export function EvidenceBand({ data }: { data: Workbench }) {
  const warnings = quietWarnings({
    vehicles: data.vehicleOrders,
    catalog: data.catalogHealth,
    handoff: data.handoffEvidence,
  });
  return (
    <section className="wb-evidence-band" id={BAND_ID} tabIndex={-1} data-testid="workbench-evidence-band">
      <Collapse
        ghost
        expandIconPlacement="end"
        styles={{
          header: { padding: `${spacing[8]}px 0`, alignItems: 'center' },
          body: { padding: `0 0 ${spacing[8]}px` },
        }}
        items={[
          {
            key: 'evidence',
            label: <span className="wb-evidence-title">{text.evidenceBand}</span>,
            extra: warnings.length ? (
              <span className="wb-evidence-summary is-warning">{warnings.join(' · ')}</span>
            ) : undefined,
            children: (
              <div className="wb-evidence-grid">
                <VehicleBlock block={data.vehicleOrders} />
                <CatalogBlock block={data.catalogHealth} />
                <HandoffBlock block={data.handoffEvidence} />
              </div>
            ),
          },
        ]}
      />
    </section>
  );
}
