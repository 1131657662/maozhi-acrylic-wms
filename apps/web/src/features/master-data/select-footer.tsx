import { Button, Divider } from 'antd';
import { LeftOutlined, PlusOutlined, RightOutlined } from '@ant-design/icons';
import { HintIconButton } from '../../components/HintIconButton';
import { MASTER_PAGE_SIZE, masterSearchCopy as text } from './copy';

interface Props {
  page: number;
  total: number;
  changePage: (next: number) => void;
  createLabel?: string;
  onCreate: () => void;
}
export function SelectFooter({ page, total, changePage, createLabel, onCreate }: Props) {
  const pages = Math.ceil(total / MASTER_PAGE_SIZE);
  return <div className="master-select-footer" onMouseDown={event => event.preventDefault()}>
    {pages > 1 && <>
      <Divider />
      <div className="master-select-pages">
        <HintIconButton type="text" size="small" aria-label={text.previous} icon={<LeftOutlined />} disabled={page <= 1} onClick={() => changePage(page - 1)} />
        <span>{page}/{pages}</span>
        <HintIconButton type="text" size="small" aria-label={text.next} icon={<RightOutlined />} disabled={page >= pages} onClick={() => changePage(page + 1)} />
      </div>
    </>}
    {createLabel && <>
      <Divider />
      <Button block type="text" className="master-select-create" icon={<PlusOutlined aria-hidden />} onClick={onCreate}>{createLabel}</Button>
    </>}
  </div>;
}
