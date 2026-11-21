import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@umijs/max';
import { Button } from 'antd';
import { BusinessList } from '../../components/BusinessList';
import { DocumentListLayout } from '../../components/BusinessList/document-layout';
import { DocumentViewMenu } from '../../components/BusinessList/document-view-menu';
import { OutboundFilters } from './list-filters';
import { outboundListCopy as text } from './list-copy';
import './list.css';
import { ExportOutlined } from '@ant-design/icons';
import { useListState } from '../../components/BusinessList/use-list-state';
import { webListKeys } from '../web-lists/keys';
import { outboundColumns } from './list-columns';

export function OrderList() {
  const state = useListState();
  const query = useQuery({ ...webListKeys.outbound(state.params), placeholderData: keepPreviousData });
  return (
    <BusinessList
      state={state}
      query={query}
      config={{
        name: 'outbound',
        layout: DocumentListLayout,
        icon: <ExportOutlined />,
        title: text.title,
        columns: outboundColumns,
        description: text.guidance,
        extra: (
          <Link to="/outbound/new">
            <Button type="primary">{text.newPlan}</Button>
          </Link>
        ),
      }}
      filters={(views) => (
        <OutboundFilters
          state={state}
          viewMenu={<DocumentViewMenu model={views} state={state} scope={text.viewScope} />}
        />
      )}
    />
  );
}
