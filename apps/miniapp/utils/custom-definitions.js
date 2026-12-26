/**
 * Phase 1B：小程序唯一的自定义字段定义读取入口（只读 GET /miniapp/custom-fields）。
 * - 仅返回最少展示字段；不保存原始响应、不写 storage、不打印定义/令牌/响应；
 * - total 驱动分页 + 硬上限；不完整/超限/任一页失败 → 该类型整类 []（不部分渲染、不缓存失败）；
 * - 60s 内存缓存 + 在途去重 + 会话代际失效；所有失败静默 resolve；不重登/不重定向。
 */
const api = require('./api');
const { getSessionGeneration } = require('./session');

const DEFINITION_PAGE_SIZE = 200;
const DEFINITION_MAX_PAGES = 10;
const DEFINITION_MAX_DEFINITIONS = 2000;
const DEFINITION_CACHE_TTL_MS = 60000;
const CUSTOM_FIELD_OBJECT_TYPES = [
  'inbound_header',
  'inbound_line',
  'outbound_header',
  'outbound_line',
  'product',
  'batch',
  'owner',
];

const cache = new Map();
const inflight = new Map();
const states = new Map();
const fieldLoadTokens = new WeakMap();
let cacheEpoch = 0;

function idleState() {
  return { status: 'idle', expectedTotal: 0, collected: 0, pages: 0 };
}

function setState(objectType, state) {
  states.set(objectType, {
    status: state.status,
    expectedTotal: state.expectedTotal,
    collected: state.collected,
    pages: state.pages,
  });
}

/** 纯函数：仅保留最少展示字段；无效项（非对象/缺 fieldKey 或 label）返回 null。 */
function normalizeDefinitionForDisplay(item) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const fieldKey = typeof item.fieldKey === 'string' ? item.fieldKey.trim() : '';
  const label = typeof item.label === 'string' ? item.label.trim() : '';
  if (!fieldKey || !label) return null;
  return {
    objectType: typeof item.objectType === 'string' ? item.objectType : '',
    fieldKey,
    label,
    dataType: typeof item.dataType === 'string' ? item.dataType : '',
    unit: typeof item.unit === 'string' ? item.unit : null,
    decimalPlaces:
      typeof item.decimalPlaces === 'number' && Number.isFinite(item.decimalPlaces)
        ? item.decimalPlaces
        : null,
    options: Array.isArray(item.options)
      ? item.options.filter((option) => typeof option === 'string')
      : [],
    sortOrder:
      typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder)
        ? item.sortOrder
        : null,
    active: item.active === true,
  };
}

function getDefinitionLoadState(objectType) {
  const state = states.get(objectType);
  return state ? Object.assign({}, state) : idleState();
}

function resetCustomFieldDefinitionCache() {
  cacheEpoch += 1;
  cache.clear();
  inflight.clear();
  states.clear();
}

function fieldLoadNamespace(namespace) {
  return typeof namespace === 'string' && namespace ? namespace : 'default';
}

function beginFieldLoad(page, namespace) {
  const target = page && typeof page === 'object' ? page : null;
  if (!target) return 0;
  let store = fieldLoadTokens.get(target);
  if (!store) {
    store = new Map();
    fieldLoadTokens.set(target, store);
  }
  const key = fieldLoadNamespace(namespace);
  const next = (store.get(key) || 0) + 1;
  store.set(key, next);
  return next;
}

function isFieldLoadCurrent(page, token, namespace) {
  if (!page || typeof page !== 'object' || !token) return false;
  const store = fieldLoadTokens.get(page);
  if (!store) return false;
  return store.get(fieldLoadNamespace(namespace)) === token;
}

function invalidateFieldLoads(page, namespace) {
  if (!page || typeof page !== 'object') return;
  let store = fieldLoadTokens.get(page);
  if (!store) {
    store = new Map();
    fieldLoadTokens.set(page, store);
  }
  if (typeof namespace === 'string' && namespace) {
    const key = fieldLoadNamespace(namespace);
    store.set(key, (store.get(key) || 0) + 1);
    return;
  }
  const keys = new Set(Array.from(store.keys()));
  keys.add('default');
  keys.forEach((key) => store.set(key, (store.get(key) || 0) + 1));
}

