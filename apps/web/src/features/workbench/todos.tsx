import { Tag } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import type { Workbench, WorkbenchTodo } from '@wms/contracts';
import { Section } from './section';
import { paths, text, viewLimits } from './display';

const groups = [
  { key: 'stale', label: text.stale, href: paths.stale },
  { key: 'inbound', label: text.inboundPending, href: paths.pending },
  { key: 'outbound', label: text.outboundPending, href: paths.pendingOutbound },
  { key: 'stocktake', label: text.stocktake, href: paths.counting },
] as const;
type Group = (typeof groups)[number];

function Todo({ item, kind }: { item: WorkbenchTodo; kind: Group['key'] }) {
  const tone = item.overdue ? 'error' : kind === 'stocktake' ? 'info' : 'warning';
  return (
    <Link
      to={item.href}
      state={kind === 'stocktake' ? { listReturn: paths.counting } : undefined}
      className={`wb-todo wb-tone-${tone}`}
    >
      <span className="wb-todo-identity">
        <strong>{item.number}</strong>
        <small>
          {item.warehouse} · {item.label}
        </small>
      </span>
      <span className="wb-elapsed">
        {item.elapsedHours === null ? text.unknown : `${item.elapsedHours.toFixed(1)} ${text.hours}`}
      </span>
      {item.overdue && <Tag color="error">{text.overdue}</Tag>}
      <RightOutlined className="wb-chevron" />
    </Link>
  );
}
function TodoGroup({ group, data }: { group: Group; data: NonNullable<Workbench['pending']['data']> }) {
  const { items, count } = data[group.key];
  const unique = Array.from(new Map(items.map((item) => [item.href, item])).values());
  const visible = group.key === 'stale' ? unique : unique.slice(0, viewLimits.regularTodos);
  return (
    <section className="wb-group" data-group={group.key}>
      <h3>
        <Link to={group.href}>{group.label}</Link>
        <span className="wb-pill">{count.value ?? text.unknown}</span>
      </h3>
      {visible.length ? (
        visible.map((item) => <Todo key={item.href} item={item} kind={group.key} />)
      ) : (
        <span className="wb-empty-group">{text.emptyGroup}</span>
      )}
      {group.key === 'stale' && count.value !== null && count.value > visible.length && (
        <small>{text.shown(visible.length, count.value)}</small>
      )}
      {group.key === 'stale' && (data.missingScanTime.value ?? 0) > 0 && (
        <small>
          {text.missingScan} · {data.missingScanTime.value} {text.documents}
        </small>
      )}
    </section>
  );
}
export function Todos({ block }: { block: Workbench['pending'] }) {
  return (
    <div id="workbench-todos" data-testid="workbench-todos">
      <Section title={text.todos} block={block} href={paths.pendingOutbound} action={text.viewOutbound}>
        {(data) => (
          <div className="wb-todos">
            {groups.map((group) => (
              <TodoGroup key={group.key} group={group} data={data} />
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
