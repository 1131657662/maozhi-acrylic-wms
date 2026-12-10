import { App, Button, Input, Modal, Select, Space } from 'antd';
import { DeleteOutlined, SaveOutlined } from '@ant-design/icons';
import { useState } from 'react';
import type { ListState } from './use-list-state';
import type { ListViewModel } from './use-list-views';
import { viewCopy as text } from './view-copy';
import { ViewOptionLabel } from './view-mark';
import { Toolbar } from '../ui';

const ALL = '__all__';

/**
 * 筛选卡内的视图工具条（除入/出库外的 8 页）。
 * 与 DocumentViewMenu 提供同一组动作与文案：全部 / 保存 / 重命名 / 设为默认 / 取消默认 / 删除。
 */
export function ListViewToolbar({
  model,
  state,
  design = false,
}: {
  model: ListViewModel;
  state: ListState;
  design?: boolean;
}) {
  const { message } = App.useApp();
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string | undefined>(state.defaultView?.name);
  const [dialog, setDialog] = useState<'rename' | 'delete'>();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const current = model.views.find((view) => view.name === selected);
  const isDefault = !!current && model.defaultName === current.name;
  function choose(value: string) {
    if (value === ALL) {
      setSelected(undefined);
      state.viewAll();
      return;
    }
    const view = model.views.find((item) => item.name === value);
    setSelected(value);
    if (view) model.apply(view);
  }
  function openDialog(next: 'rename' | 'delete') {
    setDraft(current?.name ?? '');
    setError('');
    setDialog(next);
  }
  function submitDialog() {
    if (dialog === 'delete' && current) {
      const wasDefault = model.defaultName === current.name;
      model.remove(current.name);
      setSelected(undefined);
      state.viewAll();
      if (wasDefault) message.success(text.defaultRemoved);
      setDialog(undefined);
      return;
    }
    const trimmed = draft.trim();
    if (!current) return setDialog(undefined);
    if (!trimmed || trimmed === text.all) return setError(text.invalid);
    if (trimmed !== current.name && model.views.some((view) => view.name === trimmed)) return setError(text.duplicate);
    if (trimmed !== current.name) {
      const wasDefault = model.defaultName === current.name;
      if (!model.rename(current.name, trimmed)) return setError(text.renameFailed);
      setSelected(trimmed);
      message.success(wasDefault ? text.renamedDefault(trimmed) : text.renamed(trimmed));
    }
    setDialog(undefined);
  }
  const controls = (
    <>
      <Select
        aria-label={text.selectLabel}
        placeholder={text.selectPlaceholder}
        value={selected ?? ALL}
        options={[
          { value: ALL, label: text.all, title: text.all },
          ...model.views.map((view) => ({
            value: view.name,
            label: <ViewOptionLabel name={view.name} isDefault={model.defaultName === view.name} />,
            title: view.name,
          })),
        ]}
        onChange={choose}
        style={{ minWidth: 180 }}
      />
      <Input
        aria-label={text.name}
        placeholder={text.name}
        value={name}
        maxLength={40}
        onChange={(event) => setName(event.target.value)}
        style={{ width: 150 }}
      />
      <Button
        icon={<SaveOutlined />}
        disabled={!name.trim()}
        onClick={() => {
          const view = model.save(name);
          choose(view.name);
          setName('');
        }}
      >
        {text.saveButton}
      </Button>
      <Button disabled={!current} onClick={() => openDialog('rename')}>
        {text.renameButton}
      </Button>
      {isDefault ? (
        <Button
          disabled={!current}
          onClick={() => {
            if (model.clearDefault()) {
              message.success(text.clearedDefault);
              // 与删除默认视图同路：退出默认态、选择归位「全部」。
              setSelected(undefined);
              state.viewAll();
            } else message.error(text.clearDefaultFailed);
          }}
        >
          {text.clearDefaultButton}
        </Button>
      ) : (
        <Button
          disabled={!current}
          onClick={() => {
            if (!current) return;
            if (model.setDefault(current.name)) message.success(text.savedDefault(current.name));
            else message.error(text.setDefaultFailed);
          }}
        >
          {text.setDefaultButton}
        </Button>
      )}
      <Button icon={<DeleteOutlined />} danger disabled={!current} onClick={() => openDialog('delete')}>
        {text.deleteButton}
      </Button>
    </>
  );
  return (
    <>
      {design ? (
        <div aria-label="列表视图">
          <Toolbar>{controls}</Toolbar>
        </div>
      ) : (
        <Space wrap size="small" aria-label="列表视图">
          {controls}
        </Space>
      )}
      <Modal
        open={!!dialog}
        title={dialog === 'delete' ? text.confirmDelete : text.rename}
        okText={dialog === 'delete' ? text.remove : text.confirm}
        cancelText={text.cancel}
        okButtonProps={{ danger: dialog === 'delete' }}
        onOk={submitDialog}
        onCancel={() => setDialog(undefined)}
        destroyOnHidden
      >
        {dialog === 'delete' ? (
          current?.name
        ) : (
          <>
            <Input
              aria-label={text.newName}
              autoFocus
              maxLength={40}
              value={draft}
              aria-invalid={!!error}
              onChange={(event) => {
                setDraft(event.target.value);
                setError('');
              }}
              onPressEnter={submitDialog}
            />
            {error && <div role="alert">{error}</div>}
          </>
        )}
      </Modal>
    </>
  );
}
