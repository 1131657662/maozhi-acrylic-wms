import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * O4b 后段（OVR-8）：
 * - A13/A15/A16 大内容 Modal→Drawer，保留分页核验表/阶段日志/长表单/解析错误明细与全部原功能；
 * - A22–A27 单行/单条轻确认→Popconfirm（保留动作词、取消不写、危险态、回焦、写链与错误展示），
 *   不再使用静态/受控 modal.confirm 或 useLockedConfirm 做这些单条动作。
 */

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const count = (source: string, needle: string) => source.split(needle).length - 1;

test('A13 restore-detail：90% 宽分页核验表+阶段日志+证据日志改由 Drawer 承载，内容与成功/失败/加载态不变', () => {
  const source = read('../src/features/maintenance/restore-detail.tsx');
  assert.equal(source.includes("import { Alert, Drawer, Steps } from 'antd';"), true);
  assert.equal(source.includes('Modal'), false, '恢复详情不再使用 Modal');
  assert.equal(
    source.includes('<Drawer open title={t.report} size={RESTORE_UI.reportWidth} footer={null} onClose={close}>'),
    true,
    'Drawer 保留 90% 宽度、标题、无 footer、onClose',
  );
  assert.equal(source.includes('</Drawer>'), true);
  // 既有内容与状态全部保留。
  assert.equal(source.includes('<MaintenanceError error={detailError} retry={refreshDetail} />'), true);
  assert.equal(source.includes('<RestoreProgress detail={detail} />'), true);
  assert.equal(source.includes('<p>{t.loading}</p>'), true);
  assert.equal(source.includes('<Steps'), true);
  assert.equal(source.includes('{detail.job.error && <Alert type="error" title={detail.job.error} />}'), true);
  assert.equal(source.includes('{detail.report && <RestoreReport report={detail.report} />}'), true);
  assert.equal(source.includes('<summary>{t.logs}</summary>'), true);
  assert.equal(source.includes('{listTime(entry.at)} · {t.stage[entry.stage]} · {entry.message}'), true);
  // 分页核验表仍在 RestoreReport 内（pagination/scroll 未改）。
  const report = read('../src/features/maintenance/restore-report.tsx');
  assert.equal(report.includes('pagination={{ pageSize: MAINTENANCE.listLimit, showSizeChanger: false }}'), true);
  assert.equal(report.includes('scroll={{ y: componentSize.reportTable }}'), true);
  assert.equal(report.includes("data-testid=\"restore-report\""), true);
  assert.equal(report.includes('type={report.outcome === \'passed\' ? \'success\' : report.outcome === \'limited\' ? \'warning\' : \'error\'}'), true);
  // 报告 Drawer 随条件挂载立即卸载：由 BackupTab 显式回焦「查看报告」触发按钮。
  const backupTab = read('../src/features/maintenance/backup-tab.tsx');
  assert.equal(backupTab.includes('showReport={openReport}'), true);
  assert.equal(backupTab.includes('<RestoreDetail key={reportId} id={reportId} close={closeReport} />'), true);
  assert.equal(backupTab.includes('if (node?.isConnected) node.focus({ preventScroll: true });'), true);
  assert.equal(backupTab.includes('reportTrigger.current = document.activeElement;'), true);
});

test('A16 upload-tasks：解析错误明细表（820/只读/无分页/横向滚动/截断/空态）改由 Drawer 承载，关闭与错误展示保留', () => {
  const source = read('../src/features/catalog/upload-tasks.tsx');
  assert.equal(source.includes("import { Button, Drawer, Space, Table, Typography } from 'antd';"), true);
  assert.equal(source.includes('<Modal'), false, '解析错误明细不再使用 Modal');
  assert.equal(/import \{[^}]*\bModal\b[^}]*\} from 'antd'/.test(source), false, '不再引入 Modal');
  assert.equal(source.includes('<Drawer'), true);
  assert.equal(source.includes('</Drawer>'), true);
  assert.equal(source.includes('title={`${recoveryCopy.parseErrorsTitle}${task ? ` · ${task.fileName}` : \'\'}`}'), true);
  assert.equal(source.includes('onClose={onClose}'), true);
  assert.equal(source.includes('size={820}'), true, '保留 820 宽');
  assert.equal(source.includes("styles={{ wrapper: { maxWidth: '100vw' } }}"), true);
  assert.equal(source.includes('destroyOnHidden'), true);
  assert.equal(source.includes('<Button onClick={onClose}>{recoveryCopy.confirmCancel ?? \'关闭\'}</Button>'), true);
  assert.equal(source.includes('justifyContent: \'flex-end\''), true, 'footer 关闭按钮保持右对齐');
  // 错误明细与空态、截断提示、只读表保持不变。
  assert.equal(source.includes('{recoveryCopy.parseErrorsHint}'), true);
  assert.equal(source.includes('<Typography.Text type="danger" role="alert">'), true);
  assert.equal(source.includes('pagination={false}'), true);
  assert.equal(source.includes('scroll={{ x: 720 }}'), true);
  assert.equal(source.includes("rowKey={(row, index) => `${row.line ?? 'x'}-${row.column ?? 'x'}-${index}`}"), true);
  for (const marker of [
    'title: copy.lineTitle',
    'title: copy.columnTitle',
    'title: copy.fieldTitle',
    'title: copy.rawTitle',
    'title: copy.reasonTitle',
    '{task.error.truncated && (',
    'description={recoveryCopy.noParseErrors}',
  ]) {
    assert.equal(source.includes(marker), true, marker);
  }
  // 任务列表入口仍在：查看任务结果按钮仅在 error/status=failed 时出现。
  assert.equal(source.includes('task.error || task.status === \'failed\''), true);
  assert.equal(source.includes('<Button size="small" onClick={() => setErrorTask(task)}>'), true);
});

