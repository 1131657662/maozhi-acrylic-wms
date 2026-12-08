import { Button, Popover, Tabs, Typography } from 'antd';
import { Link } from '@umijs/max';
import { auditObjectNames, auditResultText, type Workbench, type AuditRow } from '@wms/contracts';
import { Section } from './section';
import { Metric, timeText } from './metric';
import { paths, text as copy, viewLimits } from './display';
import './rows.css';

function VehicleList({ data }: { data: NonNullable<Workbench['vehicleOrders']['data']> }) {
  return (
    <ul className="wb-vehicle-list">
      {data.items.map((item) => (
        <li key={`${item.vehicle}-${item.href}`}>
          <span className="wb-vehicle-no">{item.vehicle}</span>
          <Link to={item.href}>{item.number}</Link>
          <span className="wb-vehicle-label">{item.label}</span>
        </li>
      ))}
      <li className="wb-vehicle-note">{copy.vehicleLimitNote}</li>
    </ul>
  );
}

export function Vehicles({ block }: { block: Workbench['vehicleOrders'] }) {
  return (
    <Section
      title={copy.vehicles}
      block={block}
      href={paths.outbound}
      action={copy.viewOutboundList}
    >
      {(data) => (
        <>
          <Typography.Paragraph type="secondary" className="wb-vehicle-summary">
            {copy.vehicleNote} <Metric metric={data.total} />
          </Typography.Paragraph>
          {data.items.length ? (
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
                    {data.total.value === null ? copy.all : copy.allCount(data.total.value)}
                  </Button>
                </Popover>
              )}
            </div>
          ) : (
            <div className="wb-empty-state">
              <span>{copy.noVehicles}</span>
              <Link to={paths.outbound}>{copy.viewOutboundList}</Link>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

const systemTypes = new Set(['account', 'auth', 'message', 'maintenance'].map((key) => auditObjectNames[key]));
const operationTypes = new Set(
  [
    'inbound',
    'outbound',
    'stocktake',
    'correction',
    'inventory_operation',
    'stock',
    'master',
    'master.customers',
    'master.owners',
    'master.suppliers',
    'master.warehouses',
    'master.products',
    'master.categories',
    'contact',
    'vehicle',
    'catalog',
    'handoff',
    'export',
    'batch',
  ].map((key) => auditObjectNames[key]),
);

function RecentRows({ rows }: { rows: AuditRow[] }) {
  if (!rows.length) return <span className="wb-empty">{copy.emptyRecent}</span>;
  return (
    <div>
      {rows.slice(0, viewLimits.activity).map((row) => (
        <div key={row.id} className="wb-log">
          <time dateTime={row.createdAt}>{timeText(row.createdAt)}</time>
          <span className="wb-log-event">
            {row.action} · {row.href ? <Link to={row.href}>{row.objectLabel}</Link> : row.objectLabel} · {row.summary}
          </span>
          <span
            className={
              row.result === auditResultText('success')
                ? 'wb-success'
                : row.result === auditResultText('failed')
                  ? 'wb-error'
                  : undefined
            }
          >
            {row.result}
          </span>
        </div>
      ))}
    </div>
  );
}

export function Activity({ data }: { data: Workbench }) {
  return (
    <div className="wb-activity">
      <Section title={copy.recent} block={data.recent} href={paths.audit} action={copy.all}>
        {(rows) => (
          <Tabs
            defaultActiveKey="operations"
            size="small"
            items={[
              {
                key: 'operations',
                label: copy.operations,
                children: <RecentRows rows={rows.filter((row) => operationTypes.has(row.objectType))} />,
              },
              {
                key: 'system',
                label: copy.system,
                children: <RecentRows rows={rows.filter((row) => systemTypes.has(row.objectType))} />,
              },
            ]}
          />
        )}
      </Section>
      <Section title={copy.shortcuts} block={data.shortcuts}>
        {(links) =>
          links.length ? (
            <div className="wb-shortcuts">
              {links.map((link) => (
                <Link key={link.href} to={link.href}>
                  {link.label}
                </Link>
              ))}
            </div>
          ) : (
            <span className="wb-empty">{copy.shortcutsUnavailable}</span>
          )
        }
      </Section>
    </div>
  );
}
