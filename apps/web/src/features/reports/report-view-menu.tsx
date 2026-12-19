import { useEffect, useRef, useState } from 'react';
import { App, Button, Dropdown, Input, Modal, Tooltip, type MenuProps } from 'antd';
import { CloseOutlined, DownOutlined } from '@ant-design/icons';
import type { ListState } from '../../components/BusinessList/use-list-state';
import type { ListViewModel } from '../../components/BusinessList/use-list-views';
import { ViewOptionLabel } from '../../components/BusinessList/view-mark';
import { viewCopy as text } from '../../components/BusinessList/view-copy';
import { HintIconButton } from '../../components/HintIconButton';
import { useSession } from '../auth/use-session';

type Dialog = 'save' | 'rename' | 'delete';

/**
 * P20 V08 方案 A（P20-21）：仅六张报表现有的紧凑视图入口。
 * - 替代原筛选卡内整行 Select + Input + 4 按钮，首行只保留「视图 ▾」与当前/默认可见状态；
 * - 保留全部 P10 能力：全部/保存/重命名/设为默认/取消默认/删除、视图标记、默认优先级、
 *   视图/默认 key 与结构、键盘与焦点回退；
 * - 复用 useListViews/DefaultViewBar，不改 view-store schema；不扩展到其他列表、/statements 不新增入口。
 */
