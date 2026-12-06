import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@umijs/max';
import { Button } from 'antd';
import { DraftBadge } from '../../components/form-protection/DraftBadge';
import { BusinessList } from '../../components/BusinessList';
import { OwnerEmpty } from '../../components/owner-filter/owner-state';
import { DocumentConditions } from '../../components/BusinessList/document-conditions';
import { DocumentListLayout } from '../../components/BusinessList/document-layout';
import { DocumentViewMenu } from '../../components/BusinessList/document-view-menu';
import { OutboundFilters } from './list-filters';
import { OutboundStatusChips } from './status-chips';
import { outboundListCopy as text } from './list-copy';
import './list.css';
import { ExportOutlined } from '@ant-design/icons';
import { useListState } from '../../components/BusinessList/use-list-state';
import { webListKeys } from '../web-lists/keys';
import { outboundColumns } from './list-columns';
import { useTripHints } from './p5-1/list-hints';
import type { WebOutboundRow } from '@wms/contracts';

const NO_ROWS: WebOutboundRow[] = [];

export function OrderList() {
  const state = useListState();
  const query = useQuery({ ...webListKeys.outbound(state.params), placeholderData: keepPreviousData });
  const offset = query.data ? (query.data.page - 1) * query.data.pageSize : 0;
  const hints = useTripHints(query.data?.items ?? NO_ROWS);
  const columns = useMemo(() => outboundColumns(offset, hints), [offset, hints]);
  return (
    <BusinessList
      state={state}
      query={query}
      config={{
        name: 'outbound',
        layout: DocumentListLayout,
        icon: <ExportOutlined />,
        title: text.title,
        columns,
        description: text.guidance,
        emptyText: <OwnerEmpty state={state} description="该货主暂无出库单" />,
        extra: (
          <Link to="/outbound/new">
            <DraftBadge kind="outbound">
              <Button type="primary">{text.newPlan}</Button>
            </DraftBadge>
          </Link>
        ),
      }}
      beforeResults={
        <>
          <OutboundStatusChips state={state} />
          <DocumentConditions state={state} kind="outbound" />
        </>
      }
      filters={(views) => (
        <OutboundFilters
          state={state}
          viewMenu={<DocumentViewMenu model={views} state={state} scope={text.viewScope} />}
        />
      )}
    />
  );
}
