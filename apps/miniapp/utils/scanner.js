const { createAppError } = require('./errors');

/**
 * 相机扫码封装：只返回完整条码原文（不 trim、不转大小写、不截断、不推断前缀）。
 * 用户取消或拒绝相机权限分别给出可读中文原因，页面保留手输入口。
 */
function scanBarcode() {
  return new Promise((resolve, reject) => {
    if (typeof wx === 'undefined' || typeof wx.scanCode !== 'function') {
      reject(createAppError('SCAN_UNAVAILABLE', '当前环境不支持相机扫码，请改用手输条码'));
      return;
    }
    let called = false;
    try {
      wx.scanCode({
        onlyFromCamera: true,
        scanType: ['barCode', 'qrCode', 'datamatrix', 'pdf417'],
        success(result) {
          if (called) return;
          called = true;
          const barcode = result && typeof result.result === 'string' ? result.result : '';
          if (!barcode) {
            reject(createAppError('SCAN_EMPTY', '未识别到完整条码，请重试或改用手输'));
            return;
          }
          resolve(barcode);
        },
        fail(error) {
          if (called) return;
          called = true;
          const message = String((error && error.errMsg) || '');
          if (/cancel/i.test(message)) {
            reject(createAppError('SCAN_CANCELLED', '已取消扫码，可重新扫码或改用手输条码'));
          } else if (/auth|deny|permission|授权|权限/i.test(message)) {
            reject(createAppError('CAMERA_DENIED', '相机权限未授权，请在设置中允许相机权限，或改用手输条码'));
          } else {
            reject(createAppError('SCAN_FAILED', '扫码失败，请重试或改用手输条码'));
          }
        },
      });
    } catch (error) {
      if (!called) reject(createAppError('SCAN_FAILED', '扫码失败，请重试或改用手输条码'));
    }
  });
}

module.exports = { scanBarcode };