export function ReportViewMenu({ model, state }: { model: ListViewModel; state: ListState }) {
  const { data: session } = useSession();
  const { message } = App.useApp();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [selected, select] = useState<string | undefined>(() =>
    state.defaultActive ? state.defaultView?.name : undefined,
  );
  const [dialog, setDialog] = useState<Dialog>();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const current = model.views.find((view) => view.name === selected);
  const defaultActive = Boolean(state.defaultActive && state.defaultView);
  const currentName = selected ?? (defaultActive ? state.defaultView?.name : undefined);
  const defaultName = model.defaultName;
  // DefaultViewBar 只取决于 defaultActive + defaultName（重命名后仍显示实时默认名）；
  // 默认激活时由顶部条承担默认状态显示，避免与紧凑状态重复。
  const defaultIsActive = Boolean(defaultActive && defaultName);
  const focusTrigger = () => requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  // 会话/默认视图异步解析后，把当前选择同步到激活的默认视图，保证菜单重命名/取消默认/删除可用。
  useEffect(() => {
    if (state.defaultActive && state.defaultView?.name) {
      select((previous) => previous ?? state.defaultView?.name);
    }
  }, [state.defaultActive, state.defaultView?.name]);

  if (!session?.username) return null;

  const items: MenuProps['items'] = [
    { key: 'all', label: text.all },
    ...model.views.map((view) => ({
      key: 'view:' + view.name,
      label: <ViewOptionLabel name={view.name} isDefault={defaultName === view.name} />,
    })),
    { type: 'divider' },
    { key: 'save', label: text.save },
    ...(current
      ? [
          { key: 'rename', label: text.rename },
          defaultName === current.name
            ? { key: 'clearDefault', label: text.clearDefault }
            : { key: 'setDefault', label: text.setDefault },
          { key: 'delete', label: text.remove, danger: true },
        ]
      : []),
  ];

  function applyAll() {
    select(undefined);
    state.viewAll();
  }
  function openDialog(next: Dialog) {
    setDraft(next === 'save' ? '' : current?.name ?? '');
    setError('');
    setDialog(next);
  }
  function choose(key: string) {
    setOpen(false);
    if (key === 'save' || key === 'rename' || key === 'delete') {
      openDialog(key);
      return;
    }
    if (key === 'all') applyAll();
    else if (key === 'setDefault' && current) {
      if (model.setDefault(current.name)) message.success(text.savedDefault(current.name));
      else message.error(text.setDefaultFailed);
    } else if (key === 'clearDefault') {
      if (model.clearDefault()) {
        message.success(text.clearedDefault);
        // 与既有列表工具条/默认条同路：取消默认后退出默认态并归位「全部」。
        applyAll();
      } else message.error(text.clearDefaultFailed);
    } else {
      const view = model.views.find((item) => 'view:' + item.name === key);
      if (view) {
        model.apply(view);
        select(view.name);
      }
    }
    focusTrigger();
  }
  function submit() {
    const trimmed = draft.trim();
    if (dialog === 'delete' && current) {
      const wasDefault = model.defaultName === current.name;
      model.remove(current.name);
      applyAll();
      if (wasDefault) message.success(text.defaultRemoved);
      setDialog(undefined);
      return;
    }
    if (dialog === 'rename' && current) {
      if (trimmed === current.name) return setDialog(undefined);
      if (!trimmed || trimmed === text.all) return setError(text.invalid);
      if (model.views.some((view) => view.name === trimmed)) return setError(text.duplicate);
      const wasDefault = model.defaultName === current.name;
      if (!model.rename(current.name, trimmed)) return setError(text.renameFailed);
      select(trimmed);
      message.success(wasDefault ? text.renamedDefault(trimmed) : text.renamed(trimmed));
      setDialog(undefined);
      return;
    }
    if (dialog === 'save') {
      if (!trimmed || trimmed === text.all) return setError(text.invalid);
      const view = model.save(trimmed);
      select(view.name);
      setDialog(undefined);
    }
  }
  const clearInactiveDefault = () => {
    model.clearDefault();
    message.success(text.clearedDefault);
  };
  return (
    <div className="report-view-menu" data-testid="report-view-menu" aria-label="报表视图">
      <Tooltip title={currentName ? `当前视图：${currentName}` : '当前视图：全部'} trigger={['hover', 'focus']}>
        <span className="report-view-state" data-testid="report-view-current">
          <span className="report-view-state-name">{`当前：${currentName ?? text.all}`}</span>
        </span>
      </Tooltip>
      {defaultName && !defaultIsActive && (
        <span className="report-view-state" data-testid="report-view-default">
          <Tooltip title={`默认视图：${defaultName}`} trigger={['hover', 'focus']}>
            <span className="report-view-state-name">{`默认：${defaultName}`}</span>
          </Tooltip>
          <HintIconButton
            type="text"
            size="small"
            className="report-view-clear"
            icon={<CloseOutlined aria-hidden />}
            aria-label={text.clearFilter}
            data-testid="report-view-clear-default"
            onClick={clearInactiveDefault}
          />
        </span>
      )}
      <Dropdown
        trigger={['click']}
        open={open}
        autoFocus
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) focusTrigger();
        }}
        menu={{
          items,
          selectable: true,
          selectedKeys: [currentName ? 'view:' + currentName : 'all'],
          onClick: ({ key, domEvent }) => {
            domEvent.preventDefault();
            domEvent.stopPropagation();
            choose(key);
          },
          onKeyDown: (event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setOpen(false);
              focusTrigger();
            }
            // O-1：菜单打开时按 Tab 先关闭菜单并把焦点留在触发按钮，下一次 Tab 再进入页面背景。
            if (event.key === 'Tab') {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
              trigger.current?.focus({ preventScroll: true });
            }
          },
        }}
      >
        <Button
          ref={trigger}
          size="small"
          aria-haspopup="menu"
          aria-expanded={open}
          data-testid="report-view-trigger"
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setOpen(true);
            }
            // O-1：焦点在触发按钮且菜单仍打开时按 Tab，先关闭菜单再让焦点自然离开，避免「菜单开时焦点落到触发按钮」。
            if (event.key === 'Tab' && open) setOpen(false);
          }}
        >
          <span>{text.trigger}</span>
          <DownOutlined aria-hidden />
        </Button>
      </Dropdown>
      <Modal
        open={!!dialog}
        title={
          dialog === 'delete' ? text.confirmDelete : dialog === 'rename' ? text.rename : text.save
        }
        okText={dialog === 'delete' ? text.remove : text.confirm}
        cancelText={text.cancel}
        okButtonProps={{ danger: dialog === 'delete' }}
        onOk={submit}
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
              aria-label={dialog === 'rename' ? text.newName : text.name}
              autoFocus
              maxLength={40}
              value={draft}
              aria-invalid={!!error}
              onChange={(event) => {
                setDraft(event.target.value);
                setError('');
              }}
              onPressEnter={submit}
            />
            {error && <div role="alert">{error}</div>}
          </>
        )}
      </Modal>
    </div>
  );
}
