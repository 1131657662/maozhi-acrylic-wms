import type { ReactNode } from 'react';
import { Tabs } from 'antd';
import { Link } from '@umijs/max';
import { auditResultText, type AuditRow, type Workbench } from '@wms/contracts';
import {
  AppstoreOutlined,
  AuditOutlined,
  ExportOutlined,
  ImportOutlined,
  RightOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { Section } from './section';
import { timeText } from './metric';
import { paths, text, viewLimits } from './display';
import {
  groupRecent,
  recentEmptyText,
  recentVisible,
  shortcutKind,
  type RecentTabKey,
  type ShortcutKind,
} from './activity-data';

const SHORTCUT_ICONS: Record<ShortcutKind, ReactNode> = {
  inbound: <ImportOutlined />,
  outbound: <ExportOutlined />,
  stocktake: <AuditOutlined />,
  catalog: <UploadOutlined />,
  default: <AppstoreOutlined />,
};

function RecentRows({ rows, empty }: { rows: AuditRow[]; empty: string }) {
  if (!rows.length) return <span className="wb-recent-empty">{empty}</span>;
  return (
    <div>
      {recentVisible(rows).map((row) => (
        <div key={row.id} className="wb-recent-row">
          <time className="wb-recent-time" dateTime={row.createdAt}>
            {timeText(row.createdAt)}
          </time>
          <span className="wb-recent-event">
            {row.action} · {row.href ? <Link to={row.href}>{row.objectLabel}</Link> : row.objectLabel} · {row.summary}
          </span>
          <span
            className={`wb-recent-result${
              row.result === auditResultText('success')
                ? ' is-success'
                : row.result === auditResultText('failed')
                  ? ' is-failed'
                  : ''
            }`}
          >
            {row.result}
          </span>
        </div>
      ))}
    </div>
  );
}

function RecentFooter({ total }: { total: number }) {
  if (!total) return null;
  return (
    <div className="wb-recent-footer">
      <span>{text.recentFooter(Math.min(total, viewLimits.activity), total)} · </span>
      <Link to={paths.audit}>{text.all}</Link>
    </div>
  );
}

function recentTabItem({
  key,
  label,
  rows,
  all,
}: {
  key: RecentTabKey;
  label: string;
  rows: AuditRow[];
  all: AuditRow[];
}) {
  return {
    key,
    label: (
      <span>
        {label}
        <span className="wb-tab-count">{rows.length}</span>
      </span>
    ),
    children: (
      <>
        <RecentRows rows={rows} empty={recentEmptyText(all, key)} />
        <RecentFooter total={rows.length} />
      </>
    ),
  };
}

/** 最近操作整宽卡片：作业/系统双签带计数，默认作业；页脚给唯一「查看全部」。 */
export function Activity({ data }: { data: Workbench }) {
  const rows = data.recent.data ?? [];
  const groups = groupRecent(rows);
  return (
    <Section title={text.recent} block={data.recent}>
      {() => (
        <Tabs
          defaultActiveKey="operations"
          size="small"
          destroyOnHidden
          items={[
            recentTabItem({ key: 'operations', label: text.operations, rows: groups.operations, all: rows }),
            recentTabItem({ key: 'system', label: text.system, rows: groups.system, all: rows }),
          ]}
        />
      )}
    </Section>
  );
}

/** 快捷入口整宽卡片：4 个行动 tile（图标 / 名称 / 箭头），不写副说明与 tile 小字。 */
export function QuickActions({ block }: { block: Workbench['shortcuts'] }) {
  return (
    <Section title={text.shortcuts} block={block}>
      {(links) =>
        links.length ? (
          <div className="wb-quick-grid" data-testid="workbench-quick-actions">
            {links.map((link) => {
              const kind = shortcutKind(link.href);
              return (
                <Link key={link.href} to={link.href} className="wb-quick-tile" data-shortcut={kind}>
                  <span className="wb-quick-icon" aria-hidden="true">
                    {SHORTCUT_ICONS[kind]}
                  </span>
                  <span className="wb-quick-name">{link.label}</span>
                  <RightOutlined className="wb-quick-arrow" aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        ) : (
          <span className="wb-quick-empty">{text.shortcutsUnavailable}</span>
        )
      }
    </Section>
  );
}
