import { Button, Dropdown } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import type { CycleCountRow } from '@wms/contracts';
import { CycleCountPostPanel } from './post-panel';
import { cyclePageCopy as copy } from './copy';

export function CycleCountActionBar({ row, onVoid }: { row: CycleCountRow; onVoid: () => void }) {
  const bucket = row.inventoryLayer === 'bucket';
  return (
    <div className="cycle-count-action-bar" data-testid="cycle-count-action-bar">
      <span>
        {copy.detail.footerProgress(
          row.recordedCount,
          row.lineCount,
          bucket ? copy.detail.unitBucket : copy.detail.unitLine,
          row.lockedCellCount,
        )}
      </span>
      <div className="cycle-count-action-bar-actions">
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              {
                key: 'void',
                danger: true,
                label: copy.void,
                onClick: onVoid,
              },
            ],
          }}
        >
          <Button>
            {copy.detail.more} <DownOutlined />
          </Button>
        </Dropdown>
        <CycleCountPostPanel id={row.id} label={copy.detail.post} />
      </div>
    </div>
  );
}
