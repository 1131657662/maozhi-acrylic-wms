import { useRef } from 'react';
import { Button, Popconfirm } from 'antd';
import type { CatalogUploadResult } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { useRebuild } from './use-rebuild';
import { candidateCopy as copy } from './candidate-copy';

export function CandidateRebuild({
  versionId,
  onCandidate,
  primary = false,
}: {
  versionId: number;
  onCandidate: (result: CatalogUploadResult) => void;
  primary?: boolean;
}) {
  const { mutateAsync: rebuild, isPending: rebuilding, error: rebuildError } = useRebuild(versionId);
  const trigger = useRef<HTMLElement | null>(null);
  const restoreFocus = () => {
    requestAnimationFrame(() => {
      const node = trigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };
  return (
    <>
      <Popconfirm
        title={copy.confirmRebuild}
        description={copy.rebuildHint}
        okText={copy.confirmRebuild}
        cancelText={copy.cancel}
        onConfirm={async () => {
          try {
            onCandidate(await rebuild());
          } catch {
            /* rebuildError 在按钮下方展示；可重试。 */
          }
        }}
        onOpenChange={(next) => {
          if (!next) restoreFocus();
        }}
      >
        <Button
          type={primary ? 'primary' : 'default'}
          loading={rebuilding}
          disabled={rebuilding}
          onClick={(event) => {
            trigger.current = event.currentTarget;
          }}
        >
          {copy.rebuild}
        </Button>
      </Popconfirm>
      {rebuildError && <RequestError type="error" error={rebuildError} />}
    </>
  );
}
