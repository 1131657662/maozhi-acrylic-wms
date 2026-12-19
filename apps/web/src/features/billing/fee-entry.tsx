import { useState } from 'react';
import { Button } from 'antd';
import { FeeFormDrawer, type FeeFormSeed } from './fee-form-drawer';

/**
 * 入库详情/出库详情/实际趟次共用的「记一笔费用」入口：
 * 只从已确认有效来源传入只读 seed（货主/仓库/业务日/来源号）；不自动创建费用事实。
 */
export function BillingFeeEntry({ seed, testId, label = '记一笔费用' }: {
  seed: FeeFormSeed;
  testId: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="small" onClick={() => setOpen(true)} data-testid={testId}>
        {label}
      </Button>
      <FeeFormDrawer open={open} seed={seed} onClose={() => setOpen(false)} onSaved={() => setOpen(false)} />
    </>
  );
}
