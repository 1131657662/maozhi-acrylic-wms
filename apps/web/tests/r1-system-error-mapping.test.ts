import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ApiError, presentationFor } from '../src/api/errors';
import { downloadBackup } from '../src/features/maintenance/download';
import { maintenanceDatabaseUnavailable, maintenanceErrorView } from '../src/features/maintenance/error-state';
import { isSessionMissingError, loginFailureMessage } from '../src/features/auth/session-error';
import { NUMBERING_FORBIDDEN_CODES, numberingForbiddenView } from '../src/features/configuration/numbering-state';

const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('R1/F25·F26 单据编号无权限只认稳定业务码（FORBIDDEN/ROLE_NOT_ALLOWED 等），取统一呈现而非固定泛化标题', () => {
  const legacyForbidden = new ApiError('无权查看编号规则', 403, 'trace-1', null, undefined, '/document-numbering', {
    code: 'FORBIDDEN',
    isWrite: false,
  });
  const view = numberingForbiddenView(legacyForbidden);
  assert.ok(view);
  assert.equal(view!.title, '没有执行此操作的权限');
  assert.equal(view!.reason, '当前账号或访问方式没有此操作权限，本次操作未执行。如需此权限，请联系管理员。');
  assert.doesNotMatch(view!.title, /无权查看编号规则/);
  assert.doesNotMatch(`${view!.title}${view!.reason}`, /trace-1|\/document-numbering/);

  for (const code of ['ROLE_NOT_ALLOWED', 'ACCOUNT_DISABLED', 'ORIGIN_NOT_ALLOWED', 'CLIENT_NOT_ALLOWED'] as const) {
    const denied = new ApiError('服务端说明原文', 403, '', null, undefined, '/document-numbering', { code, isWrite: false });
    const deniedView = numberingForbiddenView(denied);
    assert.ok(deniedView, `${code} 应是无权限`);
    assert.equal(deniedView!.title, '没有执行此操作的权限');
    assert.match(deniedView!.reason, /当前账号或访问方式没有此操作权限/);
    assert.doesNotMatch(deniedView!.reason, /服务端说明原文/);
  }
  assert.ok((NUMBERING_FORBIDDEN_CODES as readonly string[]).includes('FORBIDDEN'));

  // 不再按 HTTP 403 猜：未登记/非权限稳定码不进入“无权限结果页”，交给页面统一错误条按呈现层处理。
  const unknown403 = new ApiError('测试请求失败', 403, '', null, undefined, '/document-numbering', { code: 'TEST_ERROR' });
  assert.equal(numberingForbiddenView(unknown403), null);
  const legacyNoCode = new ApiError('测试请求失败', 403, '');
  assert.equal(numberingForbiddenView(legacyNoCode), null);
  const conflict = new ApiError('版本冲突', 409, '', null, undefined, '/document-numbering', { code: 'CONFLICT' });
  assert.equal(numberingForbiddenView(conflict), null);
  assert.equal(numberingForbiddenView(null), null);
  assert.equal(numberingForbiddenView(undefined), null);

  // 权限码即使不是 403 也按稳定码呈现为无权限（业务码优先于状态）。
  const oddStatus = new ApiError('', 422, '', null, undefined, '/document-numbering', { code: 'ROLE_NOT_ALLOWED' });
  assert.equal(numberingForbiddenView(oddStatus)?.title, '没有执行此操作的权限');
});

