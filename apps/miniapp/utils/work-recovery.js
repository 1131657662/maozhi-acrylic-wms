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

function verifyActionFromList(action, list) {
  if (!action) return { state: 'none' };
  if (action.type === 'addItem') return classifyRecoveredItem(action, list);
  if (action.type === 'createSession') return { state: 'needs_retry' };
  const items = list && Array.isArray(list.items) ? list.items : [];
  if (action.type === 'revoke') {
    const target = items.find((item) => item && item.id === action.itemId) || null;
    if (!target) return { state: 'conflict', item: null, message: '目标作业项不在当前作业次，请刷新清单核对' };
    if (target.status === 'revoked' || target.status === 'replaced') {
      return { state: 'resolved', item: target };
    }
    return { state: 'not_applied', item: target };
  }
  if (action.type === 'replace') {
    const oldItem = items.find((item) => item && item.id === action.itemId) || null;
    if (!oldItem) return { state: 'conflict', item: null, message: '原作业项不在当前作业次，请刷新清单核对' };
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
      return { state: 'conflict', item: oldItem, oldItem, message: '服务端已存在新记录但原记录仍有效，请刷新清单核对' };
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
    createSession: '创建作业次',
    addItem: '新增作业项',
    revoke: '撤回作业项',
    replace: '换包替换',
  };
  return (action && labels[action.type]) || '未确认作业请求';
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
  }
  return detail ? `${actionTypeLabel(action)}（${detail}）` : actionTypeLabel(action);
}

module.exports = {
  normalizeGrade,
  findItemByClientKey,
  bodyMatchesItem,
  classifyRecoveredItem,
  verifyActionFromList,
  actionTypeLabel,
  describePendingAction,
};
