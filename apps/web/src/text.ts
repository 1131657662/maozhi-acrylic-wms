/**
 * 旧版按 ErrorKind 的兜底文案（仍用于错误类别键与极少数兼容场景）。
 * R1/F25·F26 的用户可见标题/原因/动作统一由 `api/error-presentation.ts` 生成；
 * 写请求超时/断网/服务异常不再说“本次操作未完成”，读请求才是读取失败。
 */
export const errorCopy = {
  NETWORK: ['网络连接中断，请稍后重试', '重试'],
  UNAVAILABLE: ['服务暂时不可用，请稍后重试', '重试'],
  TIMEOUT: ['等待服务响应超时', '重试'],
  SERVER: ['服务暂时不可用，请稍后重试', '重试'],
  VALIDATION: ['填写内容需要检查', '检查填写内容'],
  CONFLICT: ['本次操作未执行', '刷新核对'],
  FORBIDDEN: ['没有执行此操作的权限', '联系管理员'],
  UNAUTHORIZED: ['登录已过期，请重新登录', '去登录'],
  NOT_FOUND: ['未找到相关记录', '返回列表'],
  DATA_INVALID: ['暂时无法读取', '重试'],
} as const;
export const errorUi = {
  kilograms: '千克',
  invalid: '请检查此项填写内容',
  /** 明确未执行的重复失败：提示联系管理员，不承诺不会重复。 */
  repeated: '如多次仍未成功，请联系管理员核对处理。',
  /** 结果未知的重复失败：不称失败、不承诺未保存。 */
  repeatedUnknown: '多次尝试仍未取得明确结果，请联系管理员并先核对相关单据或记录。',
};
export const WEB_REQUEST_TIMEOUT_MS = 30_000;
export const ERROR_DEDUPE_MS = 5_000;
export const ERROR_MAX_VISIBLE = 3;
export const ERROR_HISTORY_LIMIT = 100;
export const ERROR_SUPPORT_THRESHOLD = 3;