test('R1/F25·F26 系统维护错误统一取 presentation：健康数据库不可用按码识别，登录/重试动作不按 401 状态猜', () => {
  const dbDown = new ApiError('数据库连接异常', 503, '', null, undefined, '/maintenance/health', {
    code: 'MAINTENANCE_DATABASE_UNAVAILABLE',
    isWrite: false,
  });
  assert.equal(maintenanceDatabaseUnavailable(dbDown), true);
  assert.equal(maintenanceDatabaseUnavailable(new ApiError('服务不可用', 503, '', null, undefined, '/maintenance/health')), false);
  assert.equal(maintenanceDatabaseUnavailable(new ApiError('空', 500, '', null, undefined, '/maintenance/health', { code: 'INTERNAL_ERROR' })), false);
  const healthView = maintenanceErrorView(dbDown, '数据库连接异常，暂时无法检查当前健康状态');
  assert.equal(healthView.title, '数据库连接异常，暂时无法检查当前健康状态');
  assert.equal(healthView.alertType, 'error');
  assert.equal(healthView.login, false);
  assert.match(healthView.reason, /服务暂时不可用，请稍后重试；已显示内容可能不是最新。/);
  assert.doesNotMatch(healthView.reason, /数据库连接异常：/);

  const sessionExpired = new ApiError('登录已过期，请重新登录', 401, '', null, undefined, '/maintenance/jobs', {
    code: 'UNAUTHORIZED',
    isWrite: false,
  });
  const loginView = maintenanceErrorView(sessionExpired);
  assert.equal(loginView.login, true);
  assert.equal(loginView.title, '登录已过期，请重新登录');
  assert.doesNotMatch(loginView.title, /数据库/);

  const unknownWrite = new ApiError('SQL stack /x/secret', 500, 'trace-9', null, undefined, '/maintenance/backups', {
    code: 'INTERNAL_ERROR',
    isWrite: true,
  });
  const writeView = maintenanceErrorView(unknownWrite);
  assert.equal(writeView.alertType, 'warning');
  assert.equal(writeView.login, false);
  assert.equal(writeView.title, '操作结果暂时无法确认');
  assert.match(writeView.reason, /可能已生效，也可能尚未生效/);
  assert.doesNotMatch(writeView.reason, /SQL|secret|\/x|trace-9/);
  assert.doesNotMatch(writeView.reason, /未保存|不会重复|可重试/);

  const permissionView = maintenanceErrorView(
    new ApiError('仅管理员可用', 403, '', null, undefined, '/maintenance/jobs', { code: 'ROLE_NOT_ALLOWED', isWrite: false }),
  );
  assert.equal(permissionView.title, '没有执行此操作的权限');
  assert.equal(permissionView.alertType, 'error');
  assert.equal(permissionView.login, false);

  // 备份文件被拒下载：沿用既有业务标题（存量文案不改），真实不符点由统一呈现原因补充。
  const corruptView = maintenanceErrorView(
    new ApiError('备份文件大小或校验值不一致，已拒绝下载', 409, 'trace-3', null, undefined, '/maintenance/artifacts/x/download', {
      code: 'BACKUP_CORRUPT',
      isWrite: false,
    }),
  );
  assert.equal(corruptView.title, '备份文件缺失或检查不通过，已拒绝下载');
  assert.match(corruptView.reason, /备份文件大小或校验值不一致，已拒绝下载/);
  assert.doesNotMatch(corruptView.reason, /trace-3|未保存|不会重复/);
  const missingView = maintenanceErrorView(
    new ApiError('备份文件不存在或已过期', 404, '', null, undefined, '/maintenance/artifacts/x/download', {
      code: 'BACKUP_NOT_FOUND',
      isWrite: false,
    }),
  );
  assert.equal(missingView.title, '备份文件缺失或检查不通过，已拒绝下载');
  assert.match(missingView.reason, /备份文件不存在或已过期/);
});

