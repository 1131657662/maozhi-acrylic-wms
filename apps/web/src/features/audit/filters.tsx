import { useEffect, useState } from 'react';
import { Button, DatePicker, Drawer, Input, Select, Space, Tag } from 'antd';
import { ProForm, ProFormSelect, ProFormText } from '@ant-design/pro-components';
import dayjs, { type Dayjs } from 'dayjs';
import { auditActions, auditAction, auditCategoryText } from '@wms/contracts';
import type { ListState } from '../../components/BusinessList/use-list-state';
import type { ListViewModel } from '../../components/BusinessList/use-list-views';
import { ListViewToolbar } from '../../components/BusinessList/list-view-toolbar';
import { spacing } from '../../theme/design-tokens';
import { AuditCategoryBar } from './category-bar';
import { mergeAuditQuickParams } from './query-params';
import { auditCopy as t } from './text';
import { auditDateDefaults, auditDatePresets } from './dates';

const advancedKeys = ['channel', 'result', 'dangerous', 'actor'] as const;

function quickDates(params: Record<string, string>): [Dayjs, Dayjs] {
  const defaults = auditDateDefaults();
  const fallback: [Dayjs, Dayjs] = [dayjs(defaults.from.slice(0, 10)), dayjs(defaults.to.slice(0, 10))];
  const from = dayjs((params.from || defaults.from).slice(0, 10));
  const to = dayjs((params.to || defaults.to).slice(0, 10));
  return [from.isValid() ? from : fallback[0], to.isValid() ? to : fallback[1]];
}

/**
 * P22 操作记录筛选：分类条 + 紧凑筛选行（时间/类型/关键字/查询/重置/高级筛选）在结果之前；
 * 渠道、结果、危险操作与操作人保留在高级抽屉；P10 视图工具条沿用原组件。
 */
export function AuditFilters({ state, views }: { state: ListState; views?: ListViewModel }) {
  const [open, setOpen] = useState(false);
  const [dates, setDates] = useState<[Dayjs, Dayjs]>(() => quickDates(state.params));
  const [action, setAction] = useState(state.params.action ?? '');
  const [keyword, setKeyword] = useState(state.params.keyword ?? '');
  const category = state.params.category ?? '';
  const activeAdvanced = advancedKeys.filter((key) => state.params[key]);
  useEffect(() => {
    setDates(quickDates(state.params));
    setAction(state.params.action ?? '');
    setKeyword(state.params.keyword ?? '');
    // 仅当 URL 中的快速条件实际变化时回填，避免用户输入被其他状态渲染覆盖。
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 依赖限定为往返 URL 的四个快速条件
  }, [state.params.from, state.params.to, state.params.action, state.params.keyword]);
  const actions = [...new Set(Object.values(auditActions).map((item) => item.label))].map((label) => ({
    value: label,
    label,
  }));
  if (state.params.action && !actions.some((item) => item.value === state.params.action))
    actions.push({ value: state.params.action, label: auditAction(state.params.action).label });
  const advancedLabel = `${t.filters}${activeAdvanced.length ? ` · ${activeAdvanced.length}` : ''}`;
  function submitQuick() {
    const [start, end] = dates;
    state.searchFor(
      mergeAuditQuickParams(state.params, {
        from: `${start.format('YYYY-MM-DD')}T00:00:00+08:00`,
        to: `${end.format('YYYY-MM-DD')}T23:59:59.999+08:00`,
        action,
        keyword,
      }),
    );
  }
  function chipLabel(key: (typeof advancedKeys)[number]) {
    if (key === 'actor') return t.actorChip(state.params.actor ?? '');
    const options =
      key === 'channel' ? t.channels : key === 'result' ? t.results : t.dangerOptions;
    return options.find((option) => option.value === state.params[key])?.label ?? state.params[key] ?? '';
  }
  return (
    <div id="audit-filters" style={{ display: 'grid', gap: spacing[8] }}>
      <div className="audit-filter-meta">
        <AuditCategoryBar value={category} onChange={(value) => state.change({ category: value, page: '1' })} />
        {views && <ListViewToolbar model={views} state={state} />}
      </div>
      <div className="audit-filter-row">
        <DatePicker.RangePicker
          className="audit-filter-dates"
          allowClear={false}
          presets={auditDatePresets()}
          value={dates}
          placeholder={[t.dateStart, t.dateEnd]}
          onChange={(value) => {
            if (value?.[0] && value?.[1]) setDates([value[0], value[1]]);
          }}
        />
        <Select
          className="audit-filter-action"
          aria-label={t.filterAction}
          value={action || undefined}
          placeholder={t.allActions}
          allowClear
          showSearch
          optionFilterProp="label"
          options={actions}
          onChange={(value) => setAction(value ?? '')}
        />
        <Input
          className="audit-filter-keyword"
          aria-label={t.filterKeyword}
          placeholder={t.keywordPlaceholder}
          value={keyword}
          allowClear
          onChange={(event) => setKeyword(event.target.value)}
          onPressEnter={submitQuick}
        />
        <Button type="default" onClick={submitQuick}>
          {t.query}
        </Button>
        <Button onClick={() => setOpen(true)}>{advancedLabel}</Button>
        <Button onClick={state.reset}>{t.reset}</Button>
      </div>
      {(category || activeAdvanced.length > 0) && (
        <Space wrap size={4}>
          {category && (
            <Tag closeIcon onClose={() => state.change({ category: '', page: '1' })}>
              {t.categoryChip(auditCategoryText(category))}
            </Tag>
          )}
          {activeAdvanced.map((key) => (
            <Tag key={key} closeIcon onClose={() => state.change({ [key]: '', page: '1' })}>
              {chipLabel(key)}
            </Tag>
          ))}
        </Space>
      )}
      <Drawer title={t.filters} size={480} open={open} onClose={() => setOpen(false)} destroyOnHidden>
        <ProForm<Record<string, string>>
          key={JSON.stringify(state.params)}
          initialValues={state.params}
          submitter={{ searchConfig: { submitText: t.apply, resetText: t.reset } }}
          onFinish={async (values) => {
            state.change({
              channel: values.channel ?? '',
              result: values.result ?? '',
              dangerous: values.dangerous ?? '',
              actor: (values.actor ?? '').trim(),
              page: '1',
            });
            setOpen(false);
            return true;
          }}
        >
          <ProFormSelect name="channel" label={t.channel} options={t.channels} />
          <ProFormSelect name="result" label={t.result} options={t.results} />
          <ProFormSelect name="dangerous" label={t.dangerous} options={t.dangerOptions} />
          <ProFormText
            name="actor"
            label={t.filterActor}
            placeholder={t.actorPlaceholder}
            fieldProps={{ allowClear: true, maxLength: 200 }}
          />
        </ProForm>
      </Drawer>
    </div>
  );
}
