const DEFAULT_MESSAGES = {
  UNAUTHORIZED: '登录已过期，请重新登录',
  FORBIDDEN: '当前账号或端侧没有此项操作权限',
  CLIENT_NOT_ALLOWED: '当前端不支持此操作',
  ROLE_NOT_ALLOWED: '当前账号没有此项操作权限',
  ORIGIN_NOT_ALLOWED: '当前端不支持此操作',
  NETWORK_ERROR: '网络连接失败，结果未确认，请检查网络后核对或重试',
  TIMEOUT: '请求超时，结果未确认，请先核对作业清单',
  REQUEST_CANCELLED: '请求已取消',
  INVALID_RESPONSE: '服务返回格式异常，请稍后重试',
  HTTP_ERROR: '服务返回异常，请稍后重试',
  IDEMPOTENCY_CONFLICT: '该请求编号已用于不同内容，请刷新核对后再操作',
  CLIENT_KEY_CONFLICT: '该记录标识已用于不同的作业内容，请刷新核对后再提交',
  PENDING_ACTION_EXISTS: '有一笔结果未确认的作业，请先到本趟复核核对或重试原请求',
  REQUEST_BLOCKED: '当前环境无法发起请求，请稍后重试',
};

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
  return error.message || DEFAULT_MESSAGES[code] || '操作未完成，请稍后重试';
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
  createAppError,
  normalizeError,
  errorText,
  isCancelled,
  isUnauthorized,
  isOutcomeUnknown,
};
