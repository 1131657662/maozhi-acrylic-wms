function describeRecoveryResult(result) {
  const state = result && result.state;
  if (state === 'received') {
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
  return {
    tone: 'info',
    title: '没有待确认的作业请求',
    message: '当前没有结果未确认的写请求。',
  };
}

module.exports = { describeRecoveryResult };