test('A15 import-section：导入规则长表单改由 Drawer 承载（860/校验/提交/失败/关闭重置保持），同一文件 A27 同处独立处理', () => {
  const source = read('../src/features/catalog/import-section.tsx');
  assert.equal(/^\s+Drawer,\r?$/m.test(source), true);
  assert.equal(/^\s+Popconfirm,\r?$/m.test(source), true);
  assert.equal(source.includes('useLockedConfirm'), false, '不再使用 useLockedConfirm');
  assert.equal(source.includes('modal.confirm('), false, '不再使用受控 modal.confirm');
  // RuleCreateModal → Drawer（同一文件仍有规则启用 Modal，不动）。
  const createStart = source.indexOf('function RuleCreateModal(');
  const createEnd = source.indexOf('function RuleList(', createStart);
  const createBlock = source.slice(createStart, createEnd);
  assert.equal(createBlock.includes('<Drawer'), true);
  assert.equal(createBlock.includes('</Drawer>'), true);
  assert.equal(createBlock.includes('<Modal'), false);
  assert.equal(createBlock.includes('width={860}'), false, '不再以 Modal width=860 渲染');
  assert.equal(createBlock.includes('size={860}'), true);
  assert.equal(createBlock.includes("styles={{ wrapper: { maxWidth: '100vw' } }}"), true);
  assert.equal(createBlock.includes('title={copy.ruleCreateTitle}'), true);
  assert.equal(createBlock.includes('onClose={onClose}'), true);
  assert.equal(createBlock.includes('<Button onClick={onClose}>{copy.ruleCreateCancel}</Button>'), true);
  assert.equal(createBlock.includes('<Button type="primary" loading={create.isPending} onClick={submit}>'), true);
  assert.equal(createBlock.includes('{copy.ruleCreateOk}'), true);
  assert.equal(createBlock.includes('destroyOnHidden'), true);
  assert.equal(createBlock.includes('afterOpenChange={(nextOpen) => {'), true);
  assert.equal(createBlock.includes('if (!nextOpen) {'), true);
  assert.equal(createBlock.includes('create.reset();'), true);
  assert.equal(createBlock.includes('form.resetFields();'), true);
  // 表单字段、校验、预演与失败提示完整保留。
  for (const marker of [
    'name="format"',
    'name="weightUnit"',
    'name="whitespace"',
    'name="hasHeader"',
    'name="sourceKeyFields"',
    'name="note"',
    'RULE_COLUMN_FIELDS.map',
    'rules={[{ required: true, message: copy.ruleSourceKeyRequired }]}',
    'onValuesChange={() => forceRender((count) => count + 1)}',
    '{create.error && <RequestError type="error" error={create.error} />}',
    'void message.success(copy.ruleCreated);',
    'await create.mutateAsync(ruleValuesToInput(ownerCode, result));',
  ]) {
    assert.equal(createBlock.includes(marker), true, marker);
  }
  // 规则 Drawer 随条件挂载立即卸载：显式回焦「新建规则」触发按钮。
  assert.equal(source.includes('onCreate={openRuleCreate}'), true);
  assert.equal(source.includes('<RuleCreateModal ownerCode={ownerCode} open={creatingRule} onClose={closeRuleCreate} />'), true);
  assert.equal(source.includes('ruleTrigger.current = document.activeElement;'), true);
  // 规则启用预演仍为 Modal（非本项范围，不误改）。
  const listStart = source.indexOf('function RuleList(');
  const listBlock = source.slice(listStart);
  assert.equal(listBlock.includes('<Modal'), true);
  assert.equal(listBlock.includes('catalog-rule-activate-dialog'), true);
  // A27 DuplicateRebuild：受控确认→锚定 Popconfirm，保动作词/取消不重建/错误可见可重试。
  const dupStart = source.indexOf('function DuplicateRebuild(');
  const dupBlock = source.slice(dupStart, source.indexOf('export function CatalogImportSection(', dupStart));
  assert.equal(dupBlock.includes('<Popconfirm'), true);
  assert.equal(dupBlock.includes('title="确认重建相同内容的版本？"'), true);
  assert.equal(
    dupBlock.includes('description="内容与已有版本一致。重建会保留一条新的版本历史，仍需另行发布；旧版本、当前目录与既有扫码记录不变。"'),
    true,
  );
  assert.equal(dupBlock.includes('okText="确认重建版本"'), true);
  assert.equal(dupBlock.includes('cancelText="不重建"'), true);
  assert.equal(dupBlock.includes('onConfirm={async () => {'), true);
  assert.equal(dupBlock.includes('onRebuilt(await rebuild.mutateAsync());'), true);
  assert.equal(dupBlock.includes('void message.error(errorMessage(caught));'), true);
  assert.equal(dupBlock.includes('onOpenChange={(next) => {'), true);
  assert.equal(dupBlock.includes('if (!next) restoreFocus();'), true);
  assert.equal(dupBlock.includes('trigger.current = event.currentTarget;'), true);
  assert.equal(dupBlock.includes('if (node?.isConnected) node.focus({ preventScroll: true });'), true);
  assert.equal(dupBlock.includes('modal.confirm'), false);
  assert.equal(dupBlock.includes('useLockedConfirm'), false);
  assert.equal(dupBlock.includes('正在重建'), true);
});

