import { useRef, useState } from 'react';
import { App, Button, Dropdown, Input, Modal, type MenuProps } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import type { ColumnStates } from './column-settings';
import type { ListState } from './use-list-state';
import type { ListViewModel } from './use-list-views';
import { viewCopy as text } from './view-copy';
import { ViewOptionLabel } from './view-mark';

type Dialog = 'save' | 'copy' | 'delete' | 'rename';

function viewItems(model: ListViewModel, selected: string | undefined): MenuProps['items'] {
  const isDefault = (name: string) => model.defaultName === name;
  return [
    { key: 'all', label: text.all },
    ...model.views.map((view) => ({
      key: 'view:' + view.name,
      label: <ViewOptionLabel name={view.name} isDefault={isDefault(view.name)} />,
    })),
    { type: 'divider' },
    { key: 'save', label: text.save },
    ...(selected
      ? [
          { key: 'copy', label: text.copy },
          { key: 'rename', label: text.rename },
          ...(isDefault(selected)
            ? [{ key: 'clearDefault', label: text.clearDefault }]
            : [{ key: 'setDefault', label: text.setDefault }]),
          { key: 'delete', label: text.remove, danger: true },
        ]
      : []),
  ];
}

export function DocumentViewMenu({
  model,
  state,
  scope = text.scope,
}: {
  model: ListViewModel;
  state: ListState;
  scope?: string;
}) {
  const { message } = App.useApp();
  const trigger = useRef<HTMLButtonElement>(null);
  const previousColumns = useRef<ColumnStates | null>(null);
  const [selected, select] = useState<string | undefined>(state.defaultView?.name);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog>();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const current = model.views.find((view) => view.name === selected);
  const focusTrigger = () => trigger.current?.focus({ preventScroll: true });
  function applyAll() {
    if (previousColumns.current) model.applyColumns(previousColumns.current);
    previousColumns.current = null;
    select(undefined);
    state.viewAll();
  }
  function choose(key: string) {
    setOpen(false);
    if (key === 'save' || key === 'copy' || key === 'delete' || key === 'rename') {
      setName(key === 'save' ? (current?.name ?? '') : key === 'rename' ? (current?.name ?? '') : '');
      setError('');
      setDialog(key);
      return;
    }
    if (key === 'all') applyAll();
    else if (key === 'setDefault' && current) {
      if (model.setDefault(current.name)) message.success(text.savedDefault(current.name));
      else message.error(text.setDefaultFailed);
    } else if (key === 'clearDefault') {
      if (model.clearDefault()) {
        message.success(text.clearedDefault);
        // 与删除默认视图同路：退出默认态、选择归位「全部」，避免「已取消默认但顶部条仍在」的两种状态并存。
        applyAll();
      } else message.error(text.clearDefaultFailed);
    } else {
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
    const trimmed = name.trim();
    if (dialog === 'delete' && current) {
      const wasDefault = model.defaultName === current.name;
      model.remove(current.name);
      applyAll();
      if (wasDefault) message.success(text.defaultRemoved);
    } else if (dialog === 'rename' && current) {
      if (trimmed === current.name) return setDialog(undefined);
      if (!trimmed || trimmed === text.all) return setError(text.invalid);
      if (model.views.some((view) => view.name === trimmed)) return setError(text.duplicate);
      const wasDefault = model.defaultName === current.name;
      if (!model.rename(current.name, trimmed)) return setError(text.renameFailed);
      select(trimmed);
      message.success(wasDefault ? text.renamedDefault(trimmed) : text.renamed(trimmed));
    } else {
      if (!trimmed || trimmed === text.all) return setError(text.invalid);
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
          items: viewItems(model, current?.name),
          selectable: true,
          selectedKeys: [current ? 'view:' + current.name : 'all'],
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
          <span className="document-view-name">{text.trigger}</span>
          <DownOutlined />
        </Button>
      </Dropdown>
      <Modal
        open={!!dialog}
        title={
          dialog === 'delete'
            ? text.confirmDelete
            : dialog === 'copy'
              ? text.copy
              : dialog === 'rename'
                ? text.rename
                : text.save
        }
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
            <p>{scope}</p>
            <Input
              aria-label={dialog === 'rename' ? text.newName : text.name}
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