async function loadOneType(objectType, generation, epoch, now) {
  const collected = new Map();
  let expectedTotal = 0;
  let pages = 0;
  for (let page = 1; page <= DEFINITION_MAX_PAGES; page += 1) {
    pages = page;
    let data = null;
    try {
      data = await api.listCustomFieldDefinitions(
        {
          objectType,
          status: 'active',
          page,
          pageSize: DEFINITION_PAGE_SIZE,
        },
        {},
      );
    } catch (error) {
      const state = { status: 'error', expectedTotal, collected: collected.size, pages };
      setState(objectType, state);
      return { items: [], state };
    }
    if (getSessionGeneration() !== generation) {
      const state = { status: 'error', expectedTotal, collected: collected.size, pages };
      setState(objectType, state);
      return { items: [], state };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.items)) {
      const state = { status: 'invalid', expectedTotal, collected: collected.size, pages };
      setState(objectType, state);
      return { items: [], state };
    }
    const total = data.total;
    if (!Number.isInteger(total) || total < 0) {
      const state = { status: 'invalid', expectedTotal, collected: collected.size, pages };
      setState(objectType, state);
      return { items: [], state };
    }
    if (page === 1) {
      expectedTotal = total;
      if (expectedTotal > DEFINITION_MAX_DEFINITIONS) {
        const state = { status: 'truncated', expectedTotal, collected: collected.size, pages };
        setState(objectType, state);
        return { items: [], state };
      }
    } else if (total !== expectedTotal) {
      const state = { status: 'invalid', expectedTotal, collected: collected.size, pages };
      setState(objectType, state);
      return { items: [], state };
    }
    let malformed = false;
    for (const item of data.items) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        malformed = true;
        break;
      }
      if (item.active !== true || item.objectType !== objectType) continue;
      const normalized = normalizeDefinitionForDisplay(item);
      if (!normalized) {
        malformed = true;
        break;
      }
      if (!collected.has(normalized.fieldKey)) collected.set(normalized.fieldKey, normalized);
    }
    if (malformed) {
      const state = { status: 'invalid', expectedTotal, collected: collected.size, pages };
      setState(objectType, state);
      return { items: [], state };
    }
    if (collected.size >= expectedTotal) {
      const items = Array.from(collected.values());
      const state = { status: 'ok', expectedTotal, collected: items.length, pages };
      setState(objectType, state);
      if (getSessionGeneration() === generation && cacheEpoch === epoch) {
        cache.set(objectType, { items, fetchedAt: now(), generation });
      }
      return { items, state };
    }
    if (data.items.length < DEFINITION_PAGE_SIZE) {
      const state = { status: 'truncated', expectedTotal, collected: collected.size, pages };
      setState(objectType, state);
      return { items: [], state };
    }
  }
  const state = { status: 'truncated', expectedTotal, collected: collected.size, pages };
  setState(objectType, state);
  return { items: [], state };
}

function loadType(objectType, now, epoch) {
  const generation = getSessionGeneration();
  const cached = cache.get(objectType);
  if (cached && cached.generation === generation && now() - cached.fetchedAt < DEFINITION_CACHE_TTL_MS) {
    return Promise.resolve(cached.items.slice());
  }
  const pending = inflight.get(objectType);
  if (pending && pending.generation === generation && pending.epoch === epoch) {
    return pending.promise;
  }
  const entry = { generation, epoch };
  const promise = loadOneType(objectType, generation, epoch, now)
    .then((result) => result.items.slice())
    .catch((error) => {
      const state = { status: 'error', expectedTotal: 0, collected: 0, pages: 0 };
      setState(objectType, state);
      return [];
    })
    .then((items) => {
      if (inflight.get(objectType) === entry) inflight.delete(objectType);
      return items;
    });
  entry.promise = promise;
  inflight.set(objectType, entry);
  return promise;
}

/**
 * 读取启用定义；返回 Promise<Record<type, Definition[]>>，永不 reject，失败/截断该类型为 []。
 * options: { resetCache?: boolean, now?: () => number }（now 仅供测试注入时间）。
 */
async function loadActiveDefinitions(objectTypes, options) {
  const opts = options && typeof options === 'object' ? options : {};
  if (opts.resetCache === true) resetCustomFieldDefinitionCache();
  const now = typeof opts.now === 'function' ? opts.now : Date.now;
  const requested = Array.isArray(objectTypes)
    ? objectTypes
    : typeof objectTypes === 'string'
      ? [objectTypes]
      : [];
  const validTypes = [];
  requested.forEach((type) => {
    if (CUSTOM_FIELD_OBJECT_TYPES.includes(type) && !validTypes.includes(type)) validTypes.push(type);
  });
  const result = {};
  if (!validTypes.length) return result;
  const epoch = cacheEpoch;
  await Promise.all(
    validTypes.map(async (type) => {
      let items = [];
      try {
        items = await loadType(type, now, epoch);
      } catch (error) {
        items = [];
      }
      result[type] = Array.isArray(items) ? items : [];
    }),
  );
  return result;
}

module.exports = {
  DEFINITION_PAGE_SIZE,
  DEFINITION_MAX_PAGES,
  DEFINITION_MAX_DEFINITIONS,
  DEFINITION_CACHE_TTL_MS,
  CUSTOM_FIELD_OBJECT_TYPES,
  loadActiveDefinitions,
  normalizeDefinitionForDisplay,
  beginFieldLoad,
  isFieldLoadCurrent,
  invalidateFieldLoads,
  getDefinitionLoadState,
  resetCustomFieldDefinitionCache,
};
