import dayjs from 'dayjs';
import { draftKey, parseValues, readDraft } from './draft-storage';

export type DocumentKind = 'inbound' | 'outbound';
export type DraftOrigin = { source: 'new' } | { source: 'copy'; sourceNo: string };
export type DocumentDraft = DraftOrigin & { values: string; updatedAt: number };
export const STALE_DRAFT_MS = 30 * 24 * 60 * 60 * 1000;
const slotChange = 'wms-document-draft-change';

export function slotKeys(username: string, kind: DocumentKind) {
  return { key: draftKey(username, 'v1', kind + '-new'), legacy: draftKey(username, kind) };
}
export type SlotKeys = ReturnType<typeof slotKeys>;

export function decodeDraft(raw: string | null): DocumentDraft | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (!data || !Number.isSafeInteger(data.updatedAt) || typeof data.values !== 'string') return null;
    if (data.source !== 'new' && !(data.source === 'copy' && typeof data.sourceNo === 'string')) return null;
    const values = parseValues(data.values);
    if (!values || typeof values !== 'object' || !Array.isArray(values.lines)) return null;
    return data;
  } catch {
    return null;
  }
}

export function readSlot(keys: SlotKeys): DocumentDraft | null {
  const raw = localStorage.getItem(keys.key);
  if (raw !== null) return decodeDraft(raw);
  const legacy = readDraft(keys.legacy);
  if (!legacy) return null;
  // The previous format used zh-CN local date/time rather than an epoch.
  const updatedAt = dayjs(legacy.time).valueOf();
  return { source: 'new', values: legacy.values, updatedAt: Number.isFinite(updatedAt) ? updatedAt : 0 };
}

export function writeSlot(keys: SlotKeys, values: string, origin: DraftOrigin): DocumentDraft {
  const previous = decodeDraft(localStorage.getItem(keys.key));
  const updatedAt = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);
  const record = { ...origin, values, updatedAt };
  localStorage.setItem(keys.key, JSON.stringify(record));
  localStorage.removeItem(keys.legacy);
  window.dispatchEvent(new Event(slotChange));
  return record;
}
export function clearSlot(keys: SlotKeys) {
  localStorage.removeItem(keys.legacy);
  localStorage.removeItem(keys.key);
  window.dispatchEvent(new Event(slotChange));
}
export function observeSlots(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(slotChange, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(slotChange, listener);
  };
}
