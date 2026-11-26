import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate, setTimeout as delay } from 'node:timers/promises';
import { maintenanceFixture } from './maintenance-fixture.ts';
import { MaintenanceScheduler } from '../src/features/maintenance/scheduler.ts';

async function waitFor(predicate: () => boolean, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('等待调度轮次超时');
    await delay(10);
  }
}

test('B8c备份查询被阻塞时后续消息轮次仍能执行，关闭等待在途任务', async () => {
  const c = await maintenanceFixture();
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let scanned!: () => void;
  const firstScan = new Promise<void>((resolve) => {
    scanned = resolve;
  });
  let scannedAgain!: () => void;
  const secondScan = new Promise<void>((resolve) => {
    scannedAgain = resolve;
  });
  const get = c.db.get.bind(c.db);
  c.db.get = async (sql, values) => {
    if (sql.includes('MAX(finished_at)')) await held;
    return get(sql, values);
  };
  let scans = 0;
  const scheduler = new MaintenanceScheduler(
    c.service,
    () => new Date('2026-11-16T18:00:00Z'),
    async () => {
      if (++scans === 1) scanned();
      else scannedAgain();
    },
  );
  try {
    const first = scheduler.check();
    await firstScan;
    await setImmediate();
    const second = scheduler.check();
    await secondScan;
    assert.equal(scans, 2);
    release();
    await Promise.all([first, second, scheduler.stop()]);
  } finally {
    release();
    await scheduler.stop();
    await c.dispose();
  }
});

test('F09 仅通知调度按可配置间隔触发，停止后不再扫描', async () => {
  const c = await maintenanceFixture();
  let scans = 0;
  const scheduler = new MaintenanceScheduler(
    c.service,
    () => new Date('2026-11-16T18:00:00Z'),
    async () => {
      scans += 1;
    },
  );
  try {
    scheduler.startNotifications(15);
    await waitFor(() => scans >= 2, 2000);
    scheduler.stopNotifications();
    await scheduler.stop();
    const stopped = scans;
    await delay(80);
    assert.equal(scans, stopped);
    assert.ok(stopped >= 2);
  } finally {
    scheduler.stopNotifications();
    await scheduler.stop();
    await c.dispose();
  }
});
