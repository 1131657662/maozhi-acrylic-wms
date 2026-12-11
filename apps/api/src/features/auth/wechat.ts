import { createHmac } from 'node:crypto';
import { MINIAPP_TEXT } from '@wms/contracts';
import { AppError } from '../../shared/errors.ts';

/** 测试可注入的 code2Session 替身；生产实现不暴露 AppSecret。 */
export interface WechatSessionClient {
  code2Session(code: string): Promise<string>;
}

export interface WechatRuntime {
  appid: string;
  hmacKey: string;
  client: WechatSessionClient;
}

const CODE2SESSION_TIMEOUT_MS = 10_000;

function unavailable(): AppError {
  return new AppError('WECHAT_UNAVAILABLE', MINIAPP_TEXT.unavailable, 503);
}

export function createWechatHttpClient(appid: string, secret: string): WechatSessionClient {
  return {
    async code2Session(code: string): Promise<string> {
      const url = new URL('https://api.weixin.qq.com/sns/jscode2session');
      url.searchParams.set('appid', appid);
      url.searchParams.set('secret', secret);
      url.searchParams.set('js_code', code);
      url.searchParams.set('grant_type', 'authorization_code');
      let response: Response;
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(CODE2SESSION_TIMEOUT_MS) });
      } catch {
        // 超时、DNS、TLS 等上游问题统一 503；不向调用方泄露上游错误原文。
        throw unavailable();
      }
      if (!response.ok) throw unavailable();
      let body: { openid?: unknown; errcode?: unknown };
      try {
        body = (await response.json()) as { openid?: unknown; errcode?: unknown };
      } catch {
        throw unavailable();
      }
      const errcode = Number(body.errcode ?? 0);
      if (errcode === 40029 || errcode === 40163)
        throw new AppError('WECHAT_CODE_INVALID', MINIAPP_TEXT.codeInvalid, 401);
      if (errcode !== 0 || typeof body.openid !== 'string' || body.openid.length === 0) throw unavailable();
      return body.openid;
    },
  };
}

/** 三个变量齐全才视为已配置；缺任意一个返回 null，接口 503 WECHAT_NOT_CONFIGURED。 */
export function wechatRuntimeFromEnv(env: NodeJS.ProcessEnv = process.env): WechatRuntime | null {
  const appid = env.WECHAT_APPID?.trim();
  const secret = env.WECHAT_APPSECRET?.trim();
  const hmacKey = env.WECHAT_OPENID_HMAC_KEY?.trim();
  if (!appid || !secret || !hmacKey) return null;
  return { appid, hmacKey, client: createWechatHttpClient(appid, secret) };
}

export function openidHash(runtime: WechatRuntime, openid: string): string {
  return createHmac('sha256', runtime.hmacKey).update(`${runtime.appid}:${openid}`).digest('hex');
}
