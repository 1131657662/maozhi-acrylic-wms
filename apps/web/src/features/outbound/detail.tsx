import { useQueryClient } from '@tanstack/react-query';
import { ExportOutlined } from '@ant-design/icons';
import type { WebOutboundRow } from '@wms/contracts';
import { webListKeys } from '../web-lists/keys';
import { shipmentCopy as text } from './shipment-copy';
import type { CSSProperties } from 'react';
import { createDesignCssVariables } from '../../theme/design-tokens';
import '../inbound/object-page.css';
import './object-page.css';
import { useLocation, useParams } from '@umijs/max';
import { Alert, Button, theme } from 'antd';
import { useOrder } from './use-order';
import { Confirm } from './confirm';
import { DetailBackArrow } from '../../components/BusinessList/navigation';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import { objectCopy } from './object-copy';
import { receiptAnchor } from './list-copy';

export function OrderDetail() {
  const client = useQueryClient();
  const { hash } = useLocation();
  const { token } = theme.useToken();
  const { id = '' } = useParams();
  const { data: order, isLoading: isLoadingOrder, error: orderError, refetch: reloadOrder } = useOrder(id);
  if (orderError || !order) {
    const cachedNo = client
      .getQueriesData<{ items: WebOutboundRow[] }>({ queryKey: webListKeys.outbound._def })
      .flatMap(([, page]) => page?.items ?? [])
      .find((row) => row.id === id)?.orderNo;
    return (
      <section>
        <header className="object-header">
          <div className="object-heading">
            <DetailBackArrow fallback="/outbound" label={objectCopy.back} />
            <ExportOutlined aria-hidden />
            <h1>{order?.orderNo ?? cachedNo ?? '出库详情'}</h1>
          </div>
        </header>
        {isLoadingOrder ? (
          <PageDataSkeleton kind="detail" />
        ) : (
          <Alert
            type="error"
            title={text.unavailable}
            action={<Button onClick={() => void reloadOrder()}>重试</Button>}
          />
        )}
      </section>
    );
  }
  const readOnly =
    order.historyReadOnly || ['cancelled', 'voided'].includes(order.status) || hash === `#${receiptAnchor}`;
  return (
    <div
      id={receiptAnchor}
      className="receipt-object outbound-object"
      style={createDesignCssVariables(token) as CSSProperties}
    >
      <Confirm key={order.id} order={order} readOnly={readOnly} />
    </div>
  );
}
