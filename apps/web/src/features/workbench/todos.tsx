import { useId, useRef, useState } from 'react';
import { Descriptions, type DescriptionsProps } from 'antd';
import { Link } from '@umijs/max';
import { listTime, type Workbench } from '@wms/contracts';
import { formatPackages, paths, text } from './display';
import {
  queueDocumentType,
  queueModel,
  queueTags,
  timeBasis,
  type QueueEmptyState,
  type QueueFilter,
  type QueueModel,
  type QueueRow,
} from './rows';
import { Section } from './section';
import './rows.css';

/** 页面级短句（P13.5）；`workbenchCopy` 契约键不动。 */
const queueText = {
  viewBasis: '查看依据',
  viewDocument: '查看单据',
  scanEndAt: '扫码结束时间',
  createdAt: '建单时间',
  missingScanTime: (count: number) => `${formatPackages(count)} 张缺少扫码结束时间`,
} as const;

const STATE_TONE: Record<string, 'error' | 'warning' | 'info' | 'default'> = {
  [text.stale]: 'error',
  [text.overdue]: 'error',
  [text.inboundPending]: 'warning',
  [text.outboundPending]: 'warning',
  [text.stocktake]: 'info',
};

function stateTone(label: string) {
  return STATE_TONE[label] ?? 'default';
}

function atLabel(row: QueueRow) {
  if (row.kind === 'stale') return queueText.scanEndAt;
  if (row.kind === 'stocktake') return text.stocktakeDataTime;
  return queueText.createdAt;
}

function docState(row: QueueRow) {
  return row.kind === 'stocktake' ? { listReturn: paths.counting } : undefined;
}

function detailItems(row: QueueRow, asOf: string): DescriptionsProps['items'] {
  return [
    { key: 'number', label: '单号', children: row.number || text.numberMissing },
    { key: 'type', label: '类型', children: queueDocumentType(row) },
    { key: 'warehouse', label: '仓库', children: row.warehouse || text.warehouseMissing },
    { key: 'status', label: '单据状态', children: row.label },
    { key: 'reason', label: '待办原因', children: queueTags(row).join(' · ') },
    { key: 'basis', label: '时间依据', children: timeBasis(row, asOf) },
    { key: 'at', label: atLabel(row), children: row.at ? listTime(row.at) : text.unknown },
    {
      key: 'document',
      label: '单据',
      children: (
        <Link to={row.href} state={docState(row)}>
          {queueText.viewDocument}
        </Link>
      ),
    },
  ];
}

/**
 * 一行一张单：单号与整行 overlay 打开单据，行尾「查看依据」浮在 overlay 之上。
 * 左条只表达「已超时」；超时同时有文字标签，不靠颜色单独传达。
 */
function QueueItem({
  row,
  asOf,
  open,
  onToggle,
}: {
  row: QueueRow;
  asOf: string;
  open: boolean;
  onToggle: (href: string) => void;
}) {
  const detailId = useId();
  const tags = queueTags(row);
  return (
    <li
      className={`wb-queue-row${row.overdue ? ' wb-queue-row--overdue' : ''}`}
      data-overdue={row.overdue ? 'true' : 'false'}
      data-kind={row.kind}
    >
      <div className="wb-queue-main">
        <span className="wb-queue-type">{queueDocumentType(row)}</span>
        <span className="wb-queue-identity">
          <Link className="wb-queue-number" to={row.href} state={docState(row)}>
            {row.number || text.numberMissing}
          </Link>
          <small className="wb-queue-sub">
            {row.warehouse || text.warehouseMissing} · {row.label}
          </small>
        </span>
        <span className="wb-queue-states">
          {tags.map((label) => (
            <span key={label} className={`wb-queue-tag wb-queue-tag--${stateTone(label)}`}>
              {label}
            </span>
          ))}
        </span>
        <span className="wb-queue-time">
          {timeBasis(row, asOf)
            .split(' · ')
            .map((part) => (
              <span key={part} className="wb-queue-time-part">
                {part}
              </span>
            ))}
        </span>
        <button
          type="button"
          className="wb-queue-basis"
          aria-expanded={open}
          aria-controls={detailId}
          onClick={() => onToggle(row.href)}
        >
          {queueText.viewBasis}
        </button>
      </div>
      {open && (
        <div className="wb-queue-detail" id={detailId}>
          <Descriptions size="small" column={3} items={detailItems(row, asOf)} />
        </div>
      )}
    </li>
  );
}

