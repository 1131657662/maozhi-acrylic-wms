import { Space, Typography, theme } from 'antd';
import type { MasterItem } from '@wms/contracts';
import { isInternalProductCode } from '../../lib/product-label';
import { masterCopy as t } from './copy';

export function MasterLabel({
  item,
  hideCode,
  note,
}: {
  item: Pick<MasterItem, 'code' | 'name' | 'active'>;
  hideCode?: boolean;
  note?: string | null;
}) {
  const { token } = theme.useToken();
  return (
    <Space size="small">
      <span>
        {item.name}
        {item.active ? '' : `（${t.inactive}）`}
      </span>
      {note && (
        <Typography.Text style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>
          {note}
        </Typography.Text>
      )}
      {!hideCode && !isInternalProductCode(item.code) && (
        <span
          onMouseDown={(event) => {
            if (event.target instanceof Element && event.target.closest('button')) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          onClick={(event) => {
            if (event.target instanceof Element && event.target.closest('button')) event.stopPropagation();
          }}
        >
          <Typography.Text
            style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}
            copyable={{ text: item.code, tooltips: [t.copyCode, t.copiedCode] }}
          >
            {item.code}
          </Typography.Text>
        </span>
      )}
    </Space>
  );
}
