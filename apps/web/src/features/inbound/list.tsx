import { InboundListFilters } from './list-filters';
import { DocumentConditions } from '../../components/BusinessList/document-conditions';
import { DocumentListLayout } from '../../components/BusinessList/document-layout';
import { InboundStatusChips } from './status-chips';
import { DocumentViewMenu } from '../../components/BusinessList/document-view-menu';
import './list.css';
import { useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@umijs/max';
import { Button, Empty } from 'antd';
import { DraftBadge } from '../../components/form-protection/DraftBadge';
import { BusinessList } from '../../components/BusinessList';
import { ImportOutlined } from '@ant-design/icons';
import { useListState } from '../../components/BusinessList/use-list-state';
import { OwnerEmpty } from '../../components/owner-filter/owner-state';
import { webListKeys } from '../web-lists/keys';
import { inboundColumns } from './list-columns';
import { inboundListCopy as text } from './list-copy';
import { InboundPageTotals, useInboundGuidance } from './list-header';

export function InboundList() {
  const state = useListState();
  const guidance = useInboundGuidance();
  const query = useQuery({ ...webListKeys.inbound(state.params), placeholderData: keepPreviousData });
  const offset = query.data ? (query.data.page - 1) * query.data.pageSize : 0;
  const columns = useMemo(() => inboundColumns(offset), [offset]);
  return (
    <BusinessList
      state={state}
      query={query}
      config={{
        name: 'inbound',
        layout: DocumentListLayout,
        icon: <ImportOutlined />,
        title: '入库记录',
        columns,
        description: guidance,
        tableLabels: {
          titleSuffix: (
            <InboundPageTotals rows={query.isFetching || query.isPlaceholderData ? undefined : query.data?.items} />
          ),
          selection: text.selection,
        },
        emptyText: (
          <OwnerEmpty
            state={state}
            fallback={
              <Empty description={text.empty}>
                <Button onClick={state.reset}>{text.resetFilters}</Button>
              </Empty>
            }
            description="该货主暂无入库单"
          />
        ),
        extra: (
          <Link to="/inbound/new">
            <DraftBadge kind="inbound">
              <Button type="primary">登记入库</Button>
            </DraftBadge>
          </Link>
        ),
      }}
      filters={(views) => (
        <InboundListFilters state={state} viewMenu={<DocumentViewMenu model={views} state={state} />} />
      )}
      beforeResults={
        <>
          <InboundStatusChips state={state} />
          <DocumentConditions state={state} kind="inbound" />
        </>
      }
    />
  );
}
