import { Typography } from 'antd';
import type { MasterItem } from '@wms/contracts';
import { masterCopy as text } from './copy';

export function MasterOptionLabel({ item }: { item: MasterItem }) {
  return <div className="master-select-option">
    <span className="master-select-name">{item.name}</span>
    {item.model && <span className="master-select-model">{item.model}</span>}
    <Typography.Text className="master-select-code" copyable={{ text: item.code, tabIndex: -1, tooltips: [text.copyCode, text.copiedCode] }}>
      <span>{item.code}</span>
    </Typography.Text>
  </div>;
}
