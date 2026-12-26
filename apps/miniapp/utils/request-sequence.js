/**
 * 页面级请求序号闸门：只接受最后一次发起的响应，旧响应直接丢弃。
 * 与 request.js 的 taskKey 取消互为兜底：即使底层 abort 未及时回调，也不会覆盖新条件的结果。
 */
function createRequestGate() {
  let current = 0;
  return {
    begin() {
      current += 1;
      return current;
    },
    isCurrent(ticket) {
      return ticket === current;
    },
    invalidate() {
      current += 1;
    },
  };
}

module.exports = { createRequestGate };
