import type { ManagedAccount } from '@wms/contracts';

/**
 * P22：账号列表把加载中、请求失败、已加载空列表、已加载有数据分成互斥状态。
 * 错误优先于加载与空态，避免失败时同时出现「正在读取账号」或「暂无账号」。
 */
export type AccountListState = 'loading' | 'error' | 'empty' | 'ready';

export function accountListState(input: {
  isLoading: boolean;
  isError: boolean;
  accounts: ManagedAccount[] | undefined;
}): AccountListState {
  if (input.isError) return 'error';
  if (input.isLoading || input.accounts === undefined) return 'loading';
  return input.accounts.length === 0 ? 'empty' : 'ready';
}

/** 列表上方计数文案的语义：失败只报失败，加载只报读取中，不与空列表混淆。 */
export function accountCountKind(state: AccountListState): 'loading' | 'error' | 'count' {
  if (state === 'error') return 'error';
  if (state === 'loading') return 'loading';
  return 'count';
}
