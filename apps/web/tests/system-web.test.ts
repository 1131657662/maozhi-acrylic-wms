import { strict as assert } from 'node:assert';
import test from 'node:test';
import type { MaintenanceHealth, ManagedAccount } from '@wms/contracts';
import { accountCountKind, accountListState } from '../src/features/accounts/account-list-state';
import { BACKUP_SUBVIEWS, DEFAULT_BACKUP_SUBVIEW, isBackupSubview } from '../src/features/maintenance/backup-subviews';
import { maintenanceCopy } from '../src/features/maintenance/copy';
import { summarizeHealth } from '../src/features/maintenance/health-summary';

const AT = '2026-12-17T00:00:00.000Z';

function account(username: string): ManagedAccount {
  return {
    username,
    displayName: null,
    role: 'operator',
    disabledAt: null,
    lastLoginAt: null,
    miniappAvailable: true,
    miniappBound: false,
    miniappLastLoginAt: null,
  };
}

function health(overrides: Partial<MaintenanceHealth> = {}): MaintenanceHealth {
  return {
    database: { status: 'ok', checkedAt: AT, source: '数据库连接', reason: null, latencyMs: 1.4 },
    disk: { status: 'ok', checkedAt: AT, source: '备份目录', reason: null, freeBytes: 10_000_000_000 },
    http: {
      status: 'unsupported',
      checkedAt: AT,
      source: '请求统计',
      reason: null,
      windowHours: 24,
      requests: null,
      errors: null,
      p95Ms: null,
    },
    messages: { at: AT, status: 'succeeded', reason: null },
    backup: {
      status: 'ok',
      checkedAt: AT,
      source: '最近备份',
      reason: null,
      latest: null,
      lastSuccessAt: AT,
      lastFailure: null,
      latestSchedule: null,
    },
    ...overrides,
  };
}

test('账号列表状态：加载中、失败、空列表、已有数据互斥', () => {
  assert.equal(accountListState({ isLoading: true, isError: false, accounts: undefined }), 'loading');
  assert.equal(accountListState({ isLoading: false, isError: true, accounts: undefined }), 'error');
  assert.equal(accountListState({ isLoading: false, isError: true, accounts: [account('owner')] }), 'error');
  assert.equal(accountListState({ isLoading: false, isError: false, accounts: [] }), 'empty');
  assert.equal(accountListState({ isLoading: false, isError: false, accounts: [account('owner')] }), 'ready');
  assert.equal(accountListState({ isLoading: false, isError: false, accounts: undefined }), 'loading');
  assert.equal(accountCountKind('loading'), 'loading');
  assert.equal(accountCountKind('error'), 'error');
  assert.equal(accountCountKind('empty'), 'count');
  assert.equal(accountCountKind('ready'), 'count');
});