test('A22 vehicle-table：单车牌启停由 useLockedConfirm 改为锚定「更多」按钮的行内 Popconfirm，保动作词/取消不写/回焦/危险态', () => {
  const source = read('../src/features/master-data/vehicle-table.tsx');
  assert.equal(source.includes("import { Button, Dropdown, Input, Popconfirm, Select, Space, Tag, Typography } from 'antd';"), true);
  assert.equal(source.includes('useLockedConfirm'), false, '不再使用 useLockedConfirm');
  assert.equal(source.includes('confirm.confirm('), false);
  assert.equal(count(source, '<Popconfirm'), 1);
  for (const marker of [
    'const [pendingToggle, setPendingToggle] = useState<Vehicle | null>(null);',
    'open={Boolean(pendingForRow)}',
    'title={pendingForRow?.active ? t.confirmDisable : t.confirmEnable}',
    'description={row.plate}',
    'okText={pendingForRow?.active ? t.inactive : t.active}',
    'cancelText={t.cancel}',
    'okButtonProps={{ danger: pendingForRow?.active }}',
    'disabled={!pendingForRow}',
    'onConfirm={confirmToggle}',
    'onCancel={closeToggle}',
    'onOpenChange={(next) => {',
    'if (!next && pendingForRow) closeToggle();',
    '<span style={{ display: \'inline-flex\' }}>',
    'setPendingToggle(row);',
    '<Dropdown',
    'open={menuFor === row.id}',
    'loading={update.isPending && update.variables?.id === row.id}',
    'moreTrigger.current = event.currentTarget;',
    'if (node?.isConnected) node.focus({ preventScroll: true });',
  ]) {
    assert.equal(source.includes(marker), true, marker);
  }
  // 确认才写：confirmToggle 内唯一写链为原 update.mutate({id, active: !active})；取消只清 pending+回焦。
  assert.equal(source.includes('update.mutate({ id: target.id, active: !target.active });'), true);
  assert.equal(source.includes('update.mutateAsync'), false);
  const confirmStart = source.indexOf('const confirmToggle = () => {');
  const confirmBlock = source.slice(confirmStart, source.indexOf('const emptyNode', confirmStart));
  assert.equal(confirmBlock.includes('if (!pendingToggle || update.isPending) return;'), true, '锁定/防重复');
  assert.equal(count(confirmBlock, 'update.mutate('), 1);
  const closeStart = source.indexOf('const closeToggle = () => {');
  const closeBlock = source.slice(closeStart, confirmStart);
  assert.equal(closeBlock.includes('setPendingToggle(null);'), true);
  assert.equal(closeBlock.includes('update.mutate'), false, '取消/关闭不发请求');
  // 行内仍保留「编辑」入口与既有可访问名。
  assert.equal(source.includes('aria-label={rowActionLabel(t.edit, row.plate)}'), true);
  assert.equal(source.includes('aria-label={rowActionLabel(t.more, row.plate)}'), true);
});

