/**
 * 环境配置（P13-WX R4 §10.4）：只描述各运行环境的部署参数，不承载开发验证能力开关。
 * - develop 可使用本地 API；
 * - trial / release 必须填写正式 HTTPS 服务地址；正式 AppID/域名未提供（D6）前保持为空，
 *   缺失时由 resolveApiBase 抛出明确配置错误，绝不回落到本机 127.0.0.1/localhost；
 * - 正式环境地址不得是 localhost/127.0.0.1。AppSecret 只允许在受控服务端配置。
 */
const LOCAL_DEVELOPMENT_API_BASE = 'http://127.0.0.1:4311/api/v1';

const API_BASES = {
  develop: LOCAL_DEVELOPMENT_API_BASE,
  trial: '',
  release: '',
};

function isLoopbackBase(base) {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(String(base || '').trim());
}

/**
 * 纯函数：按环境选择 API base；非 develop 缺配置、非 HTTPS 或指向本机均视为明确配置错误。
 * @param {string} envVersion 合法值 develop/trial/release（未知一律按 release）
 * @param {object} [bases] 可选覆盖表，仅便于单测验证环境选择；运行时使用 API_BASES
 */
function resolveApiBase(envVersion, bases) {
  const table = bases && typeof bases === 'object' ? bases : API_BASES;
  const version = ['develop', 'trial', 'release'].includes(envVersion) ? envVersion : 'release';
  const raw = typeof table[version] === 'string' ? table[version].trim() : '';
  if (!raw) {
    const error = new Error(
      version === 'develop'
        ? '开发环境 API 地址未配置，请检查环境配置'
        : '当前正式环境尚未配置服务地址，请联系管理员完成环境配置后再使用',
    );
    error.code = 'API_BASE_NOT_CONFIGURED';
    error.envVersion = version;
    error.configError = true;
    throw error;
  }
  if (version !== 'develop') {
    if (isLoopbackBase(raw)) {
      const error = new Error('正式环境服务地址配置错误：不允许使用本机或回环地址');
      error.code = 'API_BASE_INVALID';
      error.envVersion = version;
      error.configError = true;
      throw error;
    }
    if (!/^https:\/\//i.test(raw)) {
      const error = new Error('正式环境服务地址配置错误：必须使用 HTTPS 地址');
      error.code = 'API_BASE_INVALID';
      error.envVersion = version;
      error.configError = true;
      throw error;
    }
  }
  return raw;
}

function getConfiguredApiBase() {
  const { getRuntimeEnv } = require('./utils/runtime-env');
  const env = getRuntimeEnv();
  return resolveApiBase(env.envVersion);
}

module.exports = {
  LOCAL_DEVELOPMENT_API_BASE,
  API_BASES,
  isLoopbackBase,
  resolveApiBase,
  getConfiguredApiBase,
};
