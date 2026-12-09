import { Tag } from 'antd';
import { RightOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import type { Workbench, WorkbenchTodo } from '@wms/contracts';
import { Section } from './section';
import { paths, text, viewLimits } from './display';

const groups = [
  { key: 'stale', label: text.stale, href: paths.stale, emptyAction: text.viewOutboundList, emptyHref: paths.outbound },
  {
    key: 'inbound',
    label: text.inboundPending,
    href: paths.pending,
    emptyAction: text.goRegisterInbound,
    emptyHref: paths.registerInbound,
  },
  {
    key: 'outbound',
    label: text.outboundPending,
    href: paths.pendingOutbound,
    emptyAction: text.viewOutboundList,
    emptyHref: paths.outbound,
  },
  {
    key: 'stocktake',
    label: text.stocktake,
    href: paths.counting,
    emptyAction: text.goStartStocktake,
    emptyHref: paths.startStocktake,
  },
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
  const visible = unique.slice(0, viewLimits.regularTodos);
  return (
    <section className="wb-group" data-group={group.key}>
      <h3>
        <Link to={group.href}>{group.label}</Link>
        <span className="wb-pill">{count.value ?? text.unknown}</span>
      </h3>
      {visible.length ? (
        <>
          {visible.map((item) => (
            <Todo key={item.href} item={item} kind={group.key} />
          ))}
          {group.key === 'stale' && count.value !== null && count.value > visible.length && (
            <small className="wb-group-note">{text.shown(visible.length, count.value)}</small>
          )}
          {group.key === 'stale' && (data.missingScanTime.value ?? 0) > 0 && (
            <small className="wb-group-note">
              {text.missingScan} · {data.missingScanTime.value} {text.documents}
            </small>
          )}
          <Link className="wb-group-all" to={group.href}>
            {count.value === null ? text.all : text.allCount(count.value)}
          </Link>
        </>
      ) : (
        <div className="wb-empty-group">
          <span>{text.emptyGroup}</span>
          <Link to={group.emptyHref}>{group.emptyAction}</Link>
        </div>
      )}
    </section>
  );
}

export function Todos({ block }: { block: Workbench['pending'] }) {
  return (
    <div id="workbench-todos" data-testid="workbench-todos">
      <Section title={text.todos} block={block}>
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
