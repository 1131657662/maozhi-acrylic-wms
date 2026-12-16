import { Link } from '@umijs/max';
import type { ReportRelated } from '@wms/contracts';
import { theme } from 'antd';
import { spacing } from '../../theme/design-tokens';
import { reportRelatedCopy as copy } from './report-related-copy';
import { relatedNotices, type RelatedSourceKind } from './related-rules';
import type { ListParams } from '../web-lists/keys';

const paths: Record<ReportRelated[number]['kind'], string> = {
  'report-details': '/reports/details',
  'report-stock-summary': '/reports/stock-summary',
  'report-aging': '/reports/aging',
  'report-turnover': '/reports/turnover',
  'report-count-variance': '/reports/count-variance',
  'stock-journal': '/reports/stock-ledger',
};

/**
 * 相关分析：只使用服务端给出的目标页与已支持条件（path+query），
 * 不在前端补 viewToken、行 token、UUID 或内部 ID；目标页不支持的条件由服务端已丢弃。
 * 目标链接被抑制时隐藏该入口，并按 R05/range-exact 规则显示范围原因。
 */
export function ReportRelatedLinks({
  related,
  sourceKind,
  sourceParams,
}: {
  related: ReportRelated | undefined;
  sourceKind?: RelatedSourceKind;
  sourceParams?: ListParams;
}) {
  const { token } = theme.useToken();
  if (!related) return null;
  const notices = relatedNotices(sourceKind, sourceParams ?? {}, related);
  if (!related.length && !notices.length) return null;
  return (
    <section
      aria-label={copy.label}
      data-testid="report-related"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: spacing[8],
        padding: spacing[16],
        border: `1px solid ${token.colorBorderSecondary}`,
        borderRadius: token.borderRadiusLG,
        background: token.colorBgContainer,
      }}
    >
      <strong>{copy.label}</strong>
      {related.map((item) => (
        <Link
          key={item.kind + item.label}
          to={paths[item.kind] + '?' + new URLSearchParams(item.params)}
          data-related-kind={item.kind}
        >
          {item.label}
        </Link>
      ))}
      {notices.map((notice) => (
        <span
          key={notice.code}
          role="status"
          data-testid={`report-related-notice-${notice.code}`}
          style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}
        >
          {notice.message}
        </span>
      ))}
      {related.length > 0 && (
        <span style={{ color: token.colorTextTertiary, fontSize: token.fontSizeSM }}>{copy.hint}</span>
      )}
    </section>
  );
}
