import type { BrowserContext, Page } from '@playwright/test';
import { login } from '../../apps/api/src/features/auth/service';
import { e2eDatabase } from './inventory-helpers';

export type ServiceChannel = 'web' | 'pda' | 'miniapp';

const OWNER = 'owner';
const OWNER_PASSWORD = 'e2e-only-password';

/**
 * 服务级登录：直接调用产品 login() 生成真实会话行，不产生 POST /auth/login。
 * E2E 里只有 identity / AuthGate 等「登录本身」用例需要走 HTTP；其余用例用这里的会话。
 * 好处：不占 20 次/15 分钟的 HTTP 登录限流额度，也不会因改密/撤销连带其他用例。
 */
export async function serviceLogin(username: string, password: string, channel: ServiceChannel) {
  const db = e2eDatabase(); // 只允许随机、一次性的 e2e 测试库。
  try {
    return await login(db, { username, password, channel }, { username, traceId: `e2e-service-login-${channel}` });
  } finally {
    await db.close();
  }
}

export async function ownerServiceLogin(channel: ServiceChannel = 'web') {
  return serviceLogin(OWNER, OWNER_PASSWORD, channel);
}

export function sessionCookies(token: string): Parameters<BrowserContext['addCookies']>[0] {
  return [
    {
      name: 'wms_session',
      value: token,
      domain: '127.0.0.1',
      path: '/api',
      expires: -1,
      httpOnly: true,
      secure: false,
      sameSite: 'Strict',
    },
  ];
}

/** 把服务级会话注入浏览器上下文（等价于登录后的 Cookie 状态，但不发 HTTP 登录请求）。 */
export async function signInAs(
  page: Page,
  username: string,
  password = OWNER_PASSWORD,
  channel: ServiceChannel = 'web',
) {
  const session = await serviceLogin(username, password, channel);
  await page.context().addCookies(sessionCookies(session.token));
  return session;
}
