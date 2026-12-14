import type { CSSProperties } from 'react';
import { Link } from '@umijs/max';
import { theme } from 'antd';
import { tonnes, type StockOverviewReconciliation } from '@wms/contracts';
import { Card, SectionTitle } from '../../components/ui';
import { fontSize, lineHeight, spacing } from '../../theme/design-tokens';
import { overviewCopy } from './overview-copy';
import { reconciliationBasis, signedPackages, signedTonnes } from './overview-format';

/**
 * 上月末对账只读摘要：截至上月末的包/吨、与当前差额、服务端给的口径。
 * 差额由服务端在同一响应内算好；页面不把重算结果称为关账原件。
 */
export function OverviewReconciliation({ data }: { data: StockOverviewReconciliation }) {
  const { token } = theme.useToken();
  const link = `/stock/as-of?date=${data.date}&basis=auto`;
  return (
    <section data-testid="overview-reconciliation" style={styles.section}>
      <SectionTitle title={overviewCopy.reconciliation} />
      <Card padding="compact">
        <div style={styles.stack}>
          <span style={{ ...styles.label, color: token.colorTextSecondary }}>
            {overviewCopy.reconciliationDate(data.date)}
          </span>
          <strong data-testid="overview-reconciliation-value" style={{ ...styles.value, color: token.colorText }}>
            {overviewCopy.reconciliationDetail(data.packages, tonnes(data.weightGrams))}
          </strong>
          <span data-testid="overview-reconciliation-diff" style={{ ...styles.line, color: token.colorTextSecondary }}>
            {overviewCopy.reconciliationDiff(signedPackages(data.difference.packages), signedTonnes(data.difference.weightGrams))}
          </span>
          <span data-testid="overview-reconciliation-basis" style={{ ...styles.line, color: token.colorTextTertiary }}>
            {overviewCopy.reconciliationBasis(reconciliationBasis(data.basis, data.closeVersion))}
          </span>
          <Link to={link}>{overviewCopy.reconciliationLink} →</Link>
        </div>
      </Card>
    </section>
  );
}

const styles = {
  section: { display: 'grid', gap: spacing[8], minWidth: 0 },
  stack: { display: 'grid', gap: spacing[4], minWidth: 0 },
  label: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px` },
  value: { fontSize: fontSize.body, lineHeight: `${lineHeight.body}px`, fontVariantNumeric: 'tabular-nums' },
  line: { fontSize: fontSize.auxiliary, lineHeight: `${lineHeight.auxiliary}px`, fontVariantNumeric: 'tabular-nums' },
} satisfies Record<string, CSSProperties>;
