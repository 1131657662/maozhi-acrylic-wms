import { useState } from 'react';
import { Button, Dropdown } from 'antd';
import { DownOutlined, MoreOutlined } from '@ant-design/icons';
import { stocktakeCopy, type PublicStocktake } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { useStocktakeExport } from './use-export';
import { stocktakePageCopy as copy } from './copy';
import { useFocusReturn } from '../stock/use-focus-return';

export function StocktakeExports({ take }: { take: PublicStocktake }) {
  const { mutate: download, isPending, error } = useStocktakeExport();
  const [menuOpen, setMenuOpen] = useState(false);
  const focus = useFocusReturn<HTMLButtonElement>();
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
        open={menuOpen}
        onOpenChange={(next) => {
          if (next) focus.remember(document.activeElement instanceof HTMLElement ? document.activeElement : null);
          setMenuOpen(next);
          if (!next) focus.returnFocus();
        }}
        menu={{
          items,
          onClick: ({ key }) => {
            if (bucket || (key !== 'blank' && key !== 'result')) return;
            download({ id: take.id, number: take.number, kind: key as 'blank' | 'result' });
          },
          onKeyDown: (event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            setMenuOpen(false);
            focus.returnFocus();
          },
        }}
      >
        <Button
          icon={<MoreOutlined />}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          data-testid="stocktake-export-more"
          onClick={(event) => focus.remember(event.currentTarget)}
        >
          {copy.actionBar.more}
          <DownOutlined aria-hidden style={{ marginInlineStart: spacing[4] }} />
        </Button>
      </Dropdown>
      {error && <RequestError type="error" error={error} />}
    </span>
  );
}
