import { InboundListFilters } from './list-filters';
import './list.css';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@umijs/max';
import { Button, Empty } from 'antd';
import { BusinessList } from '../../components/BusinessList';
import { ImportOutlined } from '@ant-design/icons';
import { useListState } from '../../components/BusinessList/use-list-state';
import { webListKeys } from '../web-lists/keys';
import { inboundColumns } from './list-columns';
import { inboundListCopy as text } from './list-copy';

export function InboundList() {
  const state = useListState();
  const query = useQuery({ ...webListKeys.inbound(state.params), placeholderData: keepPreviousData });
  return (
    <BusinessList
      state={state}
      query={query}
      config={{
        name: 'inbound',
        designShell: true,
        designViewToolbar: true,
        icon: <ImportOutlined />,
        title: '入库记录',
        columns: inboundColumns,
        description: '按登记时间查询。包数与总吨数独立记录；创建后须明确确认才入账。',
        emptyText: (
          <Empty description={text.empty}>
            <Button onClick={state.reset}>{text.resetFilters}</Button>
          </Empty>
        ),
        extra: (
          <Link to="/inbound/new">
            <Button type="primary">登记入库</Button>
          </Link>
        ),
      }}
      filters={<InboundListFilters state={state} />}
    />
  );
}
