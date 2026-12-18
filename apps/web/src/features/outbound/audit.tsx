import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Segmented } from 'antd';
import { AuditOutlined } from '@ant-design/icons';
import { BusinessList } from '../../components/BusinessList';
import { useListState } from '../../components/BusinessList/use-list-state';
import { webListKeys } from '../web-lists/keys';
import { auditColumns } from '../web-lists/audit-columns';
import { AuditDetail } from '../web-lists/audit-detail';
import { AuditTimelineView } from '../audit/timeline-view';
import { AuditStatistics } from '../audit/statistics';
import { AuditFilters } from '../audit/filters';
import { AuditLayout } from '../audit/audit-layout';
import { AuditEmpty } from '../audit/empty';
import { auditDateDefaults } from '../audit/dates';
import { isAuditCategory, sanitizeAuditActor, sanitizeAuditParams } from '../audit/query-params';
import { auditCopy as t } from '../audit/text';

function filterScope(params: Record<string, string>) {
  return JSON.stringify(
    Object.entries(params)
      .filter(([key]) => !['page', 'pageSize', 'sortBy', 'direction'].includes(key))
      .sort(),
  );
}

export function Audit() {
  const state = useListState('createdAt', {}, auditDateDefaults(), [], { kind: 'audit' });
  // P22：URL/旧视图回填时先按契约校验，非法 category、空或超限 actor 丢弃且不发送。
  useEffect(() => {
    const patch: Record<string, string> = {};
    if (state.params.category !== undefined && !isAuditCategory(state.params.category)) patch.category = '';
    if (state.params.actor !== undefined && state.params.actor !== sanitizeAuditActor(state.params.actor))
      patch.actor = sanitizeAuditActor(state.params.actor);
    if (Object.keys(patch).length) state.change({ ...patch, page: '1' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在回填的 category/actor 非法时清理 URL
  }, [state.params.category, state.params.actor]);
  const auditParams = sanitizeAuditParams(state.params);
  const listState = { ...state, params: auditParams };
  const query = useQuery({
    ...webListKeys.audit(auditParams),
    placeholderData: (previous, previousQuery) => {
      const params = previousQuery?.queryKey.at(-1);
      return params &&
        typeof params === 'object' &&
        filterScope(params as Record<string, string>) === filterScope(auditParams)
        ? previous
        : undefined;
    },
  });
  const [selected, setSelected] = useState<string | null>(null),
    [view, setView] = useState('list');
  const viewToggle = (
    <Segmented
      aria-label={t.viewSwitchLabel}
      value={view}
      onChange={(value) => {
        setView(value);
        state.change({ page: '1' });
      }}
      options={[
        { label: t.list, value: 'list' },
        { label: t.timeline, value: 'timeline' },
      ]}
    />
  );
  return (
    <>
      <BusinessList
        state={listState}
        query={query}
        config={{
          name: 'audit',
          layout: AuditLayout,
          title: t.title,
          icon: <AuditOutlined />,
          description: t.description,
          columns: auditColumns(setSelected),
          emptyText: <AuditEmpty />,
          exportInHeader: true,
          onExportOpen: () => setView('list'),
          // 列表/时间线切换不使用 tableLabels（避免触发 ListTable resultBar 关闭 ProTable 选择告警与「清空选择」）；
          // 列表视图经 AuditLayout 的 chart 槽位放在结果区上方，时间线视图由 AuditTimelineView 结果栏承载。
          chart: view === 'list' ? viewToggle : undefined,
        }}
        filters={(views) => <AuditFilters state={listState} views={views} />}
        beforeResults={
          <AuditStatistics
            data={query.error ? undefined : query.data?.statistics}
            filter={(patch) => state.change({ ...patch, page: '1' })}
          />
        }
        resultView={
          view === 'timeline' ? (
            <AuditTimelineView
              params={auditParams}
              onPage={(page) => state.change({ page: String(page) })}
              actions={viewToggle}
            />
          ) : undefined
        }
      />
      {selected !== null && <AuditDetail id={selected} onClose={() => setSelected(null)} />}
    </>
  );
}
