import { PageContainer } from '@ant-design/pro-components';
import { Link, useParams } from '@umijs/max';
import { Button, Result, Skeleton, Space, Tag, theme } from 'antd';
import { postingText, type InboundReceipt } from '@wms/contracts';
import { ApiError } from '../../api/client';
import { ListBackLink } from '../../components/BusinessList/navigation';
import { RequestError } from '../../components/RequestError';
import { StatusTag } from '../../components/StatusTag';
import { receiptEditorCopy } from './editor-copy';
import { templatePath } from './receipt-template';
import { useReceipt } from './use-receipt';
import { detailCopy as text } from './detail-copy';
import { ReceiptBody } from './detail-body';

function DetailLinks({ receipt }: { receipt?: InboundReceipt }) {
  return (
    <Space wrap>
      <ListBackLink fallback="/inbound">{text.back}</ListBackLink>
      {receipt && (
        <>
          <span aria-label={text.rawStatus}>
            {text.rawStatus}：
            <StatusTag status={receipt.status} kind="inbound" showIcon />
          </span>
          <span>
            {text.posting}：<Tag aria-label={text.posting}>{postingText[receipt.postingState]}</Tag>
          </span>
          <Link to={templatePath(receipt.id)}>{receiptEditorCopy.copyDetail}</Link>
        </>
      )}
    </Space>
  );
}

export function InboundDetail() {
  const { id = '' } = useParams();
  const { data, isLoading, error, refetch } = useReceipt(id);
  const { token } = theme.useToken();
  return (
    <PageContainer
      title={<h1 style={{ fontSize: token.fontSizeHeading4, margin: 0 }}>{data?.receiptNo ?? text.title}</h1>}
      token={{ paddingInlinePageContainerContent: token.paddingLG }}
      extra={<DetailLinks receipt={error ? undefined : data} />}
    >
      {isLoading ? (
        <div role="status" aria-label={text.loading}>
          <Skeleton active />
        </div>
      ) : error instanceof ApiError && error.status === 403 ? (
        <Result status="403" title={text.forbidden} />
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
    </PageContainer>
  );
}
