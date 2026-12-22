import { RequestError } from '../../components/RequestError';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from 'antd';
import { stocktakeKeys } from './keys';
import { StocktakePostDrawer } from './post-drawer';
import { stocktakePageCopy as copy } from './copy';
import { useFocusReturn } from '../stock/use-focus-return';

export function StocktakePostPanel({ id, onViewUnrecorded }: { id: string; onViewUnrecorded?: () => void }) {
  const [open, setOpen] = useState(false);
  const focus = useFocusReturn<HTMLButtonElement>();
  const close = () => {
    setOpen(false);
    focus.returnFocus();
  };
  const {
    data: preview,
    isFetching: isLoading,
    error: previewError,
    refetch,
  } = useQuery({ ...stocktakeKeys.preview(id), enabled: false });
  async function show() {
    const next = await refetch();
    if (next.data && !next.error) setOpen(true);
  }
  return (
    <>
      <Button
        type="primary"
        loading={isLoading}
        onClick={(event) => {
          focus.remember(event.currentTarget);
          void show();
        }}
      >
        {copy.actionBar.post}
      </Button>
      {previewError && (
        <RequestError type="error" error={previewError} description="预览未载入，库存尚未更新。请重试。" />
      )}
      {open && preview && (
        <StocktakePostDrawer
          initial={preview}
          onClose={close}
          onViewUnrecorded={() => {
            close();
            onViewUnrecorded?.();
          }}
        />
      )}
    </>
  );
}
