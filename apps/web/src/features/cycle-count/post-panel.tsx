import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'antd';
import { RequestError } from '../../components/RequestError';
import { cycleCountKeys } from './keys';
import { PostCycleCountDrawer } from './post-drawer';
import { cyclePageCopy as copy } from './copy';

export function CycleCountPostPanel({ id, label = copy.post }: { id: string; label?: string }) {
  const [open, setOpen] = useState(false);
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
      <Button type="primary" loading={isFetching} onClick={() => void show()}>
        {label}
      </Button>
      {error && (
        <RequestError type="error" error={error} description="预览未载入，未执行回写。请重试。" />
      )}
      {open && preview && <PostCycleCountDrawer initial={preview} onClose={() => setOpen(false)} />}
    </>
  );
}
