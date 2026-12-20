import { useEffect, useRef } from 'react';
import { App, type FormInstance } from 'antd';
import { useSession } from '../../features/auth/use-session';
import {
  draftKey,
  serializeValues,
  parseValues,
  readDraft,
  type FormDraftBaseInput,
  type FormDraftRecord,
} from './draft-storage';
import { mergeLockedDraftValues, sameDraftBase } from './draft-scope';
import { registerUnsaved, notifyUnsaved } from './unsaved-registry';
import { DRAFT_DELAY_MS, formCopy } from './copy';

export interface UseFormDraftOptions {
  /** R02：编辑草稿绑定的原始单据版本/摘要/行身份/基线值。提供后写入带 base 的 v2 草稿；base 不一致时不自动恢复。 */
  binding?: FormDraftBaseInput;
  /** R02：草稿缺少版本依据或与当前单据基线不一致时回调（页面做三方比对与显式合并）。不会自动把草稿写入表单。 */
  onBaseConflict?: (saved: FormDraftRecord, current: FormDraftBaseInput) => void;
  /** R03：恢复草稿时最后覆盖的锁定字段（如锁定的货主/商品），避免旧草稿改写当前入口锁定值。 */
  locked?: Record<string, unknown>;
}

export interface DraftRebaseInput {
  binding: FormDraftBaseInput;
  /** 最新单据基线对应的表单值（规范化串）。 */
  baselineValues: string;
  /** 合并后要保留的表单值（规范化串）；缺省等于基线（无未保存修改）。 */
  values?: string;
}

export function useFormDraft(form: FormInstance, kind: string, id = 'new', options?: UseFormDraftOptions) {
  const { data: session } = useSession();
  const { modal, message } = App.useApp();
  const key = draftKey(session?.username ?? '', kind, id);
  const state = useRef({
    initial: '',
    values: '',
    dirty: false,
    ready: false,
    timer: 0,
    base: null as FormDraftBaseInput | null,
  });
  const asking = useRef(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const flush = () => {
    clearTimeout(state.current.timer);
    if (!state.current.ready || !session?.username) return;
    try {
      if (state.current.dirty) {
        const base = state.current.base;
        const record: FormDraftRecord = {
          values: state.current.values,
          time: new Date().toLocaleString('zh-CN'),
          ...(base
            ? {
                base: {
                  revision: base.revision,
                  digest: base.digest,
                  lineIds: [...base.lineIds],
                  values: base.baseValues,
                },
              }
            : {}),
        };
        localStorage.setItem(key, JSON.stringify(record));
      } else localStorage.removeItem(key);
    } catch {
      void message.warning(formCopy.unavailable);
    }
  };
  const change = () => {
    if (!state.current.ready) return;
    state.current.values = serializeValues(form.getFieldsValue(true));
    state.current.dirty = state.current.values !== state.current.initial;
    notifyUnsaved();
    clearTimeout(state.current.timer);
    state.current.timer = window.setTimeout(flush, DRAFT_DELAY_MS);
  };
  useEffect(() => {
    if (!session?.username) return;
    let disposed = false;
    let prompt: ReturnType<typeof modal.confirm> | undefined;
    const unregister = registerUnsaved({ dirty: () => state.current.dirty, flush });
    const boot = window.setTimeout(async () => {
      state.current.initial = serializeValues(form.getFieldsValue(true));
      state.current.values = state.current.initial;
      state.current.base = optionsRef.current?.binding ?? null;
      state.current.ready = true;
      const saved = readDraft(key);
      if (!saved) return;
      const currentBase = state.current.base;
      if (currentBase) {
        // R02：旧草稿无 base，或 base 与当前单据版本/摘要/行身份不一致 → 不自动恢复，交由页面明确比对/合并。
        if (!saved.base || !sameDraftBase(saved.base, currentBase)) {
          optionsRef.current?.onBaseConflict?.(saved, currentBase);
          return;
        }
      }
      prompt = modal.confirm({
        title: `${formCopy.found}（${saved.time}）`,
        content: formCopy.local,
        okText: formCopy.restore,
        cancelText: formCopy.discard,
        mask: { closable: false },
        keyboard: false,
      });
      const restore = await prompt;
      if (disposed) return;
      if (restore) {
        // R03：锁定字段最后覆盖（旧草稿即使含旧值也不能改写当前入口锁定的货主/商品）。
        form.setFieldsValue(mergeLockedDraftValues(parseValues(saved.values), optionsRef.current?.locked));
        change();
      } else {
        try {
          localStorage.removeItem(key);
        } catch {
          void message.warning(formCopy.unavailable);
        }
      }
    }, 0);
    return () => {
      disposed = true;
      clearTimeout(boot);
      prompt?.destroy();
      flush();
      unregister();
      state.current.ready = false;
    };
  }, [key, form, modal, session?.username]);
  const saved = () => {
    state.current.initial = state.current.values;
    state.current.dirty = false;
    notifyUnsaved();
    flush();
  };
  /** R02：显式合并后以最新单据基线重新起算（写入新 base 的草稿或清除草稿）。 */
  const rebase = (next: DraftRebaseInput) => {
    clearTimeout(state.current.timer);
    state.current.base = next.binding;
    state.current.initial = next.baselineValues;
    state.current.values = next.values ?? next.baselineValues;
    state.current.dirty = state.current.values !== state.current.initial;
    notifyUnsaved();
    flush();
  };
  /** R02：放弃已保存的旧草稿，保留当前表单显示值；之后的编辑按当前基线重新保存草稿。 */
  const discardSaved = () => {
    clearTimeout(state.current.timer);
    try {
      localStorage.removeItem(key);
    } catch {
      void message.warning(formCopy.unavailable);
    }
  };
  const leave = async (action: () => void) => {
    if (asking.current) return;
    asking.current = true;
    try {
      if (
        !state.current.dirty ||
        (await modal.confirm({
          title: formCopy.unsaved,
          content: formCopy.leave,
          okText: formCopy.abandon,
          cancelText: formCopy.keep,
          autoFocusButton: 'cancel',
        }))
      ) {
        flush();
        action();
      }
    } finally {
      asking.current = false;
    }
  };
  return { change, saved, leave, flush, rebase, discardSaved };
}