test('A23 dictionary-panel：单行字典启停由 useLockedConfirm 改为锚定「更多」按钮的行内 Popconfirm，保提示/动作词/回焦', () => {
  const source = read('../src/features/master-data/dictionaries/dictionary-panel.tsx');
  assert.equal(source.includes('Popconfirm'), true);
  assert.equal(source.includes('useLockedConfirm'), false, '不再使用 useLockedConfirm');
  assert.equal(source.includes('confirm.confirm('), false);
  assert.equal(source.includes('autoFocusButton'), false, '不再有 Modal autoFocusButton');
  assert.equal(count(source, '<Popconfirm'), 1);
  for (const marker of [
    'const [pendingToggle, setPendingToggle] = useState<MasterOption | null>(null);',
    'open={Boolean(pendingForRow)}',
    'title={pendingForRow?.active ? t.confirmDisable(row.name) : t.confirmEnable(row.name)}',
    'description={pendingForRow?.active ? t.confirmDisableHint : t.confirmEnableHint}',
    'okText={pendingForRow?.active ? t.inactive : t.active}',
    'cancelText={t.cancel}',
    'disabled={!pendingForRow}',
    'onConfirm={confirmToggle}',
    'onCancel={closeToggle}',
    'onOpenChange={(next) => {',
    'if (!next && pendingForRow) closeToggle();',
    '<span style={{ display: \'inline-flex\' }}>',
    'setPendingToggle(row);',
    'open={menuFor === row.id}',
    'loading={update.isPending && update.variables?.id === row.id}',
    'moreTrigger.current = event.currentTarget;',
    'if (node?.isConnected) node.focus({ preventScroll: true });',
  ]) {
    assert.equal(source.includes(marker), true, marker);
  }
  assert.equal(source.includes('update.mutate({ id: target.id, active: !target.active });'), true);
  const closeStart = source.indexOf('function closeToggle() {');
  const confirmStart = source.indexOf('function confirmToggle() {');
  const closeBlock = source.slice(closeStart, confirmStart);
  assert.equal(closeBlock.includes('setPendingToggle(null);'), true);
  assert.equal(closeBlock.includes('update.mutate'), false, '取消/关闭不发请求');
  // 失败展示保留在表格下方；行内编辑入口与可访问名保留。
  assert.equal(source.includes('{update.error && ('), true);
  assert.equal(source.includes('aria-label={rowActionLabel(t.edit, row.name)}'), true);
  assert.equal(source.includes('aria-label={rowActionLabel(t.more, row.name)}'), true);
});