test('健康总览：运行可用性与监控信息完整度分开，unsupported 不抬高故障或关注', () => {
  // 默认：数据库/磁盘/备份正常，HTTP 未接入、消息扫描成功 → 可用性正常，覆盖不完整但中性。
  assert.deepEqual(summarizeHealth(health()), { availability: 'ok', coverage: 'partial' });
  // 全部接入且正常 → 监控信息完整。
  assert.deepEqual(
    summarizeHealth(
      health({
        http: {
          status: 'ok',
          checkedAt: AT,
          source: '请求统计',
          reason: null,
          windowHours: 24,
          requests: 120,
          errors: 0,
          p95Ms: 12,
        },
      }),
    ),
    { availability: 'ok', coverage: 'complete' },
  );
  // 消息扫描失败/中断沿用关注语义。
  assert.equal(summarizeHealth(health({ messages: { at: AT, status: 'failed', reason: '超时' } })).coverage, 'attention');
  assert.equal(
    summarizeHealth(health({ messages: { at: AT, status: 'interrupted', reason: null } })).coverage,
    'attention',
  );
  // 消息扫描未执行算未接入（中性），不算故障或关注。
  assert.deepEqual(summarizeHealth(health({ messages: { at: null, status: 'unknown', reason: null } })), {
    availability: 'ok',
    coverage: 'partial',
  });
  // 消息扫描执行中与备份进行中表达检查中。
  assert.equal(summarizeHealth(health({ messages: { at: AT, status: 'running', reason: null } })).coverage, 'checking');
  assert.equal(
    summarizeHealth(health({ backup: { ...health().backup, status: 'pending', latest: null } })).coverage,
    'checking',
  );
  // 最近自动调度失败 → 关注，不改运行可用性。
  assert.deepEqual(
    summarizeHealth(
      health({
        backup: { ...health().backup, latestSchedule: { at: AT, status: 'failed', reason: '磁盘空间不足' } },
      }),
    ),
    { availability: 'ok', coverage: 'attention' },
  );
  // 备份检查 error、数据库 error 语义保持。
  assert.deepEqual(summarizeHealth(health({ backup: { ...health().backup, status: 'error', reason: '失败' } })), {
    availability: 'ok',
    coverage: 'error',
  });
  assert.equal(
    summarizeHealth(health({ database: { ...health().database, status: 'error', reason: '连接失败' } })).availability,
    'error',
  );
  // 磁盘检查中或未接入：未接入为中性，检查中表达检查中。
  assert.deepEqual(
    summarizeHealth(health({ disk: { ...health().disk, status: 'unsupported', freeBytes: null, reason: '未配置' } })),
    { availability: 'ok', coverage: 'partial' },
  );
  assert.equal(
    summarizeHealth(health({ disk: { ...health().disk, status: 'pending', freeBytes: null } })).availability,
    'checking',
  );
  assert.deepEqual(
    summarizeHealth(health({ http: { ...health().http, status: 'error', reason: '采集失败' } })),
    { availability: 'ok', coverage: 'attention' },
  );
});

test('健康文案：未接入中性、检查中与拆分后的两条结论', () => {
  assert.equal(maintenanceCopy.healthStatus.unsupported, '未接入');
  assert.equal(maintenanceCopy.healthStatus.pending, '检查中');
  assert.equal(maintenanceCopy.overall.availabilityLabel, '运行可用性');
  assert.equal(maintenanceCopy.overall.coverageLabel, '监控信息完整度');
  assert.equal(maintenanceCopy.overall.ok, '系统运行正常');
  assert.equal(maintenanceCopy.overall.coverage.partial, '监控信息不完整');
  assert.equal(maintenanceCopy.overall.coverage.complete, '监控信息完整');
});

test('备份子视图：默认任务，不引入 URL 参数', () => {
  assert.deepEqual([...BACKUP_SUBVIEWS], ['tasks', 'files', 'policy']);
  assert.equal(DEFAULT_BACKUP_SUBVIEW, 'tasks');
  assert.equal(isBackupSubview('tasks'), true);
  assert.equal(isBackupSubview('files'), true);
  assert.equal(isBackupSubview('policy'), true);
  assert.equal(isBackupSubview('backup?view=files'), false);
  assert.equal(maintenanceCopy.subviews.tasks, '任务');
});

test('高级维护文案：静态清单只作操作前提醒，不冒充服务端检查', () => {
  const advanced = maintenanceCopy.advanced;
  assert.equal(advanced.checkTitle, '操作前提醒（静态清单，需现场核验）');
  for (const banned of ['执行前检查', '未就绪', '缺一项都不能继续', '未确认']) {
    assert.equal(JSON.stringify(advanced).includes(banned), false, `不应保留旧文案：${banned}`);
  }
  assert.match(advanced.checkHint, /不实时读取服务状态/);
  assert.match(advanced.checkHint, /不作为准备完成凭证/);
  assert.match(advanced.checkHint, /服务端预检与确认门禁/);
  assert.match(advanced.footer, /页面提醒不作为准备完成凭证/);
  assert.equal(advanced.checks.length, 4);
  assert.equal(advanced.verify, '需现场核验');
});
