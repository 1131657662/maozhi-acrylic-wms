import { Button, Modal, Popconfirm, Space, Typography } from 'antd';
import dayjs from 'dayjs';
import { useRef } from 'react';
import { formCopy, slotCopy as text } from './copy';
import { STALE_DRAFT_MS } from './document-slot';
import type { NewDocumentDraft } from './use-document-draft';

function time(value: number) {
  return value ? dayjs(value).format('HH:mm') : text.unknownTime;
}

export function DocumentDraftPanel({
  draft,
  restart,
  busy,
}: {
  draft: NewDocumentDraft;
  restart: () => void;
  busy: boolean;
}) {
  const { view, session } = draft;
  const prompt = view.prompt;
  const resumeButton = useRef<HTMLButtonElement>(null);
  const origin = prompt?.source === 'copy' ? text.copied(prompt.sourceNo) : time(prompt?.updatedAt ?? 0);
  return (
    <>
      <Space wrap>
        <span role="status">
          {view.failed ? (
            <Typography.Text type="danger">{formCopy.unavailable}</Typography.Text>
          ) : (
            view.savedAt !== null && (
              <Typography.Text type="secondary">{text.saved(time(view.savedAt))}</Typography.Text>
            )
          )}
        </span>
        {view.remote && <Typography.Text>{view.remote === 'updated' ? text.changed : text.removed}</Typography.Text>}
        {view.remote === 'updated' && (
          <Button type="link" data-load-document-draft disabled={busy} onClick={session.restore}>
            {text.latest}
          </Button>
        )}
        <Popconfirm title={text.confirmAbandon} onConfirm={restart} okText={text.abandon} cancelText={formCopy.keep}>
          <Button type="text" disabled={busy}>
            {text.abandon}
          </Button>
        </Popconfirm>
      </Space>
      <Modal
        title={formCopy.found}
        open={Boolean(prompt)}
        closable={false}
        keyboard={false}
        mask={{ closable: false }}
        afterOpenChange={(open) => {
          if (open) resumeButton.current?.focus();
        }}
        footer={
          <Space>
            <Button onClick={restart}>{text.restart}</Button>
            <Button type="primary" ref={resumeButton} onClick={session.restore}>
              {text.resume(origin)}
            </Button>
          </Space>
        }
      >
        <p>{prompt && Date.now() - prompt.updatedAt > STALE_DRAFT_MS ? text.stale : formCopy.local}</p>
        {view.failed && <Typography.Text type="danger">{formCopy.unavailable}</Typography.Text>}
      </Modal>
    </>
  );
}
