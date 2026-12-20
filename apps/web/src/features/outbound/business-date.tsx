import { Tooltip, Typography } from 'antd';
import { objectCopy as t } from './object-copy';

/**
 * R1/F10：业务日期统一展示有效值；存在日期更正（有效值 ≠ 原值）时标注原业务日期。
 * 表格单元格沿用既有“有效值 + 悬停/聚焦提示原业务日期”的模式，避免行高变化；
 * 详情/摘要使用可见的次行说明，保证原值明示。
 */
export function BusinessDateValue({
  effective,
  original,
  testId,
}: {
  effective?: string | null;
  original?: string | null;
  testId?: string;
}) {
  const value = effective ?? original ?? null;
  if (!value) return <Typography.Text type="secondary">{t.noDate}</Typography.Text>;
  if (!original || original === value) return <span data-testid={testId}>{value}</span>;
  return (
    <Tooltip title={t.originalDateValue(original)} trigger={['hover', 'focus']}>
      <span data-testid={testId} data-original-date={original} tabIndex={0}>
        {value}
      </span>
    </Tooltip>
  );
}

/** 详情/摘要中可见标注“原业务日期 …”；无更正时不渲染。 */
export function OriginalBusinessDateNote({
  effective,
  original,
  testId,
}: {
  effective?: string | null;
  original?: string | null;
  testId?: string;
}) {
  if (!effective || !original || effective === original) return null;
  return (
    <Typography.Text type="secondary" data-testid={testId}>
      {t.originalDateValue(original)}
    </Typography.Text>
  );
}
