import { friendlyError, presentationFor } from '../../../api/errors';
import type { SwitchAction } from './copy';

/**
 * R1/F25·F26：库存切换动作失败按稳定业务码呈现（进行中/数据已变化/运行不存在/未升级等各自真实原因），
 * 不再把任意 409 都换成“未完成…请重试”。action 参数保留以兼容调用方与日志归属。
 */
export function switchActionError(error: unknown, _action?: SwitchAction): string {
  return presentationFor(friendlyError(error)).message;
}

/** 旧库未应用库存切换升级：只认稳定业务码，不把普通 409 当作未升级。 */
export function switchUnsupported(error: unknown): boolean {
  return friendlyError(error).code === 'BUCKET_SWITCH_UNSUPPORTED';
}
