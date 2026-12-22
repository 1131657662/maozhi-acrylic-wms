import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'antd';
import { RequestError } from '../../components/RequestError';
import { cycleCountKeys } from './keys';
import { PostCycleCountDrawer } from './post-drawer';
import { cyclePageCopy as copy } from './copy';
import { useFocusReturn } from '../stock/use-focus-return';

export function CycleCountPostPanel({ id, label = copy.post }: { id: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const focus = useFocusReturn<HTMLButtonElement>();
  const close = () => {
    setOpen(false);
    focus.returnFocus();
  };
  const { data: preview, isFetching, error, refetch } = useQuery({
    ...cycleCountKeys.preview(id),
    enabled: false,
  });
  async function show() {
    const next = await refetch();
    if (next.data && !next.error) setOpen(true);
  }
  return (
    <>
      <Button
        type="primary"
        loading={isFetching}
        onClick={(event) => {
          focus.remember(event.currentTarget);
          void show();
        }}
      >
        {label}
      </Button>
      {error && (
      <RequestError type="error" error={error} description="未能加载盘点差异，库存尚未更新。请重试。" />
      )}
      {open && preview && <PostCycleCountDrawer initial={preview} onClose={close} />}
    </>
  );
}
