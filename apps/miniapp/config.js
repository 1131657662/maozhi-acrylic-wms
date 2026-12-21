/**
 * 环境配置（P13-WX R4 §10.4）：只描述各运行环境的部署参数，不承载开发验证能力开关。
 * - develop 可使用本地 API；
 * - trial / release 必须填写正式 HTTPS 服务地址；正式 AppID/域名未提供（D6）前保持为空，
 *   缺失时由 resolveApiBase 抛出明确配置错误，绝不回落到本机 127.0.0.1/localhost；
 * - 正式环境地址不得是完整回环范围（IPv4 127.0.0.0/8、IPv6 ::1 及映射/兼容形式、localhost 规范化）、
 *   也不得是未指定地址（0.0.0.0/::）。AppSecret 只允许在受控服务端配置。
 */
const LOCAL_DEVELOPMENT_API_BASE = 'http://127.0.0.1:4311/api/v1';

const API_BASES = {
  develop: LOCAL_DEVELOPMENT_API_BASE,
  trial: '',
  release: '',
};

/** 解析 IPv4 四段十进制（仅用于 IPv6 内嵌 IPv4，不接受缩写/八进制）。 */
function parseIPv4Dotted(text) {
  const parts = String(text).split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function parseIPv6(text) {
  const source = String(text || '').toLowerCase();
  if (!source || /[^0-9a-f:.]/.test(source)) return null;
  const doubleAt = source.indexOf('::');
  if (doubleAt >= 0 && source.indexOf('::', doubleAt + 1) >= 0) return null;
  const parseSection = (section) => {
    if (!section) return [];
    const parts = section.split(':');
    const out = [];
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i];
      if (!part) return null;
      if (part.indexOf('.') >= 0) {
        if (i !== parts.length - 1) return null;
        const v4 = parseIPv4Dotted(part);
        if (v4 === null) return null;
        out.push(Math.floor(v4 / 65536), v4 % 65536);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
        out.push(parseInt(part, 16));
      }
    }
    return out;
  };
  if (doubleAt >= 0) {
    const head = parseSection(source.slice(0, doubleAt));
    const tail = parseSection(source.slice(doubleAt + 2));
    if (!head || !tail || head.length + tail.length >= 8) return null;
    return head.concat(new Array(8 - head.length - tail.length).fill(0), tail);
  }
  const groups = parseSection(source);
  return groups && groups.length === 8 ? groups : null;
}

function parseIPv4Number(part) {
  if (/^0x[0-9a-f]+$/i.test(part)) {
    const value = parseInt(part.slice(2), 16);
    return Number.isSafeInteger(value) ? value : null;
  }
  if (/^0[0-7]+$/.test(part)) {
    const value = parseInt(part, 8);
    return Number.isSafeInteger(value) ? value : null;
  }
  if (/^\d+$/.test(part)) {
    const value = parseInt(part, 10);
    return Number.isSafeInteger(value) ? value : null;
  }
  return null;
}

/**
 * 按 inet_aton / WHATWG URL 的数值主机规则解析 IPv4（含 127.1、0x7f000001、2130706433 等别名），
 * 避免正式环境把回环/未指定地址的别名当作普通域名放行。不是数值形式返回 null。
 */
function parseIPv4Host(host) {
  if (!/^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+)){0,3}$/i.test(host)) return null;
  const parts = host.split('.').map(parseIPv4Number);
  if (parts.some((value) => value === null)) return null;
  if (parts.length === 4) {
    if (parts.some((value) => value > 255)) return null;
    return ((parts[0] * 256 + parts[1]) * 256 + parts[2]) * 256 + parts[3];
  }
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (parts[i] > 255) return null;
  }
  const remainingBytes = 5 - parts.length;
  if (parts[parts.length - 1] > Math.pow(256, remainingBytes) - 1) return null;
  let value = 0;
  for (let i = 0; i < parts.length - 1; i += 1) value = value * 256 + parts[i];
  value = value * Math.pow(256, remainingBytes) + parts[parts.length - 1];
  return Number.isSafeInteger(value) ? value : null;
}

