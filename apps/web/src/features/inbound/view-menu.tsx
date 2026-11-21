import { useRef, useState } from 'react';
import { Button, Dropdown, Input, Modal, type MenuProps } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import type { ColumnStates } from '../../components/BusinessList/column-settings';
import type { ListState } from '../../components/BusinessList/use-list-state';
import type { useListViews } from '../../components/BusinessList/use-list-views';
import { viewCopy as text } from './view-copy';

type Model = ReturnType<typeof useListViews>;
type Dialog = 'save' | 'copy' | 'delete';

function viewItems(model: Model, custom: boolean): MenuProps['items'] {
  return [
    { key: 'default', label: text.default },
    ...model.views.map((view) => ({ key: 'view:' + view.name, label: view.name })),
    { type: 'divider' },
    { key: 'save', label: text.save },
    ...(custom
      ? [
          { key: 'copy', label: text.copy },
          { key: 'delete', label: text.remove, danger: true },
        ]
      : []),
  ];
}

export function InboundViewMenu({ model, state }: { model: Model; state: ListState }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const previousColumns = useRef<ColumnStates | null>(null);
  const [selected, select] = useState<string>();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog>();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const current = model.views.find((view) => view.name === selected);
  const focusTrigger = () => trigger.current?.focus({ preventScroll: true });
  function applyDefault() {
    if (previousColumns.current) model.applyColumns(previousColumns.current);
    previousColumns.current = null;
    select(undefined);
    state.reset();
  }
  function choose(key: string) {
    setOpen(false);
    if (key === 'save' || key === 'copy' || key === 'delete') {
      setName(key === 'save' ? (current?.name ?? '') : '');
      setError('');
      setDialog(key);
      return;
    }
    if (key === 'default') applyDefault();
    else {
      const view = model.views.find((item) => 'view:' + item.name === key);
      if (view) {
        previousColumns.current ??= model.readColumns();
        model.apply(view);
        select(view.name);
      }
    }
    focusTrigger();
  }
  function confirm() {
    if (dialog === 'delete' && current) {
      model.remove(current.name);
      applyDefault();
    } else {
      const trimmed = name.trim();
      if (!trimmed || trimmed === text.default) return setError(text.invalid);
      if (model.views.some((view) => view.name === trimmed) && !(dialog === 'save' && current?.name === trimmed))
        return setError(text.duplicate);
      previousColumns.current ??= model.readColumns();
      const view = model.save(trimmed);
      state.searchFor(view.params);
      select(view.name);
    }
    setDialog(undefined);
  }
  return (
    <>
      <Dropdown
        trigger={['click']}
        open={open}
        autoFocus
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) focusTrigger();
        }}
        menu={{
          items: viewItems(model, !!current),
          selectable: true,
          selectedKeys: [current ? 'view:' + current.name : 'default'],
          onClick: ({ key, domEvent }) => {
            domEvent.preventDefault();
            domEvent.stopPropagation();
            choose(key);
          },
          onKeyDown: (event) => {
            if (event.key === 'Escape') {
              setOpen(false);
              focusTrigger();
            }
          },
        }}
      >
        <Button
          ref={trigger}
          aria-haspopup="menu"
          aria-expanded={open}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          <span className="inbound-view-name">{current?.name ?? text.default}</span>
          <DownOutlined />
        </Button>
      </Dropdown>
      <Modal
        open={!!dialog}
        title={dialog === 'delete' ? text.confirmDelete : dialog === 'copy' ? text.copy : text.save}
        okText={dialog === 'delete' ? text.remove : text.confirm}
        cancelText={text.cancel}
        okButtonProps={{ danger: dialog === 'delete' }}
        onOk={confirm}
        onCancel={() => setDialog(undefined)}
        afterClose={focusTrigger}
        destroyOnHidden
      >
        {dialog === 'delete' ? (
          current?.name
        ) : (
          <>
            <p>{text.scope}</p>
            <Input
              aria-label={text.name}
              autoFocus
              maxLength={40}
              value={name}
              aria-invalid={!!error}
              onChange={(event) => {
                setName(event.target.value);
                setError('');
              }}
              onPressEnter={confirm}
            />
            {error && <div role="alert">{error}</div>}
          </>
        )}
      </Modal>
    </>
  );
}
