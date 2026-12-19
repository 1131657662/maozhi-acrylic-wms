const { REQUEST } = require('./constants');
const { presentDetail } = require('./present');
const { getPendingAction } = require('./pending-action');
const { describePendingAction } = require('./work-recovery');
const { getSessionMeta } = require('./session');
const { presentSiteContext } = require('./work-context');
const { hasValidTripGuardEvidence } = require('./work-client');

/** 完整条码校验：只拒绝空/纯空白/超长；不 trim、不转大小写、不截断、不推断前缀。 */
function validateBarcodeInput(barcode) {
  if (typeof barcode !== 'string' || barcode.length === 0) return '请扫描或输入完整条码';
  if (!barcode.trim()) return '条码不能为空白，请输入完整条码';
  if (barcode.length > REQUEST.barcodeMaxLength) {
    return `条码过长，最多 ${REQUEST.barcodeMaxLength} 个字符，请核对完整条码`;
  }
  return '';
}

function presentLineContext(order, lineId, workList) {
  if (!order || !Array.isArray(order.lines)) return null;
  const view = presentDetail(order, null);
  const line = view.lines.find((item) => item.id === lineId);
  if (!line) return null;
  const site = presentSiteContext(order, workList);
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
    customerName: site.customerName,
    vehicleNo: site.vehicleNo,
    ownerName: site.ownerName,
    warehouseName: site.warehouseName,
    tripLabel: site.tripLabel,
  };
}

function currentActor() {
  const meta = getSessionMeta();
  return meta && typeof meta.username === 'string' ? meta.username : '';
}

function isOwner(action) {
  if (!action) return false;
  if (!action.actorUsername) return true;
  return action.actorUsername === currentActor();
}

/**
 * 待确认恢复视图：
 * - 原账号可见记录：pendingNotice + 核对/重试/隐藏按钮；
 * - 原账号隐藏后：pendingNotice=null、pendingHidden=true，提供始终可用的重新打开入口；
 * - 其他账号：只提示存在原账号待确认记录，不提供核对/重试/隐藏/恢复操作。
 */
function pendingView() {
  const pending = getPendingAction();
  if (!pending) {
    return {
      pendingNotice: null,
      pendingAction: null,
      pendingHidden: false,
      pendingCanRecover: false,
      pendingOtherAccount: false,
      pendingText: '',
      pendingReleasable: false,
    };
  }
  if (!isOwner(pending)) {
    return {
      pendingNotice: {
        text: describePendingAction(pending),
        type: pending.type,
        orderId: pending.orderId || '',
        otherAccount: true,
      },
      pendingAction: null,
      pendingHidden: false,
      pendingCanRecover: false,
      pendingOtherAccount: true,
      pendingText: '',
      pendingReleasable: false,
    };
  }
  if (pending.hidden === true) {
    return {
      pendingNotice: null,
      pendingAction: pending,
      pendingHidden: true,
      pendingCanRecover: true,
      pendingOtherAccount: false,
      pendingText: describePendingAction(pending),
      pendingReleasable: false,
    };
  }
  return {
    pendingNotice: {
      text: describePendingAction(pending),
      type: pending.type,
      orderId: pending.orderId || '',
    },
    pendingAction: pending,
    pendingHidden: false,
    pendingCanRecover: false,
    pendingOtherAccount: false,
    pendingText: describePendingAction(pending),
    // 仅服务端明确 409 未执行证据（tripGuardEvidence）可解除；超时/断网/500/快照变化不可。
    pendingReleasable: hasValidTripGuardEvidence(pending),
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
