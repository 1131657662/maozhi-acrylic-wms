const DEFAULT_MESSAGES = {
  UNAUTHORIZED: '登录已过期，请重新登录',
  FORBIDDEN: '当前账号或端侧没有此项操作权限',
  CLIENT_NOT_ALLOWED: '当前端不支持此操作',
  ROLE_NOT_ALLOWED: '当前账号没有此项操作权限',
  ORIGIN_NOT_ALLOWED: '当前端不支持此操作',
  NETWORK_ERROR: '网络连接失败，结果未确认，请检查网络后核对或重试',
  TIMEOUT: '请求超时，结果未确认，请先核对本趟记录',
  REQUEST_CANCELLED: '请求已取消',
  INVALID_RESPONSE: '服务返回格式异常，请稍后重试',
  HTTP_ERROR: '服务返回异常，请稍后重试',
  IDEMPOTENCY_CONFLICT: '这次提交与已有内容不一致，请刷新核对后再操作',
  CLIENT_KEY_CONFLICT: '这次提交与已有记录内容不一致，请刷新核对后再提交',
  PENDING_ACTION_EXISTS: '有一笔结果未确认的作业，请先核对结果或重试上一笔操作',
  REQUEST_BLOCKED: '当前环境无法发起请求，请稍后重试',
};

// 仅用于展示：把接口可能返回的内部用语换成现场业务短句；不改变错误码、判定或重试/解除语义。
const COPY_RULES = [
  [/该条码已在本次作业清单中/g, '该条码已在本趟记录中'],
  [/该条码已在本次出库单的其他作业次登记/g, '该条码已在本单的其他趟登记'],
  [/该作业项已撤回或已被替换，请刷新清单/g, '该记录已撤回或已被替换，请刷新本趟记录'],
  [/作业清单已被其他端修改，请刷新核对后再保存/g, '本趟记录已发生变化，请刷新核对后再操作'],
  [/该出库单已发货或已关闭，作业清单只读/g, '该出库单已发货或已关闭，本趟记录只读'],
  [/本次作业清单已满，请先保存清点结果/g, '本趟记录已满，请先保存清点结果'],
  [/本次作业已结束，请开新作业次/g, '本次作业已结束，请重新确认现场后再试'],
  [/该记录标识已用于不同的作业内容，请刷新核对后再提交/g, '这次提交与已有内容不一致，请刷新核对后再提交'],
  [/原作业趟次已变化（可能已换车、换趟或已确认\/取消），请刷新核对后重新确认/g, '原趟已变化，请核对当前现场后重新确认'],
  [/该包已登记在本单作业清单/g, '该包已登记在本趟记录中'],
];

function humanizeCopy(text) {
  let value = typeof text === 'string' ? text : '';
  COPY_RULES.forEach(([pattern, replacement]) => {
    value = value.replace(pattern, replacement);
  });
  return value
    .replace(/新造记录标识/g, '新的提交内容')
    .replace(/原待确认请求/g, '上一笔未确认操作')
    .replace(/待确认请求/g, '待确认的操作')
    .replace(/作业身份/g, '本趟信息')
    .replace(/作业清单/g, '本趟记录')
    .replace(/作业项/g, '记录')
    .replace(/作业次/g, '本趟')
    .replace(/服务端/g, '系统')
    .replace(/幂等/g, '重复提交')
    .replace(/写入/g, '登记')
    .replace(/原文/g, '原内容')
    .replace(/正文/g, '内容')
    .replace(/记录标识/g, '提交内容')
    .replace(/请求编号/g, '核对信息')
    .replace(/UUID/g, '记录编号');
}

function createAppError(code, message, extra) {
  const normalizedCode = code || 'HTTP_ERROR';
  const error = new Error(message || DEFAULT_MESSAGES[normalizedCode] || '操作未完成，请稍后重试');
  error.code = normalizedCode;
  if (extra && typeof extra === 'object') Object.assign(error, extra);
  return error;
}

function normalizeError(error) {
  if (error && typeof error === 'object') {
    if (typeof error.code !== 'string') error.code = 'HTTP_ERROR';
    if (typeof error.message !== 'string' || !error.message) {
      error.message = DEFAULT_MESSAGES[error.code] || '操作未完成，请稍后重试';
    }
    return error;
  }
  return createAppError('HTTP_ERROR', typeof error === 'string' && error ? error : '操作未完成，请稍后重试');
}

function errorText(error) {
  if (!error) return '操作未完成，请稍后重试';
  const code = error.code;
  if (code === 'NETWORK_ERROR') return DEFAULT_MESSAGES.NETWORK_ERROR;
  if (code === 'TIMEOUT') return DEFAULT_MESSAGES.TIMEOUT;
  if (code === 'REQUEST_CANCELLED') return DEFAULT_MESSAGES.REQUEST_CANCELLED;
  if (code && DEFAULT_MESSAGES[code] && (!error.message || error.message === DEFAULT_MESSAGES[code])) {
    return DEFAULT_MESSAGES[code];
  }
  return humanizeCopy(error.message || DEFAULT_MESSAGES[code] || '操作未完成，请稍后重试');
}

function isCancelled(error) {
  return Boolean(error && error.code === 'REQUEST_CANCELLED');
}

function isUnauthorized(error) {
  return Boolean(error && (error.code === 'UNAUTHORIZED' || error.status === 401));
}

function isOutcomeUnknown(error) {
  if (!error) return false;
  if (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT') return true;
  if (error.code === 'TRANSACTION_OUTCOME_UNKNOWN') return true;
  if (typeof error.status === 'number' && error.status >= 500) return true;
  return false;
}

module.exports = {
  DEFAULT_MESSAGES,
  humanizeCopy,
  createAppError,
  normalizeError,
  errorText,
  isCancelled,
  isUnauthorized,
  isOutcomeUnknown,
};
