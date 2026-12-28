const { humanizeCopy } = require('./errors');

function describeRecoveryResult(result) {
  const state = result && result.state;
  if (state === 'received') {
    if (result.type === 'session') {
      return {
        tone: 'success',
        title: '已恢复上一笔作业',
        message: '已核对到上一笔操作已生效，并刷新为最新现场；继续前请核对当前车号、收货方与原行。',
      };
    }
    return {
      tone: result.pendingReview ? 'warning' : 'success',
      title: result.pendingReview ? '已登记，当前待核对' : '已登记',
      message: result.pendingReview
        ? '这条记录已登记，但当前标记为待核对，不计入本行已记，请等待网页端核实。'
        : '已记入本行，等待网页端确认实发。',
    };
  }
  if (state === 'history') {
    return {
      tone: 'info',
      title: '记录已撤回或已被替换',
      message: '该记录按历史保留，不会恢复为有效记录，也不计入本行已记。',
    };
  }
  if (state === 'resolved') {
    return {
      tone: 'success',
      title: '已确认撤回或替换结果',
      message: '目标记录已撤回或已被替换，本行记录已刷新。',
    };
  }
  if (state === 'applied') {
    if (result.saved) {
      return {
        tone: 'success',
        title: '数量调整已保存',
        message: result.replayed
          ? '已核对原保存已生效：本行选件重数量已保存；撤回或替换的记录保留历史，实发仍以网页端确认为准。'
          : '本行选件重数量已保存；撤回或替换的记录保留历史，实发仍以网页端确认为准。',
      };
    }
    return {
      tone: 'success',
      title: '换包已登记',
      message: '新记录已登记，原记录保留为已被替换；等待网页端确认实发，未扣减库存。',
    };
  }
  if (state === 'conflict') {
    return {
      tone: 'danger',
      title: '记录内容或目标状态冲突',
      message: humanizeCopy(result.message) || '同一记录的内容不一致或目标状态已变化，请核对本行记录，不要重复提交。',
    };
  }
  if (state === 'not_found') {
    return {
      tone: 'warning',
      title: '本趟记录中暂未查到该条',
      message: '本趟记录暂未显示这条，可以重试上一笔操作；系统不会重复生成记录。',
    };
  }
  if (state === 'not_applied') {
    return {
      tone: 'warning',
      title: '上一笔操作尚未生效',
      message: '可以重试上一笔操作；如已生效，只会返回原结果，不会重复登记。',
    };
  }
  if (state === 'needs_retry') {
    return {
      tone: 'warning',
      title: '结果仍未确认',
      message: '请重试上一笔操作；若已处理，只会返回原结果，不会重复登记。',
    };
  }
  if (state === 'unconfirmed') {
    return {
      tone: 'warning',
      title: '本趟记录暂未显示操作结果',
      message: '已收到响应，但本趟记录尚未显示目标状态，请稍后再次核对；请保留当前待确认提示。',
    };
  }
  if (state === 'needs_confirmation') {
    return {
      tone: 'warning',
      title: '已核对：上一笔未生效',
      message:
        '已核对到原趟发生变化，上一笔操作未执行。待确认提示仍保留，需由原账号在二次确认中明确确认后才能解除；取消不会改变提示、原趟或当前输入。',
    };
  }
  if (state === 'blocked') {
    return {
      tone: 'warning',
      title: '暂不能解除原提示',
      message: humanizeCopy(result.message) || '尚未核对到“原趟已变化且上一笔未执行”的明确结果，已保留待确认提示与原现场，请核对本趟记录或重试上一笔操作。',
    };
  }
  if (state === 'rejected') {
    if (result && result.reason === 'VERSION_CONFLICT') {
      return {
        tone: 'danger',
        title: '原保存未执行',
        message: '原保存未执行，本趟记录或目标已被其他操作更新，请刷新核对后重新调整。',
      };
    }
    return {
      tone: 'danger',
      title: '上一笔操作未通过',
      message: humanizeCopy(result.message) || '上一笔操作未通过，未登记有效记录；请核对原因后重新操作。',
    };
  }
  return {
    tone: 'info',
    title: '没有待确认的操作',
    message: '当前没有结果未确认的操作。',
  };
}

module.exports = { describeRecoveryResult };
