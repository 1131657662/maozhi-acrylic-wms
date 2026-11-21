import { ArrowLeftOutlined, ImportOutlined } from '@ant-design/icons';
import { Link, useParams } from '@umijs/max';
import { Button, Result, Skeleton, theme } from 'antd';
import type { CSSProperties } from 'react';
import { createDesignCssVariables } from '../../theme/design-tokens';
import { knownStatus, type InboundReceipt } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { ListBackLink } from '../../components/BusinessList/navigation';
import { RequestError } from '../../components/RequestError';
import { receiptEditorCopy } from './editor-copy';
import { templatePath } from './receipt-template';
import { useReceipt } from './use-receipt';
import { detailCopy as text } from './detail-copy';
import { ReceiptBody } from './detail-body';
import { InboundOriginalStatus, InboundPostingStatus } from './list-status';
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
      <ListBackLink fallback="/inbound">
        <span aria-label={text.back}>
          <ArrowLeftOutlined aria-hidden /> {text.list}
        </span>
      </ListBackLink>
      <div className="object-heading">
        <h1>
          <ImportOutlined aria-hidden />
          {receipt?.receiptNo ?? text.title}
        </h1>
        {receipt && (
          <>
            <InboundOriginalStatus status={receipt.status} accessible />
            <InboundPostingStatus postingState={receipt.postingState} accessible />
            <Link className="object-template" to={templatePath(receipt.id)}>
              {receiptEditorCopy.copyDetail}
            </Link>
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
        <div role="status" aria-label={text.loading}>
          <Skeleton active />
        </div>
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
