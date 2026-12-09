import type { ReactNode } from 'react';
import { Tabs } from 'antd';

export interface StatusChoice {
  value: string;
  label: string;
}

interface Props {
  ariaLabel: string;
  choices: readonly StatusChoice[];
  active: string;
  counts: Record<string, number> | null | undefined;
  total: number | null | undefined;
  /** 明确的全量单数（如出库 summary 维度）；缺省时用 statusCounts 求和。 */
  allCount?: number | null;
  /** 工作台深链等不在固定 tab 里的快捷条件（如出库 quickStatus=pending）用实时单数显示。 */
  activeCount?: number;
  extra?: ReactNode;
  onChange: (value: string) => void;
}

function countText(counts: Record<string, number> | null | undefined, total: number | null | undefined) {
  if (counts == null) return '—';
  return total == null ? '—' : String(total);
}

/**
 * P8-L：状态 tabs + 计数。计数来自服务端 statusCounts（当前其他条件不变、排除状态 facet），
 * 不是当前页行数；缺少/失败显示 `—`，不显示 0 冒充成功。
 */
export function StatusTabs({
  ariaLabel,
  choices,
  active,
  counts,
  total,
  allCount,
  activeCount,
  extra,
  onChange,
}: Props) {
  const items = choices.map((choice) => {
    const count =
      choice.value === ''
        ? (allCount == null ? countText(counts, total) : String(allCount))
        : choice.value === active && activeCount != null
          ? String(activeCount)
        : counts == null
          ? '—'
          : String(counts[choice.value] ?? 0);
    return {
      key: choice.value || 'all',
      label: (
        <span className="business-status-tab">
          <span>{choice.label}</span>
          <span className="business-status-count" data-testid={`status-count-${choice.value || 'all'}`}>
            {count}
          </span>
        </span>
      ),
    };
  });
  return (
    <Tabs
      className="business-status-tabs"
      activeKey={active || 'all'}
      items={items}
      onChange={(key) => onChange(key === 'all' ? '' : key)}
      tabBarExtraContent={extra}
      aria-label={ariaLabel}
      more={{ icon: null }}
    />
  );
}
