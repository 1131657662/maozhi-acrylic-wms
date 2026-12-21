/**
 * 发货页 C+A 混合原型的只读显示投影（P13-WX 视觉方向 C+A）。
 *
 * 约束：
 * - 只读派生，不修改传入的 cards / metrics / appliedFilters；
 * - 不发起请求、不改接口参数、不改业务状态、不合计包吨；
 * - 仅作用于当前已加载 cards（pageSize=10 的跨页稳定排序/归组 R-02 仍未解决）；
 * - 输出只用于页面渲染与单测，cards/orders 的既有语义与顺序保持不变。
 */

const TASK_RANK = {
  working: 0,
  pending: 1,
  confirmed: 2,
};

const TASK_TAIL_RANK = 3;

function toText(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

/** 任务状态优先级：记录中 → 待开始 → 已确认 → other/未知/空（尾段）。 */
function taskRankOf(state) {
  if (typeof state === 'string' && Object.prototype.hasOwnProperty.call(TASK_RANK, state)) {
    return TASK_RANK[state];
  }
  return TASK_TAIL_RANK;
}

/**
 * 计划量只读拆分：只做字符串切片，不做 Number()/toFixed/四舍五入/补零。
 * 输入来自既有 metrics.plan（{ available, displayText }），不改其任何字段。
 */
function buildPlanView(plan) {
  const raw = plan && typeof plan.displayText === 'string' ? plan.displayText : '待确认';
  if (!plan || plan.available !== true || raw.indexOf(' / ') < 0) {
    return { available: false, fallbackText: raw };
  }
  const parts = raw.split(' / ');
  if (parts.length !== 2) return { available: false, fallbackText: raw };
  const packages = /^(.+)\s+(\S+)$/.exec(parts[0].trim());
  const weight = /^(.+)\s+(\S+)$/.exec(parts[1].trim());
  if (!packages || !weight) return { available: false, fallbackText: raw };
  return {
    available: true,
    packagesNumberText: packages[1],
    packagesUnit: packages[2],
    weightNumberText: weight[1],
    weightUnit: weight[2],
    fallbackText: raw,
  };
}

function buildChip(key, label, value) {
  return { key, label, value, text: `${label}：${value}` };
}

/**
 * 生效条件摘要带投影（仅已应用筛选项；草稿与搜索词不参与）。
 * 顺序固定：仓库 → 车号 → 收货方 → 货主 → 业务状态；只展示中文名称/标签，不泄露编码/库值。
 */
function buildFilterDisplay(appliedFilters, ownerOptions, ownerDisplayName, statusOptions) {
  const applied = appliedFilters && typeof appliedFilters === 'object' ? appliedFilters : {};
  const warehouse = toText(applied.warehouse);
  const vehicle = toText(applied.vehicle);
  const customer = toText(applied.customer);
  const ownerCode = toText(applied.ownerCode);
  const status = toText(applied.status);
  const chips = [];

  if (warehouse) chips.push(buildChip('warehouse', '仓库', warehouse));
  if (vehicle) chips.push(buildChip('vehicle', '车号', vehicle));
  if (customer) chips.push(buildChip('customer', '收货方', customer));
  if (ownerCode) {
    let ownerValue = '';
    const options = Array.isArray(ownerOptions) ? ownerOptions : [];
    for (const option of options) {
      if (option && option.code === ownerCode && toText(option.name)) {
        ownerValue = toText(option.name);
        break;
      }
    }
    if (!ownerValue) {
      const displayName = toText(ownerDisplayName);
      ownerValue = displayName && displayName !== '全部货主' ? displayName : '已选货主';
    }
    chips.push(buildChip('owner', '货主', ownerValue));
  }
  if (status) {
    let statusValue = '已选状态';
    const options = Array.isArray(statusOptions) ? statusOptions : [];
    for (const option of options) {
      if (option && option.value === status && toText(option.label)) {
        statusValue = toText(option.label);
        break;
      }
    }
    chips.push(buildChip('status', '业务状态', statusValue));
  }

  const filterCount = chips.length;
  return {
    filterCount,
    filterChips: chips,
    filterEntryText: filterCount > 0 ? warehouse || '筛选' : '全部仓库',
  };
}

/**
 * 车辆 → 收货方 → 订单的只读显示投影。
 *
 * - 有车号按 vehicleNo 精确分组；无车号逐单独立成组（key = no:<id>），绝不合并；
 * - 组内按任务优先级稳定排序（同 rank 保持 cards 原索引）；
 * - 收货方子组按“已排序成员中 customerName 首次出现顺序”建立，子组内即该已排序序列；
 * - 车辆组按组内最高优先级升序，同 rank 按组在 cards 中首次出现索引升序；
 * - 货主与仓库全组严格一致才上提共享行，否则各订单体自显（showOwnAux）。
 */
function buildVehicleGroups(cards) {
  const list = (Array.isArray(cards) ? cards : []).map((card, index) => ({
    card,
    index,
    rank: taskRankOf(card && card.taskState),
  }));
  const byVehicle = new Map();
  list.forEach((entry) => {
    const card = entry.card;
    const key = card.hasVehicleNo === true ? `v:${card.vehicleNo}` : `no:${card.id}`;
    if (!byVehicle.has(key)) {
      byVehicle.set(key, {
        key,
        hasVehicleNo: card.hasVehicleNo === true,
        members: [],
        firstIndex: entry.index,
      });
    }
    byVehicle.get(key).members.push(entry);
  });

  const groups = [];
  byVehicle.forEach((group) => {
    const members = group.members
      .slice()
      .sort((left, right) => left.rank - right.rank || left.index - right.index);
    const groupRank = Math.min.apply(null, members.map((member) => member.rank));
    const visible = members.length;
    const sameCount = members.reduce(
      (max, member) => Math.max(max, Number(member.card.sameVehicleCount) || 0),
      0,
    );
    let chipText = '';
    if (group.hasVehicleNo) {
      if (visible > 1) {
        chipText =
          sameCount > visible
            ? `同车 ${sameCount} 单 · 已显示 ${visible} 单`
            : `同车 ${Math.max(sameCount, visible)} 单`;
      } else if (sameCount > 1) {
        chipText = `同车 ${sameCount} 单 · 已显示 1 单`;
      }
    }

    const first = members[0].card;
    const showSharedLine = members.every(
      (member) =>
        member.card.ownerName === first.ownerName && member.card.warehouseName === first.warehouseName,
    );
    const receivers = [];
    const receiverIndex = new Map();
    members.forEach((member) => {
      const card = member.card;
      const name = card.customerName;
      if (!receiverIndex.has(name)) {
        receiverIndex.set(name, receivers.length);
        receivers.push({
          key: `${group.key}||${name}`,
          customerName: name,
          isMulti: false,
          orders: [],
        });
      }
      receivers[receiverIndex.get(name)].orders.push(
        Object.assign({}, card, {
          planView: buildPlanView(card.metrics && card.metrics.plan),
          showOwnAux: !showSharedLine,
        }),
      );
    });
    receivers.forEach((receiver) => {
      receiver.isMulti = receiver.orders.length > 1;
    });

    groups.push({
      key: group.key,
      vehicleNo: first.vehicleNo,
      hasVehicleNo: group.hasVehicleNo,
      isMulti: visible > 1,
      chipText,
      showSharedLine,
      sharedLine: showSharedLine ? `${first.ownerName} · ${first.warehouseName}` : '',
      rank: groupRank,
      firstIndex: group.firstIndex,
      receivers,
    });
  });

  groups.sort((left, right) => left.rank - right.rank || left.firstIndex - right.firstIndex);
  return groups;
}

module.exports = {
  TASK_RANK,
  TASK_TAIL_RANK,
  taskRankOf,
  buildPlanView,
  buildFilterDisplay,
  buildVehicleGroups,
};
