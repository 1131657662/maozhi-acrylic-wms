import { useId, useRef, useState, type ReactNode } from 'react';
import { Button, DatePicker, Form } from 'antd';
import { FilterOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { shanghaiToday } from '@wms/contracts';
import { AdvancedFilters } from './advanced-filters';
import { conditions, type DocumentKind } from './document-conditions';
import { filterText } from './filter-text';
import { filterValues, toParams } from './filters';
import { preservedSourceParams } from './list-params';
import type { ListState } from './use-list-state';
import { useCustomFieldIndexStatus } from '../../features/custom-fields/queries';

interface Props {
  state: ListState;
  kind: DocumentKind;
  viewMenu: ReactNode;
  advanced: ReactNode;
  children: ReactNode;
}

interface FormProps extends Omit<Props, 'viewMenu'> {
  id: string;
  open: boolean;
  close: () => void;
  reset: () => void;
  initial: Record<string, unknown>;
}

type DateRange = [Dayjs | null, Dayjs | null] | null;
const dateText = { today: '今天', yesterday: '昨天', week: '本周', month: '本月' };

function offsetDay(date: string, days: number): string {
  return dayjs(date).add(days, 'day').format('YYYY-MM-DD');
}
/** P8-L：今天/昨天/本周/本月；日期一律完整年份，跨年查询可直接区分。 */
function datePresets() {
  const today = shanghaiToday();
  const weekday = (dayjs(today).day() + 6) % 7;
  const day = (value: string) => dayjs(value);
  return [
    { label: dateText.today, value: [day(today), day(today)] as [Dayjs, Dayjs] },
    {
      label: dateText.yesterday,
      value: [day(offsetDay(today, -1)), day(offsetDay(today, -1))] as [Dayjs, Dayjs],
    },
    {
      label: dateText.week,
      value: [day(offsetDay(today, -weekday)), day(today)] as [Dayjs, Dayjs],
    },
    {
      label: dateText.month,
      value: [day(today).startOf('month'), day(today)] as [Dayjs, Dayjs],
    },
  ];
}
function isPreset(range: DateRange): boolean {
  if (!range?.[0] || !range?.[1]) return false;
  const key = (value: Dayjs) => value.format('YYYY-MM-DD');
  return datePresets().some(
    (preset) => key(preset.value[0]) === key(range[0]!) && key(preset.value[1]) === key(range[1]!),
  );
}

const rangeKey = (range: DateRange): string =>
  `${range?.[0]?.format('YYYY-MM-DD') ?? ''}~${range?.[1]?.format('YYYY-MM-DD') ?? ''}`;
const hasDate = (range: DateRange): boolean => Boolean(range?.[0] || range?.[1]);

function FilterForm({ id, state, kind, children, advanced, initial, open, close, reset }: FormProps) {
  const [form] = Form.useForm();
  const rangeRef = useRef<HTMLDivElement>(null);
  const dates = initial.dateRange;
  const [range, setRange] = useState<DateRange>(() =>
    Array.isArray(dates) && (dates[0] || dates[1])
      ? [dates[0] ? dayjs(dates[0] as string) : null, dates[1] ? dayjs(dates[1] as string) : null]
      : null,
  );
  const submitted = useRef<string>(rangeKey(range));
  const typedValues = (root: HTMLElement | null): [string, string] => {
    const inputs = Array.from(root?.querySelectorAll<HTMLInputElement>('input') ?? []).filter(
      (input) => input.offsetParent !== null,
    );
    return [inputs[0]?.value.trim() ?? '', inputs[1]?.value.trim() ?? ''];
  };
  const parsedRange = (values: [string, string]): DateRange => {
    const parse = (value: string) => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? dayjs(value) : null);
    return [parse(values[0]), parse(values[1])];
  };
  function submit(nextRange?: DateRange) {
    const values: Record<string, unknown> = form.getFieldsValue(true);
    const chosen = nextRange === undefined ? range : nextRange;
    submitted.current = rangeKey(chosen);
    // R2 F13：来源条件（快捷状态 / 已扫码超时 / 不含历史来源）不在表单里，重建查询时必须保留；
    // 移除来源标签、切换来源范围或重置仍通过 state.searchFor/state.reset 去掉它们。
    const filters = {
      ...preservedSourceParams(state.params),
      ...toParams({ ...values, dateRange: chosen?.map((date) => date?.format('YYYY-MM-DD')) }),
    };
    delete filters.keyword;
    if (open) close();
    state.searchFor(filters);
  }
  return (
    <Form
      id={id}
      form={form}
      layout="vertical"
      initialValues={initial}
      className="document-toolbar-conditions"
      onFinish={() => submit()}
    >
      <Form.Item label={kind === 'inbound' ? filterText.inboundDate : filterText.outboundDate} htmlFor={id + '-range'}>
        <div
          ref={rangeRef}
          onBlur={(event) => {
            const next = parsedRange(typedValues(rangeRef.current));
            setRange(next);
            const target = (event.relatedTarget as Element | null) ?? null;
            const leavingPicker = !rangeRef.current?.contains(target);
            const toPanelOrActions =
              Boolean(target?.closest('.ant-picker-dropdown')) || Boolean(target?.closest('.document-toolbar-actions'));
            // P8W-3：值合法且离开日期控件（非进入日历面板/查询按钮）时提交；点击“查询”仍走按钮提交。
            if (leavingPicker && !toPanelOrActions && hasDate(next) && rangeKey(next) !== submitted.current)
              submit(next);
          }}
        >
        <DatePicker.RangePicker
          id={id + '-range'}
          className="document-toolbar-range"
          aria-label={kind === 'inbound' ? filterText.inboundDate : filterText.outboundDate}
          allowEmpty={[true, true]}
          value={range}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            const next = parsedRange(typedValues(event.currentTarget as HTMLElement));
            if (!hasDate(next)) return;
            setRange(next);
            event.preventDefault();
            event.stopPropagation();
            if (hasDate(next)) submit(next);
          }}
          presets={datePresets().map((preset) => ({ label: preset.label, value: preset.value }))}
          onChange={(next) => {
            setRange(next);
            // 快捷日期点击即应用并查询；自定义范围仍由“查询”/Enter 提交。
            if (isPreset(next)) setTimeout(() => submit(next), 0);
          }}
        />
        </div>
      </Form.Item>
      {children}
      <AdvancedFilters open={open} close={close} reset={reset} submit={() => submit()}>
        {advanced}
      </AdvancedFilters>
    </Form>
  );
}

