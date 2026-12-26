/**
 * 独立运行时环境解析（P13-WX R4 §10.4）：
 * - 唯一依据 wx.getAccountInfoSync().miniProgram.envVersion；
 * - 仅接受合法值 develop / trial / release；
 * - 缺失、异常、未知值一律 fail-closed 按 release（非开发）处理，绝不默认开启开发能力。
 * 该模块只回答“当前运行环境”，不承载任何开发验证能力开关。
 */
const ENV_VERSIONS = ['develop', 'trial', 'release'];

function readEnvVersion() {
  try {
    if (typeof wx === 'undefined' || typeof wx.getAccountInfoSync !== 'function') return '';
    const info = wx.getAccountInfoSync();
    const miniProgram = info && info.miniProgram;
    const raw = miniProgram && miniProgram.envVersion;
    return typeof raw === 'string' ? raw : '';
  } catch (error) {
    return '';
  }
}

function normalizeEnvVersion(raw) {
  return ENV_VERSIONS.includes(raw) ? raw : 'release';
}

function getRuntimeEnv() {
  const raw = readEnvVersion();
  const known = ENV_VERSIONS.includes(raw);
  const envVersion = normalizeEnvVersion(raw);
  return {
    envVersion,
    rawEnvVersion: raw,
    known,
    isDevelop: envVersion === 'develop',
    isTrial: envVersion === 'trial',
    isRelease: envVersion === 'release',
  };
}

function isDevelopRuntime() {
  return getRuntimeEnv().isDevelop;
}

module.exports = {
  ENV_VERSIONS,
  readEnvVersion,
  normalizeEnvVersion,
  getRuntimeEnv,
  isDevelopRuntime,
};