test('R1/F25·F26 维护备份下载保留稳定业务码：BACKUP_* 走统一呈现，断网/超时归读取失败而非未保存/结果未知', async (t) => {
  const id = '11111111-1111-4111-8111-111111111111';
  const route = `/maintenance/artifacts/${id}/download`;
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  t.mock.method(globalThis, 'fetch', async () =>
    json(409, { code: 'BACKUP_CORRUPT', message: '备份文件完整性校验未通过', traceId: 'trace-1', data: null }),
  );
  await assert.rejects(downloadBackup(id), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, 'BACKUP_CORRUPT');
    assert.equal(error.status, 409);
    assert.equal(error.isWrite, false);
    assert.equal(error.outcome, undefined);
    assert.equal(error.requestPath, route);
    const view = presentationFor(error);
    assert.equal(view.title, '本次操作未执行');
    assert.match(view.reason, /备份文件完整性校验未通过/);
    assert.equal(view.outcome, undefined);
    assert.doesNotMatch(error.message, /已拒绝下载|trace-1|BACKUP_CORRUPT|\/maintenance\/artifacts/);
    assert.doesNotMatch(error.message, /未保存|不会重复|暂时无法确认/);
    return true;
  });
  t.mock.restoreAll();

  t.mock.method(globalThis, 'fetch', async () =>
    json(404, { code: 'BACKUP_NOT_FOUND', message: '备份文件不存在或已过期', traceId: 'trace-2', data: null }),
  );
  await assert.rejects(downloadBackup(id), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, 'BACKUP_NOT_FOUND');
    assert.equal(error.status, 404);
    assert.equal(error.presentation.readFailure, undefined);
    assert.match(error.message, /备份文件不存在或已过期/);
    assert.doesNotMatch(error.message, /trace-2|已拒绝下载/);
    return true;
  });
  t.mock.restoreAll();

  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('Failed to fetch');
  });
  await assert.rejects(downloadBackup(id), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, 'CLIENT_NETWORK');
    assert.equal(error.requestPath, route);
    assert.equal(error.isWrite, false);
    assert.equal(error.outcome, undefined);
    assert.equal(error.presentation.readFailure, true);
    assert.equal(error.presentation.title, '暂时无法读取');
    assert.match(error.message, /网络连接中断，请检查网络后重试；已显示内容可能不是最新。/);
    assert.doesNotMatch(error.message, /未保存|未提交成功|不会重复|操作结果暂时无法确认/);
    return true;
  });
  t.mock.restoreAll();

  t.mock.method(globalThis, 'fetch', async () => {
    throw new DOMException('timeout', 'TimeoutError');
  });
  await assert.rejects(downloadBackup(id), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.code, 'CLIENT_TIMEOUT');
    assert.equal(error.presentation.readFailure, true);
    assert.equal(error.presentation.title, '读取超时');
    return true;
  });
  t.mock.restoreAll();
});

test('R1/F25·F26 登录/会话按稳定业务码：用户名密码错误/锁定走统一呈现，会话缺失识别 UNAUTHORIZED/ACCOUNT_DISABLED，不把 403/409 误判为未登录', () => {
  const invalid = new ApiError('用户名或密码错误，请重新输入。', 401, '', null, undefined, '/auth/login', {
    code: 'INVALID_CREDENTIALS',
    isWrite: true,
  });
  assert.equal(loginFailureMessage(invalid, '登录失败，请重试'), '登录未成功：用户名或密码错误，请重新输入。');

  const locked = new ApiError('账号已锁定，请稍后再试', 429, '', { retryAfterSeconds: 900 }, undefined, '/auth/login', {
    code: 'ACCOUNT_LOCKED',
    isWrite: true,
  });
  const lockedText = loginFailureMessage(locked, '登录失败，请重试');
  assert.match(lockedText, /账号暂时锁定：请在 900 秒后重试，或联系管理员。/);
  assert.doesNotMatch(lockedText, /未保存|不会重复|账号已锁定，请稍后再试/);

  const disabled = new ApiError('账号已停用', 403, '', null, undefined, '/auth/login', {
    code: 'ACCOUNT_DISABLED',
    isWrite: true,
  });
  assert.equal(
    loginFailureMessage(disabled, '登录失败，请重试'),
    '没有执行此操作的权限：当前账号或访问方式没有此操作权限，本次操作未执行。如需此权限，请联系管理员。',
  );

  // 非 ApiError 不直出底层异常原文；未登记 500 写不承诺未保存/可重试。
  assert.equal(loginFailureMessage(new Error('SQL stack /x/secret'), '登录失败，请重试'), '登录失败，请重试');
  assert.equal(loginFailureMessage('raw string error', '登录失败，请重试'), '登录失败，请重试');
  const outage = new ApiError('数据库连接失败', 500, 'trace-x', null, undefined, '/auth/login', {
    code: 'INTERNAL_ERROR',
    isWrite: true,
  });
  const outageText = loginFailureMessage(outage, '登录失败，请重试');
  assert.match(outageText, /操作结果暂时无法确认/);
  assert.doesNotMatch(outageText, /数据库连接失败|trace-x|未保存|未提交成功|不会重复/);

  const session = (code: string, status = 401) =>
    new ApiError('登录状态已失效', status, '', null, undefined, '/auth/me', { code, isWrite: false });
  assert.equal(isSessionMissingError(session('UNAUTHORIZED')), true);
  assert.equal(isSessionMissingError(session('SESSION_NOT_FOUND', 404)), true);
  assert.equal(isSessionMissingError(session('ACCOUNT_DISABLED', 403)), true);
  assert.equal(isSessionMissingError(new ApiError('登录状态已失效', 401, '')), true);
  assert.equal(isSessionMissingError(session('ROLE_NOT_ALLOWED', 403)), false);
  assert.equal(isSessionMissingError(session('FORBIDDEN', 403)), false);
  assert.equal(isSessionMissingError(session('INTERNAL_ERROR', 500)), false);
  assert.equal(isSessionMissingError(new ApiError('', 409, '', null, undefined, '/auth/me', { code: 'CONFLICT' })), false);
  assert.equal(isSessionMissingError(new Error('network')), false);
});

