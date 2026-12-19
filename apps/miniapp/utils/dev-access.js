const { getRuntimeEnv } = require('./runtime-env');

/**
 * 开发验证能力（P13-WX R4 §10.4）与运行时环境分离：
 * - 环境只由 runtime-env 的 envVersion 决定；此处的显式开关不是环境判定；
 * - 仅当 envVersion === 'develop' 且本机显式开启开发验证能力（storage 布尔 true）时可用；
 * - trial / release / 环境缺失异常时无论开关为何值一律不可用，不展示任何开发说明/入口；
 * - 受控开启方式（仅本地开发工具）：wx.setStorageSync('maozhi_dev_verification_enabled', true)
 *   后重进小程序；正式发布路径不读取、不展示该说明。
 */
const DEV_ACCESS_STORAGE_KEY = 'maozhi_dev_verification_enabled';

function isExplicitDevVerificationEnabled() {
  try {
    if (typeof wx === 'undefined' || typeof wx.getStorageSync !== 'function') return false;
    return wx.getStorageSync(DEV_ACCESS_STORAGE_KEY) === true;
  } catch (error) {
    return false;
  }
}

function getDevAccess() {
  const env = getRuntimeEnv();
  if (!env.isDevelop) {
    return {
      available: false,
      explicit: false,
      envVersion: env.envVersion,
      reason: 'not_develop',
    };
  }
  const explicit = isExplicitDevVerificationEnabled();
  if (!explicit) {
    return {
      available: false,
      explicit: false,
      envVersion: env.envVersion,
      reason: 'not_enabled',
    };
  }
  return {
    available: true,
    explicit: true,
    envVersion: env.envVersion,
    reason: 'develop_explicit',
  };
}

function isDevAvailable() {
  return getDevAccess().available;
}

module.exports = {
  DEV_ACCESS_STORAGE_KEY,
  isExplicitDevVerificationEnabled,
  getDevAccess,
  isDevAvailable,
};
