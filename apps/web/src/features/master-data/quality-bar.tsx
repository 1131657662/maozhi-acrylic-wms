import { Button, Dropdown, Tag, theme, type MenuProps } from 'antd';
import { Link } from '@umijs/max';
import { fontWeight, fontSize, spacing } from '../../theme/design-tokens';
import type { MasterSummary } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { masterCopy as t } from './copy';
import { duplicateNameTargets } from './list-state';

interface QualityBarProps {
  summary?: MasterSummary;
  unavailable?: boolean;
}

/**
 * 列表上方的数据质量条（P23 A 方案）：缺分类 / 缺联系人（左侧链接）+ 同名档案（三类可选）/ 重复外部编码 + 全档案/生成时间。
 * 不可用（请求失败或未加载）时整行不渲染、不占位；重复编码正常为 0，不显示猜测值。
 * 固定高度改为 min-height，允许换行（200% 文本缩放下不重叠）。
 */
export function QualityBar({ summary, unavailable }: QualityBarProps) {
  const { token } = theme.useToken();
  if (!summary || unavailable) return null;
  const { quality } = summary;
  const items = [
    {
      key: 'missing-category',
      count: quality.productsMissingCategory,
      text: t.quality.missingCategory(quality.productsMissingCategory),
      params: { tab: 'products', quality: 'missing-category' },
    },
    {
      key: 'missing-contact-customer',
      count: quality.customersMissingContact,
      text: t.quality.missingContactCustomer(quality.customersMissingContact),
      params: { tab: 'customers', quality: 'missing-contact' },
    },
    {
      key: 'missing-contact-owner',
      count: quality.ownersMissingContact,
      text: t.quality.missingContactOwner(quality.ownersMissingContact),
      params: { tab: 'owners', quality: 'missing-contact' },
    },
  ];
  const duplicates = duplicateNameTargets(quality.duplicateNamesBy, quality.duplicateNames);
  const duplicateMenu: MenuProps = {
    items: duplicates.targets.map((target) => ({
      key: target.key,
      label: (
        <Link to={`/master-data?tab=${target.tab}&quality=duplicate-name`}>
          {t.quality.duplicateTarget(target.label, target.count)}
        </Link>
      ),
    })),
  };
  const generated = summary.generatedAt ? formatTime(summary.generatedAt) : null;
  return (
    <div
      data-testid="master-quality-bar"
      style={{
        minHeight: 32,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        columnGap: spacing[8],
        rowGap: spacing[4],
        paddingBlock: spacing[4],
        paddingInline: spacing[8],
        background: token.colorFillAlter,
        borderBlockEnd: `1px solid ${token.colorBorderSecondary}`,
        fontSize: fontSize.auxiliary,
        color: token.colorTextSecondary,
      }}
    >
      <Tag color="warning" style={{ marginInlineEnd: 0 }}>
        {t.quality.pending}
      </Tag>
      {items.map((item) => (
        <span key={item.key} style={{ display: 'inline-flex', alignItems: 'center' }}>
          <Link
            to={`/master-data?${new URLSearchParams(item.params).toString()}`}
            style={{
              color: item.count === 0 ? token.colorTextSecondary : token.colorPrimary,
              fontWeight: fontWeight.regular,
            }}
          >
            {item.text}
          </Link>
        </span>
      ))}
      <span
        style={{
          marginInlineStart: 'auto',
          display: 'inline-flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          columnGap: spacing[8],
          rowGap: spacing[4],
        }}
      >
        <Dropdown menu={duplicateMenu} trigger={['click']}>
          <Button
            type="link"
            size="small"
            style={{ paddingInline: 0, height: 'auto', fontSize: fontSize.auxiliary }}
            aria-label={`${t.quality.duplicateName(duplicates.total)}，${t.quality.duplicateMenuLabel}`}
            data-testid="master-quality-duplicate"
          >
            {t.quality.duplicateName(duplicates.total)}
          </Button>
        </Dropdown>
        <span>
          {t.quality.duplicateExternalCode(quality.duplicateExternalCodes)}
        </span>
        <span data-testid="master-quality-scope">
          {t.quality.scopeLabel}
          {generated ? ` · ${t.quality.generatedAt(generated)}` : ''}
        </span>
      </span>
    </div>
  );
}
