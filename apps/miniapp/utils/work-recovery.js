/**
 * 写请求结果未知的恢复判定（纯函数）：只比较原正文与 work-list 中的实际项，
 * 不在客户端伪造成功、不复活已撤回/替换记录、不把同一 clientKey 的不同正文当成功。
 */
function normalizeGrade(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function sameNullable(left, right) {
  return (left === undefined || left === null ? null : left) ===
    (right === undefined || right === null ? null : right);
}

function inputBodyOf(action) {
  if (!action) return null;
  return action.body && typeof action.body === 'object' ? action.body : null;
}

function findItemByClientKey(items, clientKey) {
  if (!Array.isArray(items) || !clientKey) return null;
  return items.find((item) => item && item.clientKey === clientKey) || null;
}

function bodyMatchesItem(action, item) {
  const body = inputBodyOf(action);
  if (!body || !item) return false;
  if (action.orderId && String(action.orderId) !== String(item.orderId)) return false;
  if (action.sessionId && String(action.sessionId) !== String(item.sessionId)) return false;
  if (String(body.lineId) !== String(item.lineId)) return false;
  if (!sameNullable(body.barcode, item.barcode)) return false;
  if (body.entryMethod !== item.entryMethod) return false;
  if (Number(body.pieceCount) !== Number(item.pieceCount)) return false;
  if (body.entryMethod === 'select') {
    const bucket = body.bucket || {};
    if (!sameNullable(bucket.batchId, item.batchId)) return false;
    if (normalizeGrade(bucket.grade) !== normalizeGrade(item.grade)) return false;
    if (Number(bucket.pieceWeightGrams) !== Number(item.unitWeightGrams)) return false;
    if (Number(body.unitWeightGrams) !== Number(bucket.pieceWeightGrams)) return false;
  } else if (body.bucket !== undefined && body.bucket !== null) {
    return false;
  } else if (body.unitWeightGrams !== undefined && body.unitWeightGrams !== null) {
    if (Number(body.unitWeightGrams) !== Number(item.unitWeightGrams)) return false;
  }
  return true;
}

function classifyRecoveredItem(action, list) {
  const items = list && Array.isArray(list.items) ? list.items : [];
  const clientKey = action && (action.clientKey || (action.body && action.body.clientKey));
  const item = findItemByClientKey(items, clientKey);
  if (!item) return { state: 'not_found', item: null };
  if (!bodyMatchesItem(action, item)) return { state: 'conflict', item };
  if (item.status === 'revoked' || item.status === 'replaced') {
    return { state: 'history', item };
  }
  if (item.status === 'active' && item.reviewStatus === 'pending') {
    return { state: 'received', item, pendingReview: true };
  }
  if (item.status === 'active') return { state: 'received', item, pendingReview: false };
  return { state: 'conflict', item };
}

/**
 * R5 整单保存（saveWorkList）快照核对纯函数（仅保留兼容/纯函数测试）。
 * 注意：R6.1 起 saveWorkList 结果未知后的“核对/重试”不得先用本函数按 GET 快照决定
 * applied/conflict 而跳过原 key replay-first；必须直接重放原 save，由权威结果收口。
 * 以下语义仅为历史快照判定：
 * - 所有操作都已体现（新增项/撤回目标/替换链）→ applied（saved=true）；
 * - 全部尚未体现 → not_applied（可同键重放原请求）；
 * - 部分体现或与预期不符 → conflict（不自动覆盖，保留 pending 交人工核对）。
 * 只比较正文中的新增项/目标状态，不信任客户端自行宣告成功。
 */
function classifySaveOperations(action, list) {
  const items = list && Array.isArray(list.items) ? list.items : [];
  const ops = action && Array.isArray(action.operations) ? action.operations : [];
  if (!ops.length) return { state: 'none' };
  if (
    action.sessionId &&
    list &&
    list.session &&
    list.session.id &&
    String(list.session.id) !== String(action.sessionId)
  ) {
    return { state: 'conflict', item: null, message: '本趟记录已切换到其他趟，请刷新核对' };
  }
  let applied = 0;
  for (const op of ops) {
    if (!op || !op.type) {
      return { state: 'conflict', item: null, message: '保存内容无法核对，请刷新清单' };
    }
    if (op.type === 'add') {
      const item = findItemByClientKey(items, op.item && op.item.clientKey);
      if (!item) continue;
      const matches = bodyMatchesItem(
        { orderId: action.orderId, sessionId: action.sessionId, body: op.item },
        item,
      );
      if (!matches) {
        return { state: 'conflict', item, message: '同一记录的内容不一致，请核对清单' };
      }
      if (item.status === 'active' || item.status === 'revoked' || item.status === 'replaced') {
        applied += 1;
        continue;
      }
      return { state: 'conflict', item, message: '记录状态无法核对，请刷新清单' };
    }
    if (op.type === 'remove') {
      const target = items.find((item) => item && item.id === op.itemId) || null;
      if (!target) {
        return { state: 'conflict', item: null, message: '要撤回的记录不在当前本趟，请刷新本行记录核对' };
      }
      if (target.status === 'revoked') {
        applied += 1;
        continue;
      }
      if (target.status === 'replaced') {
        return {
          state: 'conflict',
          item: target,
          message: '待撤回记录已被其他操作替换，请刷新清单核对',
        };
      }
      continue;
    }
    if (op.type === 'replace') {
      const oldItem = items.find((item) => item && item.id === op.itemId) || null;
      if (!oldItem) {
        return { state: 'conflict', item: null, message: '原记录不在当前本趟，请刷新本行记录核对' };
      }
      const newItem = findItemByClientKey(items, op.item && op.item.clientKey);
      if (oldItem.status === 'replaced') {
        if (newItem && oldItem.replacedByItemId && oldItem.replacedByItemId === newItem.id) {
          const matches = bodyMatchesItem(
            { orderId: action.orderId, sessionId: action.sessionId, body: op.item },
            newItem,
          );
          if (matches) {
            applied += 1;
            continue;
          }
        }
        return { state: 'conflict', item: oldItem, message: '目标记录已被其他操作替换，请刷新清单核对' };
      }
      if (oldItem.status === 'active' && newItem) {
        return { state: 'conflict', item: oldItem, message: '新记录已存在但原记录仍有效，请刷新清单核对' };
      }
      if (oldItem.status === 'revoked') {
        return { state: 'conflict', item: oldItem, message: '原记录已撤回，不能继续换包' };
      }
      continue;
    }
    return { state: 'conflict', item: null, message: '保存内容无法核对，请刷新清单' };
  }
  if (applied === ops.length) return { state: 'applied', saved: true, appliedCount: applied };
  if (applied === 0) return { state: 'not_applied' };
  return { state: 'conflict', item: null, message: '部分调整已在清单体现，请刷新核对后再操作' };
}

function verifyActionFromList(action, list) {
  if (!action) return { state: 'none' };
  if (action.type === 'addItem') return classifyRecoveredItem(action, list);
  if (action.type === 'saveWorkList') return classifySaveOperations(action, list);
  if (action.type === 'createSession') return { state: 'needs_retry' };
  const items = list && Array.isArray(list.items) ? list.items : [];
  if (action.type === 'revoke') {
    const target = items.find((item) => item && item.id === action.itemId) || null;
    if (!target) return { state: 'conflict', item: null, message: '目标记录不在当前本趟，请刷新本行记录核对' };
    if (target.status === 'revoked' || target.status === 'replaced') {
      return { state: 'resolved', item: target };
    }
    return { state: 'not_applied', item: target };
  }
  if (action.type === 'replace') {
    const oldItem = items.find((item) => item && item.id === action.itemId) || null;
    if (!oldItem) return { state: 'conflict', item: null, message: '原记录不在当前本趟，请刷新本行记录核对' };
    const key = action.clientKey || (action.body && action.body.item && action.body.item.clientKey);
    const newItem = findItemByClientKey(items, key);
    if (oldItem.status === 'replaced') {
      if (newItem && oldItem.replacedByItemId && oldItem.replacedByItemId === newItem.id) {
        const matches = bodyMatchesItem(
          {
            orderId: action.orderId,
            sessionId: action.sessionId,
            body: action.body && action.body.item,
          },
          newItem,
        );
        if (matches) return { state: 'applied', item: newItem, oldItem };
      }
      return { state: 'conflict', item: oldItem, oldItem, message: '目标记录已被其他操作替换，请刷新清单核对' };
    }
      if (oldItem.status === 'active' && newItem) {
        return { state: 'conflict', item: oldItem, oldItem, message: '已存在新记录但原记录仍有效，请刷新清单核对' };
      }
    if (oldItem.status === 'revoked') {
      return { state: 'conflict', item: oldItem, oldItem, message: '原记录已撤回，不能继续换包' };
    }
    return { state: 'not_applied', item: oldItem, oldItem };
  }
  return { state: 'none' };
}

function actionTypeLabel(action) {
  const labels = {
    createSession: '开始本趟作业',
    addItem: '新增一条记录',
    revoke: '撤回一条记录',
    replace: '换包替换',
    saveWorkList: '选件重数量调整',
  };
  return (action && labels[action.type]) || '未确认的操作';
}

function describePendingAction(action) {
  if (!action) return '';
  let detail = '';
  if (action.type === 'addItem' && action.body) {
    if (action.body.barcode) detail = `条码 ${action.body.barcode}`;
    else if (action.body.entryMethod === 'select') detail = `选件重 ${action.body.pieceCount} 件`;
  } else if (action.type === 'replace' && action.body && action.body.item) {
    const item = action.body.item;
    detail = item.barcode ? `新条码 ${item.barcode}` : `新选件重 ${item.pieceCount} 件`;
  } else if (action.type === 'saveWorkList' && Array.isArray(action.operations)) {
    detail = `${action.operations.length} 项调整`;
  }
  return detail ? `${actionTypeLabel(action)}（${detail}）` : actionTypeLabel(action);
}

module.exports = {
  normalizeGrade,
  findItemByClientKey,
  bodyMatchesItem,
  classifyRecoveredItem,
  classifySaveOperations,
  verifyActionFromList,
  actionTypeLabel,
  describePendingAction,
};
