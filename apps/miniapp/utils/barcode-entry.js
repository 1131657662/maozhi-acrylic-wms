const { REQUEST } = require('./constants');
const { presentDetail } = require('./present');
const { getPendingAction } = require('./pending-action');
const { describePendingAction } = require('./work-recovery');

/** 完整条码校验：只拒绝空/纯空白/超长；不 trim、不转大小写、不截断、不推断前缀。 */
function validateBarcodeInput(barcode) {
  if (typeof barcode !== 'string' || barcode.length === 0) return '请扫描或输入完整条码';
  if (!barcode.trim()) return '条码不能为空白，请输入完整条码';
  if (barcode.length > REQUEST.barcodeMaxLength) {
    return `条码过长，最多 ${REQUEST.barcodeMaxLength} 个字符，请核对完整条码`;
  }
  return '';
}

function presentLineContext(order, lineId) {
  if (!order || !Array.isArray(order.lines)) return null;
  const view = presentDetail(order, null);
  const line = view.lines.find((item) => item.id === lineId);
  if (!line) return null;
  return {
    orderNo: view.orderNo,
    statusLabel: view.statusLabel,
    statusTone: view.statusTone,
    lineLabel: `第 ${line.lineNo} 行`,
    productLabel: line.productLabel,
    measureModeLabel: line.measureModeLabel,
    isPieceWeight: line.isPieceWeight,
    planBatchText: line.planBatchText,
    planGradeText: line.planGradeText,
    contractNoText: line.contractNoText,
    memoText: line.memoText,
  };
}

function pendingView() {
  const pending = getPendingAction();
  if (!pending) return { pendingNotice: null, pendingAction: null };
  return {
    pendingAction: pending,
    pendingNotice: {
      text: describePendingAction(pending),
      type: pending.type,
      orderId: pending.orderId || '',
    },
  };
}

function sessionConfirmedMessage() {
  return {
    tone: 'success',
    title: '作业次已确认',
    message: '服务端已确认当前作业次；本包尚未提交登记，请再次点击“记录此包”。',
  };
}

module.exports = {
  validateBarcodeInput,
  presentLineContext,
  pendingView,
  sessionConfirmedMessage,
};