function QueueEmpty({ empty, onReset }: { empty: QueueEmptyState; onReset: () => void }) {
  return (
    <div className="wb-queue-empty">
      <span className="wb-queue-empty-strong">{empty.message}</span>
      {empty.resetToAll && (
        <button type="button" className="wb-queue-empty-action" onClick={onReset}>
          {text.backToAll}
        </button>
      )}
      {empty.entries.map((entry) => (
        <Link key={entry.href} className="wb-queue-empty-action" to={entry.href}>
          {entry.label}
        </Link>
      ))}
    </div>
  );
}

function QueueBody({
  model,
  asOf,
  missingScanTime,
  filter,
  onFilter,
  expanded,
  onToggle,
}: {
  model: QueueModel;
  asOf: string;
  missingScanTime: number;
  filter: QueueFilter;
  onFilter: (key: QueueFilter) => void;
  expanded: ReadonlySet<string>;
  onToggle: (href: string) => void;
}) {
  const chipRefs = useRef(new Map<QueueFilter, HTMLButtonElement>());
  return (
    <div className="wb-queue">
      <div className="wb-queue-chips" role="group" aria-label="按类型筛选">
        {model.chips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            className="wb-chip"
            aria-pressed={filter === chip.key}
            ref={(node) => {
              if (node) chipRefs.current.set(chip.key, node);
              else chipRefs.current.delete(chip.key);
            }}
            onClick={() => onFilter(chip.key)}
          >
            {chip.label}
            {chip.key !== 'all' && <b>{formatPackages(chip.count)}</b>}
          </button>
        ))}
      </div>
      <div className="wb-queue-meta">
        <span>{model.meta.label}</span>
        {missingScanTime > 0 && (
          <small className="wb-queue-note">{queueText.missingScanTime(missingScanTime)}</small>
        )}
        {model.meta.entry && <Link to={model.meta.entry.href}>{model.meta.entry.label}</Link>}
      </div>
      {model.shownRows.length ? (
        <ul className="wb-queue-rows">
          {model.shownRows.map((row) => (
            <QueueItem
              key={row.href}
              row={row}
              asOf={asOf}
              open={expanded.has(row.href)}
              onToggle={onToggle}
            />
          ))}
        </ul>
      ) : (
        model.empty && (
          <QueueEmpty
            empty={model.empty}
            onReset={() => {
              onFilter('all');
              chipRefs.current.get('all')?.focus();
            }}
          />
        )
      )}
    </div>
  );
}

/**
 * 单据队列（P13.5，取代 2×2 分组）。筛选与展开状态留在挂载点，
 * 区块重试恢复后仍保留当前 chip 与已展开行；失败重试焦点由 Section 落回 `#queue-panel`。
 */
export function Todos({ block }: { block: Workbench['pending'] }) {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const toggle = (href: string) =>
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(href)) next.delete(href);
      else next.add(href);
      return next;
    });
  const model = queueModel(block, filter);
  return (
    <div id="workbench-todos" data-testid="workbench-todos">
      <Section
        title={text.todos}
        block={block}
        id="queue-panel"
        retryFocusId="queue-panel"
      >
        {(data) => (
          <QueueBody
            model={model}
            asOf={data.total.period.to}
            missingScanTime={data.missingScanTime.value ?? 0}
            filter={filter}
            onFilter={setFilter}
            expanded={expanded}
            onToggle={toggle}
          />
        )}
      </Section>
    </div>
  );
}
