function describeRecoveryResult(result) {
  const state = result && result.state;
  if (state === 'received') {
    if (result.type === 'session') {
      return {
        tone: 'success',
        title: '原创建请求已执行（回执恢复）',
        message:
          '服务端按原请求编号与原文核对，返回原创建作业次结果；已清除本机待确认记录并刷新最新作业次与活动趟状态。继续作业前请核对当前现场。',
      };
    }
    return {
      tone: result.pendingReview ? 'warning' : 'success',
      title: result.pendingReview ? '服务端已收到，当前待核对' : '服务端已收到登记',
      message: result.pendingReview
        ? '服务端已收到该作业项，但当前标记为待核对，不计入有效作业量，等待网页端核实。'
        : '服务端已登记该作业项，等待 Web 确认实发；本操作未确认实发、未扣减库存。',
    };
  }
  if (state === 'history') {
    return {
      tone: 'info',
      title: '记录已撤回或已被替换',
      message: '该记录按历史保留，不会恢复为有效作业项，也不计入已登记作业量。',
    };
  }
  if (state === 'resolved') {
    return {
      tone: 'success',
      title: '服务端已确认目标状态',
      message: '目标作业项已撤回或已被替换，清单已刷新；未确认实发与库存未变化。',
    };
  }
  if (state === 'applied') {
    return {
      tone: 'success',
      title: '换包已登记',
      message: '新作业项已登记，原记录保留为已被替换；等待 Web 确认实发，未扣减库存。',
    };
  }
  if (state === 'conflict') {
    return {
      tone: 'danger',
      title: '记录内容或目标状态冲突',
      message: result.message || '同一记录标识对应的内容不一致或目标状态已变化，请核对清单；不要新建重复记录。',
    };
  }
  if (state === 'not_found') {
    return {
      tone: 'warning',
      title: '清单中暂未查到该记录',
      message: '清单未体现该记录，可使用原请求编号重试原请求；系统不会新造记录标识。',
    };
  }
  if (state === 'not_applied') {
    return {
      tone: 'warning',
      title: '原操作尚未在清单中生效',
      message: '可使用原请求编号重试原请求，服务端会按幂等结果处理；不会新造编号。',
    };
  }
  if (state === 'needs_retry') {
    return {
      tone: 'warning',
      title: '结果仍未确认',
      message: '请使用原请求编号重试原请求；若服务端已处理，会返回原结果，不会重复创建。',
    };
  }
  if (state === 'unconfirmed') {
    return {
      tone: 'warning',
      title: '清单暂未体现操作结果',
      message: '服务端已有响应但清单尚未显示目标状态，请稍后再次核对；系统保留原请求编号。',
    };
  }
  if (state === 'needs_confirmation') {
    return {
      tone: 'warning',
      title: '服务端已确认原请求未执行',
      message:
        '服务端已按原请求编号核对：原趟已变化且原请求未执行。待确认记录仍保留，需由原账号在二次确认弹窗中明确确认后才能解除；取消不会改变待确认记录、原趟身份或当前输入。',
    };
  }
  if (state === 'blocked') {
    return {
      tone: 'warning',
      title: '暂不能解除原请求',
      message: result.message || '尚无服务端明确未执行凭据，已保留原待确认记录与原现场，请核对清单或重试原请求。',
    };
  }
  if (state === 'rejected') {
    return {
      tone: 'danger',
      title: '原请求被服务端明确拒绝',
      message: result.message || '服务端已明确拒绝该原请求，未写入有效作业项；请核对原因后重新操作。',
    };
  }
  return {
    tone: 'info',
    title: '没有待确认的作业请求',
    message: '当前没有结果未确认的写请求。',
  };
}

module.exports = { describeRecoveryResult };
