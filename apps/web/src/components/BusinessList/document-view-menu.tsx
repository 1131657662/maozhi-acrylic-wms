import { useRef, useState } from 'react';
import { App, Button, Dropdown, Input, Modal, Popconfirm, type MenuProps } from 'antd';
import { DownOutlined } from '@ant-design/icons';
import type { ColumnStates } from './column-settings';
import type { ListState } from './use-list-state';
import type { ListViewModel } from './use-list-views';
import { viewCopy as text } from './view-copy';
import { ViewOptionLabel } from './view-mark';
import { planRenameView, planSaveView, viewNameErrorMessage } from './view-rules';
import { confirmViewOverwrite } from './view-overwrite';

type Dialog = 'save' | 'copy' | 'rename';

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

/**
 * 入/出库筛选工具条内的视图菜单。
 * 保存/另存为/重命名/删除与 ListViewToolbar、ReportViewMenu 共用 view-rules + confirmViewOverwrite：
 * - 保存 = 当前视图原地更新；命中他人视图先点名覆盖确认（取消保留弹窗与输入）；重命名严格拒绝重名；
 * - 删除单条本机保存视图走 Popconfirm（A28），重命名仍 Dialog。
 */
export function DocumentViewMenu({
  model,
  state,
  scope = text.scope,
}: {
  model: ListViewModel;
  state: ListState;
  scope?: string;
}) {
  const { message, modal } = App.useApp();
  const trigger = useRef<HTMLButtonElement>(null);
  const previousColumns = useRef<ColumnStates | null>(null);
  const [selected, select] = useState<string | undefined>(state.defaultView?.name);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog>();
  const [deleteTarget, setDeleteTarget] = useState<string>();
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
  function saveView(viewName: string) {
    previousColumns.current ??= model.readColumns();
    const view = model.save(viewName);
    state.searchFor(view.params);
    select(view.name);
    setDialog(undefined);
  }
  function choose(key: string) {
    setOpen(false);
    if (key === 'delete') {
      if (current) setDeleteTarget(current.name);
      focusTrigger();
      return;
    }
    if (key === 'save' || key === 'copy' || key === 'rename') {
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
    if (dialog === 'rename') {
      if (!current) return setDialog(undefined);
      const plan = planRenameView(
        name,
        current.name,
        model.views.map((view) => view.name),
      );
      if (plan.kind === 'noop') return setDialog(undefined);
      if (plan.kind === 'invalid') return setError(viewNameErrorMessage(plan.issue));
      if (plan.kind === 'duplicate') return setError(text.duplicate);
      const wasDefault = model.defaultName === current.name;
      if (!model.rename(current.name, plan.name)) return setError(text.renameFailed);
      select(plan.name);
      message.success(wasDefault ? text.renamedDefault(plan.name) : text.renamed(plan.name));
      setDialog(undefined);
      return;
    }
    const plan = planSaveView(
      name,
      model.views.map((view) => view.name),
      current?.name,
    );
    if (plan.kind === 'invalid') return setError(viewNameErrorMessage(plan.issue));
    if (plan.kind === 'overwrite') {
      // 取消只关闭覆盖确认：本输入弹窗保持打开、已输入名称保留、目标视图数据不动。
      confirmViewOverwrite(modal, plan.name, () => saveView(plan.name));
      return;
    }
    saveView(plan.name);
  }
  function confirmDelete() {
    const target = deleteTarget;
    setDeleteTarget(undefined);
    if (!target) return;
    const wasDefault = model.defaultName === target;
    model.remove(target);
    applyAll();
    if (wasDefault) message.success(text.defaultRemoved);
    focusTrigger();
  }
  function cancelDelete() {
    setDeleteTarget(undefined);
    focusTrigger();
  }
  return (
    <>
      <Popconfirm
        open={!!deleteTarget}
        title={text.confirmDelete}
        description={deleteTarget}
        okText={text.remove}
        cancelText={text.cancel}
        okButtonProps={{ danger: true }}
        disabled={!deleteTarget}
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
        onOpenChange={(next) => {
          if (!next && deleteTarget) cancelDelete();
        }}
      >
        <span style={{ display: 'inline-flex' }}>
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
        </span>
      </Popconfirm>
      <Modal
        open={!!dialog}
        title={dialog === 'copy' ? text.copy : dialog === 'rename' ? text.rename : text.save}
        okText={text.confirm}
        cancelText={text.cancel}
        onOk={confirm}
        onCancel={() => setDialog(undefined)}
        afterClose={focusTrigger}
        destroyOnHidden
      >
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
      </Modal>
    </>
  );
}
