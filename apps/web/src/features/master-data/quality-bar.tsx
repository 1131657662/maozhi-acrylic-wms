import { theme } from 'antd';
import { Link } from '@umijs/max';
import { fontWeight, fontSize, spacing } from '../../theme/design-tokens';
import type { MasterSummary } from '@wms/contracts';
import { masterCopy as t } from './copy';

interface QualityBarProps {
  summary?: MasterSummary;
  unavailable?: boolean;
}

/**
 * 列表上方的数据质量轻量条（P11）：缺分类 / 缺联系人 / 同名档案 / 外部编码重复。
 * 不可用（请求失败或未加载）时整行不渲染、不占位；重复编码正常为 0，不显示猜测值。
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
      to: '/master-data',
      params: { tab: 'products', quality: 'missing-category' },
    },
    {
      key: 'missing-contact-customer',
      count: quality.customersMissingContact,
      text: t.quality.missingContactCustomer(quality.customersMissingContact),
      to: '/master-data',
      params: { tab: 'customers', quality: 'missing-contact' },
    },
    {
      key: 'missing-contact-owner',
      count: quality.ownersMissingContact,
      text: t.quality.missingContactOwner(quality.ownersMissingContact),
      to: '/master-data',
      params: { tab: 'owners', quality: 'missing-contact' },
    },
    {
      key: 'duplicate-name',
      count: quality.duplicateNames,
      text: t.quality.duplicateName(quality.duplicateNames),
      to: '/master-data',
      params: { tab: 'customers', quality: 'duplicate-name' },
    },
    {
      key: 'duplicate-external-code',
      count: quality.duplicateExternalCodes,
      text: t.quality.duplicateExternalCode(quality.duplicateExternalCodes),
    },
  ];
  return (
    <div
      data-testid="master-quality-bar"
      style={{
        height: 32,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: spacing[4],
        paddingInline: spacing[8],
        background: token.colorFillAlter,
        borderBlockEnd: `1px solid ${token.colorBorderSecondary}`,
        fontSize: fontSize.auxiliary,
        color: token.colorTextSecondary,
      }}
    >
      {items.map((item, index) => (
        <span key={item.key} style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}>
          {index > 0 && <span aria-hidden>·</span>}
          {'to' in item && item.to ? (
            <Link
              to={`${item.to}?${new URLSearchParams(item.params!).toString()}`}
              style={{
                color: item.count === 0 ? token.colorTextSecondary : token.colorPrimary,
                fontWeight: fontWeight.regular,
              }}
            >
              {item.text}
            </Link>
          ) : (
            <span>{item.text}</span>
          )}
        </span>
      ))}
    </div>
  );
}
