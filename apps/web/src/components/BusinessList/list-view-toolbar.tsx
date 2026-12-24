import { App, Button, Input, Modal, Popconfirm, Select, Space, theme } from 'antd';
import { DeleteOutlined, SaveOutlined } from '@ant-design/icons';
import { useId, useState } from 'react';
import type { ListState } from './use-list-state';
import type { ListViewModel } from './use-list-views';
import { viewCopy as text } from './view-copy';
import { ViewOptionLabel } from './view-mark';
import { planRenameView, planSaveView, viewNameErrorMessage } from './view-rules';
import { confirmViewOverwrite } from './view-overwrite';
import { Toolbar } from '../ui';

const ALL = '__all__';

/**
 * 筛选卡内的视图工具条（除入/出库外的 8 页）。
 * 与 DocumentViewMenu / ReportViewMenu 共用 view-rules + confirmViewOverwrite：
 * 保存（新名/当前视图原地更新/他人视图点名覆盖确认）、重命名（Dialog，严格拒绝重名）、
 * 设为/取消默认、删除（A28：Popconfirm 单条轻确认，取消不删）。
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
  const { message, modal } = App.useApp();
  const { token } = theme.useToken();
  const saveErrorId = useId();
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string | undefined>(state.defaultView?.name);
  const [dialog, setDialog] = useState<'rename'>();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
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
    setSaveError('');
    if (view) model.apply(view);
  }
  function commitSave(viewName: string) {
    const view = model.save(viewName);
    choose(view.name);
    setName('');
    setSaveError('');
  }
  function saveView() {
    const plan = planSaveView(
      name,
      model.views.map((view) => view.name),
      current?.name,
    );
    if (plan.kind === 'invalid') {
      setSaveError(viewNameErrorMessage(plan.issue));
      return;
    }
    setSaveError('');
    if (plan.kind === 'overwrite') {
      confirmViewOverwrite(modal, plan.name, () => commitSave(plan.name));
      return;
    }
    commitSave(plan.name);
  }
  function openRename() {
    setDraft(current?.name ?? '');
    setError('');
    setDialog('rename');
  }
  function submitRename() {
    if (!current) return setDialog(undefined);
    const plan = planRenameView(
      draft,
      current.name,
      model.views.map((view) => view.name),
    );
    if (plan.kind === 'noop') return setDialog(undefined);
    if (plan.kind === 'invalid') return setError(viewNameErrorMessage(plan.issue));
    if (plan.kind === 'duplicate') return setError(text.duplicate);
    const wasDefault = model.defaultName === current.name;
    if (!model.rename(current.name, plan.name)) return setError(text.renameFailed);
    setSelected(plan.name);
    message.success(wasDefault ? text.renamedDefault(plan.name) : text.renamed(plan.name));
    setDialog(undefined);
  }
  function deleteCurrent() {
    if (!current) return;
    const wasDefault = model.defaultName === current.name;
    model.remove(current.name);
    setSelected(undefined);
    state.viewAll();
    if (wasDefault) message.success(text.defaultRemoved);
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
      <div style={{ display: 'inline-flex', flexDirection: 'column', gap: 2 }}>
        <Input
          aria-label={text.name}
          aria-invalid={!!saveError}
          aria-describedby={saveError ? saveErrorId : undefined}
          status={saveError ? 'error' : undefined}
          placeholder={text.name}
          value={name}
          maxLength={40}
          onChange={(event) => {
            setName(event.target.value);
            setSaveError('');
          }}
          onPressEnter={saveView}
          style={{ width: 150 }}
        />
        {saveError && (
          <div id={saveErrorId} role="alert" style={{ color: token.colorError, fontSize: token.fontSizeSM }}>
            {saveError}
          </div>
        )}
      </div>
      <Button icon={<SaveOutlined />} disabled={!name.trim()} onClick={saveView}>
        {text.saveButton}
      </Button>
      <Button disabled={!current} onClick={openRename}>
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
      <Popconfirm
        title={text.confirmDelete}
        description={current?.name}
        okText={text.remove}
        cancelText={text.cancel}
        okButtonProps={{ danger: true }}
        disabled={!current}
        onConfirm={deleteCurrent}
      >
        <Button icon={<DeleteOutlined />} danger disabled={!current}>
          {text.deleteButton}
        </Button>
      </Popconfirm>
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
        title={text.rename}
        okText={text.confirm}
        cancelText={text.cancel}
        onOk={submitRename}
        onCancel={() => setDialog(undefined)}
        destroyOnHidden
      >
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
          onPressEnter={submitRename}
        />
        {error && <div role="alert">{error}</div>}
      </Modal>
    </>
  );
}