test('R1/F25·F26 系统/账号/登录/维护/分析页源码核对：错误呈现走统一层，无 status/serverMessage 猜测与原样透传', () => {
  const login = source('features/auth/login.tsx');
  assert.match(login, /loginFailureMessage\(cause, t\.failed\)/);
  assert.doesNotMatch(login, /cause\.message/);

  const authKeys = source('features/auth/keys.ts');
  assert.match(authKeys, /isSessionMissingError\(error\)/);
  assert.doesNotMatch(authKeys, /status === 401/);
  const logout = source('features/auth/use-logout.ts');
  assert.match(logout, /isSessionMissingError\(error\)/);
  assert.doesNotMatch(logout, /status === 401/);

  const authGate = source('pages/AuthGate.tsx');
  assert.match(authGate, /<RequestError/);
  assert.doesNotMatch(authGate, /serverMessage|status ===/);
  const maintenancePage = source('pages/maintenance.tsx');
  assert.match(maintenancePage, /AuthGate/);
  const numberingPage = source('pages/system/document-numbering.tsx');
  assert.match(numberingPage, /<Navigate to=\{`\/configuration\?tab=numbering/);
  assert.doesNotMatch(numberingPage, /status ===|message|Result/);
  const accountsWrapper = source('pages/system/accounts.tsx');
  assert.match(accountsWrapper, /AuthGate/);

  const numberingRules = source('features/configuration/numbering-rules.tsx');
  assert.match(numberingRules, /numberingForbiddenView\(query\.error\)/);
  assert.match(numberingRules, /<Result status="403" title=\{forbiddenView\.title\} subTitle=\{forbiddenView\.reason\}/);
  assert.doesNotMatch(numberingRules, /status === 403|ApiError|t\.forbidden\}/);

  const errorNotice = source('features/maintenance/error-notice.tsx');
  assert.match(errorNotice, /maintenanceErrorView\(error, title\)/);
  assert.doesNotMatch(errorNotice, /info\.status === 401|info\.message|friendlyError/);
  const healthTab = source('features/maintenance/health-tab.tsx');
  assert.match(healthTab, /maintenanceDatabaseUnavailable\(healthError\)/);
  assert.doesNotMatch(healthTab, /status === 503/);
  const download = source('features/maintenance/download.ts');
  assert.match(download, /if \(!response\.ok\) await parseResponse\(route, z\.never\(\), response\)/);
  assert.match(download, /code: timeout \? 'CLIENT_TIMEOUT' : 'CLIENT_NETWORK'/);
  assert.doesNotMatch(download, /response\.status === 409|downloadRejected/);

  const dashboard = source('features/analysis/dashboard.tsx');
  assert.match(dashboard, /info\?\.code === 'OWNER_NOT_FOUND'/);
  assert.match(dashboard, /presentationFor\(info\)/);
  assert.doesNotMatch(dashboard, /isUnknownOwnerError|serverMessage|status === 403/);

  for (const path of [
    'features/system/accounts-page.tsx',
    'features/accounts/account-tab.tsx',
    'features/accounts/account-table.tsx',
    'features/accounts/create-account-drawer.tsx',
    'features/accounts/reset-password-modal.tsx',
    'features/accounts/role-modal.tsx',
  ]) {
    const text = source(path);
    assert.match(text, /RequestError/, `${path} 错误呈现应走 RequestError`);
    assert.doesNotMatch(text, /serverMessage|\.error\.status|error\.status ===/, `${path} 不应按状态或原文猜测`);
  }

  // 账号命令保持薄封装；错误码经统一 client/errors 进入呈现（不在页面二次映射）。
  const commands = source('features/accounts/commands.ts');
  assert.match(commands, /from '\.\.\/\.\.\/api\/client'/);
  assert.doesNotMatch(commands, /status|serverMessage|catch/);
});
