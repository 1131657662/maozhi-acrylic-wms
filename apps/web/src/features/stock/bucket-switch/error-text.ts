import { friendlyError } from '../../../api/errors';
import { switchCopy, type SwitchAction } from './copy';

/** 写操作的 409 在页面层换成动作相关中文提示；422 等校验提示沿用服务端业务文案。 */
export function switchActionError(error: unknown, action: SwitchAction): string {
  const info = friendlyError(error);
  if (info.status === 409) return switchCopy.actionError[action];
  if (info.status === 404) return switchCopy.notFound;
  return info.message;
}

/** 可切 cell / 运行列表的 409 只表示旧库未应用切换迁移（fail closed），不是单据冲突。 */
export function switchUnsupported(error: unknown): boolean {
  return friendlyError(error).status === 409;
}
