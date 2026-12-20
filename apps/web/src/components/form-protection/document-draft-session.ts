import type { FormInstance } from 'antd';
import { parseValues, serializeValues } from './draft-storage';
import {
  clearSlot,
  decodeDraft,
  readSlot,
  writeSlot,
  type DocumentDraft,
  type DraftOrigin,
  type SlotKeys,
} from './document-slot';
import { DRAFT_DELAY_MS } from './copy';
import { notifyUnsaved, registerUnsaved } from './unsaved-registry';

interface DraftView {
  prompt: DocumentDraft | null;
  savedAt: number | null;
  remote: 'updated' | 'removed' | null;
  failed: boolean;
}
const emptyView: DraftView = { prompt: null, savedAt: null, remote: null, failed: false };

export class DocumentDraftSession {
  private view = emptyView;
  private listeners = new Set<() => void>();
  private timer = 0;
  private written = '';
  private pending: string | null = null;
  private observedAt = Date.now();
  private origin: DraftOrigin;

  constructor(
    private form: FormInstance,
    private keys: SlotKeys | null,
    private sourceNo?: string,
    /** 用户明确放弃草稿或建单成功清槽时同步清除未决提交身份（R01）。 */
    private onDiscard?: () => void,
  ) {
    this.origin = sourceNo ? { source: 'copy', sourceNo } : { source: 'new' };
  }
  snapshot = () => this.view;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private update(patch: Partial<DraftView>) {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((listener) => listener());
    notifyUnsaved();
  }
  connect() {
    this.written = serializeValues(this.form.getFieldsValue(true));
    if (!this.keys) return;
    if (!this.sourceNo) {
      try {
        this.update({ prompt: readSlot(this.keys) });
      } catch {
        this.update({ failed: true });
      }
    }
    const unregister = registerUnsaved({
      localSlot: true,
      dirty: () => this.pending !== null || this.view.savedAt !== null,
      flush: this.flush,
    });
    window.addEventListener('storage', this.onStorage);
    window.addEventListener('pagehide', this.flush);
    return () => {
      window.removeEventListener('storage', this.onStorage);
      window.removeEventListener('pagehide', this.flush);
      this.flush();
      unregister();
    };
  }
  change = () => {
    if (this.view.prompt || !this.keys) return;
    const next = serializeValues(this.form.getFieldsValue(true));
    this.pending = next === this.written ? null : next;
    clearTimeout(this.timer);
    if (this.pending !== null) this.timer = window.setTimeout(this.flush, DRAFT_DELAY_MS);
    notifyUnsaved();
  };
  flush = () => {
    clearTimeout(this.timer);
    if (this.pending === null || !this.keys) return true;
    try {
      const saved = writeSlot(this.keys, this.pending, this.origin);
      this.written = this.pending;
      this.pending = null;
      this.observedAt = saved.updatedAt;
      this.update({ savedAt: saved.updatedAt, failed: false });
      return true;
    } catch {
      this.update({ failed: true });
      return false;
    }
  };
  private onStorage = (event: StorageEvent) => {
    if (event.storageArea !== localStorage || (event.key !== this.keys?.key && event.key !== null)) return;
    const record = decodeDraft(event.newValue);
    if (!record) {
      this.update({ prompt: null, remote: 'removed', savedAt: null });
    } else if (record.updatedAt >= this.observedAt) {
      this.observedAt = record.updatedAt;
      this.update({ remote: 'updated', prompt: this.view.prompt ? record : null });
    }
  };
  restore = () => {
    if (!this.keys) return;
    try {
      const record = readSlot(this.keys);
      if (!record) {
        this.update({ prompt: null, remote: 'removed' });
        return;
      }
      clearTimeout(this.timer);
      this.pending = null;
      const values = parseValues(record.values);
      for (const key of Object.keys(this.form.getFieldsValue(true))) {
        if (!(key in values)) this.form.setFieldValue(key, undefined);
      }
      this.form.setFieldsValue(values);
      this.written = serializeValues(this.form.getFieldsValue(true));
      this.origin = record.source === 'copy' ? { source: 'copy', sourceNo: record.sourceNo } : { source: 'new' };
      this.observedAt = Math.max(Date.now(), record.updatedAt);
      this.update({ prompt: null, savedAt: record.updatedAt, remote: null, failed: false });
    } catch {
      this.update({ failed: true });
    }
  };
  clear = () => {
    if (!this.keys) return false;
    try {
      clearSlot(this.keys);
    } catch {
      this.update({ failed: true });
      return false;
    }
    clearTimeout(this.timer);
    this.pending = null;
    this.update(emptyView);
    try {
      this.onDiscard?.();
    } catch {
      /* 未决提交记录清理失败不阻断草稿清空 */
    }
    return true;
  };
  submitted = () => {
    // A confirmed document must never be written back by an outstanding timer.
    clearTimeout(this.timer);
    this.pending = null;
    this.clear();
  };
  restart = () => {
    if (!this.clear()) return false;
    this.form.resetFields();
    this.written = serializeValues(this.form.getFieldsValue(true));
    this.origin = { source: 'new' };
    return true;
  };
}
