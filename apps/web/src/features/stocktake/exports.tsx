import { Button, Dropdown } from 'antd';
import { DownOutlined, MoreOutlined } from '@ant-design/icons';
import { stocktakeCopy, type PublicStocktake } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { useStocktakeExport } from './use-export';
import { stocktakePageCopy as copy } from './copy';

export function StocktakeExports({ take }: { take: PublicStocktake }) {
  const { mutate: download, isPending, error } = useStocktakeExport();
  const bucket = take.inventoryLayer === 'bucket';
  const items = bucket
    ? [
        { key: 'blank', label: stocktakeCopy.exportBlank, disabled: true },
        { key: 'result', label: stocktakeCopy.exportResult, disabled: true },
        { type: 'divider' as const },
        {
          key: 'unsupported',
          disabled: true,
          label: <span data-testid="stocktake-bucket-export">{stocktakeCopy.bucketExportUnsupported}</span>,
        },
      ]
    : [
        { key: 'blank', label: stocktakeCopy.exportBlank, disabled: isPending },
        { key: 'result', label: stocktakeCopy.exportResult, disabled: isPending },
      ];
  return (
    <span data-testid="stocktake-export-actions" style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[8] }}>
      <Dropdown
        trigger={['click']}
        menu={{
          items,
          onClick: ({ key }) => {
            if (bucket || (key !== 'blank' && key !== 'result')) return;
            download({ id: take.id, number: take.number, kind: key as 'blank' | 'result' });
          },
        }}
      >
        <Button icon={<MoreOutlined />} aria-haspopup="menu" data-testid="stocktake-export-more">
          {copy.actionBar.more}
          <DownOutlined aria-hidden style={{ marginInlineStart: spacing[4] }} />
        </Button>
      </Dropdown>
      {error && <RequestError type="error" error={error} />}
    </span>
  );
}
