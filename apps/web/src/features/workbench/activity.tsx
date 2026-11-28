import { Tabs, Space, Typography } from 'antd';
import { Link } from '@umijs/max';
import { auditObjectNames, auditResultText, type Workbench, type AuditRow } from '@wms/contracts';
import { spacing } from '../../theme/design-tokens';
import { Section } from './section';
import { Metric, timeText } from './metric';
import { text as copy, viewLimits } from './display';
import './rows.css';

export function Vehicles({ block }: { block: Workbench['vehicleOrders'] }) {
  return (
    <Section title={copy.vehicles} block={block} href="/outbound" action={copy.viewOutbound}>
      {(data) => (
        <>
          <Typography.Paragraph type="secondary">
            {copy.vehicleNote} <Metric metric={data.total} />
          </Typography.Paragraph>
          {data.items.length ? (
            <Space wrap size={spacing[16]}>
              {data.items.map((item) => (
                <span key={`${item.vehicle}-${item.href}`}>
                  {item.vehicle} · <Link to={item.href}>{item.number}</Link> · {item.label}
                </span>
              ))}
            </Space>
          ) : (
            <span className="wb-empty">{copy.noTrend}</span>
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
    'master.owners', 'master.suppliers',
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
  if (!rows.length) return <span className="wb-empty">{copy.noTrend}</span>;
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
      <Section title={copy.recent} block={data.recent} href="/audit" action={copy.all}>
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
            <span className="wb-empty">{copy.noTrend}</span>
          )
        }
      </Section>
    </div>
  );
}
