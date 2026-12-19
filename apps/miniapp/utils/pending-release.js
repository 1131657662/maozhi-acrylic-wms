const workClient = require('./work-client');
const { getPendingAction } = require('./pending-action');
const { errorText } = require('./errors');

/**
 * 统一的解除二次确认（所有页面/入口共用，不得各自另写确认或绕过）：
 * - 只在原账号、原动作/原 key、合法 409 明确未执行证据、当前 pending 未变时才会被调用；
 * - 取消不改变 pending、原冻结现场与当前输入；
 * - 确认后才由 work-client.resolveTripChangedPending 再做一次核心安全校验并清理本机待确认记录。
 */
const RELEASE_CONFIRM = Object.freeze({
  title: '解除未提交的原请求',
  content:
    '服务端已按原请求编号核对：原趟已变化，原请求未被服务端执行。解除只清除本机这一笔待确认记录，不会删除服务端记录、不会确认实发或扣减库存。取消将保留原请求、原趟身份与当前输入；解除后需重新确认当前现场。',
  confirmText: '核对并解除',
  cancelText: '继续保留',
});

function showReleaseConfirm() {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (confirmed) => {
      if (settled) return;
      settled = true;
      resolve(Boolean(confirmed));
    };
    try {
      wx.showModal(
        Object.assign({}, RELEASE_CONFIRM, {
          success: (res) => finish(res && res.confirm),
          fail: () => finish(false),
        }),
      );
    } catch (error) {
      finish(false);
    }
  });
}

/**
 * 显式“解除原请求”入口（scan/manual/bucket/review/mine 共用）：
 * 先做统一安全校验（不通过不弹窗、不清理），再经统一二次确认，确认后才调用核心解除。
 */
async function releasePendingConfirmed() {
  const pending = getPendingAction();
  if (!pending) return { state: 'none', released: false, cancelled: false };
  const safety = workClient.inspectPendingRelease(pending);
  if (!safety.ok) {
    return {
      state: 'blocked',
      released: false,
      cancelled: false,
      blocked: true,
      code: safety.code,
      message: safety.message,
      action: pending,
    };
  }
  const confirmed = await showReleaseConfirm();
  if (!confirmed) {
    return {
      state: 'cancelled',
      released: false,
      cancelled: true,
      action: pending,
      message: '已取消解除，原待确认请求、原趟身份与当前输入均已保留。',
    };
  }
  // 确认弹窗期间 pending 若被替换/变化，由核心按 expectedAction 拒绝清理（不误删新请求）。
  return workClient.resolveTripChangedPending(pending);
}

/**
 * 直接“重新确认现场”前的统一顺序（页面不得绕过）：
 * 1) 先核对原请求（createSession 同键重放；item 先原会话核对、必要时同键重放）；
 * 2) 已成功/已历史/已被展开终态 → 走恢复展示并清 pending（非解除）；
 * 3) 仍待确认且存在合法 409 证据 → 弹同一个二次确认；取消则全部保留；
 * 4) 确认后才调用核心解除；无证据/仍匹配/冲突/读失败 → 停止并保留原现场。
 * 返回 { cleared, cancelled?, blocked?, releaseResult?, recoveryResult?, message? }。
 */
async function reconcilePendingForReconfirm() {
  if (!getPendingAction()) return { cleared: true };
  let verify = null;
  try {
    verify = await workClient.verifyPendingAction();
  } catch (error) {
    if (error && error.code === 'PENDING_ACTOR_MISMATCH') throw error;
    return {
      cleared: false,
      blocked: true,
      error: error || null,
      message: errorText(error),
    };
  }
  if (!verify || verify.state === 'none') return { cleared: true, recoveryResult: verify || null };
  if (['received', 'history', 'resolved', 'applied', 'rejected'].includes(verify.state)) {
    return { cleared: true, recoveryResult: verify };
  }
  if (verify.state === 'conflict') {
    return {
      cleared: false,
      blocked: true,
      conflict: true,
      result: verify,
      message: verify.message || '原请求内容或目标状态冲突，未解除；请先核对清单。',
    };
  }
  const pendingNow = getPendingAction();
  if (!pendingNow) return { cleared: true, recoveryResult: verify };
  const safety = workClient.inspectPendingRelease(pendingNow);
  if (!safety.ok) {
    return {
      cleared: false,
      blocked: true,
      result: verify,
      code: safety.code,
      message: verify.message || safety.message,
    };
  }
  const confirmed = await showReleaseConfirm();
  if (!confirmed) {
    return {
      cleared: false,
      blocked: false,
      cancelled: true,
      action: pendingNow,
      message: '已取消解除，原待确认请求、原趟身份与当前输入均已保留。',
    };
  }
  try {
    const releaseResult = await workClient.resolveTripChangedPending(pendingNow);
    return {
      cleared: Boolean(releaseResult && (releaseResult.released || releaseResult.state === 'none')),
      releaseResult,
    };
  } catch (error) {
    return {
      cleared: false,
      blocked: true,
      error,
      message: errorText(error),
    };
  }
}

module.exports = {
  RELEASE_CONFIRM,
  showReleaseConfirm,
  releasePendingConfirmed,
  reconcilePendingForReconfirm,
};
