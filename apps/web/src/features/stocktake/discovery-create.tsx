import { useState } from 'react';
import { Button } from 'antd';
import { discoveryCopy } from '@wms/contracts';
import { DiscoveryDrawer } from './discovery-drawer';
import { useFocusReturn } from '../stock/use-focus-return';

export function DiscoveryCreate({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const focus = useFocusReturn<HTMLButtonElement>();
  const close = () => {
    setOpen(false);
    focus.returnFocus();
  };
  return (
    <>
      <Button
        onClick={(event) => {
          focus.remember(event.currentTarget);
          setOpen(true);
        }}
      >
        {discoveryCopy.register}
      </Button>
      {open && <DiscoveryDrawer id={id} onClose={close} />}
    </>
  );
}