export function DocumentToolbar(props: Props) {
  const [revision, setRevision] = useState(0);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const initial = filterValues(props.state.params);
  // UIC-3：入/出库顶部已无合并关键字输入；旧 keyword 仅保留旧 URL/旧视图的查询兼容，不回填输入框，
  // 新提交也不携带（旧 keyword 条件由 chips 展示，提交新条件/重置时自然清除）。
  delete initial.keyword;
  const customFields = useCustomFieldIndexStatus(props.kind === 'inbound' ? 'inbound_header' : 'outbound_header').data;
  const count = conditions(props.state.params, props.kind, customFields).length;
  function close() {
    setOpen(false);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  function reset() {
    if (open) close();
    props.state.reset();
    setRevision((value) => value + 1);
  }
  return (
    <div className="document-query-toolbar" data-testid="list-filters">
      <FilterForm
        key={JSON.stringify([initial, revision])}
        {...props}
        id={id}
        initial={initial}
        open={open}
        close={close}
        reset={reset}
      />
      <div className="document-toolbar-actions">
        <Button
          ref={trigger}
          icon={<FilterOutlined aria-hidden />}
          className="document-filter-trigger"
          onClick={() => setOpen(true)}
        >
          {filterText.trigger} {count}
        </Button>
        {props.viewMenu}
        <Button onClick={reset}>{filterText.reset}</Button>
        <Button form={id} htmlType="submit">
          {filterText.query}
        </Button>
      </div>
    </div>
  );
}