test('A24 sessions：单个本人会话撤销 modal.confirm→行内 Popconfirm（危险按钮/取消不撤销/当前会话跳转保持）', () => {
  const source = read('../src/features/identity/sessions.tsx');
  assert.equal(source.includes("import { App, Button, Popconfirm, Table, Tag, Typography } from 'antd';"), true);
  assert.equal(source.includes('modal.confirm'), false);
  assert.equal(source.includes('const { message } = App.useApp();'), true);
  assert.equal(count(source, '<Popconfirm'), 1);
  for (const marker of [
    'title={t.revokeConfirm}',
    'description={row.isCurrent ? t.revokeCurrent : t.revokeDetail}',
    'okText={t.revoke}',
    'cancelText={t.cancel}',
    'okButtonProps={{ danger: true }}',
    'onConfirm={() => revokeSession(row)}',
    'onOpenChange={(next) => {',
    'if (!next) restoreRevokeFocus();',
    'revokeTrigger.current = event.currentTarget;',
    'if (node?.isConnected) node.focus({ preventScroll: true });',
    'disabled={revoke.isPending}',
    'loading={revoke.isPending && revoke.variables === row.id}',
    'await revoke.mutateAsync(row.id);',
    'if (!row.isCurrent) void message.success(t.revoked);',
    '{revoke.error && <RequestError error={revoke.error} />}',
  ]) {
    assert.equal(source.includes(marker), true, marker);
  }
  // 失败被本地捕获（错误仍在卡片下方展示并可重试），不产生未处理拒绝。
  assert.match(source, /async function revokeSession\(row: AccountSession\) \{\s*try \{/);
  assert.equal((source.match(/revoke\.mutateAsync\(/g) ?? []).length, 1);
  // 无 modal 依赖：useApp 只取 message。
  assert.equal(source.includes('useApp();').valueOf(), true);
});

test('A25 handoff-clients：单条旧客户端归属 modal.confirm→锚定 Popconfirm（确认归属并记录审计/取消不写/禁用与失败保留）', () => {
  const source = read('../src/features/catalog/handoff-clients.tsx');
  assert.equal(source.includes('useLockedConfirm'), false);
  assert.equal(source.includes('modal.confirm'), false);
  assert.equal(source.includes("import { Alert, Button, Popconfirm, Select, Space } from 'antd';"), true);
  assert.equal(count(source, '<Popconfirm'), 1);
  for (const marker of [
    'title="确认此旧客户端属于所选已盘点设备？"',
    'description="必须核对设备及扫码记录；此操作仅登记设备归属，未收到的记录仍会阻止发布。"',
    'okText="确认归属并记录审计"',
    'cancelText="取消"',
    'onConfirm={async () => {',
    'if (!id) return;',
    'await command.mutateAsync({ id, action: \'clients\', body: { clientKey: c.clientKey } });',
    'onOpenChange={(next) => {',
    'if (!next) restoreFocus();',
    'trigger.current = event.currentTarget;',
    'disabled={!id}',
    'loading={command.isPending}',
    '关联已盘点设备',
    '{command.error && <RequestError type="error" error={command.error} />}',
    'data.clients.map((c) => (',
  ]) {
    assert.equal(source.includes(marker), true, marker);
  }
  assert.equal(source.includes('formCopy.submitting'), false, 'loading 由 Popconfirm/按钮承载，不再显示提交中文案');
});

test('A26 candidate-rebuild：单版本重建 useLockedConfirm→Popconfirm（确认重建候选/取消不重建/失败保留可重试）', () => {
  const source = read('../src/features/catalog/candidate-rebuild.tsx');
  assert.equal(source.includes("import { Button, Popconfirm } from 'antd';"), true);
  assert.equal(source.includes('useLockedConfirm'), false);
  assert.equal(source.includes('modal.confirm'), false);
  assert.equal(count(source, '<Popconfirm'), 1);
  for (const marker of [
    'title={copy.confirmRebuild}',
    'description={copy.rebuildHint}',
    'okText={copy.confirmRebuild}',
    'cancelText={copy.cancel}',
    'onConfirm={async () => {',
    'onCandidate(await rebuild());',
    'onOpenChange={(next) => {',
    'if (!next) restoreFocus();',
    'trigger.current = event.currentTarget;',
    'loading={rebuilding}',
    'disabled={rebuilding}',
    '{copy.rebuild}',
    '{rebuildError && <RequestError type="error" error={rebuildError} />}',
  ]) {
    assert.equal(source.includes(marker), true, marker);
  }
  assert.equal(source.includes('catch {'), true, '失败在下方 RequestError 展示，不产生未处理拒绝');
  const onConfirmStart = source.indexOf('onConfirm={async () => {');
  const onConfirmBlock = source.slice(onConfirmStart, source.indexOf('</Popconfirm>', onConfirmStart));
  assert.equal(count(onConfirmBlock, 'rebuild()'), 1);
});

test('A22–A27 单行轻确认范围：不再以 Modal/useLockedConfirm 做这六处单条确认；其余 Modal（非本项）不受影响', () => {
  // 与 O0 OVR-2/OVR-8 对应：这六处只改为 Popconfirm，保留轻确认，不改为无确认。
  const files = [
    '../src/features/master-data/vehicle-table.tsx',
    '../src/features/master-data/dictionaries/dictionary-panel.tsx',
    '../src/features/identity/sessions.tsx',
    '../src/features/catalog/handoff-clients.tsx',
    '../src/features/catalog/candidate-rebuild.tsx',
  ];
  for (const file of files) {
    const source = read(file);
    assert.equal(source.includes('<Popconfirm'), true, `${file} 应使用 Popconfirm`);
    assert.equal(source.includes('onConfirm='), true, `${file} 确认回调存在`);
    assert.equal(source.includes('Modal.confirm'), false, `${file} 不用静态 Modal.confirm`);
    assert.equal(/import \{[^}]*\bModal\b[^}]*\} from 'antd'/.test(source), false, `${file} 不再引入 Modal`);
  }
  // DuplicateRebuild 位于 import-section（同文件另保留规则启用 Modal）。
  const importSource = read('../src/features/catalog/import-section.tsx');
  assert.equal(importSource.includes('DuplicateRebuild'), true);
  assert.equal(importSource.includes('useLockedConfirm'), false);
  // O4b 写域内不新增库/依赖、不改打包配置（仅 import 既有 antd 组件）。
  assert.equal(importSource.includes('@ant-design/pro-components'), false);
});
