import { ImportOutlined } from '@ant-design/icons';
import { Link, useParams } from '@umijs/max';
import { Button, Result, theme } from 'antd';
import type { CSSProperties } from 'react';
import { createDesignCssVariables } from '../../theme/design-tokens';
import { knownStatus, type InboundReceipt } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { DetailBackArrow } from '../../components/BusinessList/navigation';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import { RequestError } from '../../components/RequestError';
import { receiptEditorCopy } from './editor-copy';
import { templatePath } from './receipt-template';
import { useReceipt } from './use-receipt';
import { detailCopy as text } from './detail-copy';
import { ReceiptBody } from './detail-body';
import { InboundOriginalStatus, InboundPostingStatus } from './list-status';
import { PrintPanelTrigger } from '../print/print-panel';
import { printCopy } from '../print/copy';
import { BillingFeeEntry } from '../billing/fee-entry';
import './object-page.css';

function DetailHeader({ receipt }: { receipt?: InboundReceipt }) {
  const hints = {
    confirmed: text.postedTitle,
    pending: text.pendingTitle,
    voided: text.voided,
    reversed: text.reversed,
    legacy: text.historyTitle,
  };
  return (
    <header className="object-header">
      <div className="object-heading">
        <DetailBackArrow fallback="/inbound" label={text.back} />
        <ImportOutlined aria-hidden />
        <h1>{receipt?.receiptNo ?? text.title}</h1>
        {receipt && (
          <>
            <InboundOriginalStatus status={receipt.status} accessible />
            <InboundPostingStatus postingState={receipt.postingState} accessible />
            <Link className="object-template" to={templatePath(receipt.id)}>
              {receiptEditorCopy.copyDetail}
            </Link>
            <PrintPanelTrigger
              buttonKey="inbound.detail.print"
              label="打印"
              size="small"
              testId="inbound-detail-print"
              placement="bottomLeft"
              documents={[
                {
                  id: receipt.id,
                  targetLabel: receipt.receiptNo,
                  ownerCode: receipt.ownerCode,
                  ownerName: receipt.ownerName,
                  printable: receipt.postingState === 'confirmed',
                  reason: printCopy.panel.documentStatus,
                },
              ]}
            />
            {receipt.postingState === 'confirmed' && receipt.status === 'confirmed' && (
              <BillingFeeEntry
                testId="inbound-fee-entry"
                seed={{
                  ownerCode: receipt.ownerCode,
                  warehouseCode: receipt.warehouseCode,
                  occurredOn: receipt.effectiveBusinessDate ?? receipt.businessDate ?? undefined,
                  sourceType: 'inbound',
                  sourceDocumentId: receipt.id,
                  name: '入库附加费',
                  reason: `来源入库单 ${receipt.receiptNo}`,
                }}
              />
            )}
          </>
        )}
      </div>
      {receipt && <p>{knownStatus(receipt.status, 'inbound') ? hints[receipt.postingState] : text.unknown}</p>}
    </header>
  );
}
export function InboundDetail() {
  const { token } = theme.useToken();
  const { id = '' } = useParams();
  const { data, isLoading, error, refetch } = useReceipt(id);
  return (
    <div className="receipt-object" style={createDesignCssVariables(token) as CSSProperties}>
      <DetailHeader receipt={error ? undefined : data} />
      {isLoading ? (
        <PageDataSkeleton label={text.loading} kind="detail" />
      ) : error instanceof ApiError && error.status === 403 ? (
        <Result
          status="403"
          title={text.forbidden}
          extra={<Button onClick={() => void refetch()}>{text.retry}</Button>}
        />
      ) : error || !data ? (
        <RequestError
          type="error"
          showIcon
          error={error}
          action={<Button onClick={() => void refetch()}>{text.retry}</Button>}
        />
      ) : (
        <ReceiptBody key={data.id} receipt={data} />
      )}
    </div>
  );
}
