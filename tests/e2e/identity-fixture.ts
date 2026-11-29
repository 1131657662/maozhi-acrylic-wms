import { test as base, expect, type Page } from '@playwright/test';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { e2eDatabase } from './inventory-helpers';
import { serviceLogin, signInAs } from './session';

export const identityPassword = 'Identity-test-password-123';
export const identityNextPassword = 'Identity-next-password-456';
// 三端会话只验证「会话行/撤销」语义；渠道登录的 HTTP 契约由 API 测试覆盖，
// 这里用服务级登录，避免占用 E2E 的 HTTP 登录限流额度。
export async function mobileSession(username: string, channel: 'pda' | 'miniapp') {
  const session = await serviceLogin(username, identityPassword, channel);
  expect(session.channel).toBe(channel);
  expect(session.token).toBeTruthy();
  return session.token;
}
export async function signInIdentity(page: Page, username: string) {
  return signInAs(page, username, identityPassword);
}
export const test = base.extend<{ identityUser: string }>({
  identityUser: async ({}, use) => {
    const db = e2eDatabase();
    const username = `b8b-${randomUUID().slice(0, 8)}`;
    try {
      await db.run('INSERT INTO owner(username,password_hash) VALUES(?,?)', [
        username,
        await bcrypt.hash(identityPassword, 4),
      ]);
      await use(username);
    } finally {
      await db.close();
    }
  },
});

export async function loginIdentity(
  page: Page,
  username: string,
  {
    password = identityPassword,
    expectedUrl = '/me',
  }: { password?: string; expectedUrl?: '/me' | '/me?password=required' } = {},
) {
  await page.goto('/user/login?redirect=/me');
  await page.getByLabel('用户名', { exact: true }).fill(username);
  await page.getByLabel('密码', { exact: true }).fill(password);
  await page.getByRole('button', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL(expectedUrl);
  await expect(page.getByRole('heading', { name: '个人中心', exact: true })).toBeVisible();
}

export async function fillPasswords(page: Page, oldPassword = identityPassword, newPassword = identityNextPassword) {
  await page.getByLabel('原密码', { exact: true }).fill(oldPassword);
  await page.getByLabel('新密码', { exact: true }).fill(newPassword);
  await page.getByLabel('确认新密码', { exact: true }).fill(newPassword);
}