function parseBaseUrl(base) {
  if (typeof base !== 'string') return null;
  const raw = base.trim();
  if (!raw || /[\s\u0000-\u001f\u007f]/.test(raw)) return null;
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/([^/?#]*)(?:[/?#][\s\S]*)?$/.exec(raw);
  if (!match) return null;
  const scheme = match[1].toLowerCase();
  const authority = match[2];
  if (!authority || authority.indexOf('\\') >= 0 || hostPortEndsWithEmptyPort(authority)) return null;
  let hostPort = authority;
  const at = authority.lastIndexOf('@');
  if (at >= 0) {
    if (!authority.slice(0, at)) return null;
    hostPort = authority.slice(at + 1);
  }
  let host = '';
  let port = '';
  if (hostPort.charAt(0) === '[') {
    const close = hostPort.indexOf(']');
    if (close < 0) return null;
    host = hostPort.slice(0, close + 1);
    const after = hostPort.slice(close + 1);
    if (after) {
      if (after.charAt(0) !== ':') return null;
      port = after.slice(1);
    }
  } else {
    const colon = hostPort.indexOf(':');
    if (colon >= 0) {
      if (hostPort.indexOf(':', colon + 1) >= 0) return null;
      host = hostPort.slice(0, colon);
      port = hostPort.slice(colon + 1);
    } else {
      host = hostPort;
    }
  }
  if (!host) return null;
  if (port !== '' && (!/^\d{1,5}$/.test(port) || Number(port) > 65535)) return null;

  let normalizedHost = '';
  let ipv4 = null;
  let ipv6 = null;
  if (host.charAt(0) === '[') {
    if (host.charAt(host.length - 1) !== ']') return null;
    let inner = host.slice(1, -1).toLowerCase();
    const zoneAt = inner.indexOf('%');
    if (zoneAt >= 0) inner = inner.slice(0, zoneAt);
    ipv6 = parseIPv6(inner);
    if (!ipv6) return null;
    normalizedHost = `[${inner}]`;
  } else {
    let decoded = host;
    if (decoded.indexOf('%') >= 0) {
      try {
        decoded = decodeURIComponent(decoded);
      } catch (error) {
        return null;
      }
    }
    normalizedHost = decoded.toLowerCase().replace(/\.+$/, '');
    if (!normalizedHost || normalizedHost.indexOf('%') >= 0) return null;
    if (/^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+)){0,3}$/i.test(normalizedHost)) {
      ipv4 = parseIPv4Host(normalizedHost);
      if (ipv4 === null) return null;
    } else if (
      !/^[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?(?:\.[a-z0-9_](?:[a-z0-9_-]*[a-z0-9_])?)*$/.test(normalizedHost)
    ) {
      return null;
    }
  }

  let loopback = false;
  let unspecified = false;
  if (ipv6) {
    const highZero = ipv6.slice(0, 5).every((value) => value === 0);
    const embedded = (highZero && ipv6[5] === 0xffff) || (highZero && ipv6[5] === 0);
    const v4 = ipv6[6] * 65536 + ipv6[7];
    const exactLoopback = ipv6.slice(0, 7).every((value) => value === 0) && ipv6[7] === 1;
    loopback = exactLoopback || (embedded && Math.floor(v4 / 16777216) === 127);
    unspecified = ipv6.every((value) => value === 0) || (embedded && v4 === 0);
  } else if (ipv4 !== null) {
    loopback = Math.floor(ipv4 / 16777216) === 127;
    unspecified = ipv4 === 0;
  } else {
    loopback = normalizedHost === 'localhost' || normalizedHost.slice(-10) === '.localhost';
  }
  return { scheme, host: normalizedHost, loopback, unspecified };
}

function hostPortEndsWithEmptyPort(authority) {
  const hostPort = authority.slice(authority.lastIndexOf('@') + 1);
  return hostPort.charAt(hostPort.length - 1) === ':';
}

function isLoopbackBase(base) {
  const parsed = parseBaseUrl(base);
  return Boolean(parsed && ['http', 'https'].includes(parsed.scheme) && parsed.loopback);
}

function isUnspecifiedBase(base) {
  const parsed = parseBaseUrl(base);
  return Boolean(parsed && ['http', 'https'].includes(parsed.scheme) && parsed.unspecified);
}

function invalidBaseError(version, message) {
  const error = new Error(message);
  error.code = 'API_BASE_INVALID';
  error.envVersion = version;
  error.configError = true;
  return error;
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
    const parsed = parseBaseUrl(raw);
    if (!parsed) {
      throw invalidBaseError(version, '正式环境服务地址配置错误：地址格式不正确');
    }
    if (parsed.loopback) {
      throw invalidBaseError(version, '正式环境服务地址配置错误：不允许使用本机或回环地址');
    }
    if (parsed.unspecified) {
      throw invalidBaseError(version, '正式环境服务地址配置错误：不允许使用未指定地址');
    }
    if (parsed.scheme !== 'https') {
      throw invalidBaseError(version, '正式环境服务地址配置错误：必须使用 HTTPS 地址');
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
  isUnspecifiedBase,
  resolveApiBase,
  getConfiguredApiBase,
};
