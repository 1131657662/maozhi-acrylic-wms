import { Tooltip, Typography } from 'antd';
import { objectCopy as t } from './object-copy';

/**
 * R1/F10：业务日期统一展示有效值；存在日期更正（有效值 ≠ 原值）时标注原业务日期。
 * 表格单元格沿用既有“有效值 + 悬停/聚焦提示原业务日期”的模式，避免行高变化；
 * 发货记录展开信息等详情使用可见的次行说明；紧凑摘要单元格同样用悬停/聚焦提示（附 data-original-date），
 * 不撑高摘要且原值仍可访问、可读。摘要空间不足时，额外日期说明（如多趟单业务日期说明）合并进同一提示，
 * 不额外占一行、不隐藏其它字段。
 */
export function BusinessDateValue({
  effective,
  original,
  testId,
  hint,
}: {
  effective?: string | null;
  original?: string | null;
  testId?: string;
  hint?: string;
}) {
  const value = effective ?? original ?? null;
  if (!value) return <Typography.Text type="secondary">{t.noDate}</Typography.Text>;
  const changed = Boolean(original && original !== value);
  const title = [changed ? t.originalDateValue(original!) : '', hint].filter(Boolean).join(' ');
  if (!title) return <span data-testid={testId}>{value}</span>;
  return (
    <Tooltip title={title} trigger={['hover', 'focus']}>
      <span
        data-testid={testId}
        data-original-date={changed ? original! : undefined}
        data-date-hint={hint}
        tabIndex={0}
      >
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
