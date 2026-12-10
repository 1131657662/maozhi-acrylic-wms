import type { ProColumns } from '@ant-design/pro-components';
import { listFields, listCellText, type ReportKind } from '@wms/contracts';
import { Tooltip } from 'antd';
import { OverflowText } from '../../components/OverflowText';
import { Link } from '@umijs/max';
import type { ListParams } from '../web-lists/keys';
import { rowDrilldown } from './drilldown';
import { reportInteractionCopy as copy } from './interaction-copy';

function fixedSide(kind: ReportKind, key: string, index: number): 'left' | 'right' | undefined {
  if (index === 0) return 'left';
  // 收发存：期末/差额/完整性固定在右侧，默认可见，不依赖横向滚动（REPORTS_PAGE_SPEC §0.4）。
  if (kind === 'report-stock-summary')
    return ['closingGrams', 'differenceGrams', 'checkState'].includes(key) ? 'right' : undefined;
  const measures = kind === 'report-details' ? ['packages', 'weightGrams'] : ['inboundGrams', 'outboundGrams'];
  return key === 'checkState' || measures.includes(key) ? 'right' : undefined;
}
export function reportColumns<Row>(kind: ReportKind, params: ListParams = {}): ProColumns<Row>[] {
  return listFields[kind].map((f, i) => ({
    title: f.label,
    dataIndex: f.key,
    key: f.key,
    width:
      (
        {
          warehouseName: 92,
          productName: 124,
          postedAt: 168,
          directionLabel: 72,
          orderNo: 150,
          operationLabel: 88,
          ownerName: 84,
          id: 80,
          packages: 80,
          weightGrams: 104,
          period: 88,
          openingGrams: 92,
          inboundGrams: 92,
          outboundGrams: 92,
          adjustmentGrams: 92,
          otherMovementGrams: 108,
          closingGrams: 92,
          differenceGrams: 92,
          checkState: 92,
        } as Record<string, number>
      )[f.key] ?? Math.min(288, Math.max(112, f.width * 6)),
    fixed: fixedSide(kind, f.key, i),
    hideInSetting: i === 0,
    sorter: ['postedAt', 'period', 'productCode', 'warehouseCode'].includes(f.key),
    align: f.type === 'integer' || f.type === 'tonnes' ? 'right' : undefined,
    render: (_, row) => {
      const record = row as Record<string, unknown>,
        text = listCellText(kind, f, record);
      const drillColumn =
        kind === 'report-details'
          ? 'orderNo'
          : kind === 'report-monthly' || kind === 'report-stock-summary'
            ? 'period'
            : 'productName';
      if (f.key === drillColumn) {
        const href = rowDrilldown(kind, params, record);
        if (href) return <OverflowText text={text} link={<Link to={href} />} />;
        if (kind === 'report-details' && f.key === 'orderNo')
          return <OverflowText text={text === '-' ? copy.unlinkedOrder : text} />;
        if (kind === 'report-aging')
          return (
            <Tooltip title={copy.historicalStock} trigger={['hover', 'focus']}>
              <span aria-disabled="true" tabIndex={0}>
                {text}
              </span>
            </Tooltip>
          );
      }
      return <OverflowText text={text} />;
    },
  }));
}
