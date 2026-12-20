import { ExportOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import { Tag, Tooltip } from 'antd';
import { knownStatus, statusText, type Detail, type ShipmentList } from '@wms/contracts';
import { DetailBackArrow } from '../../components/BusinessList/navigation';
import { StatusNotice } from '../../components/StatusTag';
import { outboundListCopy } from './list-copy';
import { objectCopy as t, progressLabels } from './object-copy';
import { PrintPanelTrigger } from '../print/print-panel';
import { printCopy } from '../print/copy';
import { isDocumentPrintable } from '../print/options';

export type OutboundDocument = Detail & { historyReadOnly: boolean; createdBy: string | null };
function Badge({ label, value, status }: { label: string; value: string; status: string }) {
  const meaning = label + '：' + value;
  return (
    <Tooltip title={meaning} trigger={['hover', 'focus']}>
      <Tag
        tabIndex={0}
        aria-label={meaning}
        color={knownStatus(status, 'outbound')?.color}
        data-testid={label === t.raw ? 'status-tag' : 'outbound-progress'}
      >
        {value}
      </Tag>
    </Tooltip>
  );
}
export function OrderHeader({
  order,
  data,
  readOnly,
}: {
  order: OutboundDocument;
  data?: ShipmentList;
  readOnly?: boolean;
}) {
  const status = order.status;
  const history = order.historyReadOnly;
  const raw = history ? t.history : status === 'voided' ? t.voided : statusText(status, 'outbound');
  const progress = !history && progressLabels.get(status);
  let hint = readOnly
    ? history
      ? outboundListCopy.historyReceipt
      : outboundListCopy.readOnlyReceipt
    : status === 'confirmed'
      ? t.posted
      : status === 'short_closed'
        ? t.terminal
        : t.hint;
  if (!history && status === 'partially_shipped' && data)
    hint = t.balance('待发', data.remainingPackages, data.remainingWeightGrams);
  if (!history && status === 'short_closed' && data?.shortClosure)
    hint = t.balance('短关时未发', data.shortClosure.packages, data.shortClosure.weightGrams);
  return (
    <header className="object-header">
      <div className="object-heading">
        <DetailBackArrow fallback="/outbound" label={t.back} />
        <ExportOutlined aria-hidden />
        <h1>{order.orderNo}</h1>
        {order && (
          <>
            <Badge label={t.raw} value={raw} status={history ? 'audited' : status} />
            {progress && <Badge label={t.progress} value={progress} status={status} />}
            {!readOnly && ['open', 'partially_shipped'].includes(status) && (
              <Link className="object-template" to={`/outbound/${order.id}/edit`}>
                编辑计划
              </Link>
            )}
            {!history && (
              <PrintPanelTrigger
                buttonKey="outbound.detail.print"
                label="打印"
                size="small"
                testId="outbound-detail-print"
                placement="bottomLeft"
                documents={[
                  {
                    id: order.id,
                    targetLabel: order.orderNo,
                    ownerCode: order.ownerCode ?? '',
                    ownerName: order.ownerName ?? '',
                    printable: isDocumentPrintable('outbound.detail.print', status),
                    reason: printCopy.panel.documentStatus,
                  },
                ]}
              />
            )}
          </>
        )}
      </div>
      {order &&
        (knownStatus(status, 'outbound') || history ? <p>{hint}</p> : <StatusNotice kind="outbound" status={status} />)}
    </header>
  );
}
