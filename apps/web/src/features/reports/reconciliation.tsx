import { businessCopy } from '../../business-copy';
import { Alert, Table, Tag, theme } from 'antd';
import { useEffect, useState } from 'react';
import { reconciliationLines, type ReportMeta, type ReportBalance } from '@wms/contracts';
import { reportPageCopy } from './report-page-copy';

function BalanceTable({ balance }: { balance: ReportBalance }) {
  const fields = reconciliationLines(balance);
  const columns = [
    { title: '对账单位', dataIndex: 'unit', width: 88 },
    ...fields.map((f, i) => ({ title: f.label, dataIndex: String(i), align: 'right' as const })),
  ];
  const rows = [
    {
      key: 'packages',
      unit: '包',
      ...Object.fromEntries(fields.map((f, i) => [i, f.packages === null ? '—' : String(f.packages)])),
    },
    {
      key: 'tonnes',
      unit: '吨',
      ...Object.fromEntries(
        fields.map((f, i) => [i, f.weightGrams === null ? '—' : (f.weightGrams / 1_000_000).toFixed(4)]),
      ),
    },
  ];
  return <Table size="small" pagination={false} columns={columns} dataSource={rows} tableLayout="fixed" />;
}
function BalanceNotice({ report }: { report: ReportMeta }) {
  const { token } = theme.useToken(),
    balance = report.reconciliation;
  return (
    <>
      <Alert
        style={{ marginTop: token.marginSM }}
        showIcon
        type={balance.checkState === '不可验证' || report.missingTime || report.unassignedRows ? 'warning' : 'success'}
        title={`${balance.checkState} · ${report.unverifiedCells} / ${report.totalCells} 个仓库商品单元不可验证`}
        description={`排除软删 ${report.excludedDeleted} 条；缺有效时间 ${report.missingTime} 条；来源未识别 ${report.unassignedRows} 条。期初/期末显示已观察边界，缺证据用“—”，不补零、不补调整。`}
      />
      {balance.reasons.length > 0 && (
        <details id="report-reconciliation-reasons" style={{ marginTop: token.marginSM }}>
          <summary>查看不可验证与差额原因（{balance.reasons.length} 项）</summary>
          <ul>
            {balance.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}

/**
 * 对账证据区：可验证且差额为 0 时默认折叠，仅保留一行摘要 +「展开对账明细」；
 * 差额≠0、不可验证、缺有效时间或来源未识别时自动展开。KPI「对账差额」的
 * `#report-reconciliation` 与表底「查看原因」的 hash 都会触发展开。
 */
export function Reconciliation({ report }: { report: ReportMeta }) {
  const { token } = theme.useToken(),
    balance = report.reconciliation,
    anomalous =
      balance.checkState !== '可验证' ||
      balance.differencePackages === null ||
      balance.differenceGrams === null ||
      balance.differencePackages !== 0 ||
      balance.differenceGrams !== 0 ||
      report.missingTime > 0 ||
      report.unassignedRows > 0,
    [open, setOpen] = useState(anomalous),
    differenceText =
      balance.differenceGrams === null
        ? '差额 —'
        : `差额 ${(balance.differenceGrams / 1_000_000).toFixed(4)} 吨`;
  useEffect(() => {
    if (anomalous) setOpen(true);
  }, [anomalous]);
  useEffect(() => {
    const expandFromHash = () => {
      if (window.location.hash.startsWith('#report-reconciliation')) setOpen(true);
    };
    expandFromHash();
    window.addEventListener('hashchange', expandFromHash);
    return () => window.removeEventListener('hashchange', expandFromHash);
  }, []);
  return (
    <section
      id="report-reconciliation"
      aria-label="收发存对账"
      data-testid="report-reconciliation"
      style={{
        marginBottom: token.margin,
        background: token.colorBgContainer,
        borderRadius: token.borderRadiusLG,
        padding: token.padding,
      }}
    >
      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} style={{ margin: 0 }}>
        <summary style={{ cursor: 'pointer' }}>
          <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: token.marginXS }}>
            <Tag>{businessCopy.reportsReconciliation1}</Tag>
            <Tag color={report.timeStatus === '时间未核实' ? 'warning' : undefined}>{report.timeStatus}</Tag>
            <strong>全部筛选区间对账</strong> · {report.fromDay} 至 {report.toDay} · {balance.checkState} ·{' '}
            {differenceText}
            <span style={{ color: token.colorLink }}>
              {open ? reportPageCopy.collapseReconciliation : reportPageCopy.expandReconciliation}
            </span>
          </span>
        </summary>
        {open && (
          <>
            <BalanceTable balance={balance} />
            <BalanceNotice report={report} />
          </>
        )}
      </details>
    </section>
  );
}
